// Run: node --test tests/direct-chat/subir-d1.test.mjs      (MEDIR=1 prints what each one asks)
// Who may upload a file or a voice note to a conversation, from the copy in D1 (docs/infra/mensajes-do.md, section 20): the two real routes, the real block and the real rules
// of lib/files/access.ts, on an in-memory Postgres and the real tables of D1. Never a hosted database.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, C2, CARLA, HOST, STUBS, app, asked, bundle, call, many, on as copyOn, pg, read, rpc, settle, uid } from "./_chat.mjs";

delete STUBS["@/lib/files/access"];
STUBS["@/lib/moderation/files"] = "export const quarantinedPaths=async()=>new Set(),scanUpload=async()=>{};";
STUBS["@/lib/files"] = "export const fileBucket=()=>({upload:async(p)=>globalThis.__guardar(p),remove:async(ps)=>globalThis.__quitar(ps[0]),createSignedUrl:async(p)=>({data:{signedUrl:`signed:${p}`}})}),serveFile=async()=>new Response('bytes');";
STUBS["@/lib/supabase/get-user"] = "export const knownPerson=async()=>globalThis.__who;export const safeGetUser=knownPerson;";
const rutas = await bundle("export {POST as foto} from './src/app/api/direct-chat/attachments/route';export {POST as voz} from './src/app/api/direct-chat/voz/route';export {GET as bajar} from './src/app/api/archivos/chat/route';");
const d1sql = (f) => read(`cloudflare/d1/datos/migrations/${f}.sql`), DATOS = ["0029_message_objects", "0040_message_outbox"].map(d1sql), d0060 = d1sql("0060_message_uploads");
const sql = () => globalThis.__d1.sql, pon = (v) => sql().prepare("update message_object_state set v=? where k='upload'").run(v), copia = (k, v) => sql().prepare("update copy_state set v=? where area='chat' and k=?").run(String(v), k);
const admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
let guardados, alGuardar, fallaQuitar;
beforeEach(async () => {
  delete process.env.CHAT_CHECK_D1; guardados = new Set(); alGuardar = async () => {}; fallaQuitar = 0;
  const guardar = async (k) => { await alGuardar(k); guardados.add(k); return { error: null }; }, quitar = async (k) => { if (fallaQuitar-- > 0) throw new Error("storage down"); guardados.delete(k); return { error: null }; };
  Object.assign(globalThis, { __guardar: guardar, __quitar: quitar, __r2: { put: guardar, delete: quitar } });
  for (const t of DATOS) sql().exec(t); sql().exec(d0060);
});
const alDia = async () => { assert.equal((await app.syncArea(globalThis.__d1, rpc, "chat", HOST)).reason, undefined); copia("fresh_at", Date.now()); };
const encender = async (modo = "on") => { await copyOn(); process.env.CHAT_CHECK_D1 = "1"; pon(modo); };
const BYTES = { foto: ["%PDF-1.4\n%%EOF", "application/pdf", "a.pdf"], voz: [new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]), "audio/webm", "a.webm"] };
/** `open`: the session was read in D1, which says that the account is open. */
const sube = async (cual, quien, en = C1, extra = {}) => {
  globalThis.__who = quien && { id: quien, ...extra }; asked.length = 0; const antes = new Set(guardados), [bytes, type, name] = BYTES[cual], form = new FormData();
  form.set("file", new File([bytes], name, { type })); form.set("conversationId", en); form.set("durationMs", "2000");
  const r = await rutas[cual](new Request("https://site.test/x", { method: "POST", body: form })), dicho = await r.json(), base = [...asked];
  const nuevos = [...guardados].filter((k) => !antes.has(k)); if (r.status !== 200) assert.ok(dicho.error);
  return { s: r.status, base, nuevos, dicho };
};
const LOS_DOS = ["foto", "voz"], CHAT = (r) => r.base.filter((t) => t === "direct_conversations").length, limpio = (r, s, que) => assert.deepEqual([r.s, r.nuevos], [s, []], que);

test("on, the two people upload without asking Supabase whose it is, each one in their own place", async () => {
  await encender();
  for (const cual of LOS_DOS) for (const quien of [ANA, BETO]) {
    const r = await sube(cual, quien); assert.deepEqual([r.s, r.base, r.nuevos.length], [200, ["profiles"], 1]);
    assert.ok(r.nuevos[0].startsWith(cual === "foto" ? `${C1}/${quien}/` : `${HOST}/mensajes-voz/${C1}/`)); assert.equal(cual === "foto" ? r.dicho.attachment.path : r.dicho.voice.key, r.nuevos[0]);
    assert.deepEqual((await sube(cual, quien, C1, { open: true })).base, [], "with the session in D1, nothing");
  }
});

