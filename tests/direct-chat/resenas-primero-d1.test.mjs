// Run: node --test tests/direct-chat/resenas-primero-d1.test.mjs
// A review with an account, of a place or of a professional, and what is marked on the reviews of places, saved first in D1 (docs/infra/votos-d1.md, section 6): the real routes over 261, 274,
// 277, 604, 720, 809, 817, 833, 837, 838, 843, 904, 905 and 906 on an in-memory Postgres, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, person, queue, read, sessionOf, sorted, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, EVA, OWNER, ADMIN, SUSP] = [1, 2, 3, 4, 7, 6].map(uid), PRO = uid(50), PRO2 = uid(51), CAFE = uid(60), HIDDEN = uid(61), R = (n) => uid(100 + n), CONTACT = uid(300), OTHER_CONTACT = uid(301);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PUSH_WORKER_SECRET: "s" });
console.error = console.warn = console.log = () => {};
const WRITE = "REVIEW_VOTES_D1_WRITE", SWITCHES = ["REVIEWS_D1_SYNC", "REVIEWS_D1_READ", "REVIEW_VOTES_D1_SYNC", "REVIEW_VOTES_D1_READ", WRITE], SANCTIONS = ["SANCTIONS_D1_SYNC", "SANCTIONS_D1_READ"];
const VIEWS = ["dir_reviews", "dir_review_helpful_votes", "review_reactions", "pro_review_states", "dir_places"], MAIL = "@correo.test";
const bundle = bundler({
  "@/lib/pro/route-common": "export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();", "next/headers": "export const cookies=async()=>({set(){},has:()=>false,get:()=>undefined});",
  "next/cache": "export const revalidatePath=(p)=>{globalThis.__fresh.add(p);},unstable_cache=(f)=>f,revalidateTag=()=>{};", "next-intl/server": "export const getTranslations=async()=>(k)=>k;", "@/lib/contact/after": "export const drainAll=async()=>0;", "@/lib/cache/professional-revision": "export const invalidateProfessionalCache=async()=>{};",
  "@/lib/after-response": "export const despuesDeResponder=()=>{};", "@/lib/audit/user-action": "export const auditUserAction=async(_,__,x)=>{globalThis.__audit.push([x.actorUserId,x.action,x.entityId]);};",
  "@/lib/analytics/server-interactions": "export const recordServerInteraction=async(_,__,x)=>{globalThis.__audit.push([x.viewerUserId,x.type,x.source]);};", "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};",
  "@/lib/push/notify": "export const sendNotificationPush=async(x)=>{globalThis.__push.push(x.userId);};", "@/lib/push/worker": "export const drainPushOutbox=async()=>{},normalizePushDrainLimit=()=>1;export class PushWorkerError extends Error{};",
  "@/lib/push/firebase-admin": "export class FirebasePushReadinessError extends Error{};export const verifyFirebasePushCredentials=async()=>{};", "@/lib/push/worker-auth": "export const isAuthorizedPushWorkerRequest=(r)=>r.headers.get('authorization')==='Bearer s';",
  "@/lib/push/cola": "", "@/lib/direct-chat/buzon": "", "@/lib/projects/propuesta-primero": "", "@/lib/jobs/postular-primero": "", "@/lib/notifications/del-sitio": "", "@/lib/realtime/emitir": "export const avisarCopiado=()=>{};",
});
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export {olvidarVotos} from './src/lib/account-deletion/olvidar';export {localizedNotification} from './src/lib/localized-notification';
 export * as votes from './src/app/api/lugar/[slug]/resenas/votos/route';export * as react from './src/app/api/review-reactions/route';export * as place from './src/app/api/lugar/[slug]/resenas/route';export * as pro from './src/app/api/reviews/route';
 export * as minuteOf from './src/lib/projects/propuestas-minuto';export * as drainRoute from './src/app/api/internal/push/drain/route';`;

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, { TABLES, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';create function admin_can_moderate() returns boolean language sql as 'select false';
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text,email text);
   create table professionals(id uuid primary key,profile_id uuid,slug text,business_name text,is_banned boolean default false,portfolio_urls text[]);
   create table whatsapp_contact_followups(id uuid primary key,professional_id uuid,client_id uuid,service_name text,status text,updated_at timestamptz);
   create table reviews(id uuid primary key default gen_random_uuid(),professional_id uuid references professionals(id) on delete cascade,client_id uuid references profiles(id) on delete set null,project_id uuid,client_name_snapshot text,client_email_snapshot text,rating numeric(2,1) not null check(rating between 0.5 and 5),comment text not null,
    moderation_status text not null default 'published',edited_at timestamptz,job_title text,whatsapp_contact_id uuid unique references whatsapp_contact_followups(id),created_at timestamptz not null default now(),created_source_host text,created_app_environment text,created_supabase_project_ref text);
   create unique index reviews_cliente_profesional_uidx on reviews(client_id,professional_id) where client_id is not null;
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,type text,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now());`);
  const moderation = migration("261"); for (const p of [/create table public\.moderation_holds \([\s\S]*?\n\);/, /create table public\.moderation_restrictions \([\s\S]*?\n\);/, /create table public\.moderation_photo_holds \([\s\S]*?\n\);/, /create function public\.enforce_moderation_write\(\)[\s\S]*?\nend;\n\$\$;/, /create trigger moderation_reviews .*/]) await pg.exec(part(moderation, p));
  await pg.exec("create function content_is_held(p_kind text,p_id uuid) returns boolean language sql stable as $$ select exists(select 1 from moderation_holds where target_type=p_kind and target_id=p_id and active) $$;");
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(migration(n));
  const other = migration("808");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews,moderation_holds,moderation_restrictions,notifications,whatsapp_contact_followups to service_role;grant execute on all functions in schema public to service_role;");
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`);
  await pg.exec(other); for (const n of ["809", "810", "812", "813"]) await pg.exec(migration(n));
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/)); await pg.exec(part(migration("817"), /create or replace function public\.dir_reviews_protect[\s\S]*?\nend \$\$;/));
  await pg.exec(migration("833")); await pg.exec(part(migration("837"), /create function public\.area_apply[\s\S]*?\nend \$\$;/)); await pg.exec(migration("838"));
  await pg.exec(migration("843")); await pg.exec(part(migration("904"), /create or replace function public\.area_apply[\s\S]*?\nend \$\$;/)); await pg.exec("grant execute on all functions in schema public to service_role");
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("905")); await pg.exec(migration("906"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

const s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("votos");
let app;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows, count = async (sql, args) => Number((await many(`select count(*) n from ${sql}`, args))[0].n);
const admin = async (sql) => { await s.pg.exec(`reset role;${sql};set role service_role`); };
const rpc = async (name, a) => { const r = await client(s, "admin").rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const places = [[CAFE, "cafe-uno", "Café Uno", "published"], [HIDDEN, "cafe-oculto", "Oculto", "hidden"], ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => [uid(70 + n), `lugar-${n}`, `Lugar ${n}`, "published"])];
const SEED = `insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,20) n;insert into profiles(id,full_name,email) select id,'Persona '||right(id::text,2),right(id::text,2)||'${MAIL}' from auth.users;update profiles set role='admin' where id='${ADMIN}';
insert into professionals(id,profile_id,slug,business_name) values('${PRO}','${OWNER}','pro-uno','Pro Uno'),('${PRO2}','${uid(5)}','pro-dos',null);insert into whatsapp_contact_followups values('${CONTACT}','${PRO}','${ANA}','Pintura','contacted'),('${OTHER_CONTACT}','${PRO}','${EVA}','Techos','contacted');
insert into moderation_restrictions(user_id,reason,expires_at,created_by) values('${SUSP}','Motivo privado',now()+interval '1 day','${ADMIN}');
set session_replication_role=replica;insert into dir_places(id,slug,name,vertical_id,status,country_code,claim_status) select x.id::uuid,x.slug,x.name,(select id from dir_verticals where active and not requires_license order by id limit 1),x.status,'CR','claimed' from jsonb_to_recordset('${JSON.stringify(places.map(([id, slug, name, status]) => ({ id, slug, name, status })))}') x(id text,slug text,name text,status text);
insert into dir_place_managers(id,place_id,user_id,role,status,granted_by) values('${uid(200)}','${CAFE}','${OWNER}','manager','active','${ADMIN}');set session_replication_role=origin;
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment) values('${R(1)}','${CAFE}','${LUIS}','Persona 02',4,'Muy bueno todo'),('${R(2)}','${CAFE}','${EVA}','Persona 03',3,'Regular');insert into dir_review_helpful_votes(review_id,voter_id,active) values('${R(1)}','${EVA}',true),('${R(1)}','${ANA}',false);
insert into reviews(id,professional_id,client_id,client_name_snapshot,rating,comment) values('${R(5)}','${PRO}','${LUIS}','Persona 02',5,'Excelente trabajo');`;
const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0019_favorites", "0021_professional_review_votes", "0024_favorites_first", "0026_review_votes_first", "0027_saved_lists_first", "0042_sanctions", "0044_reviews_first", "0045_refused_votes"];
const start = async (dir = base.after, files = FILES) => {
  [...SWITCHES, ...SANCTIONS].forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] });
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(SEED); await s.pg.exec("set role service_role");
  Object.assign(globalThis, { __d1: d1(files), __db: client(s, "admin"), __who: null, __session: sessionOf(client(s, "session")), __ctx: undefined, __fresh: new Set(), __audit: [], __push: [] });
  app = await bundle(SOURCE);
};
beforeEach(() => start());
after(() => s.pg?.close());
const drain = () => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env), sql = (q, ...a) => globalThis.__d1.sql.prepare(q).all(...a), tells = () => sql("select * from review_tells");
const fresh = () => ["votos", "resenas"].forEach((a) => set("fresh_at", Date.now(), a));
const copyNow = async () => { await drain(); for (const a of ["resenas", "votos"]) await app.syncArea(globalThis.__d1, rpc, a, HOST); fresh(); };
const minute = () => app.minuteOf.runReviewTells(async (q) => app.drainRoute.POST(q), { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }, {}), soon = () => { s.slow = null; age(); globalThis.__d1.sql.exec("update review_tells set next=0"); };
async function on({ write = true, scope = "all" } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (const a of ["resenas", "votos"]) for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  fresh(); set("scope", scope); await drain(); if (write) assert.equal(state("leads"), "1"); s.asked.length = 0;
}
const copy = (t) => sorted(sql(`select * from ${t}`).map((r) => app.decodeRow(t, r)));
const same = async (message) => { for (const t of VIEWS) assert.deepEqual(copy(t), sorted((await many(`select to_jsonb(t) j from public.${t} t`)).map((r) => { const j = { ...r.j }; for (const k of Object.keys(j)) if (!Object.hasOwn(app.TABLES[t], k)) delete j[k]; return j; })), `${message ?? ""} ${t}`); assert.deepEqual(pending(), [], message); assert.deepEqual(tells(), [], message); };
const send = async (route, who, body, slug) => { person(who); const r = await route.POST(new Request("https://site.test/x", { method: "POST", headers: { origin: "https://site.test", host: "site.test", "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ slug }) }); return { ...(await r.json()), status: r.status }; };
const lugar = (who, x = {}, slug = "cafe-uno") => send(app.place, who, { actionId: crypto.randomUUID(), rating: 4.5, comment: "Buena atención y rápido", ...x }, slug);
const profesional = (who, x = {}) => send(app.pro, who, { professionalId: PRO, rating: 4.5, comment: "Trabajo muy bien hecho", ...x });
const vote = (who, n, helpful = true, slug = "cafe-uno") => send(app.votes, who, { reviewId: typeof n === "number" ? R(n) : n, helpful }, slug), react = (who, n, on = true, reaction = "gracias") => send(app.react, who, { kind: "place", reviewId: R(n), reaction, on });
const list = async (who) => { person(who); return (await app.place.GET(new Request("https://site.test/x?orden=recientes"), { params: Promise.resolve({ slug: "cafe-uno" }) })).json(); };
const mine = async (who, q = "mine=1") => { person(who); return (await app.pro.GET(new Request(`https://site.test/x?${q}`))).json(); };
const lost = () => { s.slow = { before: async () => { throw new Error("down"); } }; }, usual = (name) => s.asked.some((a) => a === name || a.endsWith(`insert:${name}`) || a.endsWith(`update:${name}`));
const ofPlace = (who) => many("select rating::float rating,comment,author_name_snapshot,moderation_status,revision from dir_reviews where author_id=$1 and place_id=$2", [who, CAFE]).then((r) => r[0]);
const ofPro = (who, pro = PRO) => many("select rating::float rating,comment,client_name_snapshot,client_email_snapshot,whatsapp_contact_id,job_title,edited_at is not null edited,moderation_status,created_source_host from reviews where client_id=$1 and professional_id=$2", [who, pro]).then((r) => r[0]);
const notices = async () => (await many("select user_id,type,title,message,data-'review_id' data from notifications order by user_id,type,title")).map((r) => ({ ...r }));

