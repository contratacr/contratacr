// Run: node --test tests/direct-chat/archivo-d1.test.mjs      (MEDIR=1 prints what each one asks)
// Who may hear a voice note and open a file of Mensajes, from the copy in D1 (docs/infra/mensajes-do.md, section 19): the two real routes and the real rules of
// lib/files/access.ts, on an in-memory Postgres and the real tables of D1. Never a hosted database.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, C2, CARLA, HOST, PATH, STUBS, app, asked, bundle, fill, many, on as copyOn, pg, read, rpc, settle, uid } from "./_chat.mjs";

delete STUBS["@/lib/files/access"];
STUBS["@/lib/files"] = "export const fileBucket=()=>({}),serveFile=async(db,b,o)=>{globalThis.__served.push(o.path);return new Response('bytes',{headers:{'cache-control':o.cacheControl}});};";
STUBS["@/lib/supabase/get-user"] = "export const knownPerson=async()=>globalThis.__who;export const safeGetUser=knownPerson;";
const rutas = await bundle("export {GET as oir} from './src/app/api/direct-chat/voz/[id]/route';export {GET as bajar} from './src/app/api/archivos/chat/route';");
const VOZ = uid(700), LLAVE = `${HOST}/mensajes-voz/${C1}/${uid(701)}.webm`, d0029 = read("cloudflare/d1/datos/migrations/0029_message_objects.sql"), d0059 = read("cloudflare/d1/datos/migrations/0059_message_files.sql");
const sql = () => globalThis.__d1.sql, pon = (v) => sql().prepare("update message_object_state set v=? where k='hear'").run(v), copia = (k, v) => sql().prepare("update copy_state set v=? where area='chat' and k=?").run(String(v), k);
const admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
beforeEach(async () => {
  delete process.env.CHAT_CHECK_D1; const obj = { size: 5, body: "audio" };
  Object.assign(globalThis, { __served: [], __r2: { get: async (k) => { globalThis.__served.push(k); return obj; }, head: async () => obj, delete: async () => {} } });
  await many(`insert into direct_messages(id,conversation_id,sender_id,body,message_type,voice_key,voice_duration_ms) values($1,$2,$3,'Nota de voz','voz',$4,1000)`, [VOZ, C1, ANA, LLAVE]);
  sql().exec(d0029); sql().exec(d0059);
});
const alDia = async () => { assert.equal((await app.syncArea(globalThis.__d1, rpc, "chat", HOST)).reason, undefined); copia("fresh_at", Date.now()); };
const encender = async (modo = "on") => { await copyOn(); process.env.CHAT_CHECK_D1 = "1"; pon(modo); };
/** `open`: the session was read in D1, which says that the account is open. */
const pide = async (cual, quien, que = cual === "oir" ? VOZ : PATH, extra = {}) => {
  globalThis.__who = quien && { id: quien, ...extra }; asked.length = 0; globalThis.__served = [];
  const r = cual === "oir" ? await rutas.oir(new Request("https://site.test/x"), { params: Promise.resolve({ id: que }) }) : await rutas.bajar(new Request(`https://site.test/x?ruta=${encodeURIComponent(que)}`));
  await r.arrayBuffer(); const base = [...asked]; if (r.status !== 200) assert.deepEqual(globalThis.__served, [], "nothing of it is touched"); return { s: r.status, base, dado: globalThis.__served, cache: r.headers.get("cache-control") };
};
const CHAT = (r) => r.base.some((t) => t.startsWith("direct_")), LOS_DOS = ["oir", "bajar"];

test("on, the two people hear and open it without asking Supabase whose it is; the address is kept by nobody else", async () => {
  await encender();
  for (const cual of LOS_DOS) for (const quien of [ANA, BETO]) {
    const r = await pide(cual, quien); assert.deepEqual([r.s, r.base, r.dado], [200, ["profiles"], [cual === "oir" ? LLAVE : PATH]]); assert.match(r.cache, /private/);
    assert.deepEqual((await pide(cual, quien, undefined, { open: true })).base, [], "with the session in D1, nothing");
  }
});

