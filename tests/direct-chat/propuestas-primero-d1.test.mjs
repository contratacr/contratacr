// Run: node --test tests/direct-chat/propuestas-primero-d1.test.mjs
// D1 saves a proposal first and Supabase right after (docs/infra/solicitudes-d1.md, section 12): the real routes over the tables as their migrations make
// them, 808, 809, 826, 837 and 855 on an in-memory Postgres, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, queue, read, sessionOf, sorted, uid } from "./_d1-primero.mjs";

const { NextRequest } = createRequire(import.meta.url)("next/server");
const [ANA, LUIS, BETO, CARLA, SUSP] = [1, 2, 3, 4, 5].map(uid), [P_BETO, P_CARLA, P_SUSP] = [13, 14, 15].map(uid), [OPEN, , CLOSED, DIRECT, OF_BETO] = [101, 102, 103, 104, 105].map(uid), FOR_CARLA = "00000000-0000-4000-8000-0000000abcde";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", PUSH_WORKER_SECRET: "s" });
// Several people at once: each request knows its own.
const whoAsks = new AsyncLocalStorage(); Object.defineProperty(globalThis, "__who", { get: () => whoAsks.getStore() ?? null, set() {} });
let logged = []; console.error = console.warn = (...a) => logged.push(a.join(" ")); console.log = () => {};
const SWITCHES = ["REQUESTS_D1_SYNC", "REQUESTS_D1_READ", "REQUESTS_D1_WRITE"], WRITE = SWITCHES[2], T = "proposals";
const bundle = bundler({
  "next/server": "export class NextResponse extends Response{static json(b,i){return Response.json(b,i)}};export class NextRequest extends Request{};export const after=(f)=>{globalThis.__after.push(f)};",
  "@/lib/audit/user-action": "export const auditUserAction=async(db,req,x)=>{globalThis.__audit.push([x.action,x.actorUserId,x.entityId,x.entityOwnerUserId]);};",
  "@/lib/notifications/avisar": "export const avisar=async(db,rows)=>{if(globalThis.__s.down||globalThis.__noNotices)return {nuevos:[],error:{message:'down'}};globalThis.__notices.push(...[rows].flat().map((r)=>[r.type,r.user_id,r.llave]));return {nuevos:[],error:null};};export const empujarGuardado=async()=>{};",
  "@/lib/push/cola": "", "@/lib/direct-chat/buzon": "", "@/lib/push/worker-auth": "export const isAuthorizedPushWorkerRequest=(r)=>r.headers.get('authorization')==='Bearer s';",
  "@/lib/notifications/aviso-por-correo": "export const avisarPorCorreo=async()=>{};export const avisarPorCorreoSinApp=async(x)=>{globalThis.__mails.push([x.campana,x.destinatarios[0],x.eventId]);};",
  "@/lib/notifications/volver-a-avisar": "export const puedeVolverAAvisar=async(...x)=>{globalThis.__limits.push(x);return !globalThis.__full;};",
  // As the tables of the chat: a conversation names a proposal that Supabase has (124), and one key leaves one card (840).
  "@/lib/projects/project-conversation": `export const ensureProjectConversation=async(db,x)=>{if(globalThis.__chat==='blocked')return {id:'c',blocked:true};if(globalThis.__chat==='down')return null;
   const {data}=await db.from('proposals').select('id').eq('id',x.proposalId).maybeSingle();if(!data)throw new Error('the proposal is not in Supabase');return {id:'c-'+x.clientId+x.professionalId,blocked:false};};
   export const postCardMessage=async(db,x)=>{if(x.key&&globalThis.__cards.some((c)=>c.key===x.key))return 'm';globalThis.__cards.push({key:x.key,from:x.senderId,to:x.conversationId,...x.card});return 'm';};`,
  "@/lib/push/firebase-admin": "export class FirebasePushReadinessError extends Error{};export const verifyFirebasePushCredentials=async()=>{};",
  "@/lib/push/worker": "export const drainPushOutbox=async()=>({}),normalizePushDrainLimit=()=>1;export class PushWorkerError extends Error{};",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';
 export * as proposals from './src/app/api/projects/proposals/route';export * as requests from './src/app/api/projects/route';export * as drainRoute from './src/app/api/internal/push/drain/route';
 export * from './src/lib/projects/propuestas-minuto';export {olvidarPropuestas} from './src/lib/account-deletion/olvidar';export {loadProposalsForOwner,loadOwnProposal} from './src/lib/projects/proposals-server';`;

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" }, { TABLES, AREAS } = await bundle("export * from './src/lib/data-d1/tables';");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create function uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';
   create table profiles(id uuid primary key,full_name text,email text,avatar_url text,role text default 'client',is_disabled boolean default false);
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,rating_avg numeric,review_count integer,portfolio_urls text[],whatsapp text,is_banned boolean default false);`);
  const take = (n, ...res) => res.map((re) => { const m = migration(n).match(re); assert.ok(m, `${n} ${re}`); return m.join("\n"); }).join("\n");
  const shape = async (area) => { for (const t of AREAS[area].tables) await pg.exec(`create table ${t}(${Object.entries(TABLES[t]).map(([c, k]) => `${c} ${kinds[k]}`)})`); };
  for (const a of ["catalogo", "eventos", "correo", "auditoria"]) await shape(a);
  await pg.exec([take("011", /CREATE TABLE IF NOT EXISTS public\.projects \([\s\S]*?\n\);/, /CREATE TABLE IF NOT EXISTS public\.proposals \([\s\S]*?\n\);/), take("024", /ALTER TABLE public\.projects[\s\S]*?;/g), take("070", /alter table public\.projects\s+add column[\s\S]*?;/), take("079", /ALTER TABLE public\.(?:projects|proposals)[\s\S]*?;/g), take("083", /ALTER TABLE public\.projects[\s\S]*?;/),
    take("100", /alter table public\.(?:projects|proposals)[\s\S]*?;/g), take("190", /alter table public\.proposals[\s\S]*?;/), take("207", /alter table public\.projects[\s\S]*?;/), take("221", /alter table public\.projects[\s\S]*?;/), take("650", /alter table public\.(?:projects|proposals)\n[\s\S]*?;/g, /do \$\$ begin\s+if not exists[^;]*proposals_start_when_check[\s\S]*?end \$\$;/)].join("\n"));
  await pg.exec(migration("808")); await shape("resenas"); await pg.exec(migration("809")); await pg.exec(migration("832").match(/create[\s\S]*?;/) ? "create table if not exists whatsapp_contact_followups(id uuid primary key,professional_id uuid,client_id uuid,anonymous_token_hash text,professional_name text,service_name text,contact_method text,status text,contacted_at timestamptz,follow_up_at timestamptz,responded_at timestamptz,created_at timestamptz,updated_at timestamptz);" : "");
  await pg.exec(migration("826")); await pg.exec(migration("837")); await pg.exec("grant all on all tables in schema public to service_role;");
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("855")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

const s = globalThis.__s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("solicitudes");
let app;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows, rpc = async (name, a) => { const r = await client(s, "admin", T).rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const sql = async (text) => { await s.pg.exec(`reset role;${text};set role service_role`); };
const request = (id, client_id, x = {}) => { const r = { id, client_id, title: `Solicitud ${id.slice(-3)}`, description: "Texto", category_id: "plomeria", contact_mode: "proposals", status: "open", ...x }; return `insert into projects(${Object.keys(r)}) values(${Object.values(r).map((v) => `'${v}'`)})`; };
const SEED = [...[[ANA, "Ana"], [LUIS, "Luis"], [BETO, "Beto"], [CARLA, "Carla"], [SUSP, "Sara"]].map(([id, n]) => `insert into profiles(id,full_name,email) values('${id}','${n}','${n}@privado.test')`),
  `insert into professionals(id,profile_id,business_name,is_banned) values('${P_BETO}','${BETO}','Taller Beto',false),('${P_CARLA}','${CARLA}',null,false),('${P_SUSP}','${SUSP}','Sara',true)`,
  request(OPEN, ANA), request(FOR_CARLA, ANA, { target_professional_id: P_CARLA }), request(CLOSED, ANA, { status: "cancelled" }), request(DIRECT, LUIS, { contact_mode: "whatsapp_direct" }), request(OF_BETO, BETO)].join(";");
const FILES = readdirSync("cloudflare/d1/datos/migrations").filter((f) => f.endsWith(".sql")).map((f) => f.slice(0, -4)).sort();
const start = async (dir = base.after, files = FILES) => {
  SWITCHES.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] }); logged = [];
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(`${SEED};set role service_role`);
  Object.assign(globalThis, { __d1: d1(files), __db: client(s, "admin", T), __who: null, __session: sessionOf(client(s, "session", T)), __ctx: undefined, __after: [], __audit: [], __notices: [], __mails: [], __cards: [], __chat: "", __limits: [], __full: false, __noNotices: false });
  app = await bundle(SOURCE);
};
beforeEach(() => start());
after(() => s.pg?.close());
const drain = (at = Date.now()) => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env, () => at);
const sync = (at = Date.now()) => app.syncArea(globalThis.__d1, rpc, "solicitudes", HOST, () => at);
async function on({ write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await sync(t); assert.equal(r.reason, undefined); if (r.complete) break; }
  set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), write ? "1" : "0"); s.asked.length = 0;
}
const call = (who, route, method, body, query = "") => whoAsks.run(who && { id: who }, async () => { const r = await app[route][method](new NextRequest(`https://site.test/api/x${query}`, { method, headers: { origin: "https://site.test", "content-type": "application/json" }, ...(body && { body: JSON.stringify(body) }) })); return { status: r.status, ...(await r.json()) }; });
let keys = 900; const key = () => uid(++keys);
const SAYS = { mode: "price", price: 5000, startWhen: "today", message: 'Puedo "hoy" ñ 🙂' };
const send = (who, projectId = OPEN, x = {}) => call(who, "proposals", "POST", { projectId, ...SAYS, sendKey: key(), ...x });
const choose = (who, proposalId) => call(who, "proposals", "PATCH", { action: "choose", proposalId });
const rows = (where = "true") => many(`select id,project_id,professional_id,price,price_max,needs_visit,start_when,message,status,professional_user_id_snapshot u,professional_name_snapshot n from proposals t where ${where} order by project_id,professional_id`);
const inD1 = () => globalThis.__d1.sql.prepare("select * from proposals order by project_id,professional_id").all().map((r) => app.decodeRow(T, r)), tells = () => globalThis.__d1.sql.prepare("select * from proposal_tells").all();
const COLS = () => Object.keys(app.TABLES.proposals);
const same = async (m) => { assert.deepEqual(sorted(inD1()), sorted((await many(`select ${`jsonb_build_object(${COLS().map((c) => `'${c}',t.${c}`)})`} j from proposals t`)).map((r) => r.j)), m); assert.deepEqual(pending(), [], m); assert.deepEqual(tells(), [], m); };
const told = () => [globalThis.__cards.length, globalThis.__notices.length];
const mails = async () => { for (const f of globalThis.__after.splice(0)) await f(); return globalThis.__mails; };
const status = async (id = OPEN) => (await many(`select status,accepted_professional_id pro,chosen_at=updated_at as at from projects where id='${id}'`))[0];
/** The job of the minute, through its own route. */
const minute = async (at = Date.now()) => app.runProposalTells(async (req) => app.drainRoute.POST(req), { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }, {}, at);
/** Time passes for what waits to be sent and to be told. */
const wait = () => { age(); globalThis.__d1.sql.exec("update proposal_tells set next=0"); };