test("off, copying, with the switch of D1 off and with D1 first: the same answers, rows, notices and record", async () => {
  const run = async () => {
    const out = []; for (const f of [() => lugar(ANA), () => lugar(ANA, { rating: 2, comment: "Cambié de opinión" }), () => lugar(OWNER), () => lugar(ANA, {}, "cafe-oculto"), () => lugar(ANA, { comment: "ver www.algo.com" }), () => lugar(null), () => lugar(LUIS, { rating: 5 }),
      () => profesional(ANA, { contactId: CONTACT }), () => profesional(ANA, { rating: 1, comment: "No volvió nunca más" }), () => profesional(OWNER), () => profesional(EVA, { professionalId: PRO2, contactId: OTHER_CONTACT }), () => profesional(LUIS, { rating: 3 }), () => profesional(ANA, { professionalId: uid(999) }), () => profesional(null), () => profesional(SUSP),
      () => vote(ANA, 1), () => vote(ANA, 1), () => vote(EVA, 1, false), () => vote(LUIS, 1), () => vote(OWNER, 1), () => vote(ANA, 99), () => vote(ANA, 1, true, "lugar-1"), () => react(ANA, 1), () => react(ANA, 1, true, "uy"), () => react(ANA, 1, false), () => react(LUIS, 1), () => react(OWNER, 1)]) out.push(await f());
    const ids = new Map(), clean = (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (x) => (x.startsWith("00000000") ? x : ids.get(x) ?? ids.set(x, `n${ids.size}`).get(x))));
    return clean([out, await Promise.all([ANA, LUIS, OWNER].map(ofPlace)), await Promise.all([ANA, LUIS, SUSP].map((x) => ofPro(x)).concat(ofPro(EVA, PRO2))), await notices(), globalThis.__audit, sorted([...globalThis.__fresh]), await many("select id,status from whatsapp_contact_followups order by id"), await many("select review_id,voter_id,active from dir_review_helpful_votes order by 1,2"), await many("select user_id,reaction from review_reactions order by 1,2"), await many("select rating_avg,rating_count from dir_places order by id")]);
  };
  const off = await run(); assert.deepEqual(off[0].slice(0, 15).map((r) => r.status), [200, 200, 403, 404, 400, 403, 200, 200, 200, 400, 200, 200, 404, 401, 500]);
  assert.deepEqual(off[3].map((n) => n.type), ["dir_review_received", "review_received", "review_received"]);
  for (const [mode, o] of [["copying", { write: false }], ["scope off", { scope: "off" }], ["D1 first", {}]]) {
    await start(); await on(o); const out = await run();
    // Only where the variable is on does a suspended account read why (below): without it, nothing changes.
    if (o.write !== false) { assert.equal(out[0][14].status, 403); out[0][14] = off[0][14]; } assert.deepEqual(out, off, mode); await copyNow(); await same(mode);
  }
});

