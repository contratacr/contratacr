// Run: node --test tests/direct-chat/archivos-retenidos-d1.test.mjs      (COUNT=1 prints what an hour asks)
// The files that the team holds back, from their copy in D1 (docs/infra/archivos-retenidos-d1.md): the table and the function of 261 as shipped, 848 and 915 on
// an in-memory Postgres, the routes that show a file and the one that holds it back, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, CARLA, HOST, PATH, STUBS, asked, bundle, many, migration, part, pg, read, rpc, settle, sorted, uid } from "./_chat.mjs";

const ADMIN = uid(9), ANTES = uid(8), REPORT = uid(700), CASO = uid(800), V = ["HELD_FILES_D1_SYNC", "HELD_FILES_D1_READ"], CHAT = "direct-message-attachments", SOPORTE = "support-attachments", REASON = "Motivo privado";
const DOC = `${CASO}/${ANA}/recibo.pdf`, OTRA = `${C1}/${BETO}/piñata año.png`, sha = (bucket, path) => createHash("sha256").update(`${bucket}/${path}`).digest("hex");
delete STUBS["@/lib/moderation/files"]; delete STUBS["@/lib/files/access"];
Object.assign(STUBS, {
  "@/lib/files": "export const fileBucket=()=>({remove:async()=>({}),createSignedUrl:async(p)=>({data:{signedUrl:`signed:${p}`}}),createSignedUrls:async(l)=>({data:l.map((path)=>({path,signedUrl:`signed:${path}`}))})});export const serveFile=async(d,b,{path})=>new Response(`file ${path}`);",
  "@/lib/moderation/admin": "const es=(k)=>globalThis.__staff?.[k]&&globalThis.__who?{id:globalThis.__who.id}:null;export const privateHeaders={},moderationAccess=async()=>es('moderation')?{db:globalThis.__db}:null,getSupportAdmin=async()=>es('support'),getIdentityAdmin=async()=>es('identity');",
});
let mod;
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';export {quarantinedPaths} from './src/lib/moderation/files';export * from './src/lib/moderation/archivos-copia';export {EDAD_MS,MARCA_MS} from './src/lib/moderation/sanciones-copia';
 export * as chat from './src/app/api/direct-chat/route';export * as foto from './src/app/api/archivos/chat/route';export * as soporte from './src/app/api/archivos/soporte/route';export * as decide from './src/app/api/admin/moderacion/archivos/route';export {firmarAdjuntos} from './src/lib/support/firmar-adjuntos';`;
const admin = async (t) => { await pg.exec("reset role"); try { return await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
const m261 = migration("261_moderacion_y_salud_operativa"), tabla = (n) => part(m261, new RegExp(`create table public\\.${n} \\([\\s\\S]*?\\n\\);`)), fn = (n) => part(m261, new RegExp(`create function public\\.${n}\\([\\s\\S]*?\\$\\$;`));
const m848 = part(migration("848_bar_copies"), /create or replace function public\.area_sync_pending[\s\S]*?\nend \$\$;/), m915 = migration("915_held_file_copies"), undo915 = read("docs/infra/rollback/915_held_file_copies.sql"), d0054 = read("cloudflare/d1/datos/migrations/0054_held_files.sql");
const d1 = () => globalThis.__d1.sql, pon = (k, v) => d1().prepare("update copy_state set v=? where area='retenidos' and k=?").run(String(v), k), marcas = () => d1().prepare("select id from held_file_stops order by id").all().map((r) => r.id);
beforeEach(async () => {
  for (const k of [...V, "FILES_R2_READ", "CHAT_LEAN_REREAD"]) delete process.env[k];
  await admin(`create or replace function auth.uid() returns uuid language sql as $$select '${ADMIN}'::uuid$$;create function admin_chat_authorized() returns boolean language sql as 'select true';alter table reports add primary key(id);
   insert into auth.users values('${ADMIN}'),('${ANTES}');insert into profiles(id,full_name,role) values('${ADMIN}','Equipo','admin'),('${ANTES}','Antes','client');
   ${tabla("moderation_actions")}${tabla("admin_staff_permissions")}${tabla("moderation_files")}${fn("admin_can_moderate")}${fn("moderate_reported_file")}insert into admin_staff_permissions(user_id,moderation) values('${ADMIN}',true);
   create table support_tickets(id uuid primary key,user_id uuid,topic text);create table support_ticket_messages(ticket_id uuid,sender_role text,attachments jsonb);insert into support_tickets values('${CASO}','${ANA}','other');insert into support_ticket_messages values('${CASO}','user','[{"path":"${DOC}"}]');
   insert into reports(id,conversation_id,status) values('${REPORT}','${C1}','open');select send_direct_message_atomic('${C1}','${BETO}','','[{"path":"${OTRA}","name":"b.png","type":"image/png","size":10}]');
   ${m848}grant all on all tables in schema public to service_role;grant usage on schema auth to service_role;`);
  // New each time: after a failure of D1 nobody asks it for a while.
  mod = await bundle(SOURCE); await admin(m915); d1().exec(d0054); globalThis.__staff = {}; asked.length = 0;
});
const copiar = (at = Date.now()) => mod.syncArea(globalThis.__d1, rpc, "retenidos", HOST, () => at);
const encender = async () => { V.forEach((k) => { process.env[k] = "1"; }); for (let i = 0; i < 5 && !(await copiar(Date.now() + i * 60_000)).complete; i++); pon("fresh_at", Date.now()); pon("scope", "all"); asked.length = 0; };
const pide = async (quien, ruta, metodo, x, staff = {}) => { globalThis.__who = quien && { id: quien }; globalThis.__staff = staff; asked.length = 0; const r = await mod[ruta][metodo](x); await settle(); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* a file */ } return { s: r.status, t, j, base: [...asked].filter((a) => !a.startsWith("session:")) }; };
const abre = (quien, path = PATH, staff) => pide(quien, path === DOC ? "soporte" : "foto", "GET", new Request(`https://site.test/x?ruta=${encodeURIComponent(path)}`), staff);
const hilo = (quien) => pide(quien, "chat", "GET", new Request(`https://site.test/x?id=${C1}&fila=0`));
const decide = (action, path = PATH, quien = ADMIN, staff = { moderation: true }) => pide(quien, "decide", "POST", new Request("https://site.test/x", { method: "POST", headers: { origin: "https://site.test" }, body: JSON.stringify({ report: REPORT, path, action, reason: REASON }) }), staff);
const urlDe = (r, path = PATH) => r.j.messages.flatMap((m) => m.attachment_urls).find((a) => a.path === path).url, preguntada = (r) => r.base.includes("moderation_files");
const igual = async (m) => assert.deepEqual(sorted(d1().prepare("select * from held_files").all().map((r) => mod.decodeRow("held_files", r))), sorted((await many("select to_jsonb(t) j from held_files t")).map((r) => r.j)), m);

test("off, in every way of being off: the same answers and the same questions, and D1 is not asked", async () => {
  const todo = async () => [await abre(ANA), await abre(BETO), await abre(CARLA), await abre(ANA, DOC), await hilo(ANA)].map(({ s, t, base }) => [s, t, base.sort()]);
  await hilo(ANA); const antes = await todo(); assert.ok(antes[0][2].includes("moderation_files")); let d1s = 0; const prepare = globalThis.__d1.prepare; globalThis.__d1.prepare = (q) => { if (/held_file/.test(q)) d1s++; return prepare(q); };
  assert.deepEqual(await todo(), antes); process.env[V[0]] = "1"; assert.deepEqual(await todo(), antes); process.env[V[0]] = "0"; process.env[V[1]] = "1"; assert.deepEqual(await todo(), antes); assert.equal(d1s, 0);
  await encender(); pon("scope", "off"); assert.deepEqual(await todo(), antes, "scope off"); process.env[V[1]] = "0"; d1s = 0; assert.deepEqual(await todo(), antes); assert.equal(d1s, 0);
});

test("on: the same answers without asking the database, by every way of showing a file", async () => {
  await hilo(ANA); const vias = [() => abre(ANA), () => abre(BETO), () => abre(ANA, OTRA), () => abre(ANA, DOC), () => hilo(ANA)], off = []; for (const v of vias) off.push(await v());
  await encender(); for (const [i, v] of vias.entries()) { const r = await v(); assert.deepEqual([r.s, r.t], [off[i].s, off[i].t]); assert.equal(preguntada(off[i]), true); assert.equal(preguntada(r), false); assert.deepEqual(r.base.sort(), off[i].base.filter((t) => t !== "moderation_files").sort()); }
  asked.length = 0; const m = [{ attachments: [{ path: DOC }] }]; assert.equal((await mod.firmarAdjuntos(globalThis.__db, m))[0].attachments[0].url, `signed:${DOC}`); assert.deepEqual([...asked], []);
});

test("held back from the panel: from that moment nobody is given it, and it comes back at once", async () => {
  await hilo(ANA);
  for (const modo of ["off", "on"]) {
    if (modo === "on") await encender();
    for (const path of [PATH, OTRA]) {
      assert.ok(urlDe(await hilo(ANA), path)); let visto; const { rpc: real } = globalThis.__db; globalThis.__db.rpc = async (n, a) => { if (n === "moderate_reported_file") visto = marcas(); return real(n, a); };
      const r = await decide("quarantine", path); globalThis.__db.rpc = real; assert.equal(r.s, 200); assert.equal(r.j.ok, true); if (modo === "on") { assert.ok(visto.includes(sha(CHAT, path)), "the mark is before"); await igual("copied with the decision"); } else assert.deepEqual(marcas(), []);
      for (const q of [ANA, BETO]) { assert.equal((await abre(q, path)).s, 404, modo); assert.equal(urlDe(await hilo(q), path), null); }
      // Also when the mark is over, and when the copy never learnt of it but the mark is there.
      if (modo === "on") { d1().exec("delete from held_file_stops"); pon("fresh_at", Date.now()); const x = await abre(ANA, path); assert.deepEqual([x.s, preguntada(x)], [404, true], "the database confirms it"); d1().prepare("insert into held_file_stops values(?,9e15)").run(sha(CHAT, path)); d1().exec("delete from held_files"); assert.equal((await abre(ANA, path)).s, 404); }
      assert.equal((await decide("release", path)).s, 200); assert.equal((await abre(ANA, path)).s, 200); assert.ok(urlDe(await hilo(BETO), path));
    }
  }
  assert.ok(mod.MARCA_MS > mod.EDAD_MS * 2);
});

test("another account cannot: the client, another professional, whoever managed it before, an administrator and nobody", async () => {
  for (const modo of ["off", "on"]) {
    if (modo === "on") await encender();
    for (const [q, espera] of [[ANA, 200], [BETO, 200], [CARLA, 404], [ANTES, 404], [ADMIN, 404], [null, 401]]) { const r = await abre(q); assert.equal(r.s, espera, `${modo} ${q}`); assert.equal(r.t.includes("file "), espera === 200); }
    for (const [q, espera] of [[ANA, 200], [BETO, 404], [CARLA, 404], [ANTES, 404], [ADMIN, 404], [null, 401]]) assert.equal((await abre(q, DOC)).s, espera, `${modo} case ${q}`);
    assert.equal((await abre(ADMIN, DOC, { support: true })).s, 200); for (const q of [CARLA, ANTES, ADMIN]) assert.equal((await hilo(q)).s, 404); assert.equal((await hilo(null)).s, 401);
    // Nobody but the moderation team decides, and what is not theirs to decide leaves no mark.
    for (const q of [ANA, BETO, CARLA, ANTES, null]) assert.equal((await decide("quarantine", PATH, q, {})).s, 403); assert.equal((await decide("quarantine", PATH, ADMIN, { support: true })).s, 403); assert.deepEqual(marcas(), []); assert.equal((await abre(ANA)).s, 200);
    // Whoever deleted the conversation, or for whom the message was hidden, whatever the copy says.
    await many(`update direct_messages set hidden_for=array['${ANA}']::uuid[] where attachment_urls::text like '%foto.png%'`); assert.equal((await abre(ANA)).s, 404); assert.equal((await abre(BETO)).s, 200); await many("update direct_messages set hidden_for='{}'");
  }
});

test("any doubt is for the database: old, incomplete, of another project, being written, D1 down or without its table", async () => {
  await encender(); await admin(`insert into moderation_files(bucket,path,status,reason) values('${CHAT}','${PATH}','quarantined','${REASON}')`);
  // The copy does not know it yet: seen by the database at once in every one of these, and at most three minutes later if nothing said so.
  const bien = () => { pon("fresh_at", Date.now()); pon("complete", 1); pon("source", HOST); pon("hold", 0); pon("schema", 1); };
  const casos = { old: () => pon("fresh_at", Date.now() - mod.EDAD_MS - 1_000), incomplete: () => pon("complete", 0), "another project": () => pon("source", "x"), held: () => pon("hold", Date.now()), schema: () => pon("schema", 9), "no table": () => d1().exec("alter table held_files rename to y"), "no marks": () => d1().exec("alter table y rename to held_files;alter table held_file_stops rename to z") };
  for (const [que, rompe] of Object.entries(casos)) {
    bien(); if (que !== "no marks") { const antes = await abre(ANA); assert.deepEqual([antes.s, preguntada(antes)], [200, false], `${que}: only the copy was asked`); }
    else mod = await bundle(SOURCE); // After a failure of D1 nobody asks it for a while.
    rompe(); const r = await abre(ANA); assert.deepEqual([r.s, preguntada(r)], [404, true], que);
  }
  // And when the database does not answer either, nobody is given anything.
  pon("scope", "off"); const from = globalThis.__db.from; globalThis.__db.from = (t) => { const q = from(t); if (t === "moderation_files") q.then = (a, b) => Promise.resolve({ data: null, error: { message: "down" } }).then(a, b); return q; }; assert.equal((await abre(ANA)).s, 503); globalThis.__db.from = from;
});

test("D1 does not confirm the mark: nothing is held back and it is said; the copy that fails afterwards is not believed", async () => {
  await encender(); const batch = globalThis.__d1.batch; globalThis.__d1.batch = async () => { throw new Error("down"); }; const r = await decide("quarantine"); globalThis.__d1.batch = batch; assert.equal(r.s, 503); assert.match(r.j.error, /No se guardó/); assert.deepEqual((await many("select count(*)::int n from moderation_files"))[0].n, 0);
  const { rpc: real } = globalThis.__db; globalThis.__db.rpc = async (n, a) => (n.startsWith("area_") ? { data: null, error: { message: "down" } } : real(n, a)); assert.equal((await decide("quarantine")).s, 200); globalThis.__db.rpc = real; assert.equal(d1().prepare("select count(*) n from held_files").get().n, 0);
  assert.equal((await abre(ANA)).s, 404, "by its mark"); d1().exec("delete from held_file_stops"); pon("fresh_at", Date.now()); assert.equal((await abre(ANA)).s, 404, "the copy is held until it has it"); await copiar(); await igual("later"); assert.equal((await abre(ANA)).s, 404);
  // Refused by the database: nothing changed, and the file is still shown.
  assert.equal((await decide("quarantine", `${C1}/${ANA}/otra.png`)).s, 409); assert.equal((await abre(ANA, OTRA)).s, 200);
});

test("only the fingerprint is copied, and only of what is held back; changes made outside of the site arrive with the minute", async () => {
  await encender(); await admin(`insert into moderation_files(bucket,path,status,reason,report_id) values('${CHAT}','${PATH}','quarantined','${REASON}','${REPORT}'),('${SOPORTE}','${DOC}','quarantined','${REASON}',null),('${CHAT}','${OTRA}','released','${REASON}',null)`);
  await copiar(); await igual("insert"); assert.deepEqual(d1().prepare("select id from held_files order by id").all().map((r) => r.id), [sha(CHAT, PATH), sha(SOPORTE, DOC)].sort());
  const todo = JSON.stringify([...d1().prepare("select * from held_files").all(), ...d1().prepare("select * from held_file_stops").all()]); for (const no of [PATH, DOC, "foto", "recibo", ANA, C1, REASON, REPORT]) assert.ok(!todo.includes(no), no);
  assert.ok(!JSON.stringify(await many("select k from area_sync_log")).includes("foto")); pon("fresh_at", Date.now()); assert.equal((await abre(ANA, DOC)).s, 404); assert.equal((await abre(ANA, OTRA)).s, 200);
  await admin(`update moderation_files set path='${OTRA}x' where path='${PATH}'`); await copiar(); await igual("another path"); await admin(`update moderation_files set status='released' where path='${DOC}'`); await copiar(); await igual("released"); await admin("delete from moderation_files"); await copiar(); await igual("deleted"); assert.equal(d1().prepare("select count(*) n from held_files").get().n, 0);
  // One that was changed only here is found and put right.
  await admin(`insert into moderation_files(bucket,path,status,reason) values('${CHAT}','${PATH}','quarantined','x')`); await copiar(); d1().exec("update held_files set id='z',_h='z'"); const noche = Math.ceil(Date.now() / 86_400_000 + 1) * 86_400_000 + 9 * 3_600_000; /* 3 a. m. in Costa Rica, when it is compared. */ await copiar(noche); await igual("compared");
});

test("915: without its note nothing is held back, only the server reads it, undoing it leaves nothing, and without it nothing changes", async () => {
  await encender(); await admin("alter table area_sync_log add constraint no check(area<>'retenidos') not valid"); assert.equal((await decide("quarantine")).s, 409); assert.equal((await many("select count(*)::int n from moderation_files"))[0].n, 0); await admin("alter table area_sync_log drop constraint no");
  for (const rol of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${rol}`); await assert.rejects(pg.query("select * from held_files")); await assert.rejects(pg.query("select area_sync_note_held_file()")); } await pg.exec("reset role;set role service_role");
  await pg.exec("reset role"); await assert.rejects(pg.exec(m915)); await pg.exec("rollback"); await pg.exec(undo915); await pg.exec("set role service_role");
  assert.deepEqual((await many("select (select count(*) from pg_trigger where tgname='area_sync_held_file')::int t,(select count(*) from pg_class where relname='held_files')::int v,(select count(*) from area_sync_tables where area='retenidos')::int a,(select count(*) from area_sync_state where area='retenidos')::int s"))[0], { t: 0, v: 0, a: 0, s: 0 });
  assert.equal((await decide("quarantine")).s, 200); assert.equal((await abre(ANA)).s, 404); await admin(m915); await copiar(); assert.equal((await abre(ANA)).s, 404, "until it is compared, the database"); for (let i = 1; i < 4; i++) await copiar(Date.now() + i * 60_000); await igual("applied again");
});

test("an hour with a conversation with photos open, nothing new: what it asks about its files", async () => {
  process.env.CHAT_LEAN_REREAD = "1"; d1().exec(read("cloudflare/d1/datos/migrations/0035_chat_reread.sql")); d1().exec("update chat_reread_state set v='all'"); await hilo(ANA); const hora = async () => { let archivos = 0, todo = 0; for (let i = 0; i < 30; i++) { const r = await hilo(ANA); assert.ok(urlDe(r)); archivos += r.base.filter((t) => t === "moderation_files").length; todo += r.base.length; } return { archivos, todo }; };
  const fotos = async () => (await abre(ANA)).base.length, antes = { ...(await hora()), foto: await fotos() }; await encender(); const despues = { ...(await hora()), foto: await fotos() };
  if (process.env.COUNT) process.stdout.write(`${JSON.stringify({ antes, despues })}\n`); assert.ok(antes.archivos >= 30); assert.equal(despues.archivos, 0); assert.deepEqual([antes.foto, despues.foto], [4, 3], "with the question about the account, which the copy of the sessions answers when it is on");
});

test("one file looks at the copy, and the deployment carries the variables", () => {
  const files = execFileSync("grep", ["-rlE", "held_files|held_file_stops", "src"], { encoding: "utf8" }).trim().split("\n").sort(); assert.deepEqual(files, ["src/lib/data-d1/areas.ts", "src/lib/data-d1/tables.ts", "src/lib/moderation/archivos-copia.ts", "src/lib/moderation/sanciones-copia.ts"]);
  for (const v of V) assert.match(read(".github/workflows/cloudflare-compatibility.yml"), new RegExp(`${v}: \\$\\{\\{ vars\\.${v} \\}\\}`)); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"HELD_FILES"/); assert.match(read("scripts/data-d1/compare.mjs"), /"915_held_file_copies"[\s\S]*"0054_held_files"/);
  assert.deepEqual(execFileSync("grep", ["-rl", "moderate_reported_file", "src"], { encoding: "utf8" }).trim().split("\n"), ["src/app/api/admin/moderacion/archivos/route.ts"], "nobody else holds a file back");
});