test("the same answers, rows, cards, notices and audit off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    const ids = new Map(), name = (v) => JSON.parse(JSON.stringify(v ?? null, (_, x) => (typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x) ? (x.startsWith("00000000") ? x.toLowerCase() : ids.get(x) ?? ids.set(x, `id${ids.size}`).get(x)) : x))), out = [];
    keys = 900;
    for (const [who, project, x] of [[BETO], [BETO, OPEN, { price: 6000 }], [CARLA, OPEN, { mode: "visit" }], [CARLA, FOR_CARLA.toUpperCase(), { mode: "range", price: "4.000", priceMax: "9 000" }], [BETO, FOR_CARLA], [BETO, CLOSED], [BETO, DIRECT], [BETO, OF_BETO], [BETO, uid(99)], [BETO, "x"], [SUSP], [ANA], [null],
      [BETO, OPEN, { price: 0 }], [BETO, OPEN, { mode: "range", priceMax: 1 }], [BETO, OPEN, { startWhen: "ayer" }], [BETO, OPEN, { message: " " }], [BETO, CLOSED, { price: 0 }], [CARLA, OPEN, { sendKey: undefined }]]) out.push(name(await send(who, project, x)));
    out.push(name(await rows()), name(globalThis.__cards.map((c) => ({ ...c, key: c.key?.startsWith("00000000") ? c.key : null/* a page without its own */ }))), name(globalThis.__notices), name(globalThis.__audit), name(await mails()));
    all[mode] = out; if (mode !== "off") await same(mode);
  }
  assert.equal(all.off[0].status, 200); assert.deepEqual(all.off.slice(0, 19).map((r) => r.status), [200, 200, 200, 200, 404, 409, 404, 409, 404, 400, 403, 403, 401, 400, 400, 400, 400, 409, 200]);
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
});