test("D1 first: one call takes each to Supabase, and what is not clearly allowed is decided there", async () => {
  await on(); for (const [f, name] of [[() => lugar(ANA), "dir_review_submit"], [() => profesional(ANA), "reviews"], [() => vote(ANA, 2), "dir_review_helpful_vote"], [() => react(ANA, 2), "review_react"]]) {
    s.asked.length = 0; assert.equal((await f()).status, 200); assert.equal(s.asked.filter((a) => a === "area_apply").length, 1); assert.ok(!usual(name), name);
  }
  await same(); const before = VIEWS.map(copy);
  for (const f of [() => lugar(OWNER), () => lugar(ANA, {}, "cafe-oculto"), () => vote(LUIS, 1), () => vote(OWNER, 1), () => vote(ANA, 1, true, "lugar-1"), () => react(OWNER, 1), () => profesional(OWNER)]) { s.asked.length = 0; assert.ok((await f()).status >= 400); assert.ok(!s.asked.includes("area_apply")); }
  assert.deepEqual(VIEWS.map(copy), before);
  // Ten new ones in a day; correcting one is not a new one.
  for (let n = 1; n <= 9; n++) assert.equal((await lugar(ANA, {}, `lugar-${n}`)).status, 200); s.asked.length = 0; assert.equal((await lugar(ANA, {}, "lugar-10")).status, 429); assert.ok(!s.asked.includes("area_apply")); assert.equal((await lugar(ANA, { rating: 1 })).status, 200); await same();
});

test("copying, with the variable never on: nobody asks whether something of theirs waits", async () => {
  await on({ write: false }); const db = globalThis.__d1, said = [], { prepare } = db; db.prepare = (q) => { said.push(q); return prepare(q); };
  for (const f of [() => lugar(ANA), () => profesional(ANA), () => vote(ANA, 1), () => react(ANA, 1), () => mine(ANA)]) await f(); await list(ANA);
  assert.ok(said.length); assert.deepEqual(said.filter((q) => /review_tells|first_actions|from pending_writes where owner/.test(q)), []); await copyNow(); await same();
  // Empty is as if it was never set.
  process.env[WRITE] = ""; said.length = 0; await vote(ANA, 2); await lugar(LUIS, { rating: 1 }); assert.deepEqual(said.filter((q) => /review_tells|first_actions|from pending_writes where owner/.test(q)), []);
});

test("what each one asks of Supabase and of D1, before and after", async () => {
  const table = {}; for (const write of [false, true]) { await start(); await on({ write }); for (const [name, f] of Object.entries({ place: () => lugar(ANA), placeAgain: () => lugar(ANA, { rating: 1 }), pro: () => profesional(ANA, { contactId: CONTACT }), proAgain: () => profesional(ANA, { rating: 1 }), vote: () => vote(ANA, 1), react: () => react(ANA, 1) })) { s.asked.length = 0; const q = globalThis.__d1.queries; assert.equal((await f()).status, 200); (table[name] ??= []).push(s.asked.length, globalThis.__d1.queries - q); } }
  if (process.env.MEDIR) process.stdout.write(`${JSON.stringify(table)}\n`); for (const [name, [before, , now]] of Object.entries(table)) assert.ok(now <= before + (({ place: 1, pro: 1, vote: 1, react: 1, proAgain: 2, placeAgain: 1 })[name]), `${name} ${before} ${now}`);
});

