// The routes of the requests and their proposals over the tables as their migrations make them (808, 809, 826, 837, 855, 859, 900 and 901 on an in-memory Postgres) and the
// real D1 tables on SQLite; not a test. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { AsyncLocalStorage } from "node:async_hooks";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, queue, sessionOf, sorted, uid } from "./_d1-primero.mjs";

export const { NextRequest } = createRequire(import.meta.url)("next/server");
export const [ANA, LUIS, BETO, CARLA, SUSP] = [1, 2, 3, 4, 5].map(uid), [P_BETO, P_CARLA, P_SUSP] = [13, 14, 15].map(uid), [OPEN, , CLOSED, DIRECT, OF_BETO] = [101, 102, 103, 104, 105].map(uid), FOR_CARLA = "00000000-0000-4000-8000-0000000abcde";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", PUSH_WORKER_SECRET: "s" });
// Several people at once: each request knows its own.
export const whoAsks = new AsyncLocalStorage(); Object.defineProperty(globalThis, "__who", { get: () => whoAsks.getStore() ?? null, set() {} });
export let logged = []; console.error = console.warn = (...a) => logged.push(a.join(" ")); console.log = () => {};
export const SWITCHES = ["REQUESTS_D1_SYNC", "REQUESTS_D1_READ", "REQUESTS_D1_WRITE"], WRITE = SWITCHES[2], T = "proposals";
/** What another suite adds: its switches and its routes. */
export const more = { switches: [], source: "", stubs: {} };
const STUBS = {
  "next/server": "export class NextResponse extends Response{static json(b,i){return Response.json(b,i)}};export class NextRequest extends Request{};export const after=(f)=>{globalThis.__after.push(f)};",
  "@/lib/audit/user-action": "export const auditUserAction=async(db,req,x)=>{globalThis.__audit.push([x.action,x.actorUserId,x.entityId,x.entityOwnerUserId]);};",
  "@/lib/notifications/avisar": "export const avisar=async(db,rows)=>{if(globalThis.__s.down||globalThis.__noNotices)return {nuevos:[],error:{message:'down'}};globalThis.__said=[rows].flat().at(-1)?.message;globalThis.__notices.push(...[rows].flat().map((r)=>[r.type,r.user_id,r.llave]));return {nuevos:[],error:null};};export const empujarGuardado=async()=>{};export const idDeAviso=async(t)=>t;",
  "@/lib/push/cola": "", "@/lib/direct-chat/buzon": "", "@/lib/push/worker-auth": "export const isAuthorizedPushWorkerRequest=(r)=>r.headers.get('authorization')==='Bearer s';",
  "@/lib/notifications/aviso-por-correo": "export const avisarPorCorreo=async()=>{};export const avisarPorCorreoSinApp=async(x)=>{globalThis.__mails.push([x.campana,x.destinatarios[0],x.eventId]);};",
  "@/lib/reviews/resena-primero": "export const contarResenasEnEspera=async()=>0;", "@/lib/reviews/votos-rechazados": "export const contarVotosRechazados=async()=>0;",
  "@/lib/notifications/volver-a-avisar": "export const puedeVolverAAvisar=async(...x)=>{globalThis.__limits.push(x);return !globalThis.__full;};",
  // As the tables of the chat: a conversation names a proposal that Supabase has (124), and one key leaves one card (840).
  "@/lib/projects/project-conversation": `export const ensureProjectConversation=async(db,x)=>{if(globalThis.__chat==='blocked')return {id:'c',blocked:true};if(globalThis.__chat==='down')return null;
   const {data}=await db.from('proposals').select('id').eq('id',x.proposalId).maybeSingle();if(!data)throw new Error('the proposal is not in Supabase');return {id:'c-'+x.clientId+x.professionalId,blocked:false};};
   export const postCardMessage=async(db,x)=>{if(x.key&&globalThis.__cards.some((c)=>c.key===x.key))return 'm';globalThis.__cards.push({key:x.key,from:x.senderId,to:x.conversationId,...x.card});return 'm';};`,
  "@/lib/push/firebase-admin": "export class FirebasePushReadinessError extends Error{};export const getFirebaseMessaging=()=>null;export const verifyFirebasePushCredentials=async()=>{};",
  "@/lib/push/worker": "export const drainPushOutbox=async()=>({}),normalizePushDrainLimit=()=>1;export class PushWorkerError extends Error{};",
};
export const bundle = (contents) => bundler({ ...STUBS, ...more.stubs })(contents);
export const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';
 export * as proposals from './src/app/api/projects/proposals/route';export * as requests from './src/app/api/projects/route';export * as drainRoute from './src/app/api/internal/push/drain/route';
 export * from './src/lib/projects/propuestas-minuto';export {olvidarPropuestas} from './src/lib/account-deletion/olvidar';export {loadProposalsForOwner,loadOwnProposal} from './src/lib/projects/proposals-server';`;

export const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" }, { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create function uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';
   create table profiles(id uuid primary key,full_name text,email text,avatar_url text,role text default 'client',is_disabled boolean default false);
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,rating_avg numeric,review_count integer,portfolio_urls text[],whatsapp text,is_banned boolean default false);`);
  const take = (n, ...res) => res.map((re) => { const m = migration(n).match(re); assert.ok(m, `${n} ${re}`); return m.join("\n"); }).join("\n");
  const shape = async (area) => { for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`); };
  for (const a of ["catalogo", "eventos", "correo", "auditoria"]) await shape(a);
  await pg.exec([take("011", /CREATE TABLE IF NOT EXISTS public\.projects \([\s\S]*?\n\);/, /CREATE TABLE IF NOT EXISTS public\.proposals \([\s\S]*?\n\);/), take("024", /ALTER TABLE public\.projects[\s\S]*?;/g), take("070", /alter table public\.projects\s+add column[\s\S]*?;/), take("079", /ALTER TABLE public\.(?:projects|proposals)[\s\S]*?;/g), take("083", /ALTER TABLE public\.projects[\s\S]*?;/),
    take("100", /alter table public\.(?:projects|proposals)[\s\S]*?;/g), take("190", /alter table public\.proposals[\s\S]*?;/), take("207", /alter table public\.projects[\s\S]*?;/), take("221", /alter table public\.projects[\s\S]*?;/), take("650", /alter table public\.(?:projects|proposals)\n[\s\S]*?;/g, /do \$\$ begin\s+if not exists[^;]*proposals_start_when_check[\s\S]*?end \$\$;/)].join("\n"));
  await pg.exec(migration("808")); await shape("resenas"); await pg.exec(migration("809")); await pg.exec(migration("832").match(/create[\s\S]*?;/) ? "create table if not exists whatsapp_contact_followups(id uuid primary key,professional_id uuid,client_id uuid,anonymous_token_hash text,professional_name text,service_name text,contact_method text,status text,contacted_at timestamptz,follow_up_at timestamptz,responded_at timestamptz,created_at timestamptz,updated_at timestamptz);" : "");
  await pg.exec(migration("826")); await pg.exec(migration("837")); await pg.exec("grant all on all tables in schema public to service_role;");
  await pg.exec(`create table job_applications(applicant_id uuid);${migration("261").match(/create table public\.moderation_restrictions \([\s\S]*?\n\);/)[0]}grant select on moderation_restrictions to service_role`);
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("855")); await pg.exec(migration("859")); await pg.exec("create table job_posts(id uuid,employer_id uuid,employer_profile_id uuid,status text)"); await pg.exec(migration("900")); await pg.exec(migration("901")); await pg.exec(migration("995").match(/create function public\.request_choose[\s\S]*?\$\$;/)[0]); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

export const s = globalThis.__s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("solicitudes");
export let app;
export const many = async (sql, args) => (await s.pg.query(sql, args)).rows, rpc = async (name, a) => { const r = await client(s, "admin", T).rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
export const sql = async (text) => { await s.pg.exec(`reset role;${text};set role service_role`); };
export const request = (id, client_id, x = {}) => { const r = { id, client_id, title: `Solicitud ${id.slice(-3)}`, description: "Texto", category_id: "plomeria", contact_mode: "proposals", status: "open", ...x }; return `insert into projects(${Object.keys(r)}) values(${Object.values(r).map((v) => `'${v}'`)})`; };
export const SEED = [...[[ANA, "Ana"], [LUIS, "Luis"], [BETO, "Beto"], [CARLA, "Carla"], [SUSP, "Sara"]].map(([id, n]) => `insert into profiles(id,full_name,email) values('${id}','${n}','${n}@privado.test')`),
  `insert into professionals(id,profile_id,business_name,is_banned) values('${P_BETO}','${BETO}','Taller Beto',false),('${P_CARLA}','${CARLA}',null,false),('${P_SUSP}','${SUSP}','Sara',true)`,
  request(OPEN, ANA), request(FOR_CARLA, ANA, { target_professional_id: P_CARLA }), request(CLOSED, ANA, { status: "cancelled" }), request(DIRECT, LUIS, { contact_mode: "whatsapp_direct" }), request(OF_BETO, BETO)].join(";");
export const FILES = readdirSync("cloudflare/d1/datos/migrations").filter((f) => f.endsWith(".sql")).map((f) => f.slice(0, -4)).sort();
export const start = async (dir = base.after, files = FILES) => {
  [...SWITCHES, ...more.switches].forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] }); logged = [];
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(`${SEED};set role service_role`);
  Object.assign(globalThis, { __d1: d1(files), __db: client(s, "admin", T), __who: null, __session: sessionOf(client(s, "session", T)), __ctx: undefined, __after: [], __audit: [], __notices: [], __mails: [], __cards: [], __chat: "", __limits: [], __full: false, __noNotices: false });
  app = await bundle(SOURCE + more.source);
};
after(() => s.pg?.close());
export const drain = (at = Date.now()) => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env, () => at);
export const sync = (at = Date.now()) => app.syncArea(globalThis.__d1, rpc, "solicitudes", HOST, () => at);
export async function on({ write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await sync(t); assert.equal(r.reason, undefined); if (r.complete) break; }
  set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), write ? "1" : "0"); s.asked.length = 0;
}
export const call = (who, route, method, body, query = "") => whoAsks.run(who && { id: who }, async () => { const r = await app[route][method](new NextRequest(`https://site.test/api/x${query}`, { method, headers: { origin: "https://site.test", "content-type": "application/json" }, ...(body && { body: JSON.stringify(body) }) })); return { status: r.status, ...(await r.json()) }; });
let keys = 900; export const key = () => uid(++keys), firstKey = () => { keys = 900; };
export const SAYS = { mode: "price", price: 5000, startWhen: "today", message: 'Puedo "hoy" ñ 🙂' };
export const send = (who, projectId = OPEN, x = {}) => call(who, "proposals", "POST", { projectId, ...SAYS, sendKey: key(), ...x });
export const choose = (who, proposalId) => call(who, "proposals", "PATCH", { action: "choose", proposalId });
export const rows = (where = "true") => many(`select id,project_id,professional_id,price,price_max,needs_visit,start_when,message,status,professional_user_id_snapshot u,professional_name_snapshot n from proposals t where ${where} order by project_id,professional_id`);
export const inD1 = () => globalThis.__d1.sql.prepare("select * from proposals order by project_id,professional_id").all().map((r) => app.decodeRow(T, r)), tells = () => globalThis.__d1.sql.prepare("select * from proposal_tells").all();
export const COLS = () => Object.keys(app.TABLES.proposals);
export const same = async (m) => { assert.deepEqual(sorted(inD1()), sorted((await many(`select ${`jsonb_build_object(${COLS().map((c) => `'${c}',t.${c}`)})`} j from proposals t`)).map((r) => r.j)), m); assert.deepEqual(pending(), [], m); assert.deepEqual(tells(), [], m); };
export const told = () => [globalThis.__cards.length, globalThis.__notices.length];
export const mails = async () => { for (const f of globalThis.__after.splice(0)) await f(); return globalThis.__mails; };
export const status = async (id = OPEN) => (await many(`select status,accepted_professional_id pro,chosen_at=updated_at as at from projects where id='${id}'`))[0];
/** The job of the minute, through its own route. */
export const minute = async (at = Date.now()) => app.runProposalTells(async (req) => app.drainRoute.POST(req), { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }, {}, at);
/** Time passes for what waits to be sent and to be told. */
export const wait = () => { age(); globalThis.__d1.sql.exec("update proposal_tells set next=0"); };