test("sending asks Supabase twice instead of six times", async () => {
  const count = async (write) => { await start(); await on({ write }); const n = async (x) => { s.asked.length = 0; assert.equal((await send(BETO, OPEN, x)).status, 200); return s.asked.filter((a) => a.startsWith("admin:") || !a.includes(":")); }; return [await n({}), await n({ price: 6000 })]; };
  // The last question of each is the one of the invented chat above.
  assert.deepEqual(await count(false), [["admin:professionals", "admin:projects", "admin:proposals", "admin:insert:proposals", "area_sync_changes", "admin:projects", "admin:proposals"], ["admin:professionals", "admin:projects", "admin:proposals", "admin:update:proposals", "area_sync_changes", "admin:projects", "admin:proposals"]]);
  assert.deepEqual(await count(true), Array(2).fill(["admin:professionals", "area_apply", "admin:proposals"]));
});

test("off, D1 is not touched", async () => {
  await send(BETO); await choose(ANA, (await rows())[0].id); assert.equal(globalThis.__d1.queries, 0); assert.equal((await rows())[0].status, "accepted");
});

test("another account neither reads nor chooses nor changes a proposal, also while it waits in D1", async () => {
  await on(); const sent = await send(BETO); s.down = true; const waits = await send(CARLA); s.down = false; assert.equal(pending().length, 1);
  for (const id of [sent.proposalId, waits.proposalId]) for (const who of [LUIS, BETO, CARLA, SUSP, null]) for (const later of [false, true]) { if (later) age(); assert.ok((later ? [401, 403] : [401, 403, 503]).includes((await choose(who, id)).status)); }
  assert.deepEqual((await rows()).map((r) => r.status), ["pending", "pending"]); assert.equal((await many(`select status from projects where id='${OPEN}'`))[0].status, "open");
  for (const who of [LUIS, BETO, CARLA]) assert.deepEqual(await app.loadProposalsForOwner(OPEN, who), []); assert.equal((await app.loadProposalsForOwner(OPEN, ANA)).length, 2);
  assert.equal((await app.loadOwnProposal(OPEN, BETO)).proposal.id, sent.proposalId); assert.equal((await app.loadOwnProposal(OPEN, LUIS)).proposal, null);
  // The professional comes from the session, whatever the page says.
  await send(BETO, OPEN, { professionalId: P_CARLA, proId: P_CARLA, userId: CARLA, price: 1 }); assert.deepEqual((await rows()).map((r) => [r.professional_id, r.price]), [[P_BETO, 1], [P_CARLA, 5000]]);
  // Nor in D1 when Supabase is not there to say it: it does not get in.
  s.down = true; const before = inD1(); for (const [who, project] of [[BETO, FOR_CARLA], [BETO, OF_BETO], [BETO, CLOSED], [BETO, DIRECT], [SUSP, OPEN], [ANA, OPEN]]) assert.notEqual((await send(who, project)).status, 200); assert.deepEqual(inD1(), before);
  // One that was answered is not changed, though the request were open.
  s.down = false; await sql("update proposals set status='declined'"); await sync(); s.down = true; const answered = inD1(); assert.equal(answered[0].status, "declined"); assert.notEqual((await send(BETO, OPEN, { price: 2 })).status, 200); assert.deepEqual(inD1(), answered);
});