test("another account cannot: a client, a professional, a suspended one, a closed one, one without its second factor, and nobody writes for another", async () => {
  await on(); const before = VIEWS.map(copy), all = [lugar, profesional, (w) => vote(w, 1), (w) => react(w, 1)];
  for (const f of all) for (const [who, status] of [[ADMIN, 403], [{ id: ANA, totp: true }, 403], [uid(900), 401]]) assert.equal((await f(who)).status, status);
  await admin(`update profiles set is_disabled=true where id='${ANA}'`); for (const f of all) assert.equal((await f(ANA)).status, 401); await admin(`update profiles set is_disabled=false where id='${ANA}'`);
  assert.deepEqual(VIEWS.map(copy), before); assert.deepEqual(pending(), []); assert.equal(await count("dir_reviews"), 2);
  // The person is the one of the session, whatever the request says.
  assert.equal((await lugar(ANA, { authorId: LUIS })).status, 400); await profesional(EVA, { clientId: LUIS, client_id: LUIS, userId: LUIS, clientName: "Otro nombre" }); assert.equal((await ofPro(LUIS)).comment, "Excelente trabajo"); assert.equal((await ofPro(EVA)).client_name_snapshot, "Persona 03");
  // The contact of another person is not taken, not even if it got to Supabase in the row.
  await profesional(uid(8), { contactId: CONTACT }); assert.equal((await ofPro(uid(8))).whatsapp_contact_id, null); await rpc("area_apply", { p_tables: ["pro_review_states"], p_writes: [{ k: "x", t: "pro_review_states", key: [uid(9), PRO], row: { id: uid(400), carried: { rating: 4, comment: "Todo bien", contact: CONTACT, at: "2026-12-26T10:00:00+00:00", from: {} } } }], p_until: new Date(Date.now() + 9e3).toISOString() }); assert.equal((await ofPro(uid(9))).whatsapp_contact_id, null);
  // A professional may review another one, and never itself, not even in Supabase.
  assert.equal((await profesional(uid(5))).status, 200); for (const [who, pro] of [[OWNER, PRO], [SUSP, PRO], [ANA, uid(999)]]) { const r = await rpc("area_apply", { p_tables: ["pro_review_states"], p_writes: [{ k: "x", t: "pro_review_states", key: [who, pro], row: { id: uid(401), carried: { rating: 4, comment: "Todo bien", at: "2026-12-26T10:00:00+00:00", from: {} } } }], p_until: new Date(Date.now() + 9e3).toISOString() }); assert.equal(r.results[0].ok, false); }
  // A suspended account is told at once; on arrival it is refused too (above). With the copy of sanctions, what that copy says is not saved first.
  s.asked.length = 0; assert.equal((await profesional(SUSP)).status, 403); assert.ok(!s.asked.includes("area_apply")); assert.ok(!copy("pro_review_states").some((r) => r.includes(SUSP)));
  SANCTIONS.forEach((k) => { process.env[k] = "1"; }); const other = globalThis.__d1.sql.prepare("insert into copy_state(v,area,k) values(?,'sanciones',?) on conflict do update set v=excluded.v"); for (const [k, v] of Object.entries({ schema: "1", complete: "1", scope: "all", hold: "0", source: HOST, fresh_at: Date.now() })) other.run(String(v), k);
  s.asked.length = 0; await profesional(LUIS, { rating: 2 }); assert.ok(s.asked.includes("area_apply")); globalThis.__d1.sql.exec(`insert into sanctioned_accounts(_k,_h,_at,_seen,id,until,banned) values('x','',0,0,'${EVA}',null,0)`); s.asked.length = 0; assert.equal((await profesional(EVA, { rating: 2 })).status, 200); assert.ok(!s.asked.includes("area_apply"));
});

test("Supabase failing while it is sent: saved, seen by who corresponds, sent once, and told once; never an e-mail in D1", async () => {
  await on(); lost(); const a = await lugar(ANA); assert.equal(a.status, 200); lost(); assert.deepEqual([(await profesional(ANA, { contactId: CONTACT })).status, await ofPro(ANA), await ofPlace(ANA)], [200, undefined, undefined]);
  assert.equal(pending().length, 2); assert.equal(tells().length, 2); assert.equal((await notices()).length, 0);
  const dump = JSON.stringify(sql("select name from sqlite_master where type='table'").map(({ name }) => sql(`select * from "${name}"`))); assert.ok(!dump.includes(MAIL)); assert.ok(!dump.includes("Persona 01") || dump.includes("Buena atención")); assert.ok(!JSON.stringify(tells()).includes("Trabajo muy bien"));
  // The one of a place is seen by everybody; that of a professional, by whoever wrote it.
  assert.ok((await list(EVA)).items.some((i) => i.comment.startsWith("Buena"))); const [own] = (await mine(ANA)).reviews; assert.deepEqual([own.professional_id, own.rating, own.comment, own.edited_at], [PRO, 4.5, "Trabajo muy bien hecho", null]); assert.equal((await mine(ANA, `professionalId=${PRO}`)).review.rating, 4.5); assert.ok(!JSON.stringify(await mine(EVA)).includes("Trabajo muy bien"));
  await copyNow(); assert.ok((await list(EVA)).items.some((i) => i.comment.startsWith("Buena")), "the copy does not take it away");
  // Corrected before it left: only the last one arrives, and it is still a new one.
  lost(); await lugar(ANA, { rating: 1, comment: "Mejor no" }); lost(); assert.equal((await profesional(ANA, { rating: 2, comment: "Quedó a medias" })).edited, true); assert.equal(pending().length, 2);
  soon(); assert.equal(await minute(), "done"); await same(); assert.deepEqual([(await ofPlace(ANA)).comment, (await ofPlace(ANA)).revision], ["Mejor no", 1]); const r = await ofPro(ANA); assert.deepEqual([r.rating, r.comment, r.client_email_snapshot, r.whatsapp_contact_id, r.job_title, r.edited], [2, "Quedó a medias", `01${MAIL}`, CONTACT, "Pintura", false]);
  assert.deepEqual((await notices()).map((n) => [n.user_id, n.type]), [[OWNER, "dir_review_received"], [OWNER, "review_received"]]); assert.equal(await minute(), "empty"); assert.equal((await many("select status from whatsapp_contact_followups where id=$1", [CONTACT]))[0].status, "reviewed");
});