test("off, in every way of being off: the same questions and answers as today", async () => {
  await copyOn(); const forma = (r) => [r.s, r.base, r.nuevos.length], HOY = [200, ["profiles", "direct_conversations"], 1]; for (const c of LOS_DOS) assert.deepEqual(forma(await sube(c, BETO)), HOY);
  pon("on"); for (const c of LOS_DOS) assert.deepEqual(forma(await sube(c, BETO)), HOY, "without the variable");
  process.env.CHAT_CHECK_D1 = "1";
  for (const apagar of [() => pon("off"), () => sql().exec(read("docs/infra/rollback/d1_0060_message_uploads.sql")), () => { sql().exec(d0060); pon("on"); process.env.CHAT_D1_READ = "0"; }]) { apagar(); for (const c of LOS_DOS) assert.deepEqual(forma(await sube(c, BETO)), HOY, String(apagar)); }
});

test("another account, nobody, a closed or deleted account: no, and nothing is stored", async () => {
  await encender();
  for (const c of LOS_DOS) {
    for (const extra of [{}, { open: true }]) { const r = await sube(c, CARLA, C1, extra); limpio(r, 404); assert.equal(CHAT(r), 1, "a no is of Supabase"); }
    limpio(await sube(c, BETO, C2), 404); limpio(await sube(c, null), 401); limpio(await sube(c, BETO, uid(999)), 404); assert.ok((await sube(c, BETO, "x' or 1=1")).s >= 400); assert.equal(guardados.size, 0);
    await admin(`update profiles set is_disabled=true where id='${BETO}'`); limpio(await sube(c, BETO), 401); await admin("update profiles set is_disabled=false");
  }
  // The account that went: its conversations go with it, though the copy does not know yet.
  await admin(`delete from direct_conversations where id='${C1}';delete from professionals where profile_id='${BETO}';delete from profiles where id='${BETO}'`);
  for (const c of LOS_DOS) limpio(await sube(c, BETO), 404, "the account is not known to be open");
});

test("blocked: no for the two; removed by one of them: what Supabase says today", async () => {
  await encender(); await many(`update direct_conversations set status='blocked',blocked_by='${ANA}' where id='${C1}'`); await alDia();
  for (const c of LOS_DOS) for (const quien of [ANA, BETO]) { const r = await sube(c, quien); limpio(r, 403); assert.equal(CHAT(r), 1); }
  await many(`update direct_conversations set status='open',blocked_by=null,professional_deleted_at=now() where id='${C1}'`); await alDia();
  for (const c of LOS_DOS) { assert.deepEqual([(await sube(c, BETO)).s, CHAT(await sube(c, BETO)), CHAT(await sube(c, ANA))], [200, 1, 0]); }
});

test("blocked from the site while it is being stored: it is taken away and the answer is the no of Supabase, also if removing fails once", async () => {
  for (const [cual, falla] of [["foto", 0], ["voz", 0], ["foto", 1], ["voz", 1]]) {
    await many(`update direct_conversations set status='open',blocked_by=null`); await many("delete from user_blocks"); await (process.env.CHAT_CHECK_D1 ? alDia() : encender()); guardados.clear(); fallaQuitar = falla;
    alGuardar = async () => { const yo = globalThis.__who; assert.equal((await call(ANA, "block", "POST", { body: { profileId: BETO } })).status, 200); globalThis.__who = yo; asked.length = 0; };
    const r = await sube(cual, BETO); limpio(r, 403, `${cual} ${falla}`); assert.equal(CHAT(r), 1); alGuardar = async () => {}; fallaQuitar = 0; await settle();
  }
});

test("while something of the chat is being written, or the conversation goes, Supabase decides about what was stored", async () => {
  await encender();
  for (const c of LOS_DOS) {
    alGuardar = async () => { copia("hold", Date.now()); }; const r = await sube(c, BETO); assert.deepEqual([r.s, r.nuevos.length, CHAT(r)], [200, 1, 1], "it is still open: it stays, and is stored once"); copia("hold", 0);
    // Supabase cannot say it: it does not stay.
    const { from } = globalThis.__db, caida = () => { const q = { data: null, error: { message: "down" } }; for (const m of ["select", "eq", "maybeSingle"]) q[m] = () => q; return q; };
    alGuardar = async () => { copia("hold", Date.now()); globalThis.__db.from = caida; }; const sin = await sube(c, BETO); globalThis.__db.from = from; copia("hold", 0); assert.ok(sin.s >= 400); assert.deepEqual(sin.nuevos, []);
  }
  alGuardar = async () => { copia("hold", Date.now()); await admin(`delete from direct_conversations where id='${C1}'`); }; limpio(await sube("voz", BETO), 404); alGuardar = async () => {};
});