test("two at once leave one proposal and one card, and a retry is the same one", async () => {
  await on(); const k = key(), twice = await Promise.all([send(BETO, OPEN, { sendKey: k }), send(BETO, OPEN, { sendKey: k })]);
  assert.deepEqual(twice.map((r) => r.status), [200, 200]); assert.equal(twice[0].proposalId, twice[1].proposalId); wait(); await minute(); assert.deepEqual(told(), [1, 0]); await same();
  const again = await send(BETO, OPEN, { sendKey: k }); assert.deepEqual([again.status, again.updated, again.proposalId, again.conversationId === null], [200, false, twice[0].proposalId, false]); assert.deepEqual(told(), [1, 0]);
  // Two professionals at once, and two different ones of the same person.
  const [c, b1, b2] = await Promise.all([send(CARLA), send(BETO, OPEN, { price: 7000 }), send(BETO, OPEN, { price: 8000 })]); assert.deepEqual([c.status, b1.status, b2.status], [200, 200, 200]); wait(); await minute(); await drain();
  assert.equal((await rows()).length, 2); assert.ok([7000, 8000].includes((await rows())[0].price)); await same();
  assert.deepEqual((await mails()).map((m) => m[0]), Array(globalThis.__mails.length).fill("aviso-propuesta"));
});

test("Supabase does not answer: the proposal waits in D1, and the client is told once, when Supabase has it", async () => {
  await on(); s.down = true; const r = await send(BETO); assert.deepEqual([r.status, r.conversationId], [200, null]); assert.deepEqual(told(), [0, 0]); assert.equal((await many("select count(*)::int n from proposals"))[0].n, 0); assert.equal(pending().length, 1);
  assert.equal((await mails()).length, 0); assert.equal((await app.loadProposalsForOwner(OPEN, ANA)).length, 1);
  wait(); await minute(); assert.deepEqual(told(), [0, 0]); assert.equal(tells().length, 1);
  s.down = false; wait(); assert.equal(await minute(), "done"); assert.deepEqual(told(), [1, 0]); assert.equal((await rows())[0].n, "Taller Beto"); assert.equal((await rows())[0].u, BETO); await same(); assert.equal((await mails()).length, 1);
  assert.equal(await minute(Date.now() + 1e9), "empty"); assert.deepEqual(told(), [1, 0]);
  // Its answer is lost, but it was saved: once.
  s.slow = { after: () => { throw new Error("cut"); } }; await send(CARLA); assert.equal((await rows()).length, 2); assert.deepEqual(told(), [1, 0]); wait(); await minute(); assert.deepEqual(told(), [2, 0]); assert.equal((await rows()).length, 2); await same();
});

test("whoever sends waits for Supabase also in the Worker; and changed twice while it waited, only the last one is told", async () => {
  await on(); globalThis.__ctx = { waitUntil() {} }; const r = await send(BETO); assert.ok(r.conversationId); assert.equal((await rows()).length, 1); assert.deepEqual(told(), [1, 0]); await same();
  s.down = true; await send(CARLA); age(); await send(CARLA, OPEN, { price: 6000 }); assert.equal(tells().length, 2); s.down = false; wait(); await minute(); assert.deepEqual(globalThis.__cards.map((c) => c.price), [5000, 6000]); await same();
});

test("the chat does not answer: the notice goes instead, and with neither it is told later", async () => {
  await on(); globalThis.__chat = "down"; await send(BETO); assert.deepEqual(told(), [0, 1]); assert.equal(globalThis.__notices[0][0], "proposal_received"); await same();
  const k = key(); await send(BETO, OPEN, { price: 2, sendKey: k }); const [kind, whom, name] = globalThis.__notices.pop(); assert.deepEqual([kind, whom, name.endsWith(`:cambio:${k}`)], ["proposal_updated", ANA, true]);
  globalThis.__chat = "blocked"; await send(BETO, OPEN, { price: 1 }); assert.deepEqual(told(), [0, 1]); await same();
  globalThis.__chat = "down"; s.slow = { after: () => { s.down = true; } }; s.asked.length = 0; await send(CARLA); assert.equal(tells().length, 1); assert.equal((await rows()).length, 2); assert.equal((await mails()).length, 1, "only the first one, that was told");
  s.down = false; globalThis.__chat = ""; wait(); await minute(); assert.deepEqual(told(), [1, 1]); await same();
});

test("D1 does not answer: nothing is saved in either place, and with the variable never set it goes on as always", async () => {
  await on(); globalThis.__d1.down = true; assert.equal((await send(BETO)).status, 503); assert.equal((await rows()).length, 0); assert.deepEqual(told(), [0, 0]);
  // Also when only that write was not confirmed: it may be there.
  globalThis.__d1.down = false; const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.batch = batch; await batch(l); throw new Error("D1_ERROR: cut"); }; assert.equal((await send(BETO)).status, 503); assert.equal((await rows()).length, 0); wait(); await minute(); assert.equal((await rows()).length, 1); assert.deepEqual(told(), [1, 0]); await sql("delete from proposals"); globalThis.__d1.down = true;
  process.env[WRITE] = "0"; assert.equal((await send(BETO)).status, 503); delete process.env[WRITE]; assert.equal((await send(BETO)).status, 200); assert.equal((await rows()).length, 1);
});