test("the notice that fails is given later, and once; an answer that gets lost is not a second review", async () => {
  await on(); const { from } = globalThis.__db; globalThis.__db.from = (t) => { if (t === "notifications") return { upsert: () => ({ select: async () => ({ data: null, error: { message: "down" } }) }) }; return from(t); };
  await lugar(ANA); await profesional(ANA); assert.deepEqual([pending().length, tells().length], [0, 2]); globalThis.__db.from = from; soon(); await minute(); assert.equal((await notices()).length, 2); await same();
  s.slow = { after: async () => { throw new Error("lost"); } }; await lugar(EVA, { rating: 1 }); s.slow = { after: async () => { throw new Error("lost"); } }; await profesional(EVA); assert.equal(pending().length, 2); assert.equal((await ofPlace(EVA)).revision, 2); soon(); await minute(); await same(); assert.equal((await ofPlace(EVA)).revision, 2); assert.equal((await ofPro(EVA)).edited, false);
  assert.equal((await notices()).filter((n) => n.type === "review_received").length, 2);
});

test("corrected before the professional or the business heard of it: they hear it once, of a new one", async () => {
  // It arrives with the correction itself, in the same request.
  await on(); lost(); await lugar(ANA); lost(); await profesional(ANA); age(); assert.equal((await lugar(ANA, { rating: 2 })).status, 200); assert.equal((await profesional(ANA, { rating: 2 })).edited, true);
  const both = [[OWNER, "dir_review_received"], [OWNER, "review_received"]], heard = async () => (await notices()).map((n) => [n.user_id, n.type]); assert.deepEqual(await heard(), both); await same(); assert.match((await notices())[1].message, / de 2 estrellas/);
  await lugar(ANA, { rating: 3 }); await profesional(ANA, { rating: 3 }); soon(); await minute(); assert.deepEqual(await heard(), both, "a correction of one already told says nothing");
  // It had arrived, and the notice had failed.
  await start(); await on(); const { from } = globalThis.__db; globalThis.__db.from = (t) => { if (t === "notifications") return { upsert: () => ({ select: async () => ({ data: null, error: { message: "down" } }) }) }; return from(t); };
  await lugar(ANA); await profesional(ANA); globalThis.__db.from = from; await lugar(ANA, { rating: 1 }); await profesional(ANA, { rating: 1 }); assert.equal((await ofPlace(ANA)).revision, 2); assert.deepEqual(await heard(), both); await same();
  // Its correction is refused: the first one is still there, and is told.
  await start(); await on(); lost(); await profesional(ANA); lost(); await lugar(ANA); await drain(); age(); await drain(); assert.equal(pending().length, 0); await admin(`insert into moderation_restrictions(user_id,reason,expires_at,created_by) values('${ANA}','x',now()+interval '1 day','${ADMIN}')`);
  assert.equal((await profesional(ANA, { rating: 1 })).status, 403); assert.equal((await lugar(ANA, { rating: 1 })).status, 403); soon(); await minute(); assert.deepEqual(await heard(), both); await same();
});

test("corrected the usual way while its note waits: it is told to whoever corresponds, and never that it was not saved", async () => {
  for (const off of [() => set("scope", "off"), () => ["votos", "resenas"].forEach((a) => set("fresh_at", 0, a)), () => { delete process.env[WRITE]; }]) for (const [f, of, type] of [[lugar, ofPlace, "dir_review_received"], [profesional, ofPro, "review_received"]]) {
    await start(); await on(); lost(); await f(ANA); off(); age(); s.asked.length = 0; assert.equal((await f(ANA, { rating: 1, comment: "Mejor no" })).status, 200); assert.equal((await of(ANA)).comment, "Mejor no");
    fresh(); soon(); await minute(); assert.deepEqual((await notices()).map((n) => [n.user_id, n.type]), [[OWNER, type]]); assert.deepEqual(tells(), []); await copyNow(); await same();
  }
  // It could not be told just then: later, by the minute, although it says something else now.
  await start(); await on(); lost(); await lugar(ANA); lost(); await profesional(ANA); ["votos", "resenas"].forEach((a) => set("fresh_at", 0, a)); age(); const { from } = globalThis.__db; globalThis.__db.from = (t) => { if (t === "notifications") return { upsert: () => ({ select: async () => ({ data: null, error: { message: "down" } }) }) }; return from(t); };
  for (const f of [lugar, profesional]) assert.equal((await f(ANA, { rating: 1, comment: "Mejor no" })).status, 200); globalThis.__db.from = from; assert.equal((await notices()).length, 0); assert.equal(tells().length, 2); fresh(); soon(); await minute(); assert.deepEqual((await notices()).map((n) => n.type), ["dir_review_received", "review_received"]); assert.deepEqual(tells(), []);
  // The first one was refused: the answer of the second one is what counts.
  await start(); await on(); lost(); await lugar(ANA); await admin(`update dir_places set status='hidden' where id='${CAFE}'`); set("scope", "off"); age(); assert.equal((await lugar(ANA)).status, 404); soon(); await minute(); assert.deepEqual([await notices(), tells()], [[], []]);
});

test("the profile changes hands while the review waits: whoever has it now is told", async () => {
  await on(); lost(); await profesional(ANA); await admin(`update professionals set profile_id='${EVA}' where id='${PRO}'`); soon(); await minute(); assert.deepEqual((await notices()).map((n) => [n.user_id, n.type]), [[EVA, "review_received"]]);
  await start(); await on(); lost(); await profesional(ANA); await admin(`update professionals set profile_id='${ANA}' where id='${PRO}'`); soon(); await minute(); assert.ok(!(await notices()).some((n) => n.type === "review_received"));
});

