// Run: node --test tests/pro-core/tareas.test.mjs
// What the businesses leave for the site to do (src/lib/pro/core/tasks-today.ts): the notice of an appointment, with the words of the site, and the files that go. Once each,
// also when the minute runs twice; what fails is tried again. The real objects and the real index; no network, no accounts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { breakable, make, rows, unmake } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { site } from "./_sitio.mjs";
import { functions, states } from "./_solicitudes.mjs";

const c = await comparator({ functions, states, index: true }); await make(c.w.datos); const all = site(c), { files } = all, env = globalThis[Symbol.for("__cloudflare-context__")].env, d1 = breakable(c.w.datos);
after(async () => { await c.stop(); await c.db.close(); });
const seen = globalThis.__seen = { given: [], fail: false, silent: false }; env.DATOS_D1 = d1.db; env.NEGOCIO = { idFromName: (n) => n, get: (n) => ({ hasFile: async (a) => { if (seen.silent) throw new Error("cut"); return c.w.of(n).hasFile(a); } }) };
const load = (changes = []) => all.load('export { doTasks } from "./src/lib/pro/core/tasks-today"; export { runBusinessTasks } from "./src/lib/projects/propuestas-minuto";', { changes, fakes: { "@/lib/notifications/avisar": "export const avisar=async(_,n)=>{if(__seen.fail)return{nuevos:[],error:{message:'down'}};if(!__seen.given.some(g=>g.llave===n.llave))__seen.given.push(n);else __seen.twice=true;return{nuevos:[],error:null};};" } });
const HOUR = 3_600_000, ask = async (owner, person, command, args) => { const call = c.call(person, owner, command, args); call.session.hours = null; const r = await c.w.of(owner).ask(call); assert.equal(r.ok, true, `${command}: ${r.message}`); return r.value; };
async function open(enabled = true) {
  await c.w.datos.prepare("delete from pro_tasks").run(); seen.given.length = 0; files.clear(); const owner = await c.business(), person = await c.account({ name: "Persona Reservada", email: `p${uid()}@example.test` }), id = uid();
  await c.q("insert into pro_appointment_notice_rollout(owner_id, enabled) values($1, $2) on conflict(owner_id) do update set enabled = excluded.enabled", [owner, enabled]); await ask(owner, owner, "appointments.save_preferences", { enabled: true, revision: 0 });
  await ask(owner, person, "bookings.create", { id, service: "Limpieza secreta", durationMinutes: 60, locationKind: "agree", locationText: "", note: "Nota reservada", start: null, preferredDay: null, preference: "" }); return { owner, person, id };
}
const waiting = () => rows(c.w.datos, "select topic, tries from pro_tasks where done = 0");
async function tells(s) {
  const { owner, person, id } = await open(); await ask(owner, owner, "appointments.decline", { id, revision: 0, note: "Otra nota" }); assert.equal(await s.doTasks(all.db), 2);
  assert.deepEqual(seen.given.map((g) => [g.user_id, g.type, g.title, g.data]), [[owner, "pro_appointment_provider", "Nueva solicitud de cita", { version: 1, request_id: id, action: "requested", link: `/dashboard/profesional?tab=pro_agenda&citaSolicitud=${id}`, push_suppressed: true }], [person, "pro_appointment_client", "Solicitud de cita no aceptada", { version: 1, request_id: id, action: "declined", link: `/dashboard/profesional?tab=appointments&citaSolicitud=${id}`, push_suppressed: true }]]);
  assert.equal(/reservada|secreta|Otra nota/i.test(JSON.stringify(seen.given)), false); assert.equal(await s.doTasks(all.db), 0); assert.equal(seen.given.length, 2);
  // Not there where the notices are off, nor to an account that was closed.
  await open(false); assert.equal(await s.doTasks(all.db), 1); assert.equal(seen.given.length, 0); const o = await open(); await c.q("update profiles set is_disabled = true where id = $1", [o.owner]); await s.doTasks(all.db); assert.equal(seen.given.length, 0); assert.deepEqual(await waiting(), []);
}
async function fails(s) {
  const { owner, id } = await open(); void id; seen.fail = true; try { assert.equal(await s.doTasks(all.db), 0); } finally { seen.fail = false; } assert.deepEqual(await waiting(), [{ topic: "notice", tries: 1 }]); assert.equal(await s.doTasks(all.db), 0, "not yet"); assert.equal(await s.doTasks(all.db, Date.now() + HOUR), 1); assert.equal(seen.given[0].user_id, owner);
  // Two minutes at the same time: one does it.
  await open(); seen.twice = false; const both = await Promise.all([s.doTasks(all.db), s.doTasks(all.db)]); assert.equal(both[0] + both[1], 1); assert.equal(seen.twice, false); assert.equal(seen.given.length, 1);
}
async function removes(s) {
  const { owner } = await open(), put = (key) => c.w.datos.prepare("insert into pro_tasks(owner, life, n, topic, key, value, at, next) values(?, 1, ?, 'file', ?, 'null', ?, 0)").bind(owner, Number(uid().slice(-6)) + 9000, key, Date.now()).run(), [gone, back, other] = [`${owner}/x/a`, `${owner}/x/b`, `${uid()}/x/c`];
  await s.doTasks(all.db); for (const key of [gone, back, other]) { files.set(key, new Uint8Array([1])); await put(key); }
  await c.w.of(owner).sqlOf("insert into files(id, entity, entity_id, name, mime, size, sha256, object_key, created_at) values(?, 'lead', 'x', 'n', 'm', 1, ?, ?, 1)", uid(), "a".repeat(64), back);
  // Also when the scene stops half way (a mistake that is noticed): with PASE=1 every business is taken to another object at the end, and this row stands on nothing.
  try {
    seen.silent = true; try { assert.equal(await s.doTasks(all.db), 0); } finally { seen.silent = false; } assert.equal(files.size, 3, "without an answer nothing is deleted");
    assert.equal(await s.doTasks(all.db, Date.now() + HOUR), 2); assert.deepEqual([...files.keys()], [back, other], "one that was put there again stays, and nothing of another business goes");
  } finally { await c.w.of(owner).sqlOf("delete from files"); }
}
async function minute(s) {
  await open(); const asked = [], run = (e = { DATOS_D1: d1.db, PUSH_WORKER_SECRET: "x" }) => s.runBusinessTasks(async (r) => { asked.push(await r.json()); await s.doTasks(all.db); return new Response("{}"); }, e, {});
  assert.equal(await run(), "done"); assert.deepEqual(asked, [{ negocios: true }]); assert.equal(await run(), "empty"); assert.equal(await run({}), "off"); await unmake(c.w.datos); try { assert.equal(await run(), "off"); } finally { await make(c.w.datos); } assert.equal(asked.length, 1);
  assert.match(readFileSync("cloudflare-worker.js", "utf8"), /const business = await runBusinessTasks\(handler\.fetch, env, ctx\)\.catch/); assert.match(readFileSync("src/app/api/internal/push/drain/route.ts", "utf8"), /if \(negocios\) return NextResponse\.json/);
}
part("scenes", () => { let s; const real = async () => (s ??= await load());
  test("the notice of an appointment, with the words of the site", async () => tells(await real())); test("what fails is tried again, and once", async () => fails(await real())); test("the files that go", async () => removes(await real())); test("the minute asks only when there is something", async () => minute(await real()));
});
part("mistakes", () => { const f = "core/tasks-today.ts";
  for (const [what, scene, ...change] of [["also where they are off", tells, f, "!on.data?.enabled || ", ""], ["also to a closed account", tells, f, "!person.data || person.data.is_disabled) return;\n  const provider", "!person.data) return;\n  const provider"], ["what failed is done", fails, f, "if (error) throw new Error(error.message);\n}\n/** Where the files", "}\n/** Where the files"], ["two at the same time", fails, f, "if (!mine.results.length) continue;", ""],
    ["a file in use goes", removes, f, "hasFile({ owner, key })) return;", "hasFile({ owner, key })) void 0;"], ["the file of another business", removes, f, "!all || !key.startsWith(`${owner}/`)", "!all"]])
    test(`noticed: ${what}`, async () => { const s = await load([change]); try { await assert.rejects(scene(s), { code: "ERR_ASSERTION" }); } finally { seen.fail = seen.silent = false; } });
});