test("closed, given to another or suspended while it was on its way: it is refused with the usual reason, and nobody is told", async () => {
  for (const [change, status] of [[`update projects set status='cancelled' where id='${OPEN}'`, 409], [`update projects set target_professional_id='${P_CARLA}' where id='${OPEN}'`, 404], [`update projects set contact_mode='whatsapp_direct' where id='${OPEN}'`, 404], [`delete from projects where id='${OPEN}'`, 404], [`update projects set client_id='${BETO}' where id='${OPEN}'`, 409], [`update professionals set is_banned=true where id='${P_BETO}'`, 403]]) {
    await start(); await on(); s.slow = { before: () => sql(change) }; const r = await send(BETO); assert.equal(r.status, status, change); assert.equal((await rows()).length, 0); assert.deepEqual(inD1(), []); assert.deepEqual(tells(), []); assert.deepEqual(pending(), []); assert.deepEqual(told(), [0, 0]);
  }
  // One that was answered meanwhile stays as it was answered.
  await start(); await on(); await send(BETO); s.slow = { before: () => sql(`update proposals set status='accepted';update projects set status='in_progress' where id='${OPEN}'`) }; const late = await send(BETO, OPEN, { price: 9 }); assert.equal(late.status, 409); assert.deepEqual((await rows()).map((r) => [r.price, r.status]), [[5000, "accepted"]]); await same(); assert.deepEqual(told(), [1, 0]);
});

test("refused while nobody waited: it leaves D1 and nobody is told", async () => {
  await on(); s.down = true; await send(BETO); s.down = false; await sql(`update projects set status='cancelled' where id='${OPEN}'`); wait(); await minute(); assert.deepEqual([inD1(), tells(), pending(), told()], [[], [], [], [0, 0]]); assert.equal((await rows()).length, 0);
});

test("choosing, closing, publishing again and deleting wait for what D1 has of that request", async () => {
  await on(); await send(CARLA); s.down = true; const b = await send(BETO); assert.equal((await choose(ANA, b.proposalId)).status, 503); assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "cancelled" })).status !== 200, false);
  await start(); await on(); await send(CARLA); s.down = true; const late = await send(BETO); s.down = false; age();
  assert.equal((await choose(ANA, late.proposalId)).status, 200); assert.deepEqual((await rows()).map((r) => [r.professional_id, r.status]), [[P_BETO, "accepted"], [P_CARLA, "declined"]]); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_proposal_accepted", BETO], ["project_proposal_declined", CARLA]]);
  // Choosing another one also takes it into account.
  await start(); await on(); const c = await send(CARLA); s.down = true; await send(BETO); s.down = false; age(); assert.equal((await choose(ANA, c.proposalId)).status, 200); assert.deepEqual((await rows()).map((r) => r.status), ["declined", "accepted"]);
  assert.equal((await send(BETO, OPEN, { price: 1 })).status, 409);
  // Closed with one waiting: whoever sent it hears that it was closed.
  await start(); await on(); s.down = true; await send(BETO); s.down = false; age(); assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "cancelled" })).status, 200); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_cancelled", BETO]]);
  assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "open" })).status, 200); assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "cancelled" })).status, 200);
  assert.equal((await call(ANA, "requests", "DELETE", null, `?id=${OPEN}`)).status, 200); assert.deepEqual([await rows(), inD1(), pending()], [[], [], []]);
  // And with Supabase not taking it, neither of the two goes ahead of it.
  await start(); await on(); s.down = true; await send(BETO); await sql(`update projects set status='cancelled' where id='${OPEN}'`); s.slow = null;
  for (const [m, body, q] of [["PATCH", { id: OPEN, status: "open" }], ["DELETE", null, `?id=${OPEN}`]]) assert.equal((await call(ANA, "requests", m, body, q)).status, 503, m); assert.equal((await many(`select status from projects where id='${OPEN}'`))[0].status, "cancelled");
});

test("a request that is being written, or a copy that is old, held or of another database: Supabase decides and saves", async () => {
  await on(); for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000], ["leads", "0"]]) { const good = state(k); set(k, bad); s.asked.length = 0; assert.equal((await send(BETO)).status, 200, k); assert.ok(!s.asked.includes("area_apply"), k); set(k, good); set("hold", "0"); set("fresh_at", Date.now()); }
  s.asked.length = 0; await send(BETO); assert.ok(s.asked.includes("area_apply"));
});

test("going back without a deployment, or with it, loses nothing", async () => {
  await on(); s.down = true; await send(BETO); s.down = false; set("schema", "apagada"); await drain(Date.now() + 1e6); assert.equal(state("leads"), "0"); assert.equal((await rows()).length, 1);
  assert.equal((await send(CARLA)).status, 200); assert.equal((await rows()).length, 2); wait(); await minute(); assert.equal(globalThis.__cards.length, 2); assert.equal((await send(BETO, OPEN, { price: 2 })).status, 200); assert.equal((await rows())[0].price, 2);
  set("schema", "1"); await sync(); set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), "1"); await same();
  // The same person writes again after going back: what waited goes first.
  s.down = true; await send(BETO, OPEN, { price: 3 }); s.down = false; process.env[WRITE] = "0"; age(); assert.equal((await send(BETO, OPEN, { price: 4 })).status, 200); assert.equal((await rows())[0].price, 4); await drain(Date.now() + 1e6); assert.equal((await rows())[0].price, 4); assert.equal(state("leads"), "0");
});