test("off, in every way of being off: the same questions as today", async () => {
  await copyOn(); const hoy = {}; for (const c of LOS_DOS) hoy[c] = await pide(c, BETO); assert.deepEqual([hoy.oir.base, hoy.bajar.base], [["profiles", "direct_messages", "direct_conversations"], ["profiles", "direct_conversations", "direct_messages"]]);
  await admin(`update profiles set is_disabled=true where id='${BETO}'`); for (const c of LOS_DOS) assert.equal((await pide(c, BETO)).s, 401, "a closed account neither hears nor opens, also with this off"); await admin("update profiles set is_disabled=false");
  pon("on"); for (const c of LOS_DOS) assert.deepEqual(await pide(c, BETO), hoy[c], "without the variable");
  process.env.CHAT_CHECK_D1 = "1";
  for (const apagar of [() => pon("off"), () => sql().exec(read("docs/infra/rollback/d1_0059_message_files.sql")), () => { sql().exec(d0059); pon("on"); process.env.CHAT_D1_READ = "0"; }]) { apagar(); for (const c of LOS_DOS) assert.deepEqual(await pide(c, BETO), hoy[c], String(apagar)); }
});

test("another account, nobody, a closed or deleted account: no, also when they know the address", async () => {
  await encender();
  for (const c of LOS_DOS) {
    for (const extra of [{}, { open: true }]) { const r = await pide(c, CARLA, undefined, extra); assert.equal(r.s, 404); assert.ok(CHAT(r), "a no is of Supabase"); }
    assert.equal((await pide(c, null)).s, 401);
    await admin(`update profiles set is_disabled=true where id='${BETO}'`); assert.equal((await pide(c, BETO)).s, 401); await admin("update profiles set is_disabled=false");
  }
  // Theirs, but of another conversation; and what is not an address or an id.
  for (const que of [PATH.replace(C1, C2), PATH.replace(ANA, CARLA), `${PATH}x`, "", "../x", `${C1}/${ANA}/..`]) assert.equal((await pide("bajar", BETO, que)).s, 404, que); for (const que of [uid(999), C1, "x' or 1=1", "-".repeat(36)]) assert.equal((await pide("oir", BETO, que)).s, 404, que);
  // The account that went: its conversations go with it, though the copy does not know yet.
  await admin(`delete from direct_conversations where id='${C1}';delete from professionals where profile_id='${BETO}';delete from profiles where id='${BETO}'`);
  for (const c of LOS_DOS) assert.equal((await pide(c, BETO)).s, 404, "the account is not known to be open");
});

test("hidden, deleted, removed or blocked: what Supabase says, and one side does not change the other", async () => {
  await encender(); const caso = async (haz, yo, otro = 200) => { await many(haz); await alDia(); for (const c of LOS_DOS) { const a = await pide(c, BETO); assert.equal(a.s, yo[c] ?? yo, `${haz} ${c}`); assert.ok(CHAT(a), haz); assert.equal((await pide(c, ANA)).s, otro, `${haz} ${c}, the other`); } };
  await caso(`update direct_messages set hidden_for=array['${BETO}']::uuid[]`, 404); await many("update direct_messages set hidden_for='{}'");
  await caso("update direct_messages set deleted_at=now()", 404, 404); await many("update direct_messages set deleted_at=null");
  await caso("update direct_conversations set professional_deleted_at=now()", { oir: 200, bajar: 404 }); await many("update direct_conversations set professional_deleted_at=null");
  await caso(`update direct_conversations set status='blocked',blocked_by='${ANA}'`, 200);
});

test("a file that the team holds back is not given, and that is asked every time; one just uploaded is only of whoever uploaded it", async () => {
  await encender(); globalThis.__quarantined = [PATH]; for (const quien of [ANA, BETO]) assert.equal((await pide("bajar", quien)).s, 404); globalThis.__quarantined = [];
  assert.equal((await pide("bajar", BETO)).s, 200); const suelto = PATH.replace("foto", "sin-enviar"); assert.deepEqual([(await pide("bajar", ANA, suelto)).s, (await pide("bajar", BETO, suelto)).s], [200, 404]);
  // One of the other person that names somebody else's file does not open it.
  await many(`insert into direct_messages(conversation_id,sender_id,body,attachment_urls) values('${C1}','${BETO}','x','[{"path":"${suelto}"}]')`); await alDia(); assert.equal((await pide("bajar", BETO, suelto)).s, 404);
});