test("a suspended account does not write or correct the review of a place, with D1 or without it, and is stopped in the database too", async () => {
  const stop = (who) => admin(`insert into moderation_restrictions(user_id,reason,expires_at,created_by) values('${who}','Motivo privado',now()+interval '1 day','${ADMIN}')`);
  for (const go of [async () => {}, () => on({ write: false }), () => on()]) {
    await start(); await go(); const r = await lugar(SUSP); assert.deepEqual([r.status, r.reason], [403, "review_restricted"]); assert.ok(!JSON.stringify(r).includes("Motivo")); assert.equal(await ofPlace(SUSP), undefined); assert.deepEqual([pending(), tells()], [[], []]);
    assert.equal((await lugar(ANA)).status, 200); await stop(ANA); assert.equal((await lugar(ANA, { rating: 1 })).status, 403); assert.equal((await ofPlace(ANA)).rating, 4.5);
  }
  // Without the site, and one that was on its way when it was suspended.
  const direct = await client(s, "admin").rpc("dir_review_submit", { p_actor: SUSP, p_input: { actionId: crypto.randomUUID(), reviewId: crypto.randomUUID(), slug: "cafe-uno", revision: 0, rating: 4, comment: "Todo bien", authorName: "Persona" } }); assert.equal(direct.error.code, "42501");
  await start(); await on(); lost(); await lugar(ANA); lost(); await lugar(LUIS, { rating: 1, comment: "Ya no" }); await stop(ANA); await stop(LUIS); soon(); await minute(); await copyNow(); await same(); assert.deepEqual([await ofPlace(ANA), (await ofPlace(LUIS)).comment], [undefined, "Muy bueno todo"]); assert.deepEqual((await notices()).map((n) => [n.user_id, n.title]), [[ANA, "Su reseña no se guardó"], [LUIS, "Su reseña no se guardó"]]);
  // It is still hidden, answered and deleted with its account; and an old one that is brought with its date comes in.
  await admin(`select set_config('dir.review_moderation','on',false);update dir_reviews set moderation_status='hidden',moderation_reason='Prueba' where id='${R(1)}';update dir_reviews set moderation_status='published' where id='${R(1)}';select set_config('dir.review_moderation','off',false);insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,created_at) values('${uid(410)}','${uid(71)}','${SUSP}','Persona',4,'De antes',now()-interval '1 year')`);
  await admin(`alter table dir_reviews disable trigger dir_reviews_protect;update dir_reviews set moderation_status='hidden',author_name_snapshot='Cuenta eliminada',comment='[Contenido eliminado por solicitud del usuario]' where author_id='${LUIS}'`);
  // Another client is not touched, and undoing it works.
  await start(); assert.equal((await lugar(ANA)).status, 200); await s.pg.exec("reset role"); await s.pg.exec(read("docs/infra/rollback/906_restricted_accounts_do_not_review_places.sql")); await s.pg.exec("set role service_role"); assert.equal((await client(s, "admin").rpc("dir_review_submit", { p_actor: SUSP, p_input: { actionId: crypto.randomUUID(), reviewId: crypto.randomUUID(), slug: "cafe-uno", revision: 0, rating: 4, comment: "Todo bien", authorName: "Persona" } })).error, null);
});