test("an account that is deleted: nothing of it comes back, on either side", async () => {
  for (const [who, left] of [[BETO, [P_CARLA]], [ANA, []]]) {
    await start(); await on(); await send(CARLA); s.down = true; await send(BETO); s.down = false; age(); assert.equal(pending().length, 1); assert.ok(tells()[0].data.includes("Puedo"));
    const again = await app.olvidarPropuestas(globalThis.__db, who); assert.deepEqual(pending(), []); assert.deepEqual(inD1().map((r) => r.professional_id), left);
    await sql(`delete from profiles where id='${who}'`); await sync(); await again(); wait(); await minute(); await drain(Date.now() + 1e6); assert.deepEqual((await rows()).map((r) => r.professional_id), left); assert.deepEqual(tells(), []); await same(); assert.equal(globalThis.__cards.length, 1);
  }
});

test("an account that is deleted with a choice on its way: it leaves D1 at once, and nobody hears of it", async () => {
  await on(); const { proposalId } = await send(BETO); s.down = true; await choose(ANA, proposalId); s.down = false; age(); assert.equal(pending().length, 1); const again = await app.olvidarPropuestas(globalThis.__db, ANA); assert.deepEqual(pending(), []);
  assert.equal(globalThis.__d1.sql.prepare("select count(*) n from projects where client_id=?").get(ANA).n, 0); await sql(`delete from profiles where id='${ANA}'`); await sync(); await again(); wait(); await minute(); assert.deepEqual([tells(), globalThis.__notices], [[], []]); await same();
});

test("Supabase decides by itself what it takes: 855, only for the service, once and again", async () => {
  await on(); const row = (x = {}) => ({ id: uid(500), project_id: OPEN, professional_id: P_BETO, price: 1, price_max: null, needs_visit: false, start_when: "today", message: "hola", status: "accepted", created_at: "2026-12-26T10:00:00+00:00", withdrawn_at: null, ...x });
  const apply = async (project, pro, x) => (await rpc("area_apply", { p_tables: [T], p_writes: [{ k: "a", t: T, key: [project, pro], row: x }], p_until: new Date(Date.now() + 9000).toISOString() })).results[0].ok;
  for (const [project, pro] of [[FOR_CARLA, P_BETO], [CLOSED, P_BETO], [DIRECT, P_BETO], [OF_BETO, P_BETO], [OPEN, P_SUSP], [uid(99), P_BETO], [OPEN, uid(98)]]) assert.equal(await apply(project, pro, row()), false, project);
  assert.equal(await apply(OPEN, P_BETO, row({ start_when: "ayer" })), false); assert.equal(await apply(OPEN, P_BETO, null), false); assert.equal((await rows()).length, 0);
  // It never arrives as chosen, whatever D1 says.
  for (let i = 0; i < 2; i++) assert.equal(await apply(OPEN, P_BETO, row()), true); assert.deepEqual((await rows()).map((r) => [r.id, r.status]), [[uid(500), "pending"]]);
  await sql("update proposals set status='declined'"); assert.equal(await apply(OPEN, P_BETO, row({ price: 7 })), true); assert.deepEqual((await rows()).map((r) => [r.price, r.status]), [[1, "declined"]]);
  assert.equal(await apply(OPEN, P_CARLA, row({ professional_id: P_CARLA })), false, "the identifier of another one"); assert.equal(await apply(OPEN, P_BETO, null), true); assert.equal((await rows()).length, 1);
  const who = await many("select grantee from information_schema.role_routine_grants where routine_name in('apply_proposals','apply_projects')"); assert.ok(!who.some((r) => ["PUBLIC", "anon", "authenticated"].includes(r.grantee)));
  const there = async () => (await many("select count(*)::int n from pg_proc where proname in('apply_proposals','apply_projects')"))[0].n; for (let i = 0; i < 2; i++) { await sql(read("docs/infra/rollback/855_requests_from_d1.sql")); assert.equal(await there(), 0); } await sql(migration("855")); assert.equal(await there(), 2);
});

test("without 855, or without 0041, Supabase goes on saving", async () => {
  await start(base.before); SWITCHES.forEach((k) => { process.env[k] = "1"; }); for (let i = 0; i < 4; i++) await sync(Date.now() + i * 60_000); set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), "0"); assert.equal((await send(BETO)).status, 200); assert.equal((await rows()).length, 1);
  await start(base.after, FILES.filter((f) => !f.startsWith("0041"))); SWITCHES.forEach((k) => { process.env[k] = "1"; }); for (let i = 0; i < 4; i++) await sync(Date.now() + i * 60_000); set("fresh_at", Date.now()); await drain(); assert.equal((await send(BETO)).status, 200); assert.equal((await rows()).length, 1); assert.equal(await minute(), "off");
});

