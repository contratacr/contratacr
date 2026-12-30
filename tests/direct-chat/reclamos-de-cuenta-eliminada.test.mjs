// Run: node --test tests/direct-chat/reclamos-de-cuenta-eliminada.test.mjs
// Migration 817: the claims, the permissions and what a person wrote in the directory, when the account is deleted. The real process of the site
// (src/lib/account-deletion/process.ts, 165, 166) over the real directory, on an in-memory Postgres (PGlite). Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, [ANA, LUIS, EVA, NADA, GONE, ADMIN] = [1, 2, 3, 4, 5, 9].map(uid);
const SQL817 = readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/817_claims_end_with_the_account.sql`).find((f) => existsSync(f)), "utf8"), UNDO = readFileSync("docs/infra/rollback/817_claims_end_with_the_account.sql", "utf8");
const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"), hash = (c) => c.repeat(64);
const ERASED = "Cuenta eliminada", GONE_TEXT = "[Contenido eliminado por solicitud del usuario]";
/** What Ana typed or was sent: none of it may stay. */
const SECRETS = ["Ana Solano", "ana@cinco.test", "Nota de Ana", "3101123456", hash("c"), hash("d"), "Comentario de Ana", "Pregunta de Ana", "Respuesta de Ana", "patente", "a***@cinco.test"];
const PLACES = { uno: 101, dos: 102, tres: 103, cuatro: 104, cinco: 105, seis: 106, siete: 107, diez: 110 }, at = (slug) => uid(PLACES[slug]);
console.error = console.warn = () => {};

/** The tables of the rest of the site that the deletion goes through, with only the columns it names. */
const REST = {
  professionals: "id uuid,profile_id uuid,business_name text", employer_profiles: "id uuid,profile_id uuid", bookings: "id uuid,client_id uuid,professional_id uuid", projects: "id uuid,client_id uuid", proposals: "id uuid,professional_id uuid,project_id uuid", job_posts: "id uuid,employer_profile_id uuid,employer_id uuid",
  job_applications: "id uuid,applicant_id uuid,job_id uuid,resume_url text", professional_offers: "id uuid,professional_id uuid", professional_activity: "id uuid,professional_id uuid", professional_follows: "id uuid,follower_id uuid,professional_id uuid",
  reviews: "id uuid primary key,client_id uuid references profiles(id) on delete cascade,professional_id uuid,moderation_status text", reports: "id uuid,reported_client_id uuid,professional_id uuid,professional_slug text,professional_name text,reporter_professional_id uuid,reporter_email text,reason text",
  support_tickets: "id uuid,user_id uuid,name text,email text,subject text,detail text,message text,handled_by uuid,handled_by_name text", support_ticket_messages: "sender_id uuid,sender_name text,body text,ticket_id uuid", support_messages: "user_id uuid,name text,email text,subject text,message text",
  direct_conversations: "id uuid,client_id uuid,professional_profile_id uuid,professional_id uuid,status text", direct_messages: "id uuid,conversation_id uuid,attachment_urls jsonb,sender_id uuid,voice_key text", whatsapp_contact_followups: "id uuid,client_id uuid,professional_id uuid", interaction_events: "viewer_user_id uuid", saved_items: "item_type text,item_id uuid",
  category_suggestions: "suggested_by uuid,suggested_name text,approved boolean", insurers: "suggested_by uuid,suggested_name text,approved boolean", provider_verification_log: "admin_id uuid,admin_name text", subscription_payments: "recorded_by uuid,reviewed_by uuid,note text",
  user_action_audit: "actor_user_id uuid,entity_owner_user_id uuid,actor_role text,entity_table text,entity_id text,request_method text,request_path text,request_host text,request_ip text,user_agent text,referer text,before_data jsonb,after_data jsonb,metadata jsonb",
  notifications: "id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text]))",
};
const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create schema storage;
   create table auth.users(id uuid primary key,email text);create table storage.objects(bucket_id text,name text,owner_id text);
   create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.who',true),'')::uuid$$;create function auth.role() returns text language sql as $$select 'service_role'::text$$;
   create table profiles(id uuid primary key references auth.users on delete cascade,full_name text,email text,role text default 'client',is_disabled boolean default false,disabled_reason text,disabled_at timestamptz,updated_at timestamptz);
   ${Object.entries(REST).map(([t, c]) => `create table ${t}(${c})`).join(";")};
   create function content_is_held(text,uuid) returns boolean language sql as 'select false';create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["165", "166", "270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "815"]) await pg.exec(migration(n));
  await pg.exec("alter table notifications drop constraint notifications_type_check;update dir_claim_settings set sms_enabled=true;grant all on all tables in schema public to service_role");
  const names = { [ANA]: "Ana Solano", [LUIS]: "Luis Mora", [EVA]: "Eva Rojas", [NADA]: "Nadie Más", [ADMIN]: "Equipo" };
  await pg.exec(Object.entries(names).map(([id, name], i) => `insert into auth.users values('${id}','p${i}@correo.test');insert into profiles(id,full_name,email) values('${id}','${name}','p${i}@correo.test')`).join(";"));
  await pg.exec(Object.entries(PLACES).map(([slug, n]) => `insert into dir_places(id,slug,name,vertical_id,status,email,website,phone) values('${uid(n)}','${slug}','Soda ${slug}','restaurant','published','dueno@${slug}.test','https://${slug}.test','2222-${n}0');insert into dir_field_provenance(place_id,field,source_id,observed_at,action_id,recorded_at) select '${uid(n)}',f,'osm','2026-01-01','${uid(700 + n)}','2026-01-01' from unnest(array['email','website']) f`).join(";"));
  await pg.exec([["marca-a", 601], ["marca-b", 602], ["marca-c", 603], ["marca-luis", 604]].map(([slug, n]) => `insert into dir_brands(id,slug,name,website) values('${uid(n)}','${slug}','${slug}','https://${slug}.test')`).join(";"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

const open = []; after(() => Promise.all(open.map((pg) => pg.close().catch(() => {}))));
/** The whole directory of Ana, made with the functions that the site calls. */
async function site({ sql = SQL817, fill = true } = {}) {
  const pg = new PGlite({ loadDataDir: base }), j = async (q, args) => (await pg.query(q, args)).rows[0]?.j; open.push(pg);
  let n = 0; const note = (who) => (who === ANA ? "Nota de Ana" : "Nota de otra persona"), sent = (who) => hash(who === ANA ? "c" : "b"), act = () => uid(9000 + ++n), rpc = (name, ...args) => j(`select ${name}(${args.map((_, i) => `$${i + 1}`)}) j`, args);
  const all = async (t, order = "id") => (await pg.query(`select to_jsonb(x) j from ${t} x order by ${order}`)).rows.map((r) => r.j), row = async (t, id) => j(`select to_jsonb(x) j from ${t} x where id=$1`, [id]);
  const place = async (slug) => { const p = await row("dir_places", at(slug)); return [p.claim_status, p.verification_level]; };
  /** The limit of claims a day is not what is tested. */
  const older = () => pg.exec("set session_replication_role=replica;update dir_place_claims set created_at=created_at-interval '2 days';update dir_brand_claims set created_at=created_at-interval '2 days';set session_replication_role=origin");
  const upload = async (who, id, kind = "municipal_license") => { const path = `dir-claims/${id}/${who === ANA ? "patente" : "papel"}-${kind}.pdf`; await rpc("dir_claim_upload_record", who, { claimId: id, path, kind, mime: "application/pdf", size: 10, sha256: hash("e") }); await pg.query("insert into storage.objects values('dir-claim-documents',$1,null)", [path]); return { kind, path }; };
  const documents = async (who, id, slug, extra = {}) => rpc("dir_claim_open_reviewed", who, { actionId: act(), claimId: id, slug, method: "document_review", note: note(who), evidence: { documents: [await upload(who, id)] }, ...extra });
  const code = async (who, id, slug, finish = true, extra = { method: "email_listed" }) => { await rpc("dir_claim_open", who, { actionId: act(), claimId: id, slug, ...extra }); await rpc("dir_claim_send_code", who, { actionId: act(), claimId: id, codeHash: sent(who) }); if (finish) await rpc("dir_claim_verify_code", who, { actionId: act(), claimId: id, codeHash: sent(who) }); };
  const decide = (id, decision) => rpc("dir_admin_claim_decide", ADMIN, { actionId: act(), claimId: id, decision, reason: "Revisado por el equipo" });
  const brandClaim = async (who, id, slug, decision) => { const d = await upload(who, id, "legal_personhood"); await rpc("dir_brand_claim_open", who, { actionId: act(), claimId: id, brandSlug: slug, documents: [d], note: note(who) }); if (decision) await rpc("dir_admin_brand_claim_decide", ADMIN, { actionId: act(), claimId: id, decision, reason: "Revisado por el equipo" }); };
  const review = async (who, id, slug, name, comment, rating) => rpc("dir_review_submit", who, { actionId: act(), reviewId: id, slug, revision: 0, rating, comment, authorName: name });
  const ask = (who, id, slug, name, body) => rpc("dir_question_ask", who, { actionId: act(), questionId: id, slug, body, authorName: name }), answer = (who, id, q, name, body) => rpc("dir_answer_post", who, null, { actionId: act(), answerId: id, questionId: q, body, authorName: name });
  const s = { pg, j, rpc, act, all, row, place, older, upload, documents, code, decide, brandClaim, review, ask, answer };
  if (fill) {
    await documents(ANA, uid(501), "uno"); await decide(uid(501), "approve"); // alone, verified by the team
    await code(ANA, uid(502), "dos"); await rpc("dir_place_manager_mutate", ANA, { actionId: act(), placeId: at("dos"), action: "add", userId: LUIS }); // with a manager
    await code(LUIS, uid(503), "tres"); await documents(ANA, uid(504), "tres", { dispute: true }); await older(); // asks for the one of another person
    await code(EVA, uid(505), "cuatro"); await rpc("dir_place_manager_mutate", EVA, { actionId: act(), placeId: at("cuatro"), action: "add", userId: ANA }); // is a manager
    await code(ANA, uid(506), "cinco", false, { method: "email_domain", email: "ana@cinco.test", note: "Nota de Ana" }); // waits for the code
    await code(ANA, uid(507), "seis"); await documents(EVA, uid(508), "seis", { dispute: true }); // another person asks for hers
    await code(ANA, uid(509), "siete"); await older();
    await rpc("dir_claim_open_reviewed", ANA, { actionId: act(), claimId: uid(510), slug: "diez", method: "hacienda_juridica", note: "Nota de Ana", evidence: { hacienda: { cedula: "3101123456", officialName: "Ana Solano S.A.", score: 1, matched: true, provider: "hacienda_api", checkedAt: "2026-01-01" } } }); await decide(uid(510), "reject");
    await rpc("dir_place_owner_create", ANA, { actionId: act(), placeId: uid(108), claimId: uid(511), place: { slug: "ocho-nueva", vertical: "restaurant", name: "Soda Ocho", adminArea1: "Alajuela", adminArea2: "Grecia", phone: "2222-1080" } }); await rpc("dir_owner_phone_send_code", ANA, { placeId: uid(108), codeHash: hash("d") }); // never published
    await upload(ANA, uid(599)); // a document of a claim that was never sent
    await brandClaim(ANA, uid(521), "marca-a", "approve"); await brandClaim(ANA, uid(522), "marca-b"); await brandClaim(ANA, uid(523), "marca-c", "reject"); await brandClaim(LUIS, uid(524), "marca-luis", "approve");
    await review(ANA, uid(801), "tres", "Ana Solano", "Comentario de Ana", 1); await review(EVA, uid(802), "tres", "Eva Rojas", "Muy buena atención", 5); await rpc("dir_review_reply_write", LUIS, null, { actionId: act(), reviewId: uid(801), reply: "Gracias por escribir", replyRevision: 0 });
    await review(ANA, uid(803), "diez", "Ana Solano", "Comentario de Ana, ya oculto", 2); await rpc("dir_admin_review_moderate", ADMIN, { actionId: act(), reviewId: uid(803), target: "review", decision: "hide", reason: "Motivo del equipo", expectedStatus: "published" });
    await review(EVA, uid(804), "uno", "Eva Rojas", "Volveremos", 4); await rpc("dir_review_reply_write", ANA, null, { actionId: act(), reviewId: uid(804), reply: "Los esperamos", replyRevision: 0 });
    await ask(ANA, uid(811), "tres", "Ana Solano", "Pregunta de Ana"); await answer(LUIS, uid(821), uid(811), "Soda tres", "Sí, todos los días"); await ask(EVA, uid(812), "tres", "Eva Rojas", "¿Tienen parqueo?"); await answer(ANA, uid(822), uid(812), "Ana Solano", "Respuesta de Ana"); await answer(LUIS, uid(823), uid(812), "Soda tres", "Sí, al frente");
    await ask(EVA, uid(813), "uno", "Eva Rojas", "¿Abren los domingos?"); await answer(ANA, uid(824), uid(813), "Soda uno", "De ocho a cinco"); await answer(ANA, uid(825), uid(813), "Ana Solano", "También los feriados");
    await pg.exec(`insert into notifications(user_id,type,title,message,data) values('${ANA}','dir_message_received','Aviso','Para Ana','{}'),('${EVA}','dir_message_received','Aviso','Para Eva','{}');insert into storage.objects values('dir-claim-documents','dir-claims/${uid(508)}/otro.pdf',null)`);
    // An account that was deleted before today: its claim and its permission stayed as they were.
    await pg.exec(`set session_replication_role=replica;insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${uid(109)}','nueve','Soda nueve','restaurant','published','claimed');insert into dir_place_claims(id,place_id,claimant_id,method,status,contact_email,note,expires_at,resolved_at) values('${uid(590)}','${uid(109)}','${GONE}','email_domain','approved','vieja@nueve.test','Nota vieja',now(),now());insert into dir_place_managers(id,place_id,user_id,role,claim_id,granted_by) values('${uid(591)}','${uid(109)}','${GONE}','owner','${uid(590)}','${GONE}');set session_replication_role=origin`);
  }
  if (sql) await pg.exec(sql);
  return s;
}

