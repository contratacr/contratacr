// Run: node --test tests/ci/partes-de-produccion.test.mjs
// What production has and in which order the rest goes (scripts/ci/partes-produccion.json, docs/infra/produccion-por-partes.md): no migration may suppose another one that production will not have by then.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { choose, problems, readFiles, readParts, saidNeeds } from "../../scripts/ci/partes-produccion.mjs";

const plan = readParts(), files = readFiles(plan.hasta), names = plan.partes.map((p) => p.nombre), file = (n, text) => ({ n, text });
const con = (cambio) => { const p = structuredClone(plan); cambio(p); return problems(files, p); };

test("every migration that production does not have finds there what it needs", () => assert.deepEqual(problems(files, plan), []));

test("it does notice: a part before the one it needs, one that waits, a new migration over what is not there, and one that is lost", () => {
  assert.match(con((p) => p.partes.reverse()).join("\n"), /905 needs 904/);
  assert.match(con((p) => { p.partes[1].sql = p.partes[1].sql.filter((n) => n !== 848); p.esperan.cuentas.push(848); }).join("\n"), /850 needs 848 \(it says so\), and it waits \(cuentas\)/);
  assert.match(con((p) => p.partes[0].sql.push(799)).join("\n"), /799 is in the list and has no file/); assert.match(con((p) => p.partes[0].sql.push(845)).join("\n"), /845 is in two places/);
  // As it was before the first part went: what these cases check does not depend on how far production is.
  // Only what the new file adds: a real one may need a part that production already has (999 uses visits_apply).
  const nueva = (text, p = { ...plan, aplicadas: [] }) => { const antes = new Set(problems(files, p)); return problems([...files, file(998, text)], p).filter((m) => !antes.has(m)); };
  assert.match(nueva("-- 998. Needs 855 and 261.\nselect 1;")[0], /998 needs 855 \(it says so\), and it goes in "solicitudes"/);
  assert.match(nueva("select public.visits_apply('[]',now(),false);")[0], /998 needs 924 \(it uses visits_apply\), and it goes in "visitas"/);
  assert.match(nueva("create or replace function public.area_sync_pending() returns void language sql as '';")[0], /998 needs 848 \(both define area_sync_pending\)/);
  assert.deepEqual(nueva("-- 998. Needs 261 and 842; it does not depend on 855.\n-- visits_apply\nselect 1;"), []);
  // Once its part is in production, it may be used; and the parts are marked in order.
  assert.deepEqual(nueva("select public.visits_apply('[]',now(),false);", { ...plan, aplicadas: names.slice(0, 1) }), []); assert.match(problems(files, { ...plan, aplicadas: [names[1]] })[0], /in order/);
  assert.deepEqual(saidNeeds("-- 5. Needs 1, 814 and\n-- 843; without 900. Needs nothing of 841."), [814, 843]);
});

test("the workflow leaves only the part that goes, in its order, and never touches what is applied", () => {
  const all = readdirSync("supabase/migrations"), of = (list) => all.filter((f) => list.includes(Number(f.slice(0, 3)))), pending = of([...plan.partes.flatMap((p) => p.sql), ...Object.values(plan.esperan).flat()]);
  assert.deepEqual(choose(pending, names[0], plan), of(plan.partes[0].sql)); assert.throws(() => choose(pending, names[1], plan), /Before "copias": visitas/); assert.throws(() => choose(pending, "", plan), /Say which one/); assert.throws(() => choose(pending, "otra", plan), /There is no part/);
  assert.deepEqual(choose([...pending, "998_nueva.sql"], "sueltas", plan), ["998_nueva.sql"]); assert.deepEqual(choose(["998_nueva.sql"], "", plan), ["998_nueva.sql"]); assert.throws(() => choose(["998_nueva.sql"], names[0], plan), /Nothing/);
  const dir = mkdtempSync(join(tmpdir(), "partes-")), log = join(dir, "plan.log"); for (const f of ["261_vieja.sql", ...pending]) writeFileSync(join(dir, f), ""); writeFileSync(log, `Would push these migrations:\n${pending.map((f) => ` • ${f}`).join("\n")}\n`);
  const run = (parte) => spawnSync(process.execPath, ["scripts/ci/partes-produccion.mjs", `--parte=${parte}`, `--plan=${log}`, `--dir=${dir}`], { encoding: "utf8" });
  assert.equal(run("").status, 1); assert.equal(readdirSync(dir).length, pending.length + 2, "refused, nothing leaves"); assert.equal(run(names[0]).status, 0); assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".sql")).sort(), ["261_vieja.sql", ...of(plan.partes[0].sql)]);
  // In the workflow it goes before anything is planned or applied.
  const yml = readFileSync(".github/workflows/supabase-migrations.yml", "utf8"), at = yml.indexOf("scripts/ci/partes-produccion.mjs"); assert.ok(at > 0 && at < yml.indexOf("- name: Plan migrations") && at < yml.indexOf("- name: Apply migrations"));
  for (const p of names) assert.match(yml, new RegExp(`^ {10}- ${p}$`, "m"));
});

test("the rehearsal of the first part refuses what it does not know, before anything", () => {
  for (const a of ["--from=otra;cosa", "--project=x", "--production"]) assert.throws(() => execFileSync(process.execPath, ["scripts/cambio/primera-parte.mjs", a], { stdio: "pipe" }), /I do not know/);
});