test("choosing: the same answers, rows, notices, e-mails and audit off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); await sql(`update professionals set whatsapp='8444-0003' where id='${P_CARLA}'`); if (mode !== "off") await on({ write: mode === "first" });
    const b = (await send(BETO)).proposalId, c = (await send(CARLA)).proposalId, f = (await send(CARLA, FOR_CARLA)).proposalId, name = (v) => JSON.parse(JSON.stringify(v).replaceAll(b, "b").replaceAll(c, "c").replaceAll(f, "f").replace(/:20\d\d-[^:]+:\d\d:[\d.]+(?:Z|\+00:00):/g, ":when:")), out = [];
    for (const [who, id] of [[LUIS, b], [BETO, b], [null, b], [ANA, uid(77)], [ANA, "x"], [ANA, c.toUpperCase()], [ANA, c], [ANA, b], [ANA, f]]) out.push(name(await choose(who, id)));
    out.push(await status(), await status(FOR_CARLA), name(await rows()), name(globalThis.__notices).sort(), name(globalThis.__audit).sort(), name(await mails()).sort(), globalThis.__limits.slice()); all[mode] = out; if (mode !== "off") await same(mode);
    // Published again, the same person can be chosen again, and hears it again.
    for (const s of ["cancelled", "open"]) assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: s })).status, 200, `${mode} ${s}`); const before = globalThis.__notices.length; s.asked.length = 0; assert.equal((await choose(ANA, c)).status, 200, mode); assert.equal(s.asked.includes("area_apply"), mode === "first");
    // Beyond the limit nobody is chosen.
    globalThis.__full = true; const more = (await send(CARLA, FOR_CARLA)).status, last = await send(BETO, OPEN); assert.deepEqual([more, last.status], [409, 409]); await sql(`update projects set status='open' where id='${FOR_CARLA}';update proposals set status='pending'`); if (mode !== "off") await sync(); assert.equal((await choose(ANA, f)).status, 429, mode); assert.equal((await status(FOR_CARLA)).status, "open"); assert.equal(globalThis.__notices.length, before + 2); assert.equal(new Set(globalThis.__notices.map(String)).size, globalThis.__notices.length);
  }
  assert.deepEqual(all.off.slice(0, 9).map((r) => r.status), [403, 403, 401, 404, 400, 200, 409, 409, 200]); assert.match(all.off[5].whatsappHref, /wa\.me/); assert.deepEqual(all.off[9], { status: "in_progress", pro: P_CARLA, at: true }); assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
});

// With the board copied too (`tableros`), one more in each.
test("choosing asks Supabase three times instead of eight", async () => {
  const count = async (write) => { await start(); await on({ write }); await send(BETO); await send(CARLA); const { proposalId } = await send(BETO, OPEN, { price: 1 }); s.asked.length = 0; assert.equal((await choose(ANA, proposalId)).status, 200); return s.asked.filter((a) => a.startsWith("admin:") || !a.includes(":")).slice(0, -1); };
  assert.deepEqual(await count(false), ["admin:proposals", "admin:projects", "admin:update:projects", "area_sync_changes", "admin:update:proposals", "admin:update:proposals", "area_sync_changes", "admin:professionals"]);
  assert.deepEqual(await count(true), ["area_apply", "area_sync_changes", "admin:professionals"]);
});

test("two choices at once, of two people or twice the same: one is chosen, and each one hears it once", async () => {
  await on(); const b = (await send(BETO)).proposalId, c = (await send(CARLA)).proposalId; const r = await Promise.all([choose(ANA, b), choose(ANA, c), choose(ANA, b)]); wait(); await minute(); await drain(Date.now() + 1e6);
  assert.ok(r.some((x) => x.status === 200)); const { status: st, pro } = await status(); assert.equal(st, "in_progress"); assert.deepEqual((await rows()).map((x) => [x.professional_id === pro, x.status]).sort(), [[false, "declined"], [true, "accepted"]]);
  assert.deepEqual(globalThis.__notices.map((n) => n[0]).filter((n, i, l) => l.indexOf(n) === i).sort(), ["project_proposal_accepted", "project_proposal_declined"]); assert.equal(new Set(globalThis.__notices.map((n) => n[1])).size, 2); await sync(); await same();
});

test("chosen while Supabase does not answer: it waits, the client already sees it chosen, and they hear it when it is there", async () => {
  await on(); const b = (await send(BETO)).proposalId; await send(CARLA); s.down = true; const r = await choose(ANA, b); assert.deepEqual([r.status, r.conversationId, r.whatsappHref], [200, null, null]); assert.equal((await status()).status, "open"); assert.equal(globalThis.__notices.length, 0); assert.equal((await mails()).filter((m) => m[0] === "aviso-elegido").length, 0);
  assert.equal(globalThis.__d1.sql.prepare("select status from projects where id=?").get(OPEN).status, "in_progress"); assert.notEqual((await choose(ANA, b)).status, 200); wait(); await minute(); assert.equal(globalThis.__notices.length, 0);
  s.down = false; wait(); await minute(); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_proposal_accepted", BETO], ["project_proposal_declined", CARLA]]); assert.equal((await status()).pro, P_BETO); assert.equal((await mails()).filter((m) => m[0] === "aviso-elegido").length, 1); await same();
  // The professional was still told nothing because the notices failed: later.
  await start(); await on(); const c = (await send(CARLA)).proposalId; globalThis.__noNotices = true; assert.equal((await choose(ANA, c)).status, 200); assert.equal(tells().length, 1); globalThis.__noNotices = false; wait(); await minute(); assert.deepEqual(globalThis.__notices.map((n) => n[1]), [CARLA]); assert.deepEqual(tells(), []);
});