test("a yes that was late, of something changed outside of the site: nobody else opens what was left, and after 3 minutes there is no yes", async () => {
  await encender(); await many(`update direct_conversations set status='blocked',blocked_by='${ANA}' where id='${C1}'`);
  const r = await sube("foto", BETO); assert.equal(r.s, 200); const baja = async (quien) => { globalThis.__who = { id: quien }; return (await rutas.bajar(new Request(`https://site.test/x?ruta=${encodeURIComponent(r.nuevos[0])}`))).status; };
  assert.deepEqual([await baja(ANA), await baja(CARLA)], [404, 404]);
  const envio = await call(BETO, "chat", "POST", { body: { conversationId: C1, message: "", attachmentUrls: [r.dicho.attachment] } }); assert.equal(envio.status, 403, "and it is not sent");
  copia("fresh_at", Date.now() - 4 * 60_000); for (const c of LOS_DOS) limpio(await sube(c, BETO), 403);
});

test("something of the conversation waits in its object (a block may be): Supabase answers, as today", async () => {
  await encender(); sql().prepare("insert into message_outbox(conversation_id,v,at,next) values(?,?,0,0)").run(C1, "x"); for (const c of LOS_DOS) assert.equal(CHAT(await sube(c, BETO)), 1);
  sql().exec("update message_outbox set waits=0"); for (const c of LOS_DOS) assert.equal(CHAT(await sube(c, BETO)), 0);
});

test("comparing: Supabase answers, and only a yes of D1 that Supabase does not say is a difference, without a person", async () => {
  await encender("compare"); const cuenta = (q) => sql().prepare("select n from message_shadow where what=?").get(q)?.n ?? 0, van = () => ["subida_igual", "dif_subida"].map(cuenta);
  for (const c of LOS_DOS) { const r = await sube(c, BETO); assert.equal(r.s, 200); assert.ok(CHAT(r) >= 1); await settle(); } assert.deepEqual(van(), [2, 0]);
  limpio(await sube("voz", CARLA), 404); await settle(); assert.deepEqual(van(), [2, 0], "a no of D1 is not counted");
  await many(`update direct_conversations set status='blocked',blocked_by='${ANA}' where id='${C1}'`); for (const c of LOS_DOS) limpio(await sube(c, BETO), 403); await alDia(); await settle(); assert.deepEqual(van(), [4, 0], "the copy was late: at the second look it says no too");
  sql().exec("update direct_conversations set status='open'"); limpio(await sube("foto", BETO), 403); await settle(); assert.deepEqual(van(), [4, 1]);
  assert.deepEqual(sql().prepare("select conversation_id c,message_id m,what w from message_shadow_differences").all().map((x) => ({ ...x })), [{ c: C1, m: null, w: "subida" }]);
});

if (process.env.MEDIR) test("count", async (t) => { await encender("off"); for (const modo of ["off", "on"]) for (const c of LOS_DOS) for (const open of [false, true]) { pon(modo); t.diagnostic(`${c} ${modo}${open ? ", sessions in D1" : ""}: ${(await sube(c, BETO, C1, { open })).base.length}`); } });

// Last: after a failure nobody asks D1 for a while.
test("any doubt is for Supabase; with R2 or the storage down nothing is said to be saved; with D1 down it goes on", async () => {
  await encender(); const d1 = globalThis.__d1, casos = { held: () => copia("hold", Date.now()), incomplete: () => copia("complete", 0), slow: () => { globalThis.__d1 = { ...d1, batch: async (l) => { await new Promise((ya) => setTimeout(ya, 850)); return d1.batch(l); } }; } };
  for (const [que, rompe] of Object.entries(casos)) for (const c of LOS_DOS) { copia("hold", 0); copia("complete", 1); rompe(); const r = await sube(c, BETO); globalThis.__d1 = d1; assert.deepEqual([r.s, CHAT(r)], [200, 1], `${que} ${c}`); }
  copia("hold", 0); copia("complete", 1);
  const put = globalThis.__r2.put; globalThis.__r2.put = async () => { throw new Error("down"); }; assert.equal((await sube("voz", BETO)).s, 503); globalThis.__r2.put = put;
  const guardar = globalThis.__guardar; globalThis.__guardar = async () => ({ error: { message: "down" } }); assert.ok((await sube("foto", BETO)).s >= 500); globalThis.__guardar = guardar;
  // It fails between the two looks: Supabase says that it may stay.
  alGuardar = async () => { globalThis.__d1 = { ...d1, batch: async () => { throw new Error("down"); } }; }; const r = await sube("foto", BETO); assert.deepEqual([r.s, CHAT(r), r.nuevos.length], [200, 1, 1]);
  for (const c of LOS_DOS) { const x = await sube(c, BETO); assert.deepEqual([x.s, CHAT(x)], [200, 1], "D1 down"); } limpio(await sube("foto", CARLA), 404);
});