test("a suspended account that reviews a professional gets a clear answer, in both languages; and so does whoever changes a review that the team withdrew", async () => {
  const en = async (who, x) => { person(who); const r = await app.pro.POST(new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json", "x-ccr-locale": "en", "accept-language": "en" }, body: JSON.stringify({ professionalId: PRO, rating: 4, comment: "Very good work", ...x }) })); return { ...(await r.json()), status: r.status }; };
  const says = (r, es) => { assert.equal(r.status, 403, JSON.stringify(r)); assert.match(r.error, es); assert.ok(!/Motivo|Prueba/.test(JSON.stringify(r))); };
  // Where the variable was never on, the usual answer of a failure, and nothing more is asked.
  for (const go of [async () => {}, () => on({ write: false })]) { await start(); await go(); s.asked.length = 0; const r = await profesional(SUSP); assert.equal(r.status, 500); assert.ok(!s.asked.some((x) => /moderation_restrictions/.test(x))); assert.equal(await ofPro(SUSP), undefined); }
  for (const go of [() => on()]) {
    await start(); await go(); says(await profesional(SUSP), /^Su cuenta tiene una restricción temporal.*escriba a soporte\.$/); says(await en(SUSP), /^Your account has a temporary restriction.*contact support\.$/); assert.equal(await ofPro(SUSP), undefined); assert.deepEqual([pending(), tells()], [[], []]);
    // Between the look and the saving: the database says it.
const db = globalThis.__db; let first = true; globalThis.__db = new Proxy(db, { get: (t, k) => k === "from" ? (table) => table === "moderation_restrictions" && first ? (first = false, { select: () => ({ eq: () => ({ maybeSingle: async () => { await admin(`insert into moderation_restrictions(user_id,reason,expires_at,created_by) values('${ANA}','Motivo privado',now()+interval '1 day','${ADMIN}')`); return { data: null, error: null }; } }) }) }) : t.from(table) : t[k] });
    const late = await profesional(ANA); globalThis.__db = db; assert.equal(first, false); says(late, /restricción temporal/); assert.equal(await ofPro(ANA), undefined);
    await admin(`insert into moderation_holds(target_type,target_id,owner_id,previous_state,reason,active) values('review','${R(5)}','${LUIS}','{}','Prueba',true)`); says(await profesional(LUIS, { rating: 1 }), /^El equipo de ContrataCR retiró esta reseña/); says(await en(LUIS, { rating: 1 }), /^The ContrataCR team removed this review/); assert.equal((await ofPro(LUIS)).rating, 5);
  }
});

test("a vote or a reaction on a review that still waits in the queue is not lost", async () => {
  await on(); for (const f of [(id) => vote(EVA, id), (id) => send(app.react, EVA, { kind: "place", reviewId: id, reaction: "gracias", on: true })]) {
    await start(); await on(); lost(); const { reviewId } = await lugar(ANA); s.slow = null; age(); assert.equal((await f(reviewId)).status, 200); assert.ok(await ofPlace(ANA)); assert.deepEqual(pending(), []); soon(); await minute(); await copyNow(); await same(); assert.equal(await count("dir_review_helpful_votes where voter_id=$1 and review_id=$2", [EVA, reviewId]) + await count("review_reactions"), 1);
    // Supabase does not have it yet: nothing is said to be saved.
    await start(); await on(); lost(); const other = await lugar(ANA); lost(); assert.ok((await f(other.reviewId)).status >= 400); assert.equal(pending().length, 1);
  }
});

test("two taps, and the same action asked again, are one review", async () => {
  await on(); const actionId = crypto.randomUUID(); const two = await Promise.all([lugar(ANA, { actionId }), lugar(ANA, { actionId })]); assert.deepEqual(two.map((r) => r.status), [200, 200]); assert.equal(two[0].reviewId, two[1].reviewId); assert.equal((await ofPlace(ANA)).revision, 1);
  await lugar(ANA, { rating: 1, comment: "Otra cosa" }); assert.equal((await lugar(ANA, { actionId })).revision, 1); assert.equal((await ofPlace(ANA)).comment, "Otra cosa", "an old one asked again does not undo the last one"); assert.equal((await lugar(ANA, { actionId, rating: 3 })).status, 400);
  await Promise.all([profesional(ANA), profesional(ANA)]); for (let i = 0; i < 3 && pending().length; i++) { soon(); await minute(); } assert.equal(await count("reviews where client_id=$1", [ANA]), 1); soon(); await minute(); await same(); assert.equal((await notices()).length, 2);
});

test("D1 down: nothing is said to be saved and nothing is written elsewhere; everything down, the same", async () => {
  await on(); globalThis.__d1.down = true; for (const f of [() => lugar(ANA), () => profesional(ANA), () => vote(ANA, 1), () => react(ANA, 1)]) assert.equal((await f()).status, 503); globalThis.__d1.down = false;
  assert.deepEqual([await ofPlace(ANA), await ofPro(ANA)], [undefined, undefined]); await copyNow(); await same();
  globalThis.__d1.down = s.down = true; for (const f of [() => lugar(ANA), () => vote(ANA, 1)]) assert.ok((await f()).status >= 500); globalThis.__d1.down = false; s.down = false; assert.deepEqual(pending(), []);
  // Its functions stop answering after the account was looked at: the review is saved, and arrives when they are back.
  await start(); await on(); s.down = true; assert.equal((await lugar(ANA)).status, 200); assert.equal(pending().length, 1); s.down = false; soon(); await minute(); assert.ok(await ofPlace(ANA)); await copyNow(); await same();
  // Where D1 was never first there is no queue: the database, as always.
  await start(); await on({ write: false }); globalThis.__d1.down = true; assert.equal((await lugar(ANA)).status, 200); assert.equal((await profesional(ANA)).status, 200); globalThis.__d1.down = false; assert.ok(await ofPlace(ANA));
});

test("refused when it arrives: it leaves D1, a correction goes back as it was, and whoever wrote it hears it once without a reason", async () => {
  await on(); lost(); await lugar(ANA); lost(); await profesional(ANA); lost(); await profesional(LUIS, { rating: 1, comment: "Ahora no me gusta" });
  await admin(`update dir_places set status='hidden' where id='${CAFE}';insert into moderation_restrictions(user_id,reason,expires_at,created_by) values('${ANA}','Motivo privado',now()+interval '1 day','${ADMIN}'),('${LUIS}','Motivo privado',now()+interval '1 day','${ADMIN}')`);
  soon(); await minute(); await copyNow(); await same(); assert.deepEqual([await ofPlace(ANA), await ofPro(ANA), (await ofPro(LUIS)).comment], [undefined, undefined, "Excelente trabajo"]);
  const told = await notices(); assert.deepEqual(told.map((n) => [n.user_id, n.title, n.message]), [[ANA, "Su reseña no se guardó", 'No pudimos guardar su reseña de "Café Uno". Abra el perfil e inténtelo de nuevo.'], [ANA, "Su reseña no se guardó", 'No pudimos guardar su reseña de "Pro Uno". Abra el perfil e inténtelo de nuevo.'], [LUIS, "Su reseña no se guardó", 'No pudimos guardar su reseña de "Pro Uno". Abra el perfil e inténtelo de nuevo.']].sort((a, b) => a[0].localeCompare(b[0]) || 0));
  assert.ok(!JSON.stringify(told).includes("Motivo")); soon(); assert.equal(await minute(), "empty");
});

test("a vote that was taken back is active again at once, the last tap wins, and the limits count those of places", async () => {
  await on(); const row = () => sql("select active from dir_review_helpful_votes where review_id=? and voter_id=?", R(1), ANA)[0]?.active; assert.equal(row(), 0);
  lost(); assert.equal((await vote(ANA, 1)).helpful, 2); assert.equal(row(), 1); assert.equal((await list(ANA)).items.find((i) => i.id === R(1)).votedByMe, true); lost(); assert.equal((await vote(ANA, 1, false)).helpful, 1); soon(); await drain(); await copyNow(); await same(); assert.equal(await count("dir_review_helpful_votes where voter_id=$1 and active", [ANA]), 0);
  // Hidden while the vote is on its way: refused. Taking it back always arrives.
  lost(); await vote(ANA, 2); lost(); await react(ANA, 2); await admin(`select set_config('dir.review_moderation','on',false);update dir_reviews set moderation_status='hidden',moderation_reason='Prueba' where id='${R(2)}'`); soon(); await drain(); await copyNow(); await same(); assert.equal(await count("dir_review_helpful_votes where voter_id=$1 and active", [ANA]), 0); assert.equal(await count("review_reactions"), 0);
});

test("a vote or a reaction refused after it was said to be saved: whoever marked it hears it once, nobody else, and one that arrives leaves no note", async () => {
  const owed = () => sql("select owner,kind,review_id from refused_votes"), minuteOfVotes = () => { globalThis.__d1.sql.exec("update refused_votes set next=0"); return app.minuteOf.runVoteTells(async (q) => app.drainRoute.POST(q), { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }, {}); };
  await on(); await vote(ANA, 1); await react(ANA, 1); assert.deepEqual(owed(), []); assert.equal(await minuteOfVotes(), "empty");
  const hide = (n, v) => admin(`select set_config('dir.review_moderation','on',false);update dir_reviews set moderation_status='${v}',moderation_reason='Prueba' where id='${R(n)}'`);
  lost(); await vote(ANA, 2); lost(); await react(ANA, 2); await hide(2, "hidden"); soon(); await drain(); assert.deepEqual(owed().map((x) => [x.owner, x.kind, x.review_id]), [[ANA, "place", R(2)]]);
  await Promise.all([minuteOfVotes(), minuteOfVotes()]); assert.equal(await minuteOfVotes(), "empty"); const told = await notices(); assert.deepEqual(told.map((n) => [n.user_id, n.title]), [[ANA, "Su voto no se guardó"]]); assert.match(told[0].message, /^No pudimos guardar lo que marcó en una reseña de ".+"\. Abra el perfil e inténtelo de nuevo\.$/); assert.ok(!JSON.stringify(told).includes("Prueba"));
  // The same on the review of a professional.
  await start(); await on(); lost(); assert.equal((await send(app.react, EVA, { kind: "pro", reviewId: R(5), reaction: "gracias", on: true })).status, 200); await admin(`delete from reviews where id='${R(5)}'`); soon(); await drain(); assert.deepEqual(owed().map((x) => x.kind), ["pro"]); await minuteOfVotes(); assert.deepEqual((await notices()).map((n) => [n.user_id, n.title, n.data.link]), [[EVA, "Su voto no se guardó", "/buscar"]]);
  // Marked again, and it arrived: nothing to say.
  await start(); await on(); lost(); await vote(ANA, 2); await hide(2, "hidden"); soon(); await drain(); assert.equal(owed().length, 1); await hide(2, "published"); await copyNow(); assert.equal((await vote(ANA, 2)).status, 200); await minuteOfVotes(); assert.deepEqual([owed(), await notices()], [[], []]);
  // The account is deleted: its note goes too.
  await start(); await on(); lost(); await vote(ANA, 2); await hide(2, "hidden"); soon(); await drain(); assert.equal(owed().length, 1); await app.olvidarVotos(ANA); assert.deepEqual(owed(), []);
  // Without 0045: it is refused as before, and nothing is left waiting.
  await start(base.after, FILES.slice(0, -1)); await on(); lost(); await vote(ANA, 2); await hide(2, "hidden"); soon(); await drain(); assert.deepEqual(pending(), []); assert.equal(await app.minuteOf.runVoteTells(null, { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }, {}), "off"); await app.olvidarVotos(ANA);
});

test("switched off with a queue, in D1 or in the deployment: what was saved arrives, and the next one waits for it", async () => {
  await on(); lost(); await lugar(ANA); lost(); await profesional(ANA); set("scope", "off"); assert.equal((await lugar(ANA, { rating: 1, comment: "Mejor no" })).status, 503, "it waits for its turn"); age(); s.asked.length = 0;
  assert.equal((await lugar(ANA, { rating: 1, comment: "Mejor no" })).status, 200); assert.ok(usual("dir_review_submit")); assert.deepEqual([(await ofPlace(ANA)).comment, (await ofPlace(ANA)).revision, (await ofPro(ANA)).rating], ["Mejor no", 2, 4.5]); soon(); await minute(); await copyNow(); assert.deepEqual(pending(), []);
  set("scope", "all"); lost(); await profesional(ANA, { rating: 1, comment: "Nada bien" }); delete process.env[WRITE]; age(); assert.equal((await profesional(ANA, { rating: 3, comment: "Regular nada más" })).status, 200); assert.equal((await ofPro(ANA)).comment, "Regular nada más"); await drain(); assert.equal(state("leads"), "0"); soon(); await minute(); await copyNow(); await same();
});

test("refused, and done again with everything switched off: it is in the database, and nobody hears that it was not saved", async () => {
  const stop = `insert into moderation_restrictions(user_id,reason,expires_at,created_by) values('${ANA}','Motivo privado',now()+interval '1 day','${ADMIN}')`, hide = (v) => admin(`select set_config('dir.review_moderation','on',false);update dir_reviews set moderation_status='${v}',moderation_reason='Prueba' where id='${R(2)}'`);
  await on(); for (const f of [() => vote(ANA, 2), () => lugar(ANA), () => profesional(ANA)]) { lost(); await f(); } await hide("hidden"); await admin(stop); soon(); await drain(); assert.deepEqual([pending(), tells().length, sql("select 1 from refused_votes").length], [[], 2, 1]);
  await hide("published"); await admin("delete from moderation_restrictions"); SWITCHES.forEach((k) => delete process.env[k]);
  for (const r of [await vote(ANA, 2), await lugar(ANA, { rating: 2, comment: "Escrita otra vez" }), await profesional(ANA, { rating: 2, comment: "Escrita otra vez" })]) assert.equal(r.status, 200);
  soon(); globalThis.__d1.sql.exec("update refused_votes set next=0"); await minute(); await app.minuteOf.runVoteTells(async (q) => app.drainRoute.POST(q), { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }, {});
  assert.deepEqual((await notices()).filter((n) => n.user_id === ANA), []); assert.deepEqual([tells(), sql("select 1 from refused_votes")], [[], []]); assert.deepEqual([(await ofPlace(ANA)).comment, (await ofPro(ANA)).comment], ["Escrita otra vez", "Escrita otra vez"]);
});

test("an account that is deleted leaves nothing in D1, not even what was on its way", async () => {
  await on(); lost(); await lugar(ANA); lost(); await profesional(ANA); lost(); await vote(ANA, 1); age(20_000); const again = await app.olvidarVotos(ANA); assert.deepEqual([pending(), tells()], [[], []]);
  await admin(`delete from auth.users where id='${ANA}'`); await again(); await copyNow(); const dump = JSON.stringify(sql("select name from sqlite_master where type='table'").map(({ name }) => sql(`select * from "${name}"`))); assert.ok(!dump.includes("Buena atención") && !dump.includes("Trabajo muy bien"));
  // One that got there after the account was gone is refused.
  const r = await rpc("area_apply", { p_tables: ["dir_reviews", "pro_review_states"], p_writes: [{ k: "a", t: "dir_reviews", key: [ANA, CAFE], row: { id: uid(402), rating: 4, comment: "Todo bien", author_name_snapshot: "Ana" } }, { k: "b", t: "pro_review_states", key: [ANA, PRO], row: { id: uid(403), carried: { rating: 4, comment: "Todo bien", at: "2026-12-26T10:00:00+00:00" } } }], p_until: new Date(Date.now() + 9e3).toISOString() }); assert.deepEqual(r.results.map((x) => x.ok), [false, false]);
});

test("without 0044 or 905 the votes of professionals go on as before, only the service calls 905, and undoing it works", async () => {
  for (const [dir, files] of [[base.after, FILES.slice(0, -2)], [base.before, FILES]]) {
    await start(dir, files); SWITCHES.forEach((k) => { process.env[k] = "1"; }); for (const a of ["resenas", "votos"]) for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000; if ((await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t)).complete) break; }
    fresh(); set("leads", "1"); assert.equal((await app.votes.POST && (await lugar(ANA)).status), 200); assert.equal((await profesional(ANA)).status, 200); assert.equal((await vote(ANA, 1)).status, 200); assert.ok(await ofPlace(ANA));
    const other = await bundle("export * as v from './src/app/api/reviews/votos/route';"); s.asked.length = 0; assert.equal((await send(other.v, EVA, { reviewId: R(5), helpful: true })).status, 200); assert.ok(s.asked.includes("area_apply")); assert.deepEqual(pending(), []);
  }
  await start(); await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) for (const f of ["apply_dir_review_helpful_votes", "apply_review_reactions", "apply_dir_reviews", "apply_pro_review_states"]) assert.equal((await many(`select has_function_privilege('${role}','${f}(jsonb,jsonb)','execute') p`))[0].p, false);
  await s.pg.exec(read("docs/infra/rollback/905_reviews_from_d1.sql")); await s.pg.exec("set role service_role"); assert.equal((await lugar(ANA)).status, 200);
  assert.match(read("cloudflare-worker.js"), /runReviewTells\(handler\.fetch/); assert.match(read("src/lib/account-deletion/process.ts"), /await olvidarVotos\(request\.user_id\)/);
});