test("an audio of another place or conversation is not taken from the copy", async () => {
  await encender(); for (const llave of [LLAVE.replace(C1, C2), LLAVE.replace(HOST, "otro.supabase.co"), "lugares/foto.webm", null]) { sql().prepare("update direct_messages set voice_key=? where id=?").run(llave, VOZ); const r = await pide("oir", BETO); assert.ok(CHAT(r)); assert.deepEqual([r.s, r.dado], [200, [LLAVE]]); }
  sql().prepare("update direct_messages set voice_key=?,message_type='texto' where id=?").run(LLAVE, VOZ); assert.ok(CHAT(await pide("oir", BETO)));
});

test("comparing: Supabase answers, and only a yes of D1 that Supabase does not say is a difference, without a path or a person", async () => {
  await encender("compare"); const cuenta = (q) => sql().prepare("select n from message_shadow where what=?").get(q)?.n ?? 0, van = () => ["archivo_igual", "dif_archivo"].map(cuenta);
  for (const c of LOS_DOS) { const r = await pide(c, BETO); assert.deepEqual([r.s, CHAT(r)], [200, true]); await settle(); } assert.deepEqual(van(), [2, 0]);
  globalThis.__quarantined = [PATH]; assert.equal((await pide("bajar", BETO)).s, 404); await settle(); assert.deepEqual(van(), [3, 0], "held back: another question"); globalThis.__quarantined = [];
  await pide("bajar", CARLA); await settle(); assert.deepEqual(van(), [3, 0], "a no of D1 is not counted");
  // The copy was late: at the second look it says no too.
  await many("update direct_messages set hidden_for=array[$1]::uuid[]", [BETO]); for (const c of LOS_DOS) assert.equal((await pide(c, BETO)).s, 404); await alDia(); await settle(); assert.deepEqual(van(), [5, 0]);
  sql().exec("update direct_messages set hidden_for='[]'"); for (const c of LOS_DOS) assert.equal((await pide(c, BETO)).s, 404); await settle(); assert.deepEqual(van(), [5, 2]);
  assert.deepEqual(sql().prepare("select conversation_id c,message_id m,what w from message_shadow_differences order by m").all().map((x) => ({ ...x })), [{ c: C1, m: null, w: "archivo" }, { c: C1, m: VOZ, w: "archivo" }]);
});

if (process.env.MEDIR) test("count", async (t) => { await encender("off"); for (const modo of ["off", "on"]) for (const c of LOS_DOS) for (const open of [false, true]) { pon(modo); t.diagnostic(`${c} ${modo}${open ? ", sessions in D1" : ""}: ${(await pide(c, BETO, undefined, { open })).base.length}`); } });

// Last: after a failure nobody asks D1 for a while.
test("any doubt is for Supabase, and with neither of the two nothing is given", async () => {
  await encender(); const d1 = globalThis.__d1, casos = { old: () => copia("fresh_at", Date.now() - 4 * 60_000), held: () => copia("hold", Date.now()), incomplete: () => copia("complete", 0), slow: () => { globalThis.__d1 = { ...d1, batch: async (l) => { await new Promise((ya) => setTimeout(ya, 850)); return d1.batch(l); } }; } };
  for (const [que, rompe] of Object.entries(casos)) for (const c of LOS_DOS) { copia("fresh_at", Date.now()); copia("hold", 0); copia("complete", 1); rompe(); const r = await pide(c, BETO); globalThis.__d1 = d1; assert.deepEqual([r.s, CHAT(r)], [200, true], `${que} ${c}`); }
  copia("fresh_at", Date.now()); copia("hold", 0); copia("complete", 1);
  // Supabase down: the account cannot be asked, so the copy alone does not open anything. With the session in D1 it is known, and it goes on.
  const { from } = globalThis.__db; const caida = () => { const q = { data: null, error: { message: "down" } }; for (const m of ["select", "eq", "contains", "limit", "maybeSingle"]) q[m] = () => q; return q; }; globalThis.__db.from = caida;
  assert.deepEqual([(await pide("oir", BETO)).s, (await pide("bajar", BETO)).s], [404, 503]); for (const c of LOS_DOS) assert.equal((await pide(c, BETO, undefined, { open: true })).s, 200);
  globalThis.__d1 = { ...d1, batch: async () => { throw new Error("down"); } }; for (const c of LOS_DOS) assert.ok((await pide(c, BETO, undefined, { open: true })).s >= 400); globalThis.__db.from = from;
  for (const c of LOS_DOS) assert.equal((await pide(c, BETO)).s, 200, "D1 down");
});