// ── The process of the site, with its database and its files replaced ──
const STUBS = {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "server-only": "", "@/lib/contact/first": "", "@/lib/data-d1": "export const refreshAreas=async()=>{globalThis.__copied++;};export const areaRead=()=>false,queryArea=async()=>null,areaWrite=()=>false,settleArea=async()=>true,writeLed=(a,o,c,w)=>w();", "@/lib/r2-storage": "export const deleteR2Object=async()=>{};",
  "@/lib/cache/professional-revision": "export const invalidateProfessionalCache=async()=>{};", "@/lib/push/notify": "export const sendNotificationPush=async()=>{};", cloudinary: "export const v2={};",
};
const out = await build({ stdin: { contents: "export * from './src/lib/account-deletion/process'", resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [{ name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : a.path === "@opennextjs/cloudflare" ? { path: a.path, external: true } : undefined)); b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} }] });
const file = join(mkdtempSync(join(tmpdir(), "cuenta-eliminada-")), "app.mjs"); writeFileSync(file, out.outputFiles[0].text); const app = await import(file);
/** The part of supabase-js that the process uses. */
function client(s, { removeFails = false } = {}) {
  const from = (table) => {
    const where = [], args = []; let cols = "*", set = null, single = false;
    const q = { select(c) { cols = c; return q; }, eq(c, v) { args.push(v); where.push(`${c}=$${args.length}`); return q; }, neq(c, v) { args.push(v); where.push(`${c}<>$${args.length}`); return q; }, not(c) { where.push(`${c} is not null`); return q; }, or() { where.push("false"); return q; },
      single() { single = true; return q; }, maybeSingle() { single = true; return q; }, update(v) { set = v; return q; },
      async run() { try { const w = where.length ? ` where ${where.join(" and ")}` : ""; if (set) { await s.pg.query(`update ${table} set ${Object.entries(set).map(([k, v]) => { args.push(v); return `${k}=$${args.length}`; })}${w}`, args); return { data: null, error: null }; } const { rows } = await s.pg.query(`select ${cols} from ${table}${w}`, args); return { data: single ? rows[0] ?? null : rows, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } }, then: (a, b) => q.run().then(a, b) };
    return q;
  };
  return { from, storage: { from: (bucket) => ({ remove: async (names) => { if (removeFails) return { error: { message: "storage is down" } }; await s.pg.query("delete from storage.objects where bucket_id=$1 and name=any($2)", [bucket, names]); return { error: null }; } }) },
    rpc: async (name, { p_request_id }) => { try { const { rows } = await s.pg.query(`select * from ${name}($1)`, [p_request_id]); return { data: rows, error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; } } };
}
async function close(s, who, options) { await s.pg.exec(`set app.who='${who}'`); const id = await s.rpc("request_my_account_deletion"); globalThis.__copied = 0; globalThis.__db = client(s, options); return app.processAccountDeletion(id); }
const HISTORY = [["dir_place_claims"], ["dir_place_managers"], ["dir_brand_claims"], ["dir_brand_managers"], ["dir_reviews"], ["dir_questions"], ["dir_answers"], ["dir_place_actions", "action_id"], ["dir_claim_uploads", "path"], ["dir_place_phone_checks", "place_id"], ["dir_places"], ["dir_brands"], ["dir_place_history"], ["dir_brand_history"], ["dir_moderation_log"], ["dir_place_claim_events"]];
const everything = async (s) => Object.fromEntries(await (async () => { const r = []; for (const [t, order] of HISTORY) r.push([t, await s.all(t, order)]); return r; })());
const traces = (all) => { const { dir_places: _p, ...rest } = all, text = JSON.stringify(rest); return SECRETS.filter((x) => text.includes(x)); };
const same = (now, was, of, ids) => { for (const id of ids) assert.deepEqual(now[of].find((r) => r.id === id), was[of].find((r) => r.id === id), `${of} ${id}`); };

test("before 817, the deletion leaves the claims, the permissions, the documents and the names", async () => {
  const s = await site({ sql: null }), was = await everything(s); assert.deepEqual(await close(s, ANA), { status: "completed" });
  assert.equal(await s.j("select count(*)::int j from profiles where id=$1", [ANA]), 0); assert.deepEqual(await everything(s), was); assert.deepEqual(traces(was), SECRETS); assert.deepEqual(await s.place("siete"), ["claimed", "claimed"]);
  assert.equal(await s.j("select count(*)::int j from storage.objects"), 9);
});

test("with 817, the account ends with all of it; the businesses and what is of others stay", async () => {
  const s = await site(), was = await everything(s); assert.deepEqual(traces(was), SECRETS, "applying it erases nothing by itself"); assert.equal(was.dir_place_managers.length, 10);
  assert.deepEqual(await close(s, ANA), { status: "completed" }); assert.equal(globalThis.__copied, 1); const now = await everything(s); assert.deepEqual(traces(now), []);
  // Claims: withdrawn if they were open, and without anything typed.
  const mine = now.dir_place_claims.filter((c) => c.claimant_id === ANA); assert.deepEqual(mine.map((c) => [c.id, c.status]), [[501, "approved"], [502, "approved"], [504, "withdrawn"], [506, "withdrawn"], [507, "approved"], [509, "approved"], [510, "rejected"], [511, "approved"]].map(([n, x]) => [uid(n), x]));
  for (const c of mine) { const before = was.dir_place_claims.find((x) => x.id === c.id); assert.deepEqual([c.contact_email, c.note, c.evidence, c.otp_hash, c.otp_expires_at], [null, null, {}, null, null]); for (const k of ["place_id", "method", "created_at", "is_dispute", "reviewed_by", "decision_reason"]) assert.equal(c[k], before[k], k); assert.ok(c.resolved_at); }
  same(now, was, "dir_place_claims", [503, 505, 508, 590].map(uid)); assert.deepEqual(now.dir_place_phone_checks, []); assert.deepEqual(now.dir_claim_uploads.map((u) => u.uploader_id).sort(), [LUIS, EVA].sort());
  assert.deepEqual((await s.pg.query("select name from storage.objects order by 1")).rows.map((r) => r.name), [`dir-claims/${uid(508)}/otro.pdf`, `dir-claims/${uid(508)}/papel-municipal_license.pdf`, `dir-claims/${uid(524)}/papel-legal_personhood.pdf`]);
  // Permissions, and what each business is afterwards.
  assert.deepEqual(now.dir_place_managers.filter((m) => m.user_id === ANA).map((m) => [m.status, m.revoke_reason]), Array(6).fill(["revoked", "left"])); assert.deepEqual(now.dir_place_managers.filter((m) => m.status === "active").map((m) => [m.place_id, m.user_id, m.role]).sort(), [[at("dos"), LUIS, "manager"], [at("tres"), LUIS, "owner"], [at("cuatro"), EVA, "owner"], [uid(109), GONE, "owner"]].sort());
  const states = {}; for (const p of now.dir_places) states[p.slug] = [p.claim_status, p.verification_level, p.status];
  assert.deepEqual(states, { uno: ["unclaimed", "verified", "published"], dos: ["claimed", "claimed", "published"], tres: ["claimed", "claimed", "published"], cuatro: ["claimed", "claimed", "published"], cinco: ["unclaimed", "unverified", "published"], seis: ["disputed", "claimed", "published"], siete: ["unclaimed", "unverified", "published"], diez: ["unclaimed", "unverified", "published"], "ocho-nueva": ["unclaimed", "unverified", "draft"], nueve: ["claimed", "unverified", "published"] });
  for (const p of now.dir_places) { const before = was.dir_places.find((x) => x.id === p.id); for (const k of ["name", "phone", "email", "website", "attributes", "vertical_id"]) assert.deepEqual(p[k], before[k], `${p.slug} ${k}`); }
  // Brands.
  assert.deepEqual(now.dir_brands.map((b) => [b.slug, b.claim_status, b.website]), [["marca-a", "unclaimed"], ["marca-b", "unclaimed"], ["marca-c", "unclaimed"], ["marca-luis", "claimed"]].map(([b, c]) => [b, c, `https://${b}.test`])); assert.deepEqual(now.dir_brand_claims.map((c) => [c.status, c.documents.length, c.note]), [["approved", 0, null], ["withdrawn", 0, null], ["rejected", 0, null], ["approved", 1, "Nota de otra persona"]]);
  assert.deepEqual(now.dir_brand_managers.map((m) => [m.user_id, m.status]), [[ANA, "revoked"], [LUIS, "active"]].sort((a, b) => now.dir_brand_managers.findIndex((m) => m.user_id === a[0]) - now.dir_brand_managers.findIndex((m) => m.user_id === b[0])));
  // What was already in the history is the same: only new rows, and the receipts of Ana without what she typed.
  for (const t of ["dir_place_history", "dir_brand_history", "dir_moderation_log", "dir_place_claim_events"]) assert.deepEqual(now[t].slice(0, was[t].length), was[t], t);
  assert.equal(now.dir_place_actions.length, was.dir_place_actions.length); for (const [i, a] of now.dir_place_actions.entries()) if (a.actor_id !== ANA) assert.deepEqual(a, was.dir_place_actions[i]);
  assert.deepEqual((await s.all("notifications")).map((n) => n.user_id), [EVA]);
});

test("reviews, questions and answers leave with the account, as the reviews of a professional do; what the business said stays", async () => {
  const s = await site(); await s.pg.exec(`insert into reviews values('${uid(901)}','${ANA}','${uid(900)}','published'),('${uid(902)}','${EVA}','${uid(900)}','published')`);
  const read = async (slug) => ({ reviews: (await s.rpc("dir_place_reviews_public", slug, null)).items.map((r) => [r.name, r.comment, r.ownerReply?.text ?? null]), rating: await s.j("select jsonb_build_array(rating_avg,rating_count) j from dir_places where slug=$1", [slug]), questions: (await s.rpc("dir_place_questions_public", slug)).items.map((q) => [q.name, q.body, q.answers.map((a) => [a.name, a.body, a.isOwner])]) });
  const uno = await read("uno"), was = await everything(s); assert.equal((await read("tres")).reviews.length, 2); assert.deepEqual((await read("tres")).rating, [3, 2]); await close(s, ANA); const now = await everything(s);
  assert.deepEqual((await s.all("reviews")).map((r) => r.id), [uid(902)]);
  assert.deepEqual(await read("tres"), { reviews: [["Eva Rojas", "Muy buena atención", null]], rating: [5, 1], questions: [["Eva Rojas", "¿Tienen parqueo?", [["Soda tres", "Sí, al frente", true]]]] });
  uno.questions[0][2][1][0] = "Soda uno"; assert.deepEqual(await read("uno"), uno, "the answers and replies of the business"); same(now, was, "dir_answers", [821, 823, 824].map(uid)); same(now, was, "dir_reviews", [802, 804].map(uid)); same(now, was, "dir_questions", [812, 813].map(uid));
  assert.deepEqual(now.dir_reviews.filter((r) => r.author_id === ANA).map((r) => [r.author_name_snapshot, r.comment, r.moderation_status, r.moderation_reason, r.rating]), [[ERASED, GONE_TEXT, "hidden", ERASED, 1], [ERASED, GONE_TEXT, "hidden", "Motivo del equipo", 2]]);
  assert.deepEqual([now.dir_questions[0], now.dir_answers.find((a) => a.id === uid(822))].map((r) => [r.author_name_snapshot, r.body, r.status]), Array(2).fill([ERASED, GONE_TEXT, "hidden"]));
  // Nobody publishes them again.
  await assert.rejects(s.rpc("dir_admin_review_moderate", ADMIN, { actionId: s.act(), reviewId: uid(801), target: "review", decision: "restore", reason: "Por error", expectedStatus: "hidden" }), /final/); for (const [targetKind, id] of [["question", 811], ["answer", 822]]) await assert.rejects(s.rpc("dir_admin_qa_moderate", ADMIN, { actionId: s.act(), targetKind, targetId: uid(id), decision: "restore", reason: "Por error", expectedStatus: "hidden" }), /final/);
  // The team still moderates the rest.
  await s.rpc("dir_admin_review_moderate", ADMIN, { actionId: s.act(), reviewId: uid(802), target: "review", decision: "hide", reason: "Motivo", expectedStatus: "published" }); await s.rpc("dir_admin_qa_moderate", ADMIN, { actionId: s.act(), targetKind: "answer", targetId: uid(824), decision: "hide", reason: "Motivo", expectedStatus: "published" });
});

test("another person claims what was left, and a dispute without an owner ends in a business without one", async () => {
  const s = await site(); await close(s, ANA); await s.older();
  for (const [slug, n] of [["siete", 551], ["uno", 552], ["cinco", 553]]) { await s.code(EVA, uid(n), slug); assert.equal((await s.place(slug))[0], "claimed", slug); }
  await s.brandClaim(EVA, uid(561), "marca-a", "approve"); await s.brandClaim(EVA, uid(562), "marca-b", "approve"); assert.equal((await s.rpc("dir_brand_manager_read", EVA)).length, 2);
  await s.decide(uid(508), "reject"); assert.deepEqual(await s.place("seis"), ["unclaimed", "unverified"]); await s.older(); await s.code(LUIS, uid(554), "seis"); assert.deepEqual(await s.place("seis"), ["claimed", "claimed"]);
  // With an owner, a refused dispute leaves the business as it was.
  await s.documents(EVA, uid(555), "tres", { dispute: true }); await s.decide(uid(555), "reject"); assert.equal((await s.place("tres"))[0], "claimed");
  // Only a manager is left in "dos": still claimed, nobody is made an owner, and whoever owns it can ask for it.
  await assert.rejects(s.rpc("dir_claim_open", EVA, { actionId: s.act(), claimId: uid(556), slug: "dos", method: "email_listed" }), /already claimed/); await s.documents(EVA, uid(557), "dos", { dispute: true }); await s.decide(uid(557), "approve"); assert.equal((await s.all("dir_place_managers")).find((m) => m.place_id === at("dos") && m.status === "active").user_id, EVA);
});

test("an approved dispute after the owner left gives the business to whoever asked", async () => {
  const s = await site(); await close(s, ANA); await s.decide(uid(508), "approve"); assert.deepEqual(await s.place("seis"), ["claimed", "verified"]);
});

test("every account can be deleted: with nothing, only with a part, an employee or a manager, and the second of a business", async () => {
  const s = await site(), was = await everything(s); assert.deepEqual(await close(s, NADA), { status: "completed" }); assert.deepEqual(await everything(s), was);
  for (const who of [LUIS, EVA, ANA, ADMIN]) assert.deepEqual(await close(s, who), { status: "completed" }, who); assert.equal(await s.j("select count(*)::int j from profiles"), 0); assert.deepEqual((await s.all("dir_place_managers")).filter((m) => m.status === "active").map((m) => m.user_id), [GONE]);
  assert.deepEqual((await s.all("dir_places")).filter((p) => p.claim_status !== "unclaimed").map((p) => p.slug), ["nueve"]); assert.equal(await s.j("select count(*)::int j from storage.objects where name not like '%otro.pdf'"), 0);
  const empty = await site({ fill: false }); for (const who of [ANA, NADA]) assert.deepEqual(await close(empty, who), { status: "completed" });
});

test("a removed business, a brand that joined another one and a retry do not stop it", async () => {
  const s = await site(); await s.pg.exec(`set session_replication_role=replica;update dir_places set status='removed' where slug in('uno','cinco');update dir_brands set status='merged',merged_into='${uid(604)}' where slug='marca-a';update dir_brands set status='hidden' where slug='marca-b';set session_replication_role=origin`);
  await assert.rejects(close(s, ANA, { removeFails: true }), /Storage dir-claim-documents/); assert.equal(await s.j("select status j from account_deletion_requests"), "failed"); assert.equal((await s.place("siete"))[0], "claimed", "nothing changes until the files are gone");
  assert.deepEqual(await close(s, ANA), { status: "completed" }); assert.deepEqual(traces(await everything(s)), []); assert.ok((await s.all("dir_brand_managers")).filter((m) => m.user_id === ANA).every((m) => m.status === "revoked"));
});

test("the history cannot be changed in any other way", async () => {
  const s = await site(), no = (sql) => assert.rejects(s.pg.exec(sql), /immutable|never|final|only move|changes only|managed by|violates check/, sql); await close(s, ANA);
  const REVIEW = `moderation_status='hidden',moderation_reason='x-x',author_name_snapshot='${ERASED}',comment='${GONE_TEXT}'`, QA = `status='hidden',moderation_reason='x-x',author_name_snapshot='${ERASED}',body='${GONE_TEXT}'`;
  // Of an account that exists.
  await no(`update dir_place_claims set note=null,evidence='{}' where id='${uid(508)}'`); await no(`update dir_place_claims set evidence='{}',note=null where id='${uid(503)}'`); await no(`update dir_brand_claims set documents='[]',note=null where id='${uid(524)}'`); await no(`update dir_reviews set ${REVIEW} where id='${uid(802)}'`); await no(`update dir_questions set ${QA} where id='${uid(812)}'`); await no(`update dir_answers set ${QA} where id='${uid(823)}'`); await no(`delete from dir_claim_uploads where uploader_id='${EVA}'`);
  await no(`update dir_place_actions set input=dir_receipt_without_person(input),result=dir_receipt_without_person(result) where actor_id='${EVA}'`); await no(`update dir_answers set author_name_snapshot='Soda tres 2' where id='${uid(823)}'`);
  // Of one that no longer exists, anything else.
  await no(`update dir_place_claims set status='approved' where id='${uid(504)}'`); await no(`update dir_place_claims set decision_reason='otra' where claimant_id='${ANA}'`); await no(`update dir_place_claims set note='otra' where claimant_id='${ANA}'`); await no(`update dir_brand_claims set status='open' where claimant_id='${ANA}'`); await no(`update dir_reviews set moderation_status='published' where author_id='${ANA}'`); await no(`update dir_reviews set owner_reply='otra' where author_id='${ANA}'`);
  await no(`update dir_questions set body='Otra pregunta' where author_id='${ANA}'`); await no(`update dir_answers set body='Otra respuesta' where author_id='${ANA}'`); await no(`update dir_answers set author_name_snapshot='Otro nombre' where author_id='${ANA}' and is_owner`); await no(`update dir_place_actions set result='{}' where actor_id='${ANA}'`); await no(`update dir_place_managers set status='active',revoked_at=null,revoke_reason=null where user_id='${ANA}'`);
  for (const t of ["dir_place_claims", "dir_brand_claims", "dir_place_managers", "dir_reviews", "dir_questions", "dir_answers", "dir_place_actions", "dir_place_history", "dir_brand_history", "dir_place_claim_events", "dir_moderation_log"]) await no(`delete from ${t}`);
  // An open claim still needs its e-mail and its documents.
  await no(`insert into dir_place_claims(id,place_id,claimant_id,method,expires_at) values('${uid(570)}','${at("uno")}','${EVA}','email_domain',now())`); await no(`insert into dir_brand_claims(id,brand_id,claimant_id,documents) values('${uid(571)}','${uid(603)}','${EVA}','[]')`);
  for (const f of ["dir_claims_end_with_account()", "dir_claim_uploads_guard()", "dir_receipt_without_person(jsonb)", "dir_place_without_manager(uuid,uuid,uuid)", "account_deletion_storage_objects(uuid)"]) for (const role of ["anon", "authenticated"]) assert.equal(await s.j("select has_function_privilege($1,$2,'execute') j", [role, f]), false, `${role} ${f}`);
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`set role ${role}`); for (const t of ["dir_place_claims", "dir_claim_uploads", "dir_place_managers"]) await assert.rejects(s.pg.query(`select * from ${t}`), /permission denied/); await s.pg.exec("reset role"); }
});

test("the site keeps working as its own role, applied twice and undone", async () => {
  const s = await site(); await s.pg.exec("set role service_role"); await s.decide(uid(508), "reject"); await s.pg.exec("reset role"); await s.pg.exec(SQL817); await close(s, ANA); await s.pg.exec(UNDO);
  const bodies = async (x) => Object.fromEntries((await x.pg.query("select p.oid::regprocedure::text f,prosrc b from pg_proc p where pronamespace='public'::regnamespace")).rows.map((r) => [r.f, r.b])); const plain = await site({ sql: null, fill: false }); assert.deepEqual(await bodies(s), await bodies(plain), "every function is the one of before");
  await s.older(); await s.code(EVA, uid(551), "siete"); await s.documents(LUIS, uid(552), "uno"); await s.decide(uid(552), "approve"); await assert.rejects(s.pg.exec("delete from dir_claim_uploads"), /immutable/);
  const eva = (await everything(s)).dir_reviews; await close(s, EVA); assert.deepEqual((await everything(s)).dir_reviews, eva); await s.pg.exec(SQL817); assert.deepEqual(await close(s, LUIS), { status: "completed" });
});
