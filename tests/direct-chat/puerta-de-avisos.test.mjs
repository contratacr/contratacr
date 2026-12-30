// Run: node --test tests/direct-chat/puerta-de-avisos.test.mjs
// The one door of the notices (docs/infra/puerta-de-avisos.md). `_avisos-de-antes.json` is what every place of the server stored, queued for the
// phone and e-mailed before the door, written down by running these same cases on the version of before (4bc2d5b2). Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test, { after } from "node:test";
import { ANA, antes, base, BETO, cargar, CASOS, correr, uid } from "./_avisos.mjs";

console.error = console.warn = () => {};
const app = await cargar(), pg = await base(), ANTES = antes();
after(() => pg.close());

test("every notice is the same as before the door: person, type, words, link, phone and e-mail", async () => {
  assert.deepEqual(Object.keys(ANTES).sort(), Object.keys(CASOS).sort());
  for (const nombre of Object.keys(CASOS)) {
    const { avisos, cola, correos } = await correr(app, pg, nombre);
    assert.deepEqual({ avisos, cola, correos }, { avisos: ANTES[nombre].avisos, cola: ANTES[nombre].cola, correos: ANTES[nombre].correos }, nombre);
  }
});

test("the same thing told twice, at once or later, is one notice and one push to each person", async () => {
  // Choosing a proposal is told once because the request closes once: the second call finds it closed before telling anybody.
  for (const nombre of Object.keys(CASOS)) if (nombre !== "propuesta elegida") for (const seguidas of [false, true]) {
    const { avisos, cola } = await correr(app, pg, nombre, { veces: 4, seguidas });
    assert.deepEqual([avisos, cola], [ANTES[nombre].avisos, ANTES[nombre].cola], `${nombre} ${seguidas ? "later" : "at once"}`);
  }
});

test("something that happens again is told again", async () => {
  const cerca = { updated_at: "2026-11-20T10:00:00+00:00" }, contar = async (nombre, tablas) => {
    const [quien, tables, hecho] = CASOS[nombre]; void quien; await correr(app, pg, nombre); const uno = Number((await pg.query("select count(*) n from notifications")).rows[0].n);
    globalThis.__tables = { ...tables, ...tablas }; await hecho(app); return Number((await pg.query("select count(*) n from notifications")).rows[0].n) / uno;
  };
  const caso = { ...CASOS["caso cerrado por el equipo"][1].support_tickets[0], last_reply_at: cerca.updated_at }, pro = { ...CASOS["verificacion rejected"][1].professionals[0], verification_updated_at: cerca.updated_at };
  assert.equal(await contar("caso cerrado por el equipo", { support_tickets: [caso] }), 2); assert.equal(await contar("caso cerrado por silencio", { support_tickets: [caso] }), 2);
  assert.equal(await contar("verificacion rejected", { professionals: [pro] }), 2);
  for (const nombre of ["solicitud cerrada", "solicitud sin movimiento"]) assert.equal(await contar(nombre, { desde: cerca.updated_at }), 2, nombre);
  assert.equal(await contar("respuesta de soporte", { "+support_ticket_messages": [{ id: ANA }] }), 2);
  assert.equal(await contar("resena", { "+reviews": [{ id: BETO }] }), 2);
  const dos = async (f) => { await correr(app, pg, "invitacion de una vez"); await pg.exec("delete from notifications"); await f("a"); await f("a"); await f("b"); return Number((await pg.query("select count(*) n from notifications")).rows[0].n); };
  assert.equal(await dos((r) => app.empleo.avisarRevisionDeEmpleo({ jobId: BETO, titulo: "x", duenoId: ANA, aprobado: false, motivo: "x", revision: r })), 2);
  assert.equal(await dos((r) => { globalThis.__tables = CASOS["empleo cerrado"][1]; return app.empleo.avisarCierreDeEmpleo(BETO, "x", r, ANA); }), 4);
});