test("closed, deleted or sanctioned while the choice was on its way: nothing is chosen, with the usual reason", async () => {
  for (const [change, code, left] of [[`update projects set status='cancelled' where id='${OPEN}'`, 409, "pending"], [`delete from projects where id='${OPEN}'`, 404], [`delete from proposals where professional_id='${P_BETO}'`, 404], [`update projects set client_id='${LUIS}' where id='${OPEN}'`, 403, "pending"],
    [`create or replace function refuse_it() returns trigger language plpgsql as 'begin raise exception ''Cuenta restringida'' using errcode=''42501'';end';create trigger refuse_it before update on projects for each row execute function refuse_it()`, 500, "pending"]]) {
    await start(); await on(); const { proposalId } = await send(BETO); s.slow = { before: () => sql(change) }; const r = await choose(ANA, proposalId); assert.equal(r.status, code, change); assert.deepEqual((await rows()).map((x) => x.status), left ? [left] : []); assert.deepEqual([tells(), pending(), globalThis.__notices], [[], [], []], change);
    await sync(); await same(change);
  }
});

test("the request changed in D1 between looking at it and saving the choice: Supabase decides", async () => {
  await on(); const { proposalId } = await send(BETO), db = globalThis.__d1, { batch } = db, kept = db.sql.prepare("select * from projects where id=?").get(OPEN);
  for (const change of ["update projects set status='cancelled'", "update projects set updated_at='2026-01-01T00:00:00+00:00'", `update projects set client_id='${LUIS}'`, "update proposals set status='declined'", `insert into pending_writes(area,k,owner,n,at,next_at) values('solicitudes','["x"]','${OPEN}','n',1,9e15)`]) {
    s.asked.length = 0; let once = true; db.batch = async (l) => { if (once) { once = false; db.batch = batch; db.sql.exec(change); } return batch(l); };
    await choose(ANA, proposalId); assert.ok(!s.asked.includes("area_apply"), change);
    db.sql.exec("delete from pending_writes"); await sql(`update projects set status='open',accepted_professional_id=null;update proposals set status='pending'`); db.sql.prepare("update projects set status='open',client_id=?,updated_at=?,accepted_professional_id=null where id=?").run(kept.client_id, kept.updated_at, OPEN); db.sql.exec("update proposals set status='pending'"); set("hold", "0"); set("fresh_at", Date.now());
  }
  s.asked.length = 0; await choose(ANA, proposalId); assert.ok(s.asked.includes("area_apply"));
});

test("D1 does not answer: nobody is chosen; and an old, held or foreign copy goes the usual way", async () => {
  await on(); const { proposalId } = await send(BETO); globalThis.__d1.down = true; assert.equal((await choose(ANA, proposalId)).status, 503); assert.equal((await status()).status, "open"); globalThis.__d1.down = false;
  const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.batch = batch; await batch(l); throw new Error("D1_ERROR: cut"); }; assert.equal((await choose(ANA, proposalId)).status, 503); wait(); await minute(); assert.equal((await status()).pro, P_BETO); assert.equal(globalThis.__notices.length, 1);
  await start(); await on(); const { proposalId: other } = await send(CARLA); set("fresh_at", Date.now() - 601_000); s.asked.length = 0; assert.equal((await choose(ANA, other)).status, 200); assert.ok(!s.asked.includes("area_apply")); assert.equal((await status()).pro, P_CARLA);
});

test("what D1 says of a request, other than a choice, changes nothing in Supabase", async () => {
  await on(); await send(BETO); const mine = (x) => ({ id: OPEN, client_id: ANA, status: "in_progress", accepted_professional_id: P_BETO, updated_at: "2026-12-26T10:00:00+00:00", title: "Otro", ...x });
  const apply = async (row, id = OPEN) => (await rpc("area_apply", { p_tables: ["projects", T], p_writes: [{ k: "a", t: "projects", key: [id], row }], p_until: new Date(Date.now() + 9000).toISOString() })).results[0].ok, before = JSON.stringify(await many("select * from projects order by id"));
  for (const row of [null, mine({ status: "cancelled" }), mine({ status: "open" }), mine({ client_id: LUIS }), mine({ accepted_professional_id: P_CARLA }), mine({ accepted_professional_id: null })]) { assert.equal(await apply(row), true); assert.equal(JSON.stringify(await many("select * from projects order by id")), before); }
  assert.equal(await apply(mine(), uid(99)), false);
  // One that was no longer waiting is left as it was.
  await send(CARLA); await sql(`update proposals set status='declined' where professional_id='${P_CARLA}'`); const old = async () => JSON.stringify(await many(`select * from proposals where professional_id='${P_CARLA}'`)), was = await old(); assert.equal(await apply(mine()), true); assert.equal(await old(), was); assert.deepEqual((await rows()).map((r) => r.status).sort(), ["accepted", "declined"]);
});

test("the deployment carries the variable, the job of the minute is in its place and an account that is deleted passes here", () => {
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /REQUESTS_D1_WRITE: \$\{\{ vars\.REQUESTS_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"REQUESTS_D1_WRITE"/);
  assert.match(read("cloudflare-worker.js"), /runProposalTells\(handler\.fetch, env, ctx\)/); assert.match(read("src/lib/account-deletion/process.ts"), /await olvidarPropuestas\(db, request\.user_id\)/);
  assert.ok(readFileSync("src/app/api/projects/proposals/route.ts", "utf8").includes('await import("@/lib/projects/propuesta-primero")'));
});
