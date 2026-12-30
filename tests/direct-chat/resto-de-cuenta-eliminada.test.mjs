// Run: node --test tests/direct-chat/resto-de-cuenta-eliminada.test.mjs
// Migration 819: vehicles and properties, requests of buyers, reports, photos and businesses never published, when the account is deleted. The real
// process of the site (src/lib/account-deletion/process.ts, 165, 166) over the real directory with 815 and 817, and the copies of 808 to 818, on an
// in-memory Postgres (PGlite). Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://demo.supabase.co";
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, [ANA, LUIS, EVA, NADA, ADMIN] = [1, 2, 3, 4, 9].map(uid), [AGENCY, SODA, HOUSES] = [101, 102, 103].map(uid), [DRAFT, SHARED, SIGNUP, OUT] = [111, 112, 113, 114].map(uid), hash = (n) => String(n).padStart(64, "0");
const SQL819 = readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/819_what_is_left_of_an_account.sql`).find((f) => existsSync(f)), "utf8"), UNDO = readFileSync("docs/infra/rollback/819_what_is_left_of_an_account.sql", "utf8");
const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
const ERASED = "Cuenta eliminada", GONE_TEXT = "[Contenido eliminado por solicitud del usuario]";
/** What Ana typed: none of it may stay, wherever it was repeated. */
const SECRETS = ["Carro de Ana", "Llamar a Ana", "ANA123", "JTDBR32E720ANA123", "9.911111", "Barrio de Ana", "1-234567-ANA", "SJ-998877", "Foto de Ana", "Ana Solano", "ana@correo.test", "8888-1111", "Mensaje de Ana", "Reporte resuelto de Ana", "Soda de Ana", "soda-de-ana", "Portón de Ana", "2222-1111", "dueno@ana.test"];
console.error = console.warn = () => {};

/** The tables of the rest of the site that the deletion goes through, with only the columns it names. */
const REST = {
  moderation_restrictions: "user_id uuid,expires_at timestamptz",   professionals: "id uuid primary key,profile_id uuid,business_name text", bookings: "id uuid,client_id uuid,professional_id uuid", projects: "id uuid,client_id uuid", proposals: "id uuid,professional_id uuid,project_id uuid", job_posts: "id uuid,employer_id uuid,employer_profile_id uuid", employer_profiles: "id uuid,profile_id uuid",
  job_applications: "id uuid,applicant_id uuid,job_id uuid,resume_url text,status text,cv_file_path text,letter_file_path text", professional_offers: "id uuid,professional_id uuid", professional_activity: "id uuid,professional_id uuid", professional_follows: "id uuid,follower_id uuid,professional_id uuid",
  reviews: "id uuid primary key,client_id uuid references profiles(id) on delete cascade,professional_id uuid,moderation_status text", reports: "id uuid,reported_client_id uuid,professional_id uuid,professional_slug text,professional_name text,reporter_professional_id uuid,reporter_email text,reason text",
  support_tickets: "id uuid,user_id uuid,name text,email text,subject text,detail text,message text,handled_by uuid,handled_by_name text", support_ticket_messages: "sender_id uuid,sender_name text,body text,ticket_id uuid", support_messages: "user_id uuid,name text,email text,subject text,message text",
  direct_conversations: "id uuid,client_id uuid,professional_profile_id uuid,professional_id uuid,status text", direct_messages: "id uuid,conversation_id uuid,attachment_urls jsonb,sender_id uuid,voice_key text", whatsapp_contact_followups: "id uuid,client_id uuid,professional_id uuid", interaction_events: "viewer_user_id uuid", saved_items: "item_type text,item_id uuid",
  provider_verification_log: "admin_id uuid,admin_name text", subscription_payments: "recorded_by uuid,reviewed_by uuid,note text",
  notifications: "id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text]))",
};
// ── The process of the site, with its database and its files replaced ──
const STUBS = {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "server-only": "", "@/lib/contact/first": "", "@/lib/data-d1": "export const refreshAreas=async()=>{globalThis.__copied++;};export const areaRead=()=>false,queryArea=async()=>null,areaWrite=()=>false,settleArea=async()=>true,writeLed=(a,o,c,w)=>w();", "@/lib/r2-storage": "export const deleteR2Object=async()=>{};",
  "@/lib/cache/professional-revision": "export const invalidateProfessionalCache=async()=>{};", "@/lib/push/notify": "export const sendNotificationPush=async()=>{};", cloudinary: "export const v2={};",
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{PLACE_PHOTOS:globalThis.__r2}});",
};
const out = await build({ stdin: { contents: "export * from './src/lib/account-deletion/process';export * from './src/lib/data-d1/tables';", resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [{ name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined)); b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} }] });
const file = join(mkdtempSync(join(tmpdir(), "resto-de-cuenta-")), "app.mjs"); writeFileSync(file, out.outputFiles[0].text); const app = await import(file);

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create schema storage;
   create table auth.users(id uuid primary key,email text);create table storage.objects(bucket_id text,name text,owner_id text);
   create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.who',true),'')::uuid$$;create function auth.role() returns text language sql as $$select 'service_role'::text$$;
   create table profiles(id uuid primary key references auth.users on delete cascade,full_name text,email text,role text default 'client',is_disabled boolean default false,disabled_reason text,disabled_at timestamptz,updated_at timestamptz);
   ${Object.entries(REST).map(([t, c]) => `create table ${t}(${c})`).join(";")};
   create function content_is_held(text,uuid) returns boolean language sql as 'select false';create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["165", "166", "270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(migration(n));
  await pg.exec(readFileSync("docs/pro/sql/vehicles-catalog-local.sql", "utf8")); await pg.exec(migration("310").split("-- ===== dir-listing-photos-bucket-local.sql")[0]); for (const n of ["590", "599"]) await pg.exec(migration(n));
  // The tables of 808 that belong to the rest of the site, with the columns the deletion names.
  const extra = { user_action_audit: "entity_owner_user_id uuid,actor_role text,entity_table text,entity_id text,request_method text,request_path text,request_host text,request_ip text,user_agent text,referer text,before_data jsonb,after_data jsonb,metadata jsonb,actor_user_id uuid" };
  for (const [, t] of migration("808").matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) { await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`); for (const c of (extra[t] ?? "").split(/,(?=\w+ )/).filter(Boolean)) await pg.exec(`alter table ${t} add column if not exists ${c}`); }
  for (const n of ["808", "809", "810", "811", "812", "813", "814", "815", "816", "817", "818", "906"]) await pg.exec(migration(n));
  await pg.exec("alter table notifications drop constraint notifications_type_check;update dir_claim_settings set sms_enabled=true;grant all on all tables in schema public to service_role");
  await pg.exec(Object.entries({ [ANA]: "Ana Solano", [LUIS]: "Luis Mora", [EVA]: "Eva Rojas", [NADA]: "Nadie Más", [ADMIN]: "Equipo" }).map(([id, name], i) => `insert into auth.users values('${id}','p${i}@correo.test');insert into profiles(id,full_name,email) values('${id}','${name}','p${i}@correo.test')`).join(";"));
  await pg.exec([[AGENCY, "agencia", "vehicle_dealer"], [SODA, "soda-luis", "restaurant"], [HOUSES, "casas", "real_estate"]].map(([id, slug, v]) => `insert into dir_places(id,slug,name,vertical_id,status,email) values('${id}','${slug}','Negocio ${slug}','${v}','published','dueno@${slug}.test');insert into dir_field_provenance(place_id,field,source_id,observed_at,action_id,recorded_at) values('${id}','email','osm','2026-01-01','${uid(700)}','2026-01-01')`).join(";"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

const open = []; after(() => Promise.all(open.map((pg) => pg.close().catch(() => {}))));
/** The directory of Ana, Luis and Eva, made with the functions that the site calls. */
async function site({ sql = SQL819, fill = true } = {}) {
  const pg = new PGlite({ loadDataDir: base }), j = async (q, args) => (await pg.query(q, args)).rows[0]?.j; open.push(pg);
  let n = 0; const act = () => uid(9000 + ++n), rpc = (name, ...args) => j(`select ${name}(${args.map((_, i) => `$${i + 1}`)}) j`, args);
  const all = async (t, order = "id") => (await pg.query(`select to_jsonb(x) j from ${t} x order by ${order}`)).rows.map((r) => r.j), row = async (t, id) => j(`select to_jsonb(x) j from ${t} x where id=$1`, [id]);
  const code = async (who, id, slug) => { await rpc("dir_claim_open", who, { actionId: act(), claimId: id, slug, method: "email_listed" }); await rpc("dir_claim_send_code", who, { actionId: act(), claimId: id, codeHash: hash(1) }); await rpc("dir_claim_verify_code", who, { actionId: act(), claimId: id, codeHash: hash(1) }); };
  const helper = (owner, placeId, userId) => rpc("dir_place_manager_mutate", owner, { actionId: act(), placeId, action: "add", userId });
  const files = async (bucket, dir, id) => { for (const size of [1600, 800, 320]) await pg.query("insert into storage.objects values($1,$2,null)", [bucket, `${dir}/${id}/${size}.webp`]); }, paths = (dir, id) => ({ path1600: `${dir}/${id}/1600.webp`, path800: `${dir}/${id}/800.webp`, path320: `${dir}/${id}/320.webp` });
  const listing = async (who, id, { vertical = "vehiculos", placeId, publish = true, words = "Carro de" } = {}) => {
    const mine = who === ANA, revision = async () => (await row("dir_listings", id)).revision, model = await j("select jsonb_build_object('makeId',make_id,'modelId',id) j from ref_vehicle_models where active order by id limit 1");
    await rpc("dir_listing_mutate", who, { action: "create", actionId: act(), listingId: id, revision: 0, listing: { vertical, sellerKind: placeId ? "business" : "private", ...(placeId ? { placeId } : {}), title: `${words} ${mine ? "Ana" : "otra persona"}`, description: mine ? "Llamar a Ana por las tardes" : "Se vende en buen estado", priceMinor: 500000000, currency: "CRC", adminArea1: "San José", adminArea2: "Escazú", locality: mine ? "Barrio de Ana" : "Centro", lat: mine ? 9.911111 : 9.92, lng: -84.1 },
      ...(vertical === "vehiculos" ? { vehicle: { ...model, year: 2015, condition: "used", platePrivate: mine ? "ANA123" : "XYZ789", vinPrivate: mine ? "JTDBR32E720ANA123" : "JTDBR32E720XYZ789" } } : { property: { operation: "sale", propertyType: "house", cadastralPlanPrivate: mine ? "SJ-998877" : "SJ-111111", folioRealPrivate: mine ? "1-234567-ANA" : "1-111111" } }) });
    for (let k = 0; k < 4; k++) { const mid = uid(Number(id.slice(-4)) * 10 + k); await rpc("dir_listing_media_mutate", who, { action: "add", actionId: act(), listingId: id, media: { id: mid, sha256: hash(Number(id.slice(-4)) * 10 + k), width: 1600, height: 1200, ...paths("dir-listings", mid), exifStripped: true, altEs: mine ? "Foto de Ana" : "Foto" } }); await files("dir-listing-photos", "dir-listings", mid); }
    if (publish) await rpc("dir_listing_mutate", who, { action: "status", actionId: act(), listingId: id, revision: await revision(), status: "published" });
    return (await row("dir_listings", id)).public_code;
  };
  const request = (who, id, listingCode) => rpc("dir_listing_request_create", who, listingCode, { requestId: id, kind: "interest", name: who === ANA ? "Ana Solano" : "Eva Rojas", phone: who === ANA ? "8888-1111" : "8888-3333", email: who === ANA ? "ana@correo.test" : "eva@correo.test", message: who === ANA ? "Mensaje de Ana" : "Mensaje de Eva" });
  const photo = async (who, id, slug, store = "supabase", caption = who === ANA ? "Foto de Ana" : "Foto de otra persona") => { await rpc("dir_place_photo_add", who, null, { actionId: act(), mediaId: id, slug, caption, sha256: hash(id.slice(-4)), width: 1600, height: 1200, ...paths("dir-places", id), url: `https://site.test/api/fotos-lugar/${id}`, store }); if (store === "supabase") await files("dir-place-photos", "dir-places", id); };
  const draft = (who, id, claimId, name, slug) => rpc("dir_place_owner_create", who, { actionId: act(), placeId: id, claimId, place: { slug, vertical: "restaurant", name, adminArea1: "Alajuela", adminArea2: "Grecia", adminArea3: "Barrio de Ana", addressLine: "Portón de Ana", lat: 9.911111, lng: -84.2, phone: "2222-1111", email: "dueno@ana.test" }, hours: [{ weekday: 1, opens: "08:00", closes: "17:00" }] });
  const status = async (id, to) => rpc("dir_place_mutate", ADMIN, { action: "status", actionId: act(), placeId: id, revision: (await row("dir_places", id)).revision, status: to });
  const s = { pg, j, rpc, act, all, row, code, helper, listing, request, photo, draft, status, codes: {} };
  if (sql) await pg.exec(sql);
  if (fill) {
    await code(LUIS, uid(501), "soda-luis"); await code(ANA, uid(502), "agencia"); await helper(ANA, AGENCY, LUIS); await code(LUIS, uid(503), "casas"); await helper(LUIS, HOUSES, ANA);
    s.codes = { own: await listing(ANA, uid(601)), property: await listing(ANA, uid(602), { vertical: "inmuebles", words: "Casa y Carro de" }), shared: await listing(ANA, uid(603), { placeId: AGENCY }), draft: await listing(ANA, uid(604), { publish: false, placeId: AGENCY }), luis: await listing(LUIS, uid(605), { placeId: AGENCY }), sold: await listing(ANA, uid(606), { placeId: AGENCY }) };
    await rpc("dir_listing_mutate", ANA, { action: "status", actionId: act(), listingId: uid(606), revision: (await row("dir_listings", uid(606))).revision, status: "sold" });
    await rpc("dir_listing_moderate", ADMIN, { action: "suspend", actionId: act(), listingId: uid(604), revision: (await row("dir_listings", uid(604))).revision, note: "Motivo del equipo" });
    await request(EVA, uid(701), s.codes.own); await request(ANA, uid(702), s.codes.luis); await request(EVA, uid(703), s.codes.luis);
    for (const [id, who, name] of [[801, EVA, "Eva Rojas"], [802, LUIS, "Luis Mora"]]) await rpc("dir_review_submit", who, { actionId: act(), reviewId: uid(id), slug: "agencia", revision: 0, rating: 4, comment: "Buena atención", authorName: name }).catch(async (e) => { if (who !== LUIS) throw e; await rpc("dir_review_submit", EVA, { actionId: act(), reviewId: uid(id), slug: "soda-luis", revision: 0, rating: 4, comment: "Rica comida", authorName: "Eva Rojas" }); });
    const flag = (who, id, review, message) => rpc("dir_review_flag_create", who, { flagId: uid(id), reviewId: uid(review), reason: "other", message });
    await flag(ANA, 811, 802, "Reporte abierto"); await flag(ANA, 812, 801, "Reporte resuelto de Ana"); await flag(LUIS, 813, 801, "Reporte de Luis"); await rpc("dir_admin_review_moderate", ADMIN, { actionId: act(), reviewId: uid(801), target: "review", decision: "hide", reason: "Motivo del equipo", expectedStatus: "published" });
    await rpc("dir_question_ask", EVA, { actionId: act(), questionId: uid(821), slug: "soda-luis", body: "¿Tienen parqueo?", authorName: "Eva Rojas" }); await rpc("dir_question_ask", EVA, { actionId: act(), questionId: uid(822), slug: "soda-luis", body: "¿Abren los domingos?", authorName: "Eva Rojas" });
    for (const [who, id, target, message] of [[ANA, 831, 821, "Reporte abierto"], [ANA, 832, 822, "Reporte resuelto de Ana"], [LUIS, 833, 822, "Reporte de Luis"]]) await pg.query("insert into dir_qa_flags(id,target_kind,target_id,reporter_id,reason,message) values($1,'question',$2,$3,'other',$4)", [uid(id), uid(target), who, message]);
    await rpc("dir_admin_qa_moderate", ADMIN, { actionId: act(), targetKind: "question", targetId: uid(822), decision: "hide", reason: "Motivo del equipo", expectedStatus: "published" });
    // Photos: as a visitor (approved, waiting, refused and in the other store), as the business, and those of others.
    await photo(ANA, uid(901), "soda-luis"); await photo(ANA, uid(902), "soda-luis"); await photo(ANA, uid(903), "soda-luis", "r2"); await photo(ANA, uid(904), "soda-luis"); await photo(ANA, uid(905), "agencia", "supabase", "Entrada del negocio"); await photo(EVA, uid(906), "soda-luis"); await photo(LUIS, uid(907), "soda-luis");
    const decide = (id, decision, extra = {}) => rpc("dir_admin_photo_moderate", ADMIN, { actionId: act(), mediaId: uid(id), decision, expectedStatus: "pending", ...extra }); await decide(901, "approve"); await decide(903, "approve"); await decide(904, "reject", { reason: "Motivo del equipo" }); await decide(906, "approve");
    await rpc("dir_place_photo_flag_create", ANA, { flagId: uid(841), mediaId: uid(906), reason: "other", message: "Reporte abierto" });
    // Businesses: never published, with another person, waiting for the team, and published and later withdrawn.
    await draft(ANA, DRAFT, uid(511), "Soda de Ana", "soda-de-ana"); await rpc("dir_owner_phone_send_code", ANA, { placeId: DRAFT, codeHash: hash(2) }); await pg.query("insert into dir_place_about(place_id,about,updated_by) values($1,'Portón de Ana',$2)", [DRAFT, ANA]); await pg.query("insert into dir_place_order_links(place_id,channel,value,updated_by) values($1,'phone','2222-1111',$2)", [DRAFT, ANA]); await pg.query("insert into dir_place_order_link_history(place_id,revision,channel,value,actor_id,action_id) values($1,1,'phone','2222-1111',$2,$3)", [DRAFT, ANA, act()]);
    await rpc("dir_place_mutate", ADMIN, { action: "update", actionId: act(), placeId: DRAFT, revision: (await row("dir_places", DRAFT)).revision, place: { addressLine: "Portón de Ana, 2" } });
    await pg.exec("set session_replication_role=replica;update dir_place_claims set created_at=created_at-interval '2 days';set session_replication_role=origin");
  }
  return s;
}
/** The part of supabase-js that the process uses. */
function client(s, { removeFails = false } = {}) {
  const from = (table) => {
    const where = [], args = []; let cols = "*", set = null, single = false;
    const q = { select(c) { cols = c; return q; }, eq(c, v) { args.push(v); where.push(`${c}=$${args.length}`); return q; }, neq(c, v) { args.push(v); where.push(`${c}<>$${args.length}`); return q; }, not(c) { where.push(`${c} is not null`); return q; }, or() { where.push("false"); return q; }, in(c, v) { args.push(v); where.push(`${c}::text=any($${args.length}::text[])`); return q; }, order: () => q, limit: () => q, range: () => q,
      single() { single = true; return q; }, maybeSingle() { single = true; return q; }, update(v) { set = v; return q; },
      async run() { try { const w = where.length ? ` where ${where.join(" and ")}` : ""; if (set) { await s.pg.query(`update ${table} set ${Object.entries(set).map(([k, v]) => { args.push(v); return `${k}=$${args.length}`; })}${w}`, args); return { data: null, error: null }; } const { rows } = await s.pg.query(`select ${cols} from ${table}${w}`, args); return { data: single ? rows[0] ?? null : rows, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } }, then: (a, b) => q.run().then(a, b) };
    return q;
  };
  return { from, storage: { from: (bucket) => ({ remove: async (names) => { if (removeFails) return { error: { message: "storage is down" } }; await s.pg.query("delete from storage.objects where bucket_id=$1 and name=any($2)", [bucket, names]); return { error: null }; } }) },
    rpc: async (name, args) => { const values = Object.values(args); try { const { rows } = await s.pg.query(`select * from ${name}(${values.map((_, i) => `$${i + 1}`)})`, values); return { data: name.endsWith("leftovers") ? Object.values(rows[0])[0] : rows, error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; } } };
}
const ask = async (s, who) => { await s.pg.exec(`set app.who='${who}'`); return s.rpc("request_my_account_deletion"); };
// Also when it is suspended (906).
async function close(s, who, options) { await s.pg.exec(`insert into moderation_restrictions values('${who}','infinity')`); const id = await ask(s, who); globalThis.__copied = 0; globalThis.__r2 = { gone: [], delete: async (keys) => { if (options?.r2Fails) throw new Error("R2 is down"); globalThis.__r2.gone.push(...keys); } }; globalThis.__db = client(s, options); return app.processAccountDeletion(id); }
const KEPT = [["dir_listings"], ["dir_listing_vehicle", "listing_id"], ["dir_listing_property", "listing_id"], ["dir_listing_media"], ["dir_listing_history"], ["dir_listing_actions", "action_id"], ["dir_listing_sellers", "profile_id"], ["dir_listing_requests"], ["dir_review_flags"], ["dir_qa_flags"], ["dir_place_media_flags"], ["dir_reports"], ["dir_place_media"], ["dir_places"], ["dir_place_history"], ["dir_place_actions", "action_id"], ["dir_moderation_log"], ["dir_place_about", "place_id"], ["dir_place_order_links", "place_id"], ["dir_place_order_link_history"], ["dir_field_provenance"], ["dir_place_hours", "place_id"]];
const everything = async (s) => { const r = {}; for (const [t, order] of KEPT) r[t] = await s.all(t, order); return r; };
const traces = (all) => { const text = JSON.stringify(all); return SECRETS.filter((x) => text.includes(x)); }, pick = (rows, id) => rows.find((r) => r.id === uid(id));
const names = async (s) => (await s.pg.query("select distinct split_part(name,'/',2) n from storage.objects order by 1")).rows.map((r) => Number(r.n.slice(-6)));

test("before 819 all of it stays; the site already works with the new process", async () => {
  const s = await site({ sql: null }), was = await everything(s); assert.deepEqual(traces(was), SECRETS); assert.deepEqual(await close(s, ANA), { status: "completed" });
  const now = await everything(s); for (const t of ["dir_listings", "dir_listing_vehicle", "dir_listing_history", "dir_listing_actions", "dir_listing_requests", "dir_review_flags", "dir_qa_flags", "dir_place_media"]) assert.deepEqual(now[t], was[t], t);
});

test("the documents that others sent to the jobs of the account leave with it, also those of a client who hires; nobody else's", async () => {
  const s = await site({ fill: false }), paper = (who, n) => `${who}/postulaciones/${uid(n)}/cv.pdf`;
  await s.pg.exec(`insert into professionals(id,profile_id) values('${uid(41)}','${ANA}'),('${uid(42)}','${EVA}');insert into employer_profiles values('${uid(43)}','${ANA}');
   insert into job_posts(id,employer_id,employer_profile_id) values('${uid(51)}','${uid(41)}',null),('${uid(52)}',null,'${uid(43)}'),('${uid(53)}','${uid(42)}',null);
   ${[[61, 51], [62, 52], [63, 53]].map(([n, on]) => `insert into job_applications(id,applicant_id,job_id,status,cv_file_path) values('${uid(n)}','${LUIS}','${uid(on)}','submitted','${paper(LUIS, n)}');insert into storage.objects values('professional-cvs','${paper(LUIS, n)}','${LUIS}')`).join(";")}`);
  assert.deepEqual(await close(s, ANA), { status: "completed" });
  assert.deepEqual((await s.pg.query("select name from storage.objects where bucket_id='professional-cvs'")).rows.map((r) => r.name), [paper(LUIS, 63)]);
});

test("with 819, nothing that the person typed is left; what is of others and of the businesses stays", async () => {
  const s = await site(), was = await everything(s); assert.deepEqual(traces(was), SECRETS, "applying it erases nothing by itself");
  assert.deepEqual(await close(s, ANA), { status: "completed" }); assert.equal(globalThis.__copied, 1); const now = await everything(s); assert.deepEqual(traces(now), []); assert.deepEqual(await s.all("dir_account_leftovers", "part"), []);
  // Vehicles and properties.
  const mine = now.dir_listings.filter((l) => l.seller_profile_id === ANA); assert.deepEqual(mine.map((l) => [l.id, l.status]), [[601, "archived"], [602, "archived"], [603, "archived"], [604, "archived"], [606, "sold"]].map(([n, x]) => [uid(n), x]));
  for (const l of mine) assert.deepEqual([l.title, l.description, l.lat, l.lng, l.locality, l.admin_area_1, l.admin_area_2], [ERASED, null, null, null, null, "San José", "Escazú"]);
  for (const c of Object.values(s.codes)) assert.equal((await s.rpc("dir_listing_public", c)) !== null, c === s.codes.luis); assert.deepEqual((await s.all("dir_listing_pages")).map((p) => p.code), [s.codes.luis], "out of the copy"); assert.equal((await s.all("dir_listing_photo_files")).length, 4);
  for (const t of ["dir_listings", "dir_listing_media", "dir_listing_requests"]) for (const r of was[t]) if ((r.seller_profile_id ?? r.uploaded_by) === LUIS || r.id === uid(703)) assert.deepEqual(pick(now[t], Number(r.id.slice(-6))), r, t);
  assert.ok(now.dir_listing_media.filter((m) => m.uploaded_by === ANA).every((m) => m.status === "removed" && m.sort === null && m.alt_es === null)); assert.ok(JSON.stringify(now.dir_listing_history).includes("Motivo del equipo")); assert.equal(now.dir_listing_history.length, was.dir_listing_history.length + 4); assert.equal(now.dir_listing_actions.length, was.dir_listing_actions.length);
  for (const [i, h] of was.dir_listing_history.entries()) if (h.listing_id === uid(605)) assert.deepEqual(now.dir_listing_history[i], h); for (const a of was.dir_listing_actions) if (a.actor_id !== ANA) assert.deepEqual(now.dir_listing_actions.find((x) => x.action_id === a.action_id), a);
  // Requests: the one received and the one sent.
  for (const id of [701, 702]) { const r = pick(now.dir_listing_requests, id); assert.deepEqual([r.name, r.phone, r.message, r.status, r.email], [ERASED, null, null, "closed", "eliminada@anonimo.invalid"]); } const inbox = await s.rpc("dir_listing_request_owner_list", LUIS, "vehiculos"); assert.deepEqual(inbox.items.map((r) => r.name).sort(), [ERASED, "Eva Rojas"].sort()); assert.equal(inbox.open, 1);
  // Reports.
  for (const [t, opened, closed, luis] of [["dir_review_flags", 811, 812, 813], ["dir_qa_flags", 831, 832, 833]]) { assert.deepEqual([pick(now[t], opened).message, pick(now[t], opened).reporter_id, pick(now[t], opened).status], ["Reporte abierto", null, "open"]); assert.deepEqual([pick(now[t], closed).message, pick(now[t], closed).reporter_id], [null, null]); assert.deepEqual(pick(now[t], luis), pick(was[t], luis)); }
  assert.deepEqual([now.dir_place_media_flags[0].message, now.dir_place_media_flags[0].reporter_id], ["Reporte abierto", null]);
  // Photos.
  assert.deepEqual(now.dir_place_media.map((m) => [Number(m.id.slice(-6)), m.status, m.caption]), [[901, "removed", null], [902, "removed", null], [903, "removed", null], [904, "removed", null], [905, "active", "Entrada del negocio"], [906, "active", "Foto de otra persona"], [907, "active", "Foto de otra persona"]]);
  assert.deepEqual(await names(s), [905, 906, 907, 6050, 6051, 6052, 6053]); assert.deepEqual(globalThis.__r2.gone, [1600, 800, 320].map((x) => `demo.supabase.co/dir-places/${uid(903)}/${x}.webp`)); assert.equal(pick(now.dir_place_media, 904).moderation_reason, "Motivo del equipo");
  assert.deepEqual((await s.rpc("dir_place_photos_public", "soda-luis")).map((p) => p.id).sort(), [906, 907].map(uid));
  // The business that was never published, and the others.
  const p = pick(now.dir_places, 111); assert.deepEqual([p.status, p.name, p.claim_status, p.phone, p.email, p.address_line, p.lat, p.admin_area_2, p.vertical_id], ["removed", ERASED, "unclaimed", null, null, null, null, "Grecia", "restaurant"]); assert.match(p.slug, /^eliminado-[0-9a-f]{32}$/); assert.equal(await s.rpc("dir_place_public", p.slug), null);
  for (const id of [AGENCY, SODA, HOUSES]) for (const k of ["name", "slug", "email", "status", "claim_status"]) assert.equal(now.dir_places.find((x) => x.id === id)[k], was.dir_places.find((x) => x.id === id)[k], `${id} ${k}`);
  for (const t of ["dir_place_history", "dir_moderation_log", "dir_place_actions", "dir_field_provenance"]) assert.ok(now[t].length >= was[t].length, t); assert.deepEqual(now.dir_moderation_log.map((l) => l.reason), was.dir_moderation_log.map((l) => l.reason));
  for (const h of was.dir_place_history) if (h.place_id !== DRAFT) assert.deepEqual(now.dir_place_history.find((x) => x.id === h.id), h);
});

test("the listings stop being public when the deletion is asked, even if the files take longer; and a retry finishes", async () => {
  const s = await site(), shown = async () => (await s.all("dir_listing_pages")).length; assert.equal(await shown(), 4); await assert.rejects(close(s, ANA, { removeFails: true }), /Storage/);
  assert.equal(await shown(), 1); assert.equal(await s.rpc("dir_listing_public", s.codes.own), null); assert.equal((await s.row("dir_listings", uid(601))).title, "Carro de Ana", "nothing is erased until the files are gone"); assert.equal((await s.row("dir_listings", uid(604))).status, "suspended");
  await assert.rejects(close(s, ANA, { r2Fails: true }), /R2 is down/); assert.equal(await s.j("select status j from account_deletion_requests"), "failed"); assert.deepEqual(await close(s, ANA), { status: "completed" }); assert.deepEqual(traces(await everything(s)), []);
  // An account that the team disables for another reason keeps its listings.
  await s.pg.exec(`update profiles set is_disabled=true,disabled_reason='otra' where id='${LUIS}'`); assert.equal(await shown(), 1);
});

test("the copy is told of every listing that leaves", async () => {
  const s = await site(); await s.pg.exec("select area_sync_changes('anuncios')"); await s.pg.exec("delete from area_sync_log"); await close(s, ANA);
  const noted = (await s.pg.query("select distinct k from area_sync_log where tbl='dir_listing_pages'")).rows.map((r) => JSON.parse(r.k)[0]); for (const id of [601, 602, 603]) assert.ok(noted.includes(uid(id)), String(id));
});

test("every account can be deleted: with nothing, in any order, the last of a business, and with an empty directory", async () => {
  const s = await site(), was = await everything(s); assert.deepEqual(await close(s, NADA), { status: "completed" }); assert.deepEqual(await everything(s), was);
  for (const who of [LUIS, ANA, EVA, ADMIN]) { assert.deepEqual(await close(s, who), { status: "completed" }, who); assert.deepEqual(await s.all("dir_account_leftovers", "part"), [], who); }
  assert.equal(await s.j("select count(*)::int j from profiles"), 0); assert.deepEqual((await s.all("dir_listings")).map((l) => l.status), ["archived", "archived", "archived", "archived", "archived", "sold"]); assert.deepEqual((await s.all("dir_places")).filter((p) => p.status !== "published").map((p) => p.id), [DRAFT]); assert.deepEqual(await names(s), [905, 907], "the photos of the businesses");
  const empty = await site({ fill: false }); for (const who of [ANA, NADA]) assert.deepEqual(await close(empty, who), { status: "completed" });
});

test("a business with someone else, one that was published and one that waits for the team", async () => {
  const s = await site({ fill: false });
  await s.draft(ANA, SHARED, uid(512), "Soda de Ana y Luis", "soda-compartida"); await s.helper(ANA, SHARED, LUIS);
  await s.rpc("dir_place_self_signup", ANA, { actionId: s.act(), placeId: SIGNUP, claimId: uid(513), method: "hacienda_juridica", evidence: { hacienda: { cedula: "3101123456", officialName: "Ana Solano S.A.", score: 1, matched: true, provider: "hacienda_api", checkedAt: "2026-01-01" } }, place: { slug: "soda-en-espera", vertical: "restaurant", name: "Soda en espera de Ana", adminArea1: "Alajuela", adminArea2: "Grecia", phone: "2222-1111" } });
  await s.draft(ANA, OUT, uid(514), "Soda publicada", "soda-publicada"); await s.status(OUT, "published"); await s.status(OUT, "hidden");
  const was = await s.all("dir_places"); assert.deepEqual(await close(s, ANA), { status: "completed" }); const now = await s.all("dir_places"), of = (rows, id) => { const p = rows.find((x) => x.id === id); return [p.name, p.status, p.phone]; };
  for (const id of [SHARED, OUT]) assert.deepEqual(of(now, id), of(was, id)); assert.deepEqual(of(now, SIGNUP), [ERASED, "removed", null]); assert.equal(now.find((p) => p.id === SHARED).claim_status, "claimed");
  // The last person of the shared one.
  assert.deepEqual(await close(s, LUIS), { status: "completed" }); assert.deepEqual(of(await s.all("dir_places"), SHARED), [ERASED, "removed", null]); assert.deepEqual(of(await s.all("dir_places"), OUT), of(was, OUT)); assert.deepEqual(await s.all("dir_account_leftovers", "part"), []);
});

test("a part that fails does not stop the deletion nor the other parts, and is finished later", async () => {
  const s = await site(); await s.pg.exec("create function broken() returns trigger language plpgsql as $$begin raise exception 'broken';end $$;create trigger broken before update on dir_listing_vehicle for each row execute function broken()");
  assert.deepEqual(await close(s, ANA), { status: "completed" }); const left = await s.all("dir_account_leftovers", "part"); assert.deepEqual(left.map((l) => [l.profile_id, l.part, l.code]), [[ANA, "listings", "P0001"]]); assert.equal((await s.all("dir_listing_pages")).length, 1, "already closed"); assert.equal(pick(await s.all("dir_places"), 111).name, ERASED); assert.equal(pick(await s.all("dir_listing_requests"), 702).name, ERASED);
  await s.pg.exec("drop trigger broken on dir_listing_vehicle"); assert.deepEqual(await close(s, NADA), { status: "completed" }); assert.deepEqual(await s.all("dir_account_leftovers", "part"), []); assert.deepEqual(traces(await everything(s)), []);
});

test("the text of an open report leaves when the team resolves it, and only without its person", async () => {
  const s = await site(); await s.pg.query("insert into dir_reports(id,place_id,kind,message,contact_email,reporter_id,input_hash) values($1,$2,'other','Reporte abierto','p0@correo.test',$3,$4),($5,$2,'other','Reporte de Luis',null,$6,$4)", [uid(851), SODA, ANA, hash(3), uid(852), LUIS]); await close(s, ANA);
  await s.rpc("dir_admin_review_moderate", ADMIN, { actionId: s.act(), reviewId: uid(802), target: "review", decision: "dismiss", reason: "Motivo", expectedStatus: "published" }); await s.rpc("dir_admin_qa_moderate", ADMIN, { actionId: s.act(), targetKind: "question", targetId: uid(821), decision: "dismiss", reason: "Motivo", expectedStatus: "published" }); await s.rpc("dir_admin_photo_moderate", ADMIN, { actionId: s.act(), mediaId: uid(906), decision: "dismiss", expectedStatus: "approved" });
  for (const id of [851, 852]) await s.rpc("dir_report_resolve", ADMIN, { actionId: s.act(), reportId: uid(id), decision: "reject" });
  assert.deepEqual([pick(await s.all("dir_review_flags"), 811), pick(await s.all("dir_qa_flags"), 831), pick(await s.all("dir_place_media_flags"), 841)].map((f) => [f.message, f.status]), Array(3).fill([null, "dismissed"])); assert.deepEqual((await s.all("dir_reports")).map((r) => r.message), [GONE_TEXT, "Reporte de Luis"]); assert.equal(pick(await s.all("dir_review_flags"), 813).message, "Reporte de Luis");
});

test("the history cannot be changed in any other way, and the browser roles reach none of this", async () => {
  const s = await site(), no = (sql) => assert.rejects(s.pg.exec(sql), /immutable|never|final/, sql); const strip = "before=dir_listing_without_person(before),after=dir_listing_without_person(after)", FLAG = "reporter_id=null,visitor_hash=repeat('a',64),input_hash=repeat('0',64)";
  await no(`update dir_listing_history set ${strip} where listing_id='${uid(601)}'`); await no(`update dir_listing_actions set input=dir_listing_without_person(input),result=dir_listing_without_person(result) where actor_id='${ANA}'`); await no(`update dir_review_flags set ${FLAG} where id='${uid(811)}'`); await no(`update dir_qa_flags set reporter_id=null where id='${uid(831)}'`); await no(`update dir_moderation_log set after=after-'caption' where kind='photo'`); await no(`update dir_place_history set before=dir_snapshot_without_place(before),after=dir_snapshot_without_place(after) where place_id='${DRAFT}'`);
  await assert.rejects(s.rpc("dir_account_erase", ANA), /still exists/); await close(s, ANA);
  await no(`update dir_listing_history set ${strip} where listing_id='${uid(605)}'`); await no(`update dir_listing_history set after='{}' where listing_id='${uid(601)}'`); await no(`update dir_listing_actions set result='{}' where actor_id='${ANA}'`); await no(`update dir_moderation_log set reason='otra'`); await no(`update dir_moderation_log set after='{}' where kind='photo'`); await no(`update dir_place_history set after='{}' where place_id='${DRAFT}'`); await no(`update dir_place_history set actor_id='${EVA}' where place_id='${DRAFT}'`); await no(`update dir_review_flags set message='otra' where id='${uid(811)}'`); await no(`update dir_qa_flags set message='otra' where id='${uid(831)}'`);
  for (const t of ["dir_listing_history", "dir_listing_actions", "dir_place_history", "dir_moderation_log", "dir_place_actions", "dir_review_flags", "dir_qa_flags", "dir_place_order_link_history"]) await no(`delete from ${t}`);
  const mine = (await s.pg.query("select oid::regprocedure::text f from pg_proc where pronamespace='public'::regnamespace and (proname like 'dir\\_account\\_%' or proname in('dir_rest_ends_with_account','dir_listings_close_with_account','dir_erasure_guard','dir_report_text_ends','dir_receipt_without_place','dir_listing_without_person','dir_place_is_erased','account_deletion_place_photos','account_deletion_storage_objects'))")).rows.map((r) => r.f); assert.equal(mine.length, 17);
  for (const f of mine) for (const role of ["anon", "authenticated"]) assert.equal(await s.j("select has_function_privilege($1,$2,'execute') j", [role, f]), false, `${role} ${f}`);
  for (const f of mine.filter((x) => /^dir_account_(erase|close)/.test(x) && !x.includes("leftovers"))) assert.equal(await s.j("select has_function_privilege('service_role',$1,'execute') j", [f]), false, f); assert.equal(await s.j("select has_function_privilege('service_role','dir_account_erase_leftovers()','execute') j"), true); for (const role of ["anon", "authenticated"]) assert.equal(await s.j("select has_table_privilege($1,'dir_account_leftovers','select') j", [role]), false);
});

test("the site keeps working as its own role, applied twice and undone", async () => {
  const s = await site(); await s.pg.exec(SQL819); await s.pg.exec("set role service_role"); await s.rpc("dir_listing_mutate", LUIS, { action: "status", actionId: s.act(), listingId: uid(605), revision: (await s.row("dir_listings", uid(605))).revision, status: "reserved" }); await s.photo(EVA, uid(908), "soda-luis", "r2"); await s.rpc("dir_admin_photo_moderate", ADMIN, { actionId: s.act(), mediaId: uid(908), decision: "approve", expectedStatus: "pending" }); await s.pg.exec("reset role"); await close(s, ANA); await s.pg.exec(UNDO);
  const bodies = async (x) => Object.fromEntries((await x.pg.query("select p.oid::regprocedure::text f,prosrc b from pg_proc p where pronamespace='public'::regnamespace")).rows.map((r) => [r.f, r.b])), triggers = async (x) => (await x.pg.query("select pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal order by 1")).rows.map((r) => r.d); const plain = await site({ sql: null, fill: false }); assert.deepEqual(await bodies(s), await bodies(plain), "every function is the one of before"); assert.deepEqual(await triggers(s), await triggers(plain));
  const was = (await everything(s)).dir_listings; await close(s, LUIS); assert.deepEqual((await everything(s)).dir_listings, was); await s.pg.exec(SQL819); assert.deepEqual(await close(s, EVA), { status: "completed" }); assert.deepEqual(await s.all("dir_account_leftovers", "part"), []);
});