/** The limiter as it answers: a count per key, 429 once it is full. `caido`: its store does not answer. */
const contador = ({ caido = false } = {}) => { const usos = new Map(); return (k, n) => { if (caido) return new Response(null, { status: 503 }); const u = usos.get(k) ?? 0; if (u >= n) return new Response(null, { status: 429 }); usos.set(k, u + 1); return null; }; };
const filas = async () => Number((await pg.query("select count(*) n from notifications")).rows[0].n);
test("closing and publishing the same thing over and over stops telling the others, and never stops closing", async (t) => {
  t.after(() => { delete globalThis.__cupo; });
  const cerrar = async (nombre, vueltas, desde = 0) => {
    const [, tables, hecho] = CASOS[nombre]; let dichos = [];
    for (let i = desde; i < desde + vueltas; i++) { globalThis.__tables = { ...tables, desde: `2026-11-20T10:00:${String(i).padStart(2, "0")}+00:00` }; const antesDe = await filas(); await hecho(app); dichos.push(await filas() - antesDe); }
    return dichos;
  };
  await correr(app, pg, "solicitud cerrada"); await pg.exec("delete from notifications"); globalThis.__cupo = contador();
  // The PATCH answers 200 every time (correr throws otherwise): the request closes, only the notice is saved for another day.
  assert.deepEqual(await cerrar("solicitud cerrada", 7), [2, 2, 2, 2, 0, 0, 0]);
  await pg.exec("delete from notifications"); globalThis.__cupo = contador({ caido: true });
  assert.deepEqual(await cerrar("solicitud cerrada", 6, 10), [2, 2, 2, 2, 2, 2], "a counter that does not answer keeps nobody waiting");
});
test("the first notice of each publication always goes, whatever the person repeated in others", async (t) => {
  t.after(() => { delete globalThis.__cupo; });
  await correr(app, pg, "empleo cerrado"); await pg.exec("delete from notifications"); globalThis.__cupo = contador(); globalThis.__tables = CASOS["empleo cerrado"][1];
  const cerrar = async (n, r, quien = ANA) => { const a = await filas(); await app.empleo.avisarCierreDeEmpleo(uid(n), "x", r, quien); return await filas() - a; };
  const uno = []; for (const r of "abcdef") uno.push(await cerrar(700, r));
  assert.deepEqual(uno, [2, 2, 2, 2, 0, 0]);
  assert.equal(await cerrar(701, "a"), 2, "another job of the same person"); assert.equal(await cerrar(701, "b"), 0);
  assert.equal(await cerrar(702, "a", BETO), 2); assert.equal(await cerrar(702, "b", BETO), 2, "another person has their own count");
});
test("beyond the limit nobody is chosen in silence: the request stays open and the person is told why", async (t) => {
  t.after(() => { delete globalThis.__cupo; });
  await correr(app, pg, "propuesta elegida"); await pg.exec("delete from notifications");
  globalThis.__cupo = () => new Response(null, { status: 429 }); globalThis.__tables = CASOS["propuesta elegida"][1];
  await assert.rejects(CASOS["propuesta elegida"][2](app), /429 .*Intente de nuevo ma/); assert.equal(await filas(), 0);
});
test("a promotion published again and again does not go back to whoever deleted its notice", async (t) => {
  t.after(() => { delete globalThis.__cupo; });
  await correr(app, pg, "promocion"); globalThis.__cupo = contador(); const dichos = [];
  for (let i = 0; i < 6; i++) { await pg.exec("delete from notifications"); globalThis.__tables = CASOS.promocion[1]; await CASOS.promocion[2](app); dichos.push(await filas()); }
  assert.deepEqual(dichos.map((n) => n > 0), [true, true, true, true, false, false]);
});

test("the notice of one person never takes the place of another's, and a key does not reach the notice of somebody else", async () => {
  await correr(app, pg, "invitacion de una vez"); await pg.exec("delete from notifications");
  const una = (user_id, message) => ({ llave: "misma", user_id, type: "new_job", title: "T", message, data: {} });
  assert.equal((await app.puerta.avisar(globalThis.__db, [una(ANA, "para Ana"), una(BETO, "para Beto")])).nuevos.length, 2);
  // Told again with other words: what was given stays as it was, and nothing says who else has it.
  assert.deepEqual(await app.puerta.avisar(globalThis.__db, una(BETO, "otra cosa")), { nuevos: [], error: null });
  assert.deepEqual((await pg.query("select user_id,message from notifications order by user_id")).rows, [{ user_id: ANA, message: "para Ana" }, { user_id: BETO, message: "para Beto" }]);
});

test("nothing is pushed when the notice was not saved, and a push that fails does not lose the notice", async () => {
  const sola = await cargar();
  const roto = await correr(sola, pg, "resena", { sinCola: true, falla: { message: "down" } }); assert.deepEqual([roto.avisos, roto.directos], [[], []]);
  assert.deepEqual(await sola.puerta.avisar(globalThis.__db, []), { nuevos: [], error: null });
  globalThis.__db = { from: (t) => (t === "notifications" ? { upsert: () => ({ select: async () => ({ data: [{ id: ANA }], error: null }) }) } : { select: () => ({ limit: async () => ({ data: null, error: { code: "57014", message: "timeout" } }) }) }) };
  assert.equal((await sola.puerta.avisar(globalThis.__db, { llave: "x", id: ANA, user_id: ANA, type: "t", title: "T", message: "M" })).nuevos.length, 1);
});

test("without the queue (167) the push leaves directly, the same as before, once", async () => {
  // The notices of a business and the one-time ones had no direct push before; with the queue it makes no difference.
  const nuevos = ["resena de un negocio", "respuesta a una resena", "reserva", "lista de espera", "solicitud en un anuncio", "invitacion de una vez"], sola = await cargar();
  for (const nombre of Object.keys(CASOS)) if (!nuevos.includes(nombre)) assert.deepEqual((await correr(sola, pg, nombre, { sinCola: true })).directos, ANTES[nombre].directos, nombre);
  assert.equal((await correr(sola, pg, "resena", { sinCola: true, veces: 3 })).directos.length, 1);
});

