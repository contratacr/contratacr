// Run: node --test tests/direct-chat/estado-interruptores.test.mjs
// scripts/data-d1/estado.sql over the real tables, with the engine of D1: it names every switch that a migration creates, and says off, comparing or on.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { after, test } from "node:test";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const DIR = "cloudflare/d1/datos/migrations/", SQL = readFileSync("scripts/data-d1/estado.sql", "utf8").split("\n").filter((l) => !l.startsWith("--")).join("\n");
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "estado", modules: true, script: "export default {fetch(){return new Response()}}", compatibilityDate: "2026-07-29", d1Databases: ["DB"] }] })); after(() => mf.dispose());
const db = await mf.getD1Database("DB"), statements = (text) => { const out = []; let now = ""; for (const part of text.split(/;[ \t]*(?:--[^\n]*)?\n|;$/)) { now += (now ? ";\n" : "") + part; const bare = now.replace(/--[^\n]*/g, ""); if (/create\s+trigger/i.test(bare) && !/\bend\s*$/i.test(bare)) continue; if (bare.trim()) out.push(now); now = ""; } return out; };
for (const f of readdirSync(DIR).sort()) for (const s of statements(readFileSync(DIR + f, "utf8"))) await db.prepare(s).run();
const ask = async () => { const out = []; for (const s of statements(SQL)) out.push((await db.prepare(s).all()).results); return out; };

test("every switch is there, off at first; it only reads", async () => {
  assert.doesNotMatch(SQL, /\b(insert|update|delete|drop|alter|create|replace)\b/i); const [main, more, copies, counts, queues] = await ask(), names = new Set([...main, ...more].map((x) => x.interruptor));
  assert.deepEqual(main.filter((x) => x.estado !== "apagado"), []);
  // What the migrations put with 0 or off and is not of the copying itself.
  const inner = new Set(["complete", "fresh_at", "lease", "hold", "walk_on", "walk_run", "walk_done_at"]), tables = { message_object_state: "mensajes", cron_state: "tareas", visit_state: "visitas", event_state: "uso" };
  for (const { area, k } of (await db.prepare("select area,k from copy_state where v in('0','off')").all()).results) if (!inner.has(k)) assert.ok(names.has(`${area}.${k}`), `${area}.${k}`);
  for (const [t, as] of Object.entries(tables)) for (const { k } of (await db.prepare(`select k from ${t} where v='off' or (k in('ready','screens'))`).all()).results) assert.ok(names.has(`${as}.${k}`), `${as}.${k}`);
  const states = (await db.prepare("select name from sqlite_master where type='table' and name like '%\\_state' escape '\\'").all()).results.map((x) => x.name); assert.ok(states.length >= 9); for (const t of states) assert.match(SQL, new RegExp(`\\b${t}\\b`), t);
  assert.ok(copies.length > 35 && copies.every((c) => c.completa === "0")); assert.ok(counts.every((c) => c.n === 0)); assert.ok(queues.every((c) => c.n === 0));
});

test("comparing, chosen, on, what was counted and what waits", async () => {
  for (const s of ["update copy_state set v='compare' where area='avisos' and k='push'", "update copy_state set v='all' where area='sesiones' and k='scope'", "update message_object_state set v='chosen' where k='write'", "insert into copy_state values('avisos','push_same','7'),('avisos','push_only_db','1'),('estados','quotes_db_no','2')",
    `insert into message_shadow(day,what,n) values('${new Date().toISOString().slice(0, 10)}','copia_igual',5),('2020-01-01','dif_copia',9)`, `update copy_state set v='${Date.now() - 180_000}' where area='chat' and k='fresh_at'`]) await db.prepare(s).run();
  const [main, , copies, counts] = await ask(), of = (n) => main.find((x) => x.interruptor === n)?.estado, count = Object.fromEntries(counts.map((c) => [c.cuenta, c.n]));
  assert.deepEqual([of("avisos.push"), of("sesiones.scope"), of("mensajes.write"), of("estados.cases")], ["comparando", "encendido", "solo elegidas", "apagado"]); assert.equal(main.some((x) => /_/.test(x.interruptor)), false);
  assert.deepEqual([count["avisos.push_same"], count["avisos.push_only_db"], count["estados.quotes_db_no"], count["sombra.copia_igual"], count["sombra.dif_copia"]], [7, 1, 2, 5, undefined]); assert.ok(Math.abs(copies.find((c) => c.copia === "chat").minutos - 3) < 1);
});