// ── Nobody goes around the door ──
const PUERTA = "src/lib/notifications/avisar.ts";
/** Who may touch the sender of the phone besides the door, and why. */
const TELEFONO = {
  "src/lib/push/notify.ts": "what the door calls", "src/lib/push/send.ts": "the sender without the queue", "src/lib/push/worker.ts": "empties the queue", "src/lib/push/firebase-admin.ts": "the provider",
  "src/lib/push/cola.ts": "takes the queue to the objects and sends what they ask (docs/infra/push-do.md)",
  "src/lib/push/directo.ts": "gives to the objects the pushes that the door noted in D1 (docs/infra/push-directo.md)",
};
/** Who may name the queue: only to read it. */
const COLA = { ...TELEFONO, "src/app/api/admin/salud/route.ts": "counts for the panel" };
/** Behind the door: how it saves the notice of whoever has theirs first in D1, where the table has the same name (docs/infra/avisos-primero-d1.md). */
const EN_D1 = "src/lib/notifications/primero-d1.ts";
/** Migrations that give notices from SQL (section 3 of the document). A new one belongs in the server, through the door. */
const DESDE_SQL = ["010", "002", "129", "132", "149", "152", "159", "161", "202", "245", "257", "265", "266", "267", "294", "309", "581", "660", "772", "775", "798", "806", "844", "845", "857",
  "923", "970"]; // 923: apply_notifications of 845 again, that only repeats in Supabase what the door saved in D1. 970: the reminders of 772 again, without the businesses that are in their objects
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
function rodeos(ruta, texto) {
  const codigo = sinComentarios(texto), fallas = [];
  if (ruta !== PUERTA) {
    // `from("notifications")` only to read, mark or delete, said right there: kept in a variable nobody could tell.
    for (const m of codigo.matchAll(/from\(\s*(["'`])notifications\1[^)]*\)\s*(?:\.\s*(\w+))?/g)) if (!["select", "update", "delete"].includes(m[2])) fallas.push(`notifications.${m[2] ?? "?"}`);
    if (/rest\/v1\/notifications/.test(codigo) && ruta !== "src/lib/realtime/avisar-escritura.ts") fallas.push("rest");
    if (ruta !== EN_D1 && /insert\s+into\s+(public\.)?notifications\b/i.test(codigo)) fallas.push("sql");
  }
  if (ruta !== PUERTA && !TELEFONO[ruta] && /push\/(notify|send)["'`]|\b(sendNotificationPush|sendUserPush|getFirebaseMessaging|sendEachForMulticast)\b|fcm\.googleapis/.test(codigo)) fallas.push("push");
  if (!COLA[ruta] && /from\(\s*["'`]notification_push_outbox/.test(codigo)) fallas.push("queue");
  return fallas;
}
const archivos = (carpeta) => readdirSync(carpeta, { recursive: true }).map(String).filter((f) => /\.(ts|tsx|js|mjs)$/.test(f)).map((f) => `${carpeta}/${f}`);

test("a notice or a push outside the door fails here", () => {
  const fuera = ["src", "cloudflare"].filter((c) => existsSync(c)).flatMap(archivos).concat(readdirSync(".").filter((f) => /^cloudflare.*\.js$/.test(f))).flatMap((f) => rodeos(f, readFileSync(f, "utf8")).map((x) => `${f}: ${x}`));
  assert.deepEqual(fuera, [], "Use avisar() of src/lib/notifications/avisar.ts (docs/infra/puerta-de-avisos.md)");
  // Nobody else calls it: only the door saves, and the one that marks and reads is primero.ts.
  assert.deepEqual(archivos("src").filter((f) => /primero-d1["'`]/.test(sinComentarios(readFileSync(f, "utf8")))).sort(), [PUERTA, "src/lib/notifications/primero.ts"]);
  assert.doesNotMatch(readFileSync("src/lib/notifications/primero.ts", "utf8"), /\bguardar\b/);
  for (const f of Object.keys(COLA)) assert.ok(existsSync(f), `${f} is an exception that no longer exists`);
  const f = "src/app/api/x/route.ts";
  for (const malo of ['db.from("notifications").insert(x)', "db\n  .from('notifications')\n  .upsert(x)", 'const t = db.from("notifications"); t.insert(x)', 'import { sendNotificationPush } from "@/lib/push/notify"', 'await import("@/lib/push/send")', 'db.from("notification_push_outbox").insert(x)', "fetch(`${u}/rest/v1/notifications`)", "sql`insert into notifications(user_id) values(1)`"]) assert.equal(rodeos(f, malo).length > 0, true, malo);
  for (const bueno of ['db.from("notifications").select("id")', '// db.from("notifications").insert(x)', 'db.from("notifications").update({ read: true })', "avisar(db, x)"]) assert.deepEqual(rodeos(f, bueno), [], bueno);
});

test("no new migration gives notices from SQL", () => {
  const nuevas = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).filter((f) => /insert\s+into\s+(public\.)?(notifications|notification_push_outbox)\b/i.test(readFileSync(`supabase/migrations/${f}`, "utf8").replace(/--[^\n]*/g, ""))).filter((f) => !DESDE_SQL.includes(f.slice(0, 3)) && f.slice(0, 3) !== "167");
  assert.deepEqual(nuevas, []);
});
