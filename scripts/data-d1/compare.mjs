// Compares every row of the copies in D1 with Supabase: quantity and content of each column (docs/infra/areas-d1.md). It only
// reads, and prints quantities, never a row: these tables carry e-mail addresses and the audit.
//
//   node scripts/data-d1/compare.mjs --bench
//       rehearsal: an in-memory Postgres (PGlite) with migrations 808 to 838, 845, 846, 848, 850, 853, 911 to 915, 918 and 919, and made-up rows, the real sync, and a local D1 (workerd)
//   node scripts/data-d1/compare.mjs --project=<ref> --areas=catalogo,eventos [--production]
//       the copy of a hosted environment. Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CLOUDFLARE_API_TOKEN.
//       What differs is read again after 70 seconds: a change of the last minute is not an error.
// Both ways: `missing` is only in Supabase, `extra` only in D1. Where D1 saves first (escrituras-d1.md), what is still in its queue is
// `waiting`, not a difference: it is what Supabase will receive.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

const PRODUCTION = "kskueodxaksxvjrysouw", PAGE = 200, root = fileURLToPath(new URL("../../", import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, "").split("="); return [k, v.length ? v.join("=") : true]; }));
const out = await build({ stdin: { contents: "export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/read';export * from './src/lib/data-d1/tables';export {drainFirst} from './src/lib/data-d1/first';export {supabaseRpc,sourceHost} from './src/lib/directory/d1/sync';", resolveDir: root, loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", target: "es2022" });
const code = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const SQL = ["supabase/migrations/808_area_copies.sql", "supabase/migrations/809_review_copies.sql", "supabase/migrations/810_saved_copies.sql", "supabase/migrations/812_place_copies.sql", "supabase/migrations/813_business_copies.sql",
  // It moves to supabase/migrations when it is applied.
  ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/814_queue_contact_copies.sql`).find((f) => existsSync(root + f)),
  ...["816_claim_copies", "818_listing_copies", "820_board_copies", "822_activity_send_cost_copies", "823_notice_copies", "824_chat_copies", "826_request_copies", "828_job_copies", "829_price_copies", "831_favorite_copies", "832_contact_followup_copies", "833_professional_review_vote_copies", "834_account_copies", "835_public_link_copies", "836_favorites_from_d1", "837_contacts_from_d1", "838_review_votes_from_d1", "845_notices_from_d1", "846_sessions_in_d1", "848_bar_copies", "850_reach_copies", "853_chat_people_copies", "856_sanction_copies", "911_events_from_d1", "912_descriptions_from_d1", "913_review_replies_apart", "914_place_facts_apart", "915_held_file_copies", "918_own_row_stamps", "919_price_comparison_copies"].map((n) => ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/${n}.sql`).find((f) => existsSync(root + f)))];
/** Views of 813 and 814 over tables of the directory, and the columns that those tables have besides the ones that are copied. */
const VIEW = "dir_place_details", VIEWS = { dir_open_reports: "", dir_open_review_flags: "", dir_open_photo_flags: "", dir_open_qa_flags: "", dir_review_decisions: "", dir_question_details: "", dir_answer_details: "", dir_event_details: "", dir_photo_details: "", dir_brand_details: "", dir_place_brand_sources: "", dir_place_requests: "", dir_reservation_book: "", dir_reservation_revisions: "", dir_place_inbox: "", dir_claim_states: "", dir_brand_claims_waiting: "", dir_claimed_brands: "", dir_listing_pages: "", dir_listing_photo_files: "", board_jobs: "", board_offers: "", board_requests: "", price_published: "", price_report_queue: "", saved_item_rows: "", saved_professional_rows: "", contact_followup_rows: "", pro_review_states: "", pro_review_votes: "", own_offer_rows: "", quote_rows: "", support_case_rows: "", support_message_rows: "", profile_address_rows: "", moved_profile_rows: "", bar_accounts: "", app_reach: "", chat_people: "", dir_place_replies: "", dir_place_facts: "", sanctioned_accounts: "", held_content: "", held_files: "", own_row_stamps: "", price_replaced: "", account_states: "", session_accounts: "", session_rows: "" };
const MORE = { dir_review_helpful_votes: "created_at timestamptz default now()", review_reactions: "created_at timestamptz default now()", projects: "allow_phone_contact boolean default false", job_posts: "contact_whatsapp text", dir_reports: "place_id uuid,kind text,message text,contact_email text,reporter_id uuid", dir_review_flags: "reason text,message text,created_at timestamptz default now()", dir_reviews: "moderated_at timestamptz", dir_questions: "author_id uuid,moderation_reason text", dir_answers: "author_id uuid,moderation_reason text",
  dir_events: "reviewed boolean default false", dir_place_media: "review_id uuid,width integer,height integer,revision integer default 1", dir_brands: "wikidata text,revision integer default 1,name_normalized text", dir_place_brands: "source text default 'osm'", dir_places: "created_at timestamptz default now()", dir_reservation_settings: "revision integer default 1",
  dir_listings: "seller_kind text default 'private',seller_profile_id uuid,place_id uuid,description text,price_crc_norm bigint,fx_rate_date date,country_code text default 'CR',admin_area_1 text,admin_area_2 text,admin_area_3 text,locality text,lat numeric(9,6),lng numeric(9,6),published_at timestamptz,updated_at timestamptz default now()" };
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical)}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)}}` : JSON.stringify(v ?? null));
const quoted = (s) => `'${s.replaceAll("'", "''")}'`;

/** What D1 saved first and has not sent: its keys, as pending_writes writes them. */
async function queueOf(query, area) {
  if (!code.LED[area] || !(await query("select name from sqlite_master where name='pending_writes'")).length) return null;
  const rows = await query(`select k,at,tries from pending_writes where area='${area}'`), leads = (await query(`select v from copy_state where area='${area}' and k='leads'`))[0]?.v === "1";
  return { leads, keys: new Set(rows.map((r) => r.k)), oldest: Math.min(...rows.map((r) => r.at)), tries: Math.max(0, ...rows.map((r) => r.tries)) };
}
/** `query`: a select on D1, its rows. */
async function compareTable(rpc, query, area, table) {
  const led = code.ledBy(table) ?? area; // the queue of a table is that of the area that decides its writes
  const report = { table, source: 0, copy: 0, same: 0, missing: 0, different: 0, extra: 0, waiting: 0 }, wrong = [], seen = new Set(), queue = (await queueOf(query, led))?.keys ?? new Set(), unique = code.LED[led]?.tables[table];
  // A column that the source does not give yet is null here; when it gives it, empty is empty in both.
  const given = (r) => Object.fromEntries(Object.entries(r).filter(([c, v]) => v !== null || !code.LATER_COLUMNS[table]?.includes(c)));
  const read = async (keys) => {
    const from = (await rpc("area_sync_rows", { p_table: table, p_keys: keys })).rows, to = (await query(`select * from ${table} where _k in(${keys.map(quoted)})`)).map((r) => ({ k: r._k, r: given(code.decodeRow(table, r)) }));
    const rows = new Map(from.map((x) => [x.k, canonical(given(x.r))])), copy = new Map(to.map((x) => [x.k, canonical(x.r)]));
    const queued = new Map(unique ? [...from, ...to].map((x) => [x.k, JSON.stringify([table, ...unique.map((c) => x.r[c])])]) : []);
    return keys.map((k) => [k, rows.get(k), copy.get(k), queued.get(k)]);
  };
  for (let after = null; ;) {
    const page = await rpc("area_sync_list", { p_table: table, p_after: after, p_limit: PAGE }), keys = page.rows.map((r) => r[0]);
    report.source += keys.length; keys.forEach((k) => seen.add(k));
    if (keys.length) for (const [k, a, b] of await read(keys)) { if (a === b) report.same++; else wrong.push(k); }
    if (!(after = page.next)) break;
  }
  for (let last = ""; ;) {
    const keys = (await query(`select _k from ${table} where _k>${quoted(last)} order by _k limit 5000`)).map((r) => r._k);
    report.copy += keys.length; wrong.push(...keys.filter((k) => !seen.has(k)));
    if (keys.length < 5000) break;
    last = keys.at(-1);
  }
  // A listing that ended by the clock is no longer shown, and leaves the copy with the comparison of each day: it is not a difference.
  if (table.startsWith("dir_listing_p")) {
    const at = new Date().toISOString(), ended = new Set((await query(`select f._k from ${table} f join dir_listing_pages p on p.id=f.${table === "dir_listing_pages" ? "id" : "listing_id"} where p.expires_at<='${at}'`)).map((r) => r._k));
    const kept = wrong.filter((k) => seen.has(k) || !ended.has(k)); report.copy -= wrong.length - kept.length; wrong.splice(0, wrong.length, ...kept);
  }
  // The same for a job or a promotion whose last day passed.
  if (table === "board_jobs" || table === "board_offers") {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date()), ended = new Set((await query(`select _k from ${table} where ends_on<'${today}'`)).map((r) => r._k));
    const kept = wrong.filter((k) => seen.has(k) || !ended.has(k)); report.copy -= wrong.length - kept.length; wrong.splice(0, wrong.length, ...kept);
  }
  if (wrong.length && !args.bench) { console.log(`${table}: ${wrong.length} rows are read again in 70 seconds`); await new Promise((r) => setTimeout(r, 70_000)); }
  if (wrong.length && unique) for (const k of (await queueOf(query, led))?.keys ?? []) queue.add(k);
  for (let i = 0; i < wrong.length; i += PAGE) for (const [, a, b, q] of await read(wrong.slice(i, i + PAGE))) { if (a === b) report.same++; else if (queue.has(q)) report.waiting++; else report[a === undefined ? "extra" : b === undefined ? "missing" : "different"]++; }
  return report;
}

async function hosted() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", ref = /^https:\/\/([a-z]{20})\.supabase\.co\/?$/.exec(url)?.[1];
  if (!ref || ref !== args.project) throw new Error("--project must be the project of NEXT_PUBLIC_SUPABASE_URL");
  if ((ref === PRODUCTION) !== (args.production === true)) throw new Error("--production is for the production project, and only for it");
  const areas = String(args.areas ?? "").split(",").filter(Boolean);
  if (!areas.length || areas.some((a) => !Object.hasOwn(code.AREAS, a))) throw new Error(`--areas: ${code.AREA_NAMES.join(", ")}`);
  const run = promisify(execFile), name = ref === PRODUCTION ? "contratacr-datos" : "contratacr-datos-test";
  const query = async (sql) => {
    // The message of a failed command repeats its query, and the query the keys: never shown.
    const { stdout } = await run("npx", ["wrangler", "d1", "execute", name, "--remote", "--json", "-c", "cloudflare/d1/datos/wrangler.jsonc", "--command", sql], { cwd: root, maxBuffer: 1 << 28 }).catch(() => { throw new Error("D1 did not answer"); });
    return JSON.parse(stdout)[0].results;
  };
  return { areas, query, rpc: code.supabaseRpc(process.env), close: async () => {} };
}

async function bench() {
  const { PGlite } = await import("@electric-sql/pglite"), { getPlatformProxy } = await import("wrangler");
  const pg = new PGlite(), kinds = { date: "date", id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec("set timezone='UTC';create role anon;create role authenticated;create role service_role bypassrls;");
  const made = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues", "0008_contacts", "0009_claims", "0010_listings", "0011_boards", "0013_activity_sends_costs", "0014_notices", "0015_chat", "0016_requests", "0017_jobs", "0018_prices", "0019_favorites", "0020_followups", "0021_professional_review_votes", "0022_account", "0023_public_links", "0024_favorites_first", "0025_contacts_first", "0026_review_votes_first", "0027_saved_lists_first", "0030_notices_first", "0031_sessions", "0033_bar", "0034_reach", "0039_chat_people", "0042_sanctions", "0048_offers_first", "0049_events_first", "0050_about_first", "0051_refused_changes", "0052_replies_first", "0053_place_facts_first", "0054_held_files", "0055_answers_first", "0061_own_rows", "0064_price_comparison"].map((f) => readFileSync(root + `cloudflare/d1/datos/migrations/${f}.sql`, "utf8").replace(/--.*$/gm, ""));
  const required = (table, c) => new RegExp(`\\b${c} \\w+ not null`).test(new RegExp(`create table ${table}\\(([\\s\\S]*?);`).exec(made.join("\n"))[1]);
  // The columns come from tables.ts (that they are the real ones is tests/direct-chat/areas-d1.test.mjs).
  const time = (c) => /_at$|_en$|^at$|^stale_after$/.test(c) && !/^(name|label|description|photo_alt)_en$/.test(c);
  // Days and hours of the page of a place: [type, value].
  const clock = (c, k) => (k !== "id" ? null : /_on$|^day$/.test(c) ? ["date", "current_date+i%30"] : /^available_/.test(c) ? ["time", "case when i%3=0 then null else time '06:30'+i%600*interval '1 minute' end"] : null);
  // dir_place_details is a view of 813 over the places, their hours and their sources: its columns are here those of dir_places.
  const { hours: _hours, sources: _sources, ...details } = code.TABLES[VIEW]; void _hours; void _sources;
  await pg.exec("create table dir_place_hours(place_id uuid,weekday smallint,seq smallint,opens time,closes time,primary key(place_id,weekday,seq));create table dir_field_provenance(id bigint generated always as identity primary key,place_id uuid,field text,source_id text);create index on dir_field_provenance(place_id)");
  for (const [table, own] of Object.entries(code.TABLES)) {
    if (table === VIEW || table in VIEWS) continue;
    const key = (await readKeys()).get(table), spec = table === "dir_places" ? { ...own, ...details } : own;
    await pg.exec(`create table ${table}(${Object.entries(spec).map(([c, k]) => `${c} ${clock(c, k)?.[0] ?? (time(c) ? "timestamptz" : kinds[k])}`)}${MORE[table] ? `,${MORE[table]}` : ""},primary key(${key}))`);
    const n = ["dir_places", "dir_place_media", "user_action_audit"].includes(table) ? 3000 : table === "client_errors" ? 1200 : 450;
    const value = (c, k) => (k === "date" ? "current_date-i" : null) ?? clock(c, k)?.[1] ?? (key.includes(c) || (required(table, c) && !time(c)) ? (k === "id" ? "gen_random_uuid()" : k === "num" ? "i" : k === "bool" ? "i%2=0" : `'clave ''"ñ'||i`) : time(c) ? (required(table, c) ? "now()-i*interval '61.123457 seconds'" : "case when i%7=0 then null else now()-i*interval '61.123457 seconds' end")
      : { id: "case when i%3=0 then null else gen_random_uuid() end", text: "case i%5 when 0 then null when 1 then '' when 2 then E'línea\\n\"dos\" \\\\ 🙂 '||i else repeat('texto ',i%40)||i end", num: "i", bool: "case i%3 when 0 then null else i%3=1 end", json: "case i%5 when 0 then null when 1 then 'null'::jsonb when 2 then '\"solo texto\"'::jsonb when 3 then '[1,2.50,{\"a\":null}]'::jsonb else jsonb_build_object('t',repeat('relleno ',i%600),'n',12345678.125,'b',true) end" }[k]);
    await pg.exec(`insert into ${table}(${Object.keys(spec)}) select ${Object.entries(spec).map(([c, k]) => value(c, k))} from generate_series(1,${n}) i`);
  }
  await pg.exec("insert into dir_place_hours select id,d,1,'08:00','17:30' from dir_places,generate_series(0,6) d;insert into dir_field_provenance(place_id,field,source_id) select id,f,'osm' from dir_places,unnest('{name,phone,hours}'::text[]) f");
  // What only the views of 814 read: the reports still open, the requests of people, and the receipts that are not one of them.
  await pg.exec(`alter table dir_places alter column revision set default 1;create function dir_attr_question_keys(text) returns text[] language sql immutable as $$select array['n','b']$$;create function dir_try_uuid(text) returns uuid language sql immutable as 'select $1::uuid';
   create table dir_place_media_flags(id uuid primary key,media_id uuid,reason text,message text,status text,created_at timestamptz);create table dir_qa_flags(id uuid primary key,target_kind text,target_id uuid,reason text,message text,status text,created_at timestamptz);
   create table dir_place_actions(actor_id uuid,action_id uuid,input jsonb,result jsonb,created_at timestamptz default now(),primary key(actor_id,action_id));
   update dir_reports set status='open',kind='other',message='Texto "ñ"',place_id=(select id from dir_places order by id limit 1) where id in(select id from dir_reports order by id limit 300);update dir_review_flags set status='open',reason='spam' where id in(select id from dir_review_flags order by id limit 300);
   insert into dir_place_media_flags select gen_random_uuid(),id,'other','Texto','open',now() from dir_place_media limit 200;insert into dir_qa_flags select gen_random_uuid(),'question',id,'spam',null,'open',now() from dir_questions limit 200;update dir_reviews set moderated_at=now() where rating%3=0;
   insert into dir_place_actions select gen_random_uuid(),gen_random_uuid(),jsonb_build_object('action','create','placeId',id,'source',jsonb_build_object('id',case when row_number() over(order by id)<200 then 'owner' else 'osm' end)),'{}' from dir_places`);
  // Reservations and conversations, with what never leaves the source.
  await pg.exec(`create table profiles(id uuid primary key,full_name text,role text,is_disabled boolean default false,onboarding_completed boolean,avatar_url text);insert into profiles select gen_random_uuid(),case i%4 when 0 then null when 1 then '  ' else 'Nombre'||i||' Apellido' end from generate_series(1,300) i;
   create table dir_place_threads(id uuid primary key,place_id uuid,customer_id uuid references profiles(id) on delete cascade,kind text,subject text,request_group uuid,last_message_at timestamptz,customer_read_at timestamptz,business_read_at timestamptz);create index on dir_place_threads(customer_id);
   create table dir_place_thread_messages(id uuid primary key default gen_random_uuid(),thread_id uuid references dir_place_threads(id) on delete cascade,sender text,author_id uuid,body text,created_at timestamptz);create index on dir_place_thread_messages(thread_id,created_at);
   create table dir_reservations(id uuid primary key,place_id uuid,kind text,reference text,day date,slot_time time,party_size smallint,name text,phone text,email text,note text,customer_id uuid,visitor_hash text,access_hash text,status text,revision integer default 1,created_at timestamptz);
   insert into dir_place_threads select gen_random_uuid(),(select id from dir_places order by id limit 1 offset i),(select id from profiles order by id limit 1 offset i%300),'message',case when i%2=0 then 'Asunto "ñ"' end,null,now()-i*interval '61.123457 seconds',case when i%3=0 then now() end,case when i%4=0 then now() end from generate_series(1,450) i;
   insert into dir_place_thread_messages(thread_id,sender,author_id,body,created_at) select id,case n%2 when 0 then 'business' else 'customer' end,customer_id,'Línea "'||n||'" 🙂',last_message_at-n*interval '1 minute' from dir_place_threads,generate_series(0,3) n where subject is not null;
   insert into dir_reservations select gen_random_uuid(),(select id from dir_places order by id limit 1 offset i),case when i%5=0 then 'waitlist' else 'booking' end,'R'||i,current_date+i%30,case when i%5=0 then null else time '12:30' end,2,'Persona "ñ"','8888-0000',null,null,null,'x',case when i%3=0 then null else 'h'||i end,case when i%5=0 then 'waiting' else 'pending' end,1,now()-i*interval '7.5 seconds' from generate_series(1,450) i`);
  // Accounts and sessions, with what never leaves the source.
  await pg.exec(`create schema auth;create table auth.users(id uuid primary key,email text,banned_until timestamptz,deleted_at timestamptz);create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade,not_after timestamptz,refreshed_at timestamp,ip inet);
   create table auth.mfa_factors(id uuid primary key,user_id uuid references auth.users(id) on delete cascade,factor_type text,status text,secret text);
   insert into auth.users select id,'persona@correo.test',case when full_name is null then now() end from profiles;insert into auth.sessions select gen_random_uuid(),id,case when n=3 then now() end,now(),'127.0.0.1' from auth.users,generate_series(1,3) n;
   insert into auth.mfa_factors select gen_random_uuid(),id,'totp',case when banned_until is null then 'verified' else 'unverified' end,'x' from auth.users limit 60`);
  // Claims, with what never leaves the source.
  await pg.exec(`create table dir_place_claims(id uuid primary key,place_id uuid,claimant_id uuid,method text,status text,contact_email text,evidence jsonb,note text,otp_hash text,otp_attempts integer default 0,created_at timestamptz);create table dir_brand_claims(id uuid primary key,brand_id uuid,claimant_id uuid,documents jsonb,note text,status text,created_at timestamptz);
   insert into dir_place_claims select gen_random_uuid(),(select id from dir_places order by id limit 1 offset i),gen_random_uuid(),case i%3 when 0 then 'document_review' else 'email_listed' end,case i%4 when 0 then 'open' when 1 then 'code_sent' when 2 then 'approved' else 'expired' end,'persona@correo.test','{}','Nota','x',0,now()-i*interval '61.123457 seconds' from generate_series(1,450) i;
   insert into dir_brand_claims select gen_random_uuid(),(select id from dir_brands order by id limit 1 offset i),gen_random_uuid(),'[]','Nota',case when i%2=0 then 'open' else 'approved' end,now()-i*interval '61.5 seconds' from generate_series(1,200) i`);
  await listingTables(pg);
  await boardTables(pg);
  await priceTables(pg);
  await favoriteTables(pg);
  await followupTables(pg);
  await voteTables(pg);
  await accountTables(pg);
  await linkTables(pg);
  // Installations of the app, with what never leaves the source; some of nobody that is a professional.
  await pg.exec(`create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid,token text,is_active boolean,last_seen_at timestamptz);create index on user_push_tokens(user_id);
   insert into user_push_tokens(user_id,token,is_active,last_seen_at) select profile_id,'t',n<2,now()-n*interval '20 days' from professionals,generate_series(0,2) n where profile_id is not null;insert into user_push_tokens(user_id,token,is_active,last_seen_at) select id,'t',true,now() from profiles limit 50`);
  await pg.exec("alter table professionals add column if not exists slug text,add column if not exists business_name text,add column if not exists public_business_name_only boolean default false,add column if not exists whatsapp text;create table if not exists moderation_restrictions(user_id uuid primary key,expires_at timestamptz);create table if not exists moderation_files(id uuid primary key default gen_random_uuid(),bucket text,path text,status text);insert into moderation_files(bucket,path,status) select 'b','r/'||i,case when i%2=0 then 'quarantined' else 'released' end from generate_series(1,200) i");
  for (const f of SQL) await pg.exec(readFileSync(root + f, "utf8"));
  // No env files, no remote bindings: local only.
  const proxy = await getPlatformProxy({ configPath: root + "cloudflare/d1/datos/wrangler.jsonc", envFiles: [], remoteBindings: false, persist: false }), db = proxy.env.DATOS_D1_TEST;
  for (const sql of made) await db.batch(sql.split(/;\s*\n/).map((x) => x.trim()).filter(Boolean).map((s) => db.prepare(s)));
  let calls = 0, bytes = 0;
  const rpc = async (name, a) => { const k = Object.keys(a), r = (await pg.query(`select public.${name}(${k.map((x, i) => `${x}=>$${i + 1}`)})::text j`, k.map((x) => a[x]))).rows[0].j; calls++; bytes += r.length; return JSON.parse(r); };
  const fill = async (area, offset = 0) => { for (let i = 0; i < 20; i++) { const from = Date.now() + (offset + i) * 60_000, t = Date.now(), r = await code.syncArea(db, rpc, area, "bench", () => from + Date.now() - t); if (r.reason) throw new Error(r.reason); if (r.complete) return i + 1; } throw new Error("the copy did not complete"); };
  for (const area of code.AREA_NAMES) { calls = bytes = 0; const minutes = await fill(area); console.log(`${area}: first load in ${minutes} runs, ${calls} calls, ${(bytes / 1e6).toFixed(2)} MB`); }
  // Changes of every kind, then a minute: what an idle minute and these changes cost.
  await pg.exec("update dir_places set phone='2222-0000' where ctid in(select ctid from dir_places limit 130);update dir_place_hours set closes='20:00' where weekday=1 and place_id in(select id from dir_places order by id limit 40)");
  await pg.exec("update dir_reports set status='accepted' where ctid in(select ctid from dir_reports where status='open' limit 40);update dir_events set reviewed=true,revision=2 where ctid in(select ctid from dir_events limit 60);delete from dir_place_actions where ctid in(select ctid from dir_place_actions where input->'source'->>'id'='owner' limit 20)");
  await pg.exec("update profiles set full_name='Nuevo Nombre' where ctid in(select ctid from profiles limit 60);delete from profiles where id in(select id from profiles order by id desc limit 20);update dir_place_claims set status='approved' where ctid in(select ctid from dir_place_claims where status='open' limit 40);update dir_place_claims set otp_attempts=1 where status='code_sent';delete from dir_place_claims where ctid in(select ctid from dir_place_claims limit 10);update dir_brand_claims set status='rejected' where ctid in(select ctid from dir_brand_claims limit 40);update dir_place_threads set business_read_at=now() where ctid in(select ctid from dir_place_threads limit 90);update dir_reservations set status='confirmed',revision=2 where ctid in(select ctid from dir_reservations limit 90);update dir_reservation_settings set revision=revision+1 where ctid in(select ctid from dir_reservation_settings limit 40);delete from dir_place_thread_messages where ctid in(select ctid from dir_place_thread_messages limit 50)");
  for (const [table, spec] of Object.entries(code.TABLES)) { if (table === VIEW || table in VIEWS) continue; const key = (await readKeys()).get(table), c = Object.keys(spec).find((x) => spec[x] === "text" && !key.includes(x)); if (c) await pg.exec(`update ${table} set ${c}='cambio' where ctid in(select ctid from ${table} limit 130)`); await pg.exec(`delete from ${table} where ctid in(select ctid from ${table} order by ctid desc limit 70)`); }
  await pg.exec("update dir_listings set status='reserved' where title like 'Carro 1%';update dir_listings set moderation_status='review' where title like 'Carro 2%';update dir_listing_media set status='removed' where sort=3;update ref_vehicle_makes set name='Marca nueva' where id=2;update dir_places set name='Agencia nueva' where slug='agencia-de-prueba'");
  await pg.exec("update job_posts set status='closed' where title like 'Empleo 1%';update professional_offers set price_now=7 where title like 'Promoción 2%';delete from projects where title like 'Solicitud 3%';insert into moderation_holds select 'offer',id from professional_offers where title like 'Promoción 5%'");
  await pg.exec("update price_observations set moderation_status='rejected' where price%7=0;update price_observations set moderation_status='published' where moderation_status='pending' and price%5=0");
  // A place that someone asked for is never deleted: its history refers to it.
  await pg.exec("delete from dir_place_actions a where not exists(select 1 from dir_places p where p.id=(a.input->>'placeId')::uuid)");
  await pg.exec("update user_push_tokens set is_active=not is_active where ctid in(select ctid from user_push_tokens limit 60);update user_push_tokens set last_seen_at=now()-interval '3 days' where is_active and ctid in(select ctid from user_push_tokens order by ctid desc limit 60)");
  for (const area of code.AREA_NAMES) { calls = bytes = 0; await fill(area, 30); const changed = [calls, bytes]; calls = bytes = 0; await fill(area, 31); console.log(`${area}: changes ${changed[0]} calls, ${(changed[1] / 1e3).toFixed(0)} KB; idle minute ${calls} call, ${bytes} bytes`); }
  const query = async (sql) => (await db.prepare(sql).all()).results;
  // Every kind of read, on the real engine (the answers are compared in tests/direct-chat/areas-d1.test.mjs).
  for (const [area, table, calls] of [["catalogo", "category_suggestions", [["select", ["*"]], ["eq", ["approved", true]], ["order", ["created_at", { ascending: false }]], ["order", ["id"]], ["range", [0, 9]]]],
    ["catalogo", "category_groups", [["select", ["id"]], ["is", ["is_hidden", null]], ["not", ["created_at", "is", null]], ["order", ["sort_order"]], ["limit", [5]]]], ["eventos", "client_errors", [["select", ["id", { count: "exact", head: true }]], ["gte", ["created_at", new Date(0).toISOString()]]]],
    ["correo", "email_bajas", [["select", ["correo"]], ["ilike", ["correo", "CLAVE"]]]], ["correo", "email_bajas", [["select", ["correo"]], ["ilike", ["correo", "a_b@correo.test"]]]], ["auditoria", "user_action_audit", [["select", ["id, before_data"]], ["in", ["action", ["cambio"]]], ["order", ["created_at", { ascending: false }]], ["order", ["id"]], ["range", [0, 499]]]]]) {
    const r = await code.answerFromCopy(db, area, table, calls, { source: "bench", maxAgeMs: 1e9 });
    if (!r || r.error) throw new Error(`read ${table}`);
  }
  await benchReviews(pg, db, async () => { await fill("resenas", 32); });
  await benchSaved(pg, db, async () => { await fill("resenas", 33); await fill("guardados", 33); });
  await benchPlace(pg, db, async () => { await fill("resenas", 34); await fill("ficha", 34); });
  await benchBusiness(pg, db, async () => { for (const a of ["resenas", "ficha", "negocio"]) await fill(a, 35); });
  await benchQuestions(pg, db, async () => { for (const a of ["resenas", "preguntas"]) await fill(a, 36); });
  await benchQueues(pg, db, async () => { for (const a of ["resenas", "ficha", "negocio", "preguntas", "colas"]) await fill(a, 36.5); });
  await benchContacts(pg, db, async () => { for (const a of ["resenas", "ficha", "negocio", "contactos"]) await fill(a, 36.7); });
  await benchClaims(pg, db, async () => { for (const a of ["resenas", "ficha", "reclamos"]) await fill(a, 36.9); });
  await benchListings(pg, db, async () => { await fill("anuncios", 36.95); });
  await benchBoards(db, async () => { await fill("tableros", 36.97); });
  await benchRequests(pg, db, async () => { await fill("solicitudes", 36.98); });
  await benchJobs(pg, db, async () => { await fill("empleos", 36.99); });
  await benchPrices(pg, db, async () => { for (const a of ["resenas", "ficha", "negocio", "precios"]) await fill(a, 36.995); });
  await benchComparator(pg, db, async () => { for (const a of ["resenas", "ficha", "negocio", "precios", "comparador"]) await fill(a, 36.996); });
  await benchFavorites(pg, db, async () => { await fill("favoritos", 36.997); });
  await benchFavoriteWrites(pg, db, rpc, async () => { await fill("favoritos", 36.9975); });
  await benchFollowups(pg, db, async () => { await fill("seguimientos", 36.998); });
  await benchVotes(pg, db, async () => { await fill("resenas", 36.999); await fill("votos", 36.999); });
  await benchAccount(pg, db, async () => { for (const a of ["actividad", "solicitudes", "empleos", "estadisticas", "cotizaciones", "soporte"]) await fill(a, 36.9995); });
  await benchLinks(pg, db, async () => { await fill("resenas", 36.9997); await fill("enlaces", 36.9997); });
  await benchNotices(pg, db, rpc, async (at) => { await fill("avisos", 36.9998 + at / 1e4); });
  // An idle minute of the cron: one question for every area together.
  for (const area of code.AREA_NAMES) await fill(area, 37);
  calls = bytes = 0; const quiet = await code.quietAreas(db, rpc, code.AREA_NAMES, "bench", Date.now, false); console.log(`idle minute of ${quiet.length} of ${code.AREA_NAMES.length} areas: ${calls} call, ${bytes} bytes`);
  if (args.spoil) await db.prepare("update insurers set label='alterada' where _k=(select min(_k) from insurers)").run();
  return { areas: code.AREA_NAMES, query, rpc, db, close: async () => { await proxy.dispose(); await pg.close(); } };
}
/** What people saved, with the real columns; one card of every fifty is longer than what the views of 831 send. */
async function favoriteTables(pg) {
  await pg.exec(`create table saved_items(id uuid primary key default gen_random_uuid(),user_id uuid not null,item_type text not null,item_id uuid not null,snapshot jsonb not null default '{}',created_at timestamptz not null default now(),unique(user_id,item_type,item_id));
   create table saved_professionals(id uuid primary key default gen_random_uuid(),client_id uuid,professional_id uuid,created_at timestamptz default now(),snapshot jsonb,unique(client_id,professional_id));
   insert into saved_items(user_id,item_type,item_id,snapshot,created_at) select ('00000000-0000-4000-8000-'||lpad((i%40)::text,12,'0'))::uuid,(array['offer','job','project'])[1+i%3],gen_random_uuid(),jsonb_build_object('title','Tarjeta "ñ" 🙂 '||i,'price',null,'text',case when i%50=0 then (select string_agg(md5(n::text),'') from generate_series(1,600) n) end),now()-i*interval '61.123457 seconds' from generate_series(1,1200) i;
   insert into saved_professionals(client_id,professional_id,snapshot,created_at) select ('00000000-0000-4000-8000-'||lpad((i%40)::text,12,'0'))::uuid,gen_random_uuid(),case when i%4>0 then jsonb_build_object('id',i,'fullName','Persona '||i,'ratingAvg',4.50) end,now()-i*interval '61.5 seconds' from generate_series(1,600) i`);
}
/** What one person saved, among 1 800. */
async function benchFavorites(pg, db, sync) {
  await pg.exec("update saved_items set snapshot='{\"title\":\"Otra\"}' where item_type='job' and snapshot->>'text' is null;delete from saved_professionals where id in(select id from saved_professionals order by id limit 40)");
  await sync();
  const app = await benchApp(db, ["favoritos"], "export * from './src/lib/saved/copia';"), who = "00000000-0000-4000-8000-000000000001", here = async (work) => { const r = await work; if (!r?.length) throw new Error("the favourites were not answered by D1"); return { data: r }; };
  for (const [name, work] of [["for the buttons of a page", () => app.clavesGuardadas(who)], ["the list of items", () => app.itemsGuardados(who)], ["the list of professionals", () => app.profesionalesGuardados(who)]]) await timed(`favourites · ${name}`, () => here(work()));
}
/** What each action costs: saved in Supabase and copied, and saved first in D1. One write is left in the queue for the comparison. */
async function benchFavoriteWrites(pg, db, rpc, sync) {
  const app = await benchApp(db, ["favoritos"], "export * from './src/lib/saved/escritura';"), who = id(1), job = id(88001), pro = id(88002), cost = { queries: 0, read: 0, written: 0, calls: 0 };
  let down = false;
  const count = (list) => { for (const r of list) { cost.queries++; cost.read += r.meta.rows_read ?? 0; cost.written += r.meta.rows_written ?? 0; } return list; };
  const wrap = (s) => ({ inner: s, bind: (...v) => wrap(s.bind(...v)), run: async () => count([await s.run()])[0], all: async () => count([await s.all()])[0] });
  const counted = globalThis.__benchD1 = { prepare: (q) => wrap(db.prepare(q)), batch: async (l) => count(await db.batch(l.map((s) => s.inner))) };
  const send = (n, a) => rpc(n, n === "favorites_apply" ? { ...a, p_writes: JSON.stringify(a.p_writes) } : a);
  const sql = async (text, values) => { cost.calls++; await pg.query(text, values); return { error: null }; };
  // Only what the routes ask of supabase-js.
  const supabase = globalThis.__benchNames = {
    rpc: async (n, a) => { cost.calls++; return down ? { data: null, error: { message: "down" } } : { data: await send(n, a), error: null }; },
    from: (table) => ({
      select: () => ({ in: async (_c, ids) => { cost.calls++; return { data: ids.map((x) => ({ id: x })), error: null }; } }),
      upsert: (v) => { const [r] = [v].flat(); return table === "saved_items" ? sql("insert into saved_items(user_id,item_type,item_id,snapshot) values($1,$2,$3,$4) on conflict(user_id,item_type,item_id) do update set snapshot=excluded.snapshot", [r.user_id, r.item_type, r.item_id, JSON.stringify(r.snapshot)])
        : sql("insert into saved_professionals(client_id,professional_id,snapshot) values($1,$2,$3) on conflict(client_id,professional_id) do nothing", [r.client_id, r.professional_id, JSON.stringify(r.snapshot)]); },
      delete: () => { const where = [], values = [], q = { eq: (c, v) => { values.push(v); where.push(`${c}=$${values.length}`); return q; }, then: (ok, no) => sql(`delete from ${table} where ${where.join(" and ")}`, values).then(ok, no) }; return q; },
    }),
  };
  const save = (title) => app.guardarItem(supabase, who, { tipo: "job", id: job, snapshot: { title, text: "relleno ".repeat(100) } });
  const steps = [["save", () => save("uno")], ["save again", () => save("dos")], ["remove", () => app.quitarItem(supabase, who, { tipo: "job", id: job })],
    ["save a professional", () => app.guardarProfesionales(supabase, who, [{ id: pro, snapshot: { id: pro } }])], ["remove a professional", () => app.quitarProfesional(supabase, who, pro)]];
  const measured = async (name, work) => {
    Object.assign(cost, { queries: 0, read: 0, written: 0, calls: 0 }); const begun = performance.now(), r = await work(); if (r?.error) throw new Error(`${name}: ${r.error.message}`);
    console.log(`favourites · ${name}: D1 ${cost.queries} statements, ${cost.read} rows read, ${cost.written} written; Supabase ${cost.calls} calls; ${(performance.now() - begun).toFixed(0)} ms`);
  };
  const minute = () => code.drainFirst(counted, (n, a) => { cost.calls++; return send(n, a); }, "bench", process.env);
  for (const mode of ["copied", "D1 first"]) {
    process.env.FAVORITES_D1_WRITE = mode === "copied" ? "0" : "1"; await sync();
    await db.prepare("update copy_state set v=?1 where area='favoritos' and k='fresh_at'").bind(String(Date.now())).run(); await minute();
    for (const [name, work] of steps) await measured(`${mode} · ${name}`, work);
    await measured(`${mode} · the queue, a minute with nothing`, minute);
  }
  down = true; await measured("D1 first · save, Supabase down", () => save("en la cola"));
  delete globalThis.__benchNames;
}
/** The notices of a person with 200 of them, among 2 000 of others: what each page and action costs with D1 first, and one left in the queue. */
async function benchNotices(pg, db, rpc, sync) {
  const who = id(88100), other = id(88101), cost = { queries: 0, read: 0, written: 0, calls: 0, ms: 0 };
  await pg.exec(`insert into profiles(id,full_name,role) values('${who}','Una','client'),('${other}','Otra','client');
   insert into notifications(id,user_id,type,title,message,data,read,created_at) select gen_random_uuid(),case when i<=200 then '${who}' else '${other}' end::uuid,'new_job','Aviso "ñ"','Texto '||i,jsonb_build_object('link','/x','n',i),i%10<>0,now()-i*interval '61.123457 seconds' from generate_series(1,2200) i`);
  await sync(0);
  const app = await benchApp(db, ["avisos"], "export * from './src/lib/notifications/primero-d1';");
  const count = (list, ms) => { cost.ms += ms; for (const r of list) { cost.queries++; cost.read += r.meta.rows_read ?? 0; cost.written += r.meta.rows_written ?? 0; } return list; }, clocked = async (work) => { const at = performance.now(), r = await work(); return count([r].flat(), performance.now() - at); };
  const wrap = (s) => ({ inner: s, bind: (...v) => wrap(s.bind(...v)), run: async () => (await clocked(() => s.run()))[0], all: async () => (await clocked(() => s.all()))[0] });
  const counted = globalThis.__benchD1 = { prepare: (q) => wrap(db.prepare(q)), batch: (l) => clocked(() => db.batch(l.map((s) => s.inner))) };
  let down = false; globalThis.__benchNames = { rpc: async (n, a) => { cost.calls++; return down ? { data: null, error: { message: "down" } } : { data: await rpc(n, n === "area_apply" ? { ...a, p_writes: JSON.stringify(a.p_writes) } : a), error: null }; } };
  process.env.NOTICES_D1_WRITE = process.env.TIEMPO_REAL_AVISOS = "1";
  await db.prepare("update copy_state set v='all' where area='avisos' and k='scope'").run(); await code.drainFirst(counted, rpc, "bench", process.env);
  const mine = [["eq", ["user_id", who]], ["neq", ["type", "admin_attention"]]], notice = (n) => ({ id: id(88200 + n), user_id: who, type: "new_job", title: "Nuevo", message: "Texto", data: { link: "/x" } });
  for (const [name, work] of [["unread", () => app.leer(who, [["select", ["id", { count: "exact", head: true }]], ...mine, ["eq", ["read", false]]])], ["list of 20", () => app.leer(who, [["select", ["id,type,title,message,data,read,created_at"]], ...mine, ["order", ["created_at", { ascending: false }]], ["limit", [20]]])],
    ["a new one", () => app.guardar([notice(1)])], ["the same again", () => app.guardar([notice(1)])], ["fifty new ones", () => app.guardar(Array.from({ length: 50 }, (_, i) => notice(100 + i)))], ["mark one", () => app.cambiar(who, "leer", { ids: [id(88201)] })], ["mark all, 70", () => app.cambiar(who, "leer", {})], ["delete one", () => app.cambiar(who, "borrar", { ids: [id(88201)] })],
    ["nobody of them in D1", () => app.traer([id(1)])], ["one that SQL wrote", () => app.traer([who])], ["a minute with nothing", () => code.drainFirst(counted, rpc, "bench", process.env)], ["a new one, Supabase down", () => { down = true; return app.guardar([notice(2)]); }]]) {
    Object.assign(cost, { queries: 0, read: 0, written: 0, calls: 0, ms: 0 }); const r = await work();
    if (r === null || r === "base" || r === "espera" || r?.resto?.length) throw new Error(`notices · ${name}: D1 was not the first`);
    console.log(`notices · ${name}: D1 ${cost.queries} statements, ${cost.read} rows read, ${cost.written} written, ${cost.ms.toFixed(0)} ms; Supabase ${cost.calls} calls`);
  }
  delete globalThis.__benchNames;
}
/** Whom people contacted, with the real columns: with an account, without one, and every state. */
async function followupTables(pg) {
  await pg.exec(`create table whatsapp_contact_followups(id uuid primary key default gen_random_uuid(),professional_id uuid not null,client_id uuid,anonymous_token_hash text,professional_name text not null,service_name text,status text not null default 'contacted',contacted_at timestamptz not null default now(),follow_up_at timestamptz not null,responded_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),contact_method text not null default 'whatsapp');
   insert into whatsapp_contact_followups(professional_id,client_id,anonymous_token_hash,professional_name,service_name,status,contacted_at,follow_up_at,contact_method) select gen_random_uuid(),case when i%3>0 then ('00000000-0000-4000-8000-'||lpad((i%40)::text,12,'0'))::uuid end,encode(sha256((i%50)::text::bytea),'hex'),'Persona "ñ" '||i,case when i%2=0 then 'Pintura 🙂' end,(array['contacted','hire_intent','hired','dismissed','reviewed','no_response'])[1+i%6],now()-i*interval '1 hour 1.123457 seconds',now()-i*interval '1 hour'+interval '3 days',(array['whatsapp','phone','email'])[1+i%3] from generate_series(1,1200) i`);
}
/** Answers, a browser that got its account, and contacts that are deleted; then the reads of a person and of a visitor. */
async function benchFollowups(pg, db, sync) {
  await pg.exec("update whatsapp_contact_followups set status='hired',responded_at=now() where contact_method='phone' and status='contacted';update whatsapp_contact_followups set client_id='00000000-0000-4000-8000-000000000001' where client_id is null and anonymous_token_hash=encode(sha256('9'::bytea),'hex');delete from whatsapp_contact_followups where id in(select id from whatsapp_contact_followups order by id limit 40)");
  await sync();
  const app = await benchApp(db, ["seguimientos"], "export * from './src/lib/contact/seguimientos-copia';"), who = "00000000-0000-4000-8000-000000000001", now = new Date().toISOString(), since = new Date(Date.now() - 30 * 864e5).toISOString();
  const hash = (await pg.query("select encode(sha256('12'::bytea),'hex') h")).rows[0].h, here = async (work) => { const r = await work; if (!r) throw new Error("the contacts were not answered by D1"); return { data: r }; };
  for (const [name, work] of [["the question of an account", () => app.seguimientoPendiente({ userId: who, hash }, now, since)], ["the question of a visitor", () => app.seguimientoPendiente({ userId: null, hash }, now, since)], ["my contacts", () => app.contactosDe(who)]]) await timed(`contacts to confirm · ${name}`, () => here(work()));
}
/** The reviews of professionals, every state of one and its votes: 40 profiles of 30 reviews. */
async function voteTables(pg) {
  await pg.exec(`create table if not exists professionals(id uuid primary key);alter table professionals add column if not exists profile_id uuid;
   create table if not exists reviews(id uuid primary key);alter table reviews add column if not exists professional_id uuid,add column if not exists client_id uuid,add column if not exists moderation_status text,add column if not exists comment text;
   create table review_helpful_votes(review_id uuid references reviews(id) on delete cascade,voter_id uuid,active boolean not null default true,created_at timestamptz default now(),updated_at timestamptz default now(),primary key(review_id,voter_id));
   insert into professionals(id,profile_id) select ('00000000-0000-4000-8000-'||lpad((6000+i)::text,12,'0'))::uuid,gen_random_uuid() from generate_series(0,39) i;
   insert into reviews(id,professional_id,client_id,moderation_status,comment) select ('00000000-0000-4000-8000-'||lpad((7000+i)::text,12,'0'))::uuid,('00000000-0000-4000-8000-'||lpad((6000+i%40)::text,12,'0'))::uuid,case when i%5>0 then gen_random_uuid() end,case when i%9=0 then 'hidden' else 'published' end,'Texto que no sale' from generate_series(1,1200) i;
   insert into review_helpful_votes select r.id,('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,n<>2 from reviews r,generate_series(1,3) n where r.comment='Texto que no sale'`);
}
async function benchVotes(pg, db, sync) {
  const reviews = Array.from({ length: 20 }, (_, i) => id(7040 + 40 * i));
  await pg.exec(`update review_helpful_votes set active=not active where voter_id='${id(2)}' and review_id in(select id from reviews order by id limit 90);delete from reviews where id in(select id from reviews where comment='Texto que no sale' order by id desc limit 30);
   update reviews set moderation_status='hidden' where id='${id(7041)}';insert into review_reactions(review_kind,review_id,user_id,reaction) select 'pro',id,gen_random_uuid(),'gracias' from reviews where comment='Texto que no sale'`);
  await sync();
  const app = await benchApp(db, ["resenas", "votos"], "export * from './src/lib/directory/d1/reviews';"), reader = app.readReviews({ rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } });
  for (const [name, work] of [["votes of a profile", () => reader.rpc("review_helpful_state", { p_professional_id: id(6000), p_actor: id(1) })], ["reactions of 20", () => reader.rpc("review_reaction_counts", { p_kind: "pro", p_ids: reviews, p_actor: id(1) })]]) await timed(`reviews of professionals · ${name}`, work);
}
/** Quotes with every state, support cases with and without an account, and identity reviews; the promotions are those of the boards. */
async function accountTables(pg) {
  await pg.exec(`create table quotes(id uuid primary key default gen_random_uuid(),professional_id uuid,client_id uuid,booking_id uuid,project_id uuid,proposal_id uuid,title text,items jsonb,tax_mode text,subtotal integer,tax_amount integer,total integer,notes text,valid_until date,status text,accepted_at timestamptz,declined_at timestamptz,created_at timestamptz,updated_at timestamptz,client_name text,client_phone text,public_code text,client_cedula text,quote_number integer,client_email text,deleted_at timestamptz);
   create table support_tickets(id uuid primary key,user_id uuid,name text,email text,subject text,message text,status text,topic text,case_number bigint,user_confirmed boolean default false,created_at timestamptz,last_reply_at timestamptz,last_reply_role text);
   create table support_ticket_messages(id uuid primary key default gen_random_uuid(),ticket_id uuid references support_tickets(id) on delete cascade,sender_role text,sender_id uuid,sender_name text,body text,created_at timestamptz,attachments jsonb not null default '[]');create index on support_ticket_messages(ticket_id);
   insert into quotes(professional_id,client_id,title,items,tax_mode,subtotal,tax_amount,total,notes,valid_until,status,accepted_at,created_at,updated_at,client_name,client_phone,public_code,client_cedula,quote_number,client_email,deleted_at) select ('00000000-0000-4000-8000-'||lpad((9911+i%20)::text,12,'0'))::uuid,case when i%3=0 then '${id(9910)}'::uuid end,case when i%4>0 then 'Obra "ñ" 🙂 '||i end,jsonb_build_array(jsonb_build_object('description','Línea '||i,'quantity',2.50,'unit_price',1000)),'incluido',i,0,i,null,current_date+i%30,'sent',case when i%7=0 then now() end,now()-i*interval '61.123457 seconds',now(),'Cliente '||i,'8888-0000','codigo'||i,case when i%20<>0 and i%5=0 then '101110111' end,i,'c@correo.test',case when i%11=0 then now() end from generate_series(1,1200) i;
   insert into support_tickets select ('00000000-0000-4000-8000-'||lpad((95000+i)::text,12,'0'))::uuid,case when i%4>0 then ('00000000-0000-4000-8000-'||lpad((9910+i%40)::text,12,'0'))::uuid end,'Nombre','c@correo.test','Asunto "'||i||'"','Mensaje 🙂','open',case when i%10=3 then 'verification_documents' when i%6=0 then null else 'subject1' end,1000+i,false,now()-i*interval '1.5 hours',case when i%5>0 then now()-i*interval '1 hour' end,'user' from generate_series(1,600) i;
   insert into support_ticket_messages(ticket_id,sender_role,sender_name,body,created_at,attachments) select id,case n%2 when 0 then 'user' else 'admin' end,'Persona','Línea '||n,created_at+n*interval '1 minute',case when n=3 and case_number%9=0 then '[{"path":"a/b/c.pdf"}]' else '[]' end::jsonb from support_tickets,generate_series(0,3) n`);
}
/** Quotes, cases and titles that change, get or lose their account; then the figures of an account whose 300 publications have 3 600 events, among 9 000. */
async function benchAccount(pg, db, sync) {
  const pro = id(9911), who = id(9910);
  await pg.exec(`update quotes set status='accepted' where quote_number%13=0;update quotes set deleted_at=now() where quote_number%17=0;update quotes set client_cedula=null where quote_number%25=0;delete from quotes where quote_number%19=0;update professional_offers set title='Otra '||title where title like 'Promoción 9%';
   update support_tickets set user_id='${who}' where user_id is null and case_number%8=0;update support_tickets set user_id=null where case_number%31=0;update support_tickets set topic='verification_appeal' where case_number%37=0;update support_tickets set email='otra@correo.test';delete from support_tickets where case_number%41=0;update support_ticket_messages set body='cambio' where body='Línea 2'`);
  for (const [type, field, table] of [["project_view", "projectId", "projects where client_id='" + who + "'"], ["project_lead_whatsapp", "project_id", "projects where client_id='" + who + "'"], ["job_view", "jobId", "job_posts where employer_id='" + pro + "'"], ["offer_view", "offerId", "professional_offers where professional_id='" + pro + "'"]])
    await pg.exec(`insert into interaction_events(id,event_type,metadata,created_at) select gen_random_uuid(),'${type}',jsonb_build_object('${field}',p.id,'channel','whatsapp'),now()-n*interval '2 days' from (select id from ${table} order by id limit 75) p,generate_series(1,12) n;insert into interaction_events(id,event_type,metadata,created_at) select gen_random_uuid(),'${type}',jsonb_build_object('${field}',gen_random_uuid()),now()-n*interval '1 hour' from generate_series(1,1350) n`);
  await pg.exec(`insert into interaction_events(id,event_type,source,professional_id,created_at) select gen_random_uuid(),'profile_view','profile','${pro}',now()-n*interval '1 hour' from generate_series(1,600) n`);
  await sync();
  const app = await benchApp(db, ["actividad", "solicitudes", "empleos", "estadisticas", "cotizaciones", "soporte"], "export * from './src/lib/account/copia';"), here = async (work) => { const r = await work; if (!r) throw new Error("the account was not answered by D1"); return { data: r }; };
  const none = { from: () => { throw new Error("a quote asked the database"); } }, one = (await pg.query("select t.id,t.user_id from support_case_rows t where not identity_review and not exists(select 1 from support_message_rows m where m.ticket_id=t.id and m.has_files) order by id limit 1")).rows[0];
  const own = (await pg.query("select user_id from support_case_rows group by 1 having not bool_or(identity_review) order by count(*) desc,1 limit 1")).rows[0].user_id;
  for (const [name, work] of [["figures of 30 days", () => app.actividadDeLaCopia(who, pro, 30)], ["figures since the start", () => app.actividadDeLaCopia(who, pro, 0)], ["100 quotes of a professional", () => app.cotizacionesDeLaCopia(none, { userId: id(9905), proId: id(9912) })], ["someone without quotes", () => app.cotizacionesDeLaCopia(none, { userId: id(9905), proId: null })],
    ["support cases", () => app.casosDeLaCopia(own)], ["one case", () => app.casoDeLaCopia(one.user_id, one.id)]]) await timed(`account · ${name}`, () => here(work()));
}
/** 900 profiles with two addresses each, some of them suspended, and 60 links with a business in every state. */
async function linkTables(pg) {
  await pg.exec(`alter table professionals add column if not exists is_banned boolean default false;
   create table professional_slug_aliases(slug text,professional_id uuid references professionals(id) on delete cascade,primary key(slug,professional_id));
   create table dir_place_legacy_links(professional_id uuid primary key references professionals(id) on delete cascade,place_id uuid,status text,legacy_slug text,legacy_snapshot jsonb,copied jsonb,decided_at timestamptz);
   insert into professionals(id,is_banned) select ('00000000-0000-4000-8000-'||lpad((97000+i)::text,12,'0'))::uuid,i%23=0 from generate_series(1,900) i;
   insert into professional_slug_aliases select x.slug,('00000000-0000-4000-8000-'||lpad((97000+i)::text,12,'0'))::uuid from generate_series(1,900) i,lateral(values('persona-'||i%700||'-'||left(md5(i::text),8)),('persona-'||i%700)) x(slug);
   insert into dir_place_legacy_links select ('00000000-0000-4000-8000-'||lpad((97000+i)::text,12,'0'))::uuid,(select id from dir_places order by id offset i limit 1),(array['confirmed','suggested','rolled_back'])[1+i%3],'persona-'||i||'-'||left(md5(i::text),8),'{"whatsapp":"no sale"}' from generate_series(1,60) i`);
}
/** Profiles that are renamed, suspended or deleted, and links that change; then an address of nobody and the profiles of a section. */
async function benchLinks(pg, db, sync) {
  await pg.exec(`insert into professional_slug_aliases select 'negocio-'||left(p.id::text,8)||right(p.id::text,4),p.id from professionals p where right(p.id::text,2)='17' and p.id::text like '%0097%';update professionals set is_banned=not is_banned where right(id::text,2)='31';delete from professionals where id::text like '%000097%44';
   update dir_place_legacy_links set status='confirmed' where status='suggested' and right(professional_id::text,1)='4';update dir_place_legacy_links set status='rolled_back' where status='confirmed' and right(professional_id::text,1)='6';update dir_place_legacy_links set decided_at=now()`);
  await sync();
  const app = await benchApp(db, ["resenas", "enlaces"], "export * from './src/lib/professionals/enlaces-copia';"), here = async (work) => { const r = await work; if (!r) throw new Error("the links were not answered by D1"); return { data: r }; };
  const ids = Array.from({ length: 500 }, (_, i) => id(97001 + i));
  for (const [name, work] of [["an address of nobody", () => app.copiedAddress("nadie-con-este-nombre")], ["an earlier address", () => app.copiedAddress("persona-5")], ["500 profiles of a section", () => app.copiedMoved(ids)], ["the business of a profile", () => app.copiedMovedTo("persona-3-nadie")]]) await timed(`links · ${name}`, () => here(work()));
}
/** The prices of the made-up database: the columns that the views of 829 name, with who reported, who decided and the notes. */
async function priceTables(pg) {
  await pg.exec(`create table price_observations(id uuid primary key,item_id uuid,place_id uuid,currency text default 'CRC',price numeric(14,2),source_kind text,source_id text,source_ref text,observed_at timestamptz,valid_from timestamptz,valid_to timestamptz,stale_after timestamptz,evidence_sha256 text,reporter_id uuid,moderation_status text,confidence text,moderation_note text,superseded_by uuid,created_at timestamptz default now());
   insert into price_observations(id,item_id,place_id,price,source_kind,source_id,source_ref,observed_at,valid_from,stale_after,reporter_id,moderation_status,confidence,moderation_note,created_at) select gen_random_uuid(),(select id from price_items order by id limit 1 offset i%300),case when i%9<>0 then (select id from dir_places order by id limit 1 offset i%40) end,i+0.55,case i%9 when 0 then 'official_aresep' when 1 then 'business' else 'user_report' end,(select id from dir_data_sources order by id limit 1 offset i%50),'Ref '||i,now()-i*interval '61.123457 seconds',now()-i*interval '61.123457 seconds',now()+(i%60-10)*interval '1 day',case when i%9>1 then gen_random_uuid() end,(array['published','pending','rejected','superseded'])[1+i%4],case i%9 when 0 then 'official' when 1 then 'business' else 'community' end,'Nota interna',now()-i*interval '7.5 seconds' from generate_series(1,1200) i`);
}
/** The prices of a fuel station with 60 of its own and the national ones, the national ones alone, and the queue, among 1 200. */
async function benchPrices(pg, db, sync) {
  await pg.exec(`update dir_verticals set active=true,requires_license=false where id=(select min(id) from dir_verticals);insert into dir_verticals(id,active,requires_license) values('fuel',true,false) on conflict(id) do update set active=true,requires_license=false;
   insert into dir_places(id,slug,name,vertical_id,status) values('${id(9950)}','gasolinera-de-prueba','Gasolinera','fuel','published');update price_items set active=true,rx_required=false,kind=case when unit_qty%2=0 then 'fuel' else 'lpg' end,unit_qty=4,unit_base='l' where id in(select id from price_items order by id limit 200);
   update price_observations set place_id='${id(9950)}' where id in(select id from price_observations where source_kind='business' order by id limit 60);update price_observations set moderation_status='published' where source_kind in('business','official_aresep');update dir_data_sources set name='Fuente',attribution='Fuente',public_attribution=true;update price_observations set source_id=(select min(id) from dir_data_sources) where not exists(select 1 from dir_data_sources s where s.id=source_id)`);
  // These columns are not watched by the triggers: in the source they never change.
  await pg.exec("insert into area_sync_log(area,tbl,k) select 'precios',v,jsonb_build_array(id)::text from price_observations,unnest('{price_published,price_report_queue}'::text[]) v");
  await sync();
  const app = await benchApp(db, ["precios", "resenas", "negocio"], "export * from './src/lib/directory/d1/prices';"), here = async (work, least) => { const r = await work; if (!r || (r.items ?? r).length < least) throw new Error("the prices were not answered by D1"); return { data: r }; }, none = { rpc: async () => ({ data: null }) };
  for (const [name, work] of [["those of a fuel station", () => here(app.pricesFromCopy("public_price_current", { p_place_slug: "gasolinera-de-prueba" }).then((r) => r?.data), 20)], ["the national ones", () => here(app.pricesFromCopy("public_price_current", {}).then((r) => r?.data), 20)],
    ["the queue of the team", () => here(app.readPriceQueue({ id: id(1) }, none).rpc("dir_admin_price_queue", { p_limit: 100 }).then((r) => r.data), 100)]]) await timed(`prices · ${name}`, work);
}
/** The comparator with the sizes of its last load in test: 300 products, 9 stores and 800 offers, with 400 prices of places and as many that were replaced. */
async function benchComparator(pg, db, sync) {
  await pg.exec(`delete from price_catalog;delete from price_stores;delete from price_offers_current;insert into price_items(id,slug,kind,name,unit_base,unit_qty,rx_required,active) select ('00000000-0000-4000-8000-'||lpad((70000+i)::text,12,'0'))::uuid,'comparable-'||i,'grocery','arroz '||i,'kg',2,false,true from generate_series(1,300) i;
   insert into price_catalog(item_id,brand,category,search_norm) select id,'Marca','c'||right(slug,1),name||' marca' from price_items where slug like 'comparable-%';insert into price_stores(id,name,vertical_id,active) select 'tienda'||i,'Tienda '||i,'grocery',true from generate_series(1,9) i;
   insert into price_offers_current(item_id,store_id,place_key,price,source_url,observed_at,stale_after) select ('00000000-0000-4000-8000-'||lpad((70001+i%300)::text,12,'0'))::uuid,'tienda'||(1+i%9),'${id(0)}',100+i,'https://tienda.test/'||i,now()-interval '1 hour',now()+interval '3 days' from generate_series(0,799) i;
   insert into dir_verticals(id,active,requires_license) values('grocery',true,false) on conflict(id) do update set active=true,requires_license=false;insert into dir_places(id,slug,name,vertical_id,status) select ('00000000-0000-4000-8000-'||lpad((71000+i)::text,12,'0'))::uuid,'super-de-prueba-'||i,'Súper '||i,'grocery','published' from generate_series(1,40) i;
   insert into price_observations(id,item_id,place_id,price,source_kind,source_id,observed_at,valid_from,stale_after,moderation_status,confidence) select ('00000000-0000-4000-8000-'||lpad((72000+i)::text,12,'0'))::uuid,('00000000-0000-4000-8000-'||lpad((70001+i%50)::text,12,'0'))::uuid,('00000000-0000-4000-8000-'||lpad((71001+i%40)::text,12,'0'))::uuid,100+i,'business',(select min(id) from dir_data_sources),now()-i%30*interval '1 day',now()-i%30*interval '1 day',now()+interval '20 days','published','business' from generate_series(0,399) i;
   update price_observations o set superseded_by=(select id from price_observations where moderation_status='published' order by id limit 1),currency='CRC' where moderation_status='superseded'`);
  // As in benchPrices: in the source these columns never change alone.
  await pg.exec("insert into area_sync_log(area,tbl,k) select 'comparador','price_replaced',jsonb_build_array(id)::text from price_observations where moderation_status='superseded'");
  await sync(); await db.prepare("update copy_state set v='all' where area='comparador' and k='scope'").run();
  const app = await benchApp(db, ["precios", "resenas", "negocio", "comparador"], "export * from './src/lib/directory/price-compare-server';"), here = async (work) => { const r = await work; if (!r.ok || !r.result) throw new Error("the comparator was not answered by D1"); return { data: r }; };
  globalThis.__benchNames = { rpc: async () => ({ data: null, error: { code: "bench" } }), from: () => { throw new Error("the comparator asked the database"); } };
  for (const [name, work] of [["landing", () => here(app.priceOverview(null, null))], ["search", () => here(app.searchPriceItems("arroz", null))], ["one product", () => here(app.comparePrices("comparable-1"))], ["its 90 days", () => here(app.priceHistory("comparable-1"))], ["a list of ten", () => here(app.basketPrices(Array.from({ length: 10 }, (_, i) => ({ slug: `comparable-${i + 1}`, qty: 1 }))))]]) await timed(`comparator · ${name}`, work);
  await db.prepare("update price_offers_current set stale_after='2020-01-01T00:00:00+00:00'").run(); await timed("comparator · landing, with every offer old, as now", () => here(app.priceOverview(null, null)));
  delete globalThis.__benchNames; await pg.exec("insert into area_sync_log(area,tbl,k) select 'comparador','price_offers_current',jsonb_build_array(item_id,store_id,place_key)::text from price_offers_current"); await sync();
}
/** The listings of the made-up database: the real public readers of 310 and 599 over tables with the columns that they name. */
async function listingTables(pg) {
  const listings = readFileSync(root + "supabase/migrations/310_pro_19_directory_listings.sql", "utf8"), part = (text, from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a); if (a < 0 || b < 0) throw new Error(from); return text.slice(a, b + to.length); }, end = "$$;";
  await pg.exec(`create table ref_vehicle_makes(id bigint primary key,name text,slug text);create table ref_vehicle_models(id bigint primary key,name text,slug text);create table dir_listing_sellers(profile_id uuid primary key,business_verified boolean);create table dir_listing_limits(key text primary key,value integer);
   create table dir_listing_vehicle(listing_id uuid primary key,make_id bigint,model_id bigint,vehicle_type text,version text,year smallint,condition text,mileage_km integer,transmission text,fuel text,drivetrain text,engine_cc integer,doors smallint,seats smallint,color text,accepts_trade_in boolean,seller_financing boolean,marchamo_current_declared boolean,rtv_current_declared boolean,taxes_paid_declared boolean,plate_private text,vin_private text);
   create table dir_listing_property(listing_id uuid primary key,operation text,property_type text,bedrooms smallint,bathrooms numeric(3,1),parking_spaces smallint,built_m2 numeric(10,2),lot_m2 numeric(14,2),floors smallint,year_built smallint,furnished boolean,pets_allowed boolean,in_condominium boolean,hoa_fee_minor bigint,min_lease_months smallint,amenities text[],folio_real_private text);
   create table dir_listing_media(id uuid primary key,listing_id uuid,sort smallint,width integer,height integer,path_1600 text,path_800 text,path_320 text,alt_es text,alt_en text,status text);create index on dir_listing_media(listing_id);create unique index on dir_listings(public_code) where title like '% de prueba';
   create table dir_listing_financing(place_id uuid primary key,annual_rate_pct numeric(5,2),max_term_months smallint,min_down_payment_pct numeric(5,2),status text,declared_at timestamptz,provider_kind text,provider_name text)`);
  await pg.exec([part(listings, "create or replace function public.dir_listing_limit(", end), part(listings, "create or replace function public.dir_listing_fuzz(", "b $$;"), part(listings, "create or replace view public.public_vehicle_listings", "l.expires_at>now();"), part(listings, "create or replace view public.public_property_listings", "l.expires_at>now();"), part(listings, "create or replace function public.dir_listing_public_photos(", "$$;"),
    part(readFileSync(root + "supabase/migrations/599_dir_listing_financing_metrics.sql", "utf8"), "create or replace function public.dir_listing_public_financing(", "'vehiculos' $$;")].join("\n"));
  await pg.exec(`insert into ref_vehicle_makes select i,'Marca '||i,'marca-'||i from generate_series(1,9) i;insert into ref_vehicle_models select i,'Modelo '||i,'modelo-'||i from generate_series(1,9) i;insert into dir_places(id,slug,name,vertical_id,status) values('${id(9900)}','agencia-de-prueba','Agencia','vehicle_dealer','published');
   insert into dir_listing_financing values('${id(9900)}',9.5,60,20,'active',now()-interval '10 days','own',null);
   insert into dir_listings(id,public_code,vertical,status,moderation_status,title,price_minor,currency,expires_at,seller_kind,seller_profile_id,place_id,description,lat,lng,published_at) select ('00000000-0000-4000-8000-'||lpad((90000+i)::text,12,'0'))::uuid,translate(lpad(i::text,6,'z'),'01','ab'),case when i<=240 then 'vehiculos' else 'inmuebles' end,'published','clear',case when i<=240 then 'Carro ' else 'Casa ' end||i||' de prueba',500000+i,'CRC',now()+interval '30 days','business','${id(9901)}',case when i<=60 then '${id(9900)}'::uuid end,repeat('Descripción "ñ" ',60),9.93,-84.08,now()-i*interval '1.5 hours' from generate_series(1,300) i;
   insert into dir_listing_vehicle(listing_id,make_id,model_id,vehicle_type,year,condition,accepts_trade_in,seller_financing,plate_private,vin_private) select id,1+price_minor%9,1+price_minor%9,'suv',2020,'used',false,true,'ABC123','1HGCM82633A004352' from dir_listings where title like 'Carro % de prueba';
   insert into dir_listing_property(listing_id,operation,property_type,bathrooms,built_m2,amenities) select id,'sale','house',2.5,120.5,'{pool,gym}' from dir_listings where title like 'Casa % de prueba';
   insert into dir_listing_media select p.id,l.id,n,1600,1200,'dir-listings/'||p.id||'/1600.webp','dir-listings/'||p.id||'/800.webp','dir-listings/'||p.id||'/320.webp','Foto',null,'active' from dir_listings l,generate_series(0,3) n,lateral(select gen_random_uuid() id where l.id is not null and n>=0) p where l.title like '% de prueba'`);
}
/** The boards of the made-up database: only the columns that 820 names (that they are the real ones is tests/direct-chat/tableros-d1.test.mjs). */
async function boardTables(pg) {
  await pg.exec(`alter table profiles add column if not exists full_name text;alter table profiles add column if not exists avatar_url text;alter table profiles add column if not exists client_identity_status text;create table if not exists professionals(id uuid primary key);
   ${["profile_id uuid", "slug text", "business_name text", "verification_status text", "whatsapp text", "call_phone text", "allow_phone_call boolean", "is_banned boolean default false"].map((c) => `alter table professionals add column if not exists ${c};`).join("")}
   create table employer_profiles(id uuid primary key,profile_id uuid,display_name text,location_label text);create table moderation_holds(target_type text,target_id uuid,active boolean default true);
   alter table job_posts alter column experience_level set default 'any',alter column responsibilities set default '[]',alter column requirements set default '[]',alter column benefits set default '[]',alter column employment_type set default 'full_time',alter column workplace_type set default 'onsite',alter column salary_period set default 'monthly',alter column currency set default 'CRC',alter column show_salary set default false,alter column openings set default 1,alter column status set default 'published',alter column updated_at set default now(),alter column screening_questions set default '[]';
   create table professional_offers(id uuid primary key,professional_id uuid,service_category_id text,title text,description text,offer_type text default 'service_offer',service_label text,image_urls text[] default '{}',price_now integer,price_before integer,currency text default 'CRC',price_unit text default 'total',location_label text,valid_until date,quantity_available integer,status text default 'published',created_at timestamptz,updated_at timestamptz default now(),contact_whatsapp text);
   alter table projects alter column status set default 'open',alter column allow_direct_contact set default true,alter column contact_mode set default 'whatsapp_direct',alter column guided_answers set default '{}';
   insert into profiles(id,full_name) values('${id(9910)}','Publica Ñ');insert into professionals(id,profile_id,slug,whatsapp) values('${id(9911)}','${id(9910)}','publica','8888-0000');
   insert into job_posts(id,employer_id,title,description,location_label,salary_min,show_salary,application_deadline,created_at) select ('00000000-0000-4000-8000-'||lpad((91000+i)::text,12,'0'))::uuid,'${id(9911)}','Empleo '||i,repeat('Descripción "ñ" ',60),'San José',100+i,i%2=0,case when i%10=0 then current_date+20 end,now()-i*interval '1.5 hours' from generate_series(1,300) i;
   insert into professional_offers(id,professional_id,title,description,price_now,created_at) select ('00000000-0000-4000-8000-'||lpad((92000+i)::text,12,'0'))::uuid,'${id(9911)}','Promoción '||i,repeat('Descripción "ñ" ',60),100+i,now()-i*interval '1.5 hours' from generate_series(1,300) i;
   insert into projects(id,client_id,title,description,created_at) select ('00000000-0000-4000-8000-'||lpad((93000+i)::text,12,'0'))::uuid,'${id(9910)}','Solicitud '||i,repeat('Descripción "ñ" ',60),now()-i*interval '1.5 hours' from generate_series(1,300) i`);
}
/** The boards, with 300 of each. */
async function benchBoards(db, sync) {
  await sync();
  const app = await benchApp(db, ["tableros"], "export * from './src/lib/marketplace/d1/boards';"), here = async (work) => { const r = await work; if (r === null) throw new Error("the boards were not answered by D1"); return { data: [r].flat() }; };
  for (const [name, work] of [["every job", () => app.boardFromCopy("empleos")], ["every promotion", () => app.boardFromCopy("promociones")], ["200 requests", () => app.requestsFromCopy(200, 0, undefined)], ["one job", () => app.publicationFromCopy("empleos", id(91007))], ["one request", () => app.requestsFromCopy(1, 0, id(93007))]]) await timed(`boards · ${name}`, () => here(work()));
}
/** The requests of a person and the proposals to one of them, among 750 and 450. */
async function benchRequests(pg, db, sync) {
  await pg.exec(`update projects set target_professional_id='${id(9911)}' where title like 'Solicitud 20%';update proposals set project_id='${id(93007)}',withdrawn_at=null where id in(select id from proposals order by id limit 20)`);
  await sync();
  const ask = async (table, calls) => { const r = await code.answerFromCopy(globalThis.__benchD1, "solicitudes", table, calls, { source: "bench", maxAgeMs: 1e9 }); if (!r || r.error) throw new Error("the requests were not answered by D1"); return r; }, newest = ["order", ["created_at", { ascending: false }]];
  for (const [name, work] of [["the 300 of a client", () => ask("projects", [["select", ["*"]], ["eq", ["client_id", id(9910)]], newest])], ["those sent to a professional", () => ask("projects", [["select", ["id, title"]], ["eq", ["target_professional_id", id(9911)]], newest, ["limit", [50]]])], ["one", () => ask("projects", [["select", ["*"]], ["eq", ["id", id(93007)]], ["maybeSingle", []]])], ["the proposals to one", () => ask("proposals", [["select", ["*"]], ["eq", ["project_id", id(93007)]], ["is", ["withdrawn_at", null]], newest])]]) await timed(`requests · ${name}`, work);
}
/** The jobs of an employer with who applied, and what a person sent, among 750 jobs and 450 applications. */
async function benchJobs(pg, db, sync) {
  await pg.exec(`update job_applications set job_id='${id(91007)}',applicant_id='${id(9910)}',status='submitted' where id in(select id from job_applications order by id limit 60)`);
  await sync();
  const app = await benchApp(db, ["empleos"], "export * from './src/lib/jobs/copia';"), here = async (work) => { const r = await work; if (r === null) throw new Error("the jobs were not answered by D1"); return { data: r }; }, names = { from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }) };
  globalThis.__benchNames = names; // only the names of who hires and who applied are asked to the database
  const jobs = async () => { const r = await app.empleosDeLaCopia(names, { employerId: id(9911) }, "id, title, description, status, created_at"); if (r && r.flatMap((j) => j.job_applications).length < 60) throw new Error("applications are missing"); return r; };
  for (const [name, work] of [["those of an employer, with 60 applications", jobs], ["what a person sent", () => app.postulacionesDeLaCopia(id(9910))]]) await timed(`jobs · ${name}`, () => here(work()));
  delete globalThis.__benchNames;
}
/** The pages of the listings, among 300. */
async function benchListings(pg, db, sync) {
  await sync();
  const [one, photo] = (await pg.query("select code from dir_listing_pages where place_slug='agencia-de-prueba' limit 1")).rows.concat((await pg.query("select id from dir_listing_photo_files limit 1")).rows);
  const app = await benchApp(db, ["anuncios"], "export * from './src/lib/directory/d1/listings';"), here = async (work) => { const r = await work; if (r === null) throw new Error("listings were not answered by D1"); return { data: [r] }; }, reader = app.readListings({ rpc: async () => { throw new Error("the listing was not answered by D1"); } });
  for (const [name, work] of [["one", () => reader.rpc("dir_listing_public", { p_code: one.code })], ["of a business", () => here(app.listingsOfPlaceFromCopy("vehiculos", "agencia-de-prueba", 6))], ["makes", () => here(app.vehicleMakesFromCopy())], ["files of a photo", () => here(app.listingPhotoFromCopy(photo.id))]]) await timed(`listings · ${name}`, work);
}
/** The reads of the reviews on the real engine, with a place that has 60 of them, and the rows that each one reads. */
async function benchReviews(pg, db, sync) {
  await pg.exec(`insert into dir_verticals(id,active,requires_license) values('prueba',true,false);insert into dir_places(id,slug,name,vertical_id,status,rating_count) values('${id(1)}','lugar-de-prueba','Lugar','prueba','published',60);
   insert into dir_place_managers(id,place_id,user_id,status) values('${id(2)}','${id(1)}','${id(3)}','active');
   insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,revision,created_at) select ('00000000-0000-4000-8000-'||lpad((100+i)::text,12,'0'))::uuid,'${id(1)}',('00000000-0000-4000-8000-'||lpad((200+i)::text,12,'0'))::uuid,'Persona',4,'Comentario','published',1,now()-i*interval '1 hour' from generate_series(1,60) i;
   insert into dir_review_helpful_votes(review_id,voter_id,active) select r.id,gen_random_uuid(),true from dir_reviews r,generate_series(1,3) where r.place_id='${id(1)}';insert into review_reactions(review_kind,review_id,user_id,reaction) select 'place',r.id,gen_random_uuid(),'gracias' from dir_reviews r where r.place_id='${id(1)}'`);
  await sync();
  const app = await benchApp(db, ["resenas"], "export * from './src/lib/directory/d1/reviews';"), slug = "lugar-de-prueba", ids = Array.from({ length: 20 }, (_, i) => id(101 + i));
  const reader = app.readReviews({ rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } });
  for (const [name, work] of [...["recientes", "mejor", "peor", "utiles"].map((sort) => [`list, ${sort}`, () => reader.rpc("dir_place_reviews_sorted", { p_slug: slug, p_sort: sort, p_after: null, p_actor: id(201) })]),
    ["public list, second page", async () => { const one = await reader.rpc("dir_place_reviews_public", { p_slug: slug, p_after: null }); benchRead = 0; return reader.rpc("dir_place_reviews_public", { p_slug: slug, p_after: one.data.nextCursor }); }], ["own review", () => reader.rpc("dir_review_mine", { p_actor: id(201), p_slug: slug })],
    ["reply targets", () => reader.rpc("dir_review_reply_targets", { p_actor: id(3), p_slug: slug })], ["reactions of 20", () => reader.rpc("review_reaction_counts", { p_kind: "place", p_ids: ids, p_actor: id(201) })], ["stars", () => app.reviewStarsFromCopy(id(1))], ["my reviews", () => app.reviewsByFromCopy(id(201), 50)]]) {
    await timed(`reviews · ${name}`, work);
  }
}
/** The same for a person with 6 lists of 20 places and 30 saved listings. */
async function benchSaved(pg, db, sync) {
  await pg.exec(`insert into dir_places(id,slug,name,vertical_id,status,locality,admin_area_1) select ('00000000-0000-4000-8000-'||lpad((3000+i)::text,12,'0'))::uuid,'guardado-'||i,'Lugar '||i,'prueba','published','Escazú','San José' from generate_series(1,20) i;
   insert into dir_saved_lists(id,owner_id,name,status,share_token,revision,created_at) select ('00000000-0000-4000-8000-'||lpad((4000+i)::text,12,'0'))::uuid,'${id(3)}','Lista '||i,'active',case when i=1 then repeat('ab',16) end,1,now() from generate_series(1,6) i;
   insert into dir_saved_list_items(list_id,place_id,added_at) select l.id,p.id,now() from dir_saved_lists l,dir_places p where l.owner_id='${id(3)}' and p.slug like 'guardado-%';
   insert into dir_listings(id,public_code,vertical,status,moderation_status,title,price_minor,currency) select ('00000000-0000-4000-8000-'||lpad((5000+i)::text,12,'0'))::uuid,'abc'||i,'vehiculos','published','clear','Carro',1000,'CRC' from generate_series(1,30) i;
   insert into dir_listing_saves(listing_id,profile_id,created_at) select id,'${id(3)}',now() from dir_listings where public_code like 'abc%'`);
  await sync();
  const app = await benchApp(db, ["resenas", "guardados"], "export * from './src/lib/directory/d1/saved';"), reader = app.readSaved({ rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } });
  for (const [name, work] of [["my lists", () => reader.rpc("dir_saved_lists_mine", { p_actor: id(3), p_slug: "guardado-1" })], ["my lists, a person without any", () => reader.rpc("dir_saved_lists_mine", { p_actor: id(4), p_slug: "guardado-1" })], ["shared list", () => reader.rpc("dir_saved_list_public", { p_token: "ab".repeat(16) })],
    ["is this listing saved", () => reader.rpc("dir_listing_saved_mine", { p_actor: id(3), p_code: "abc1" })], ["saved listings", () => app.savedListingsFromCopy(id(3))]]) await timed(`saved · ${name}`, work);
}
/** The page of a place with 40 photos, a chain of 60 branches, 10 events, 3 offers and a menu of 80 dishes; and 300 events of the country. */
async function benchPlace(pg, db, sync) {
  const P = "00000000-0000-4000-8000-000000006001", many = (base, n) => `('00000000-0000-4000-8000-'||lpad((${base}+i)::text,12,'0'))::uuid`;
  await pg.exec(`insert into dir_places(id,slug,name,vertical_id,status,claim_status,currency,admin_area_1,locality,rating_count) select ${many(6000)},'ficha-'||i,'Soda '||i,'restaurant','published','claimed','CRC','San José','Escazú',0 from generate_series(1,60) i;
   insert into dir_verticals(id,active,requires_license) values('restaurant',true,false);insert into dir_place_managers(id,place_id,user_id,status) values('${id(6100)}','${P}','${id(3)}','active');
   insert into dir_brands(id,slug,name,status,claim_status) values('${id(6101)}','cadena-de-prueba','Cadena','active','unclaimed');insert into dir_place_brands(place_id,brand_id) select ${many(6000)},'${id(6101)}' from generate_series(1,60) i;
   insert into dir_place_media(id,place_id,kind,url,origin,uploader_id,status,sort,path_1600,path_800,path_320,photo_store,created_at) select ${many(6200)},'${P}','photo','https://site.test/'||i,'user','${id(3)}','active',i,'a','b','c','r2',now()-i*interval '1 hour' from generate_series(1,40) i;
   insert into dir_events(id,place_id,title,starts_at,status,moderation_status) select ${many(6300)},('00000000-0000-4000-8000-'||lpad((6001+(i-1)/10)::text,12,'0'))::uuid,'Evento',now()+i*interval '3 hours','published','published' from generate_series(1,300) i;
   insert into dir_place_offers(id,place_id,title,terms,starts_on,ends_on,on_checkin,status,created_at) select ${many(6700)},'${P}','Oferta','Condiciones',current_date-3,current_date+9,false,'active',now() from generate_series(1,3) i;
   insert into dir_place_about(place_id,about) values('${P}','Texto');insert into dir_place_order_links(place_id,channel,value) values('${P}','phone','2222-3333');
   insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,party_max,horizon_days,min_notice_minutes,slots) values('${P}',true,false,8,30,60,'[{"weekday":1,"time":"12:00","capacity":4}]');
   insert into pro_menu_settings(place_id,prices_include_iva,prices_include_service,service_charge,iva_bps,service_bps,updated_at) values('${P}',true,false,true,1300,1000,now());
   insert into pro_menu_sections(id,place_id,name_es,sort,status,created_at) select ${many(6800)},'${P}','Sección '||i,i,'active',now() from generate_series(1,8) i;
   insert into pro_menu_items(id,section_id,name_es,price_minor,dietary,availability,sort,status,created_at) select ${many(6900)},('00000000-0000-4000-8000-'||lpad((6801+i%8)::text,12,'0'))::uuid,'Plato '||i,350000,'[]','available',i,'published',now() from generate_series(1,80) i`);
  await sync();
  const app = await benchApp(db, ["resenas", "ficha"], "export * from './src/lib/directory/d1/place';"), reader = app.readPlace({ rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } }), slug = "ficha-1";
  const ask = (name, a) => [name, () => reader.rpc(name, a)];
  for (const [name, work] of [["whole page", () => app.placeParts(slug, ["claim", "messages", "photos", "events", "order", "about", "offers", "reservation", "menu"])], ["what the public copy leaves", () => app.placeParts(slug, ["claim", "photos", "reservation", "menu"])],
    ask("dir_place_brand_public", { p_slug: slug }), ask("dir_brand_public", { p_slug: "cadena-de-prueba" }), ask("dir_place_menu_public", { p_slug: slug }), ask("dir_place_photo_object", { p_id: id(6201), p_staff: false }),
    ask("dir_events_public", { p_from: null, p_province: null, p_vertical: null, p_limit: 30, p_offset: 0 }), ask("dir_reservation_public_config", { p_slug: slug }), ["own photos", () => app.photosByFromCopy(id(3))]]) await timed(`place · ${name}`, work);
}
/** The data of a business: its page, its panel, and the searches by name over every place. */
async function benchBusiness(pg, db, sync) {
  const P = id(6001);
  await pg.exec(`update dir_places set name=coalesce(name,'Sin nombre '||slug);update dir_places set name_normalized=lower(name);update dir_places set attributes='{"parking":true}',phone='2222-3333',country_code='CR',email='negocio@correo.test' where slug like 'ficha-%';insert into dir_place_hours select '${P}',d,1,'08:00','17:30' from generate_series(0,6) d;
   insert into dir_data_sources(id,name,kind,license,public_attribution) values('fuente','Fuente','osm','ODbL',true);insert into dir_field_provenance(place_id,field,source_id) select '${P}',f,'fuente' from unnest('{name,phone,hours}'::text[]) f;
   insert into dir_place_attribute_answers(place_id,key,user_id,answer) select '${P}','delivery',gen_random_uuid(),'yes' from generate_series(1,40)`);
  await sync();
  const app = await benchApp(db, ["resenas", "ficha", "negocio"], "export * from './src/lib/directory/d1/business';"), reader = app.readBusiness({ rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } });
  for (const [name, a] of [["dir_place_public", { p_slug: "ficha-1" }], ["dir_place_hours_source", { p_slug: "ficha-1" }], ["dir_place_attribute_state", { p_slug: "ficha-1", p_actor: id(3) }], ["dir_owner_place_read", { p_actor: id(3), p_member: null, p_place: P }], ["dir_owner_place_attributes_read", { p_actor: id(3), p_member: null, p_place: P }]]) await timed(`business · ${name}`, () => reader.rpc(name, a));
  const places = (await db.prepare("select count(*) n from dir_places").all()).results[0].n; console.log(`with ${places} places:`);
  for (const [name, work] of [["search by name", () => app.lookupFromCopy({ words: ["soda", "7"], healthKinds: null, limit: 8 })], ["search of the team", () => app.staffSearchFromCopy("soda 7", 25)], ["phones", () => app.phonesFromCopy(() => false)]]) await timed(`business · ${name}`, work);
}
/** A place with 60 questions of 5 answers each, and a person with 40 visits. */
async function benchQuestions(pg, db, sync) {
  await pg.exec(`insert into dir_questions(id,place_id,author_name_snapshot,body,status,created_at) select ('00000000-0000-4000-8000-'||lpad((7000+i)::text,12,'0'))::uuid,'${id(6001)}','Persona','¿Pregunta?','published',now()-i*interval '1 hour' from generate_series(1,60) i;
   insert into dir_answers(id,question_id,author_name_snapshot,is_owner,body,status,created_at) select gen_random_uuid(),q.id,'Persona',false,'Respuesta','published',now() from dir_questions q,generate_series(1,5) where q.place_id='${id(6001)}';
   insert into dir_place_checkins(id,place_id,user_id,day,verified,created_at) select gen_random_uuid(),'${id(6001)}','${id(3)}',current_date-i,true,now() from generate_series(1,40) i`);
  await sync();
  const app = await benchApp(db, ["resenas", "preguntas"], "export * from './src/lib/directory/d1/questions';"), reader = app.readQuestions({ rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } });
  for (const [name, a] of [["dir_place_questions_public", { p_slug: "ficha-1" }], ["dir_place_checkin_state", { p_slug: "ficha-1", p_actor: id(3) }]]) await timed(`questions · ${name}`, () => reader.rpc(name, a));
}
/** The queues of the team, over everything that the others left and 40 reports of a place. */
async function benchQueues(pg, db, sync) {
  await pg.exec(`insert into dir_reports(id,place_id,kind,message,contact_email,status,created_at) select ('00000000-0000-4000-8000-'||lpad((8000+i)::text,12,'0'))::uuid,'${id(6001)}','other','Mensaje','persona@correo.test','open',now()-i*interval '1 hour' from generate_series(1,40) i;
   update dir_place_media set origin='user',status=case when sort%2=0 then 'pending' else 'active' end where place_id='${id(6001)}';update dir_brands set name=coalesce(name,'Sin nombre'),name_normalized=lower(coalesce(name,'sin nombre'));
   insert into dir_place_actions(actor_id,action_id,input,result) select '${id(3)}',gen_random_uuid(),jsonb_build_object('action','create','placeId',id,'source',jsonb_build_object('id','owner')),'{}' from dir_places where slug like 'guardado-%';update dir_places set status='draft' where slug like 'guardado-%';
   insert into dir_places(id,slug,name,name_normalized,vertical_id,status,claim_status,verification_level,rating_count,attributes) select ('00000000-0000-4000-8000-'||lpad((8100+i)::text,12,'0'))::uuid,'farmacia-'||i,'Farmacia '||i,'farmacia '||i,'pharmacy','published','unclaimed','imported',0,'{}' from generate_series(1,300) i`);
  await sync();
  const app = await benchApp(db, ["resenas", "ficha", "negocio", "preguntas", "colas"], "export * from './src/lib/directory/d1/queues';"), team = { id: id(9) }, reader = app.readQueues(team, { rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } });
  for (const [name, a] of [...["flagged", "hidden", "recent"].flatMap((p_filter) => [["dir_admin_review_queue", { p_filter, p_limit: 100 }], ["dir_admin_qa_queue", { p_filter, p_limit: 100 }]]), ...["pending", "flagged", "recent"].map((p_filter) => ["dir_admin_photo_queue", { p_filter, p_limit: 100 }]), ...["new", "hidden", "recent"].map((p_filter) => ["dir_admin_event_queue", { p_filter, p_limit: 100 }]),
    ["dir_admin_report_queue", { p_limit: 100 }], ["dir_admin_brand_queue", { p_query: null, p_limit: 60 }], ["dir_admin_pharmacy_queue", { p_query: "farmacia 7", p_limit: 20, p_offset: 0 }], ["dir_admin_moderation_log", { p_limit: 30 }]]) await timed(`queues · ${name}${a.p_filter ? `, ${a.p_filter}` : ""}`, () => reader.rpc(name, a));
  await timed("queues · requests to add a place", () => app.placeRequestsFromCopy(team));
}
/** The reads of the reservations and conversations, with a business that has 200 of each and a person with 200 conversations. */
async function benchContacts(pg, db, sync) {
  const place = id(9001), who = id(9002), person = id(9003), day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  await pg.exec(`insert into profiles(id,full_name) select ('00000000-0000-4000-8000-'||lpad((9100+i)::text,12,'0'))::uuid,'Persona '||i from generate_series(1,200) i;insert into profiles values('${person}','Una Persona');
   insert into dir_places(id,slug,name,vertical_id,status,claim_status,country_code,lat,lng,rating_count) values('${place}','negocio-con-mensajes','Negocio','restaurant','published','claimed','CR',10,-84,0);insert into dir_verticals(id,active,requires_license) select 'restaurant',true,false where not exists(select 1 from dir_verticals where id='restaurant');
   insert into dir_places(id,slug,name,vertical_id,status,claim_status,country_code,lat,lng,rating_count) select ('00000000-0000-4000-8000-'||lpad((9400+i)::text,12,'0'))::uuid,'otro-negocio-'||i,'Otro '||i,'restaurant','published','claimed','CR',10+i/1000.0,-84,0 from generate_series(1,200) i;
   insert into dir_place_managers(id,place_id,user_id,status,role) values('${id(9004)}','${place}','${who}','active','owner');insert into dir_place_managers(id,place_id,user_id,status,role) select gen_random_uuid(),id,gen_random_uuid(),'active','owner' from dir_places where slug like 'otro-negocio-%';
   insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,party_max,horizon_days,min_notice_minutes,slots) values('${place}',true,true,8,30,60,(select jsonb_agg(jsonb_build_object('weekday',d,'time','12:30','capacity',900)) from generate_series(0,6) d));
   insert into dir_reservations select gen_random_uuid(),'${place}','booking','B'||i,'${day}'::date+(i%4-1),time '12:30',2,'Persona','8888-0000',null,null,'${person}',null,'a'||i,'pending',1,now()-i*interval '1 minute' from generate_series(1,200) i;
   insert into dir_place_threads select gen_random_uuid(),'${place}',('00000000-0000-4000-8000-'||lpad((9100+i)::text,12,'0'))::uuid,'message',null,null,now()-i*interval '1 minute',now(),case when i%10=0 then null else now() end from generate_series(1,200) i;
   insert into dir_place_threads select gen_random_uuid(),('00000000-0000-4000-8000-'||lpad((9400+i)::text,12,'0'))::uuid,'${person}','quote',null,null,now()-i*interval '1 minute',case when i%10=0 then null else now() end,now() from generate_series(1,200) i;insert into dir_place_thread_messages(thread_id,sender,body,created_at) select id,'customer','Hola',last_message_at from dir_place_threads where subject is null`);
  await sync();
  const app = await benchApp(db, ["resenas", "ficha", "negocio", "contactos"], "export * from './src/lib/directory/d1/contacts';"), reader = app.readContacts({ rpc: async (n) => { throw new Error(`${n} was not answered by D1`); } });
  for (const [name, a] of [["dir_reservation_availability", { p_slug: "negocio-con-mensajes", p_day: day }], ["dir_reservation_owner_read", { p_actor: who, p_member: null, p_place: place, p_day: day }], ["dir_reservation_mine", { p_actor: person }], ["dir_place_threads_list", { p_actor: person, p_side: "customer", p_place: null }], ["dir_place_threads_list", { p_actor: who, p_side: "business", p_place: place }], ["dir_place_quote_candidates", { p_slug: "negocio-con-mensajes", p_actor: person }]]) await timed(`contacts · ${name}${a.p_side ? `, ${a.p_side}` : ""}`, () => reader.rpc(name, a));
  for (const [name, actor] of [["customer", person], ["manager", who], ["someone without any", id(9005)]]) { await timed(`contacts · unread, ${name}`, async () => { const n = await app.unreadThreadsFromCopy(actor); if (n === null) throw new Error("unread was not answered by D1"); return { data: [n] }; }); await timed(`contacts · inbox, ${name}`, async () => { const l = await app.inboxFromCopy(actor); if (!l) throw new Error("the inbox was not answered by D1"); return l; }); }
}
/** The lists of whoever manages 60 businesses and 5 brands, the claims of a person among 450, and the numbers of the panel. */
async function benchClaims(pg, db, sync) {
  const who = id(9601), person = id(9602), many = (base) => `('00000000-0000-4000-8000-'||lpad((${base}+i)::text,12,'0'))::uuid`;
  await pg.exec(`insert into dir_places(id,slug,name,vertical_id,status,claim_status,country_code) select ${many(9700)},'administrado-'||i,'Administrado '||i,'restaurant','published','claimed','CR' from generate_series(1,60) i;insert into dir_place_managers(id,place_id,user_id,status,role) select gen_random_uuid(),${many(9700)},'${who}','active','owner' from generate_series(1,60) i;
   insert into dir_brands(id,slug,name,status,claim_status) select ${many(9800)},'marca-administrada-'||i,'Marca '||i,'active','unclaimed' from generate_series(1,5) i;update dir_brands set claim_status='claimed',revision=2 where slug like 'marca-administrada-%';insert into dir_brand_managers(id,brand_id,user_id,status) select gen_random_uuid(),${many(9800)},'${who}','active' from generate_series(1,5) i;
   insert into dir_place_claims select gen_random_uuid(),${many(9700)},'${person}','document_review','open',null,'{}',null,null,0,now()-i*interval '1 hour' from generate_series(1,7) i`);
  await sync();
  const app = await benchApp(db, ["resenas", "ficha", "reclamos"], "export * from './src/lib/directory/d1/claims';"), here = async (work) => { const r = await work; if (r === null) throw new Error("claims were not answered by D1"); return { data: [r] }; };
  for (const [name, work] of [["businesses of a manager", () => here(app.placesOfManagerFromCopy(who))], ["of someone without any", () => here(app.placesOfManagerFromCopy(person))], ["open claims", () => here(app.openClaimsFromCopy(person))], ["claims to review", () => here(app.claimsToReviewFromCopy())], ["claims of a week", () => here(app.claimsSinceFromCopy(new Date(Date.now() - 7 * 86_400_000).toISOString()))],
    ["brands of a manager", () => app.readOwnBrands({ rpc: async () => { throw new Error("the brands were not answered by D1"); } }).rpc("dir_brand_manager_read", { p_actor: who })]]) await timed(`claims · ${name}`, work);
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let benchRead = 0;
async function timed(name, work) {
  benchRead = 0; const begun = performance.now(), r = await work(); if (!r || ("data" in r && !r.data)) throw new Error(name);
  console.log(`${name}: ${benchRead} rows read, ${(performance.now() - begun).toFixed(0)} ms`);
}
/** A door of the application (src/lib/directory/d1) with these areas on, over the local D1. */
async function benchApp(db, areas, contents) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://bench";
  for (const area of areas) { process.env[code.AREAS[area].sync] = process.env[code.AREAS[area].read] = "1"; await db.prepare("update copy_state set v=?1 where area=?2 and k='fresh_at'").bind(String(Date.now()), area).run(); }
  globalThis.__benchD1 = { prepare: (q) => db.prepare(q), batch: async (l) => { const r = await db.batch(l); benchRead += r.reduce((n, x) => n + (x.meta.rows_read ?? 0), 0); return r; } };
  const stub = { "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__benchD1}});", "@/lib/supabase/admin": "export const createAdminClient=()=>{if(globalThis.__benchNames)return globalThis.__benchNames;throw new Error('no database')};", "next/headers": "export const cookies=async()=>{throw new Error('no request')};",
    // The check of an account is not measured here.
    "@/lib/notifications/copia": "export const cuentaPuedeLeerCopias=async()=>false;export const lectorConCopia=cuentaPuedeLeerCopias;",
    "@/lib/session/gateway": "export const liveSession=async()=>null;export const knownSession=liveSession;", "@/lib/session/own-rows": "export const ownFail=()=>null,ownJson=ownFail;", "@/lib/supabase/server": "export const createClient=async()=>({});" };
  const page = await build({ stdin: { contents, resolveDir: root, loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", target: "es2022", tsconfig: root + "tsconfig.json",
    plugins: [{ name: "stubs", setup(b) { b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(stub, a.path) ? { path: a.path, namespace: "stub" } : undefined)); b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stub[a.path] })); } }] });
  return import(`data:text/javascript;base64,${Buffer.from(page.outputFiles[0].text).toString("base64")}`);
}
/** The primary keys, as migrations 808 to 835 list them. */
async function readKeys() { return new Map([...SQL.map((f) => readFileSync(root + f, "utf8")).join("").matchAll(/\('(\w+)','\w+','\{([\w,]+)\}'/g)].map((m) => [m[1], m[2].split(",")])); }

const side = await (args.bench ? bench() : hosted());
let bad = 0;
try {
  for (const area of side.areas) {
    const q = await queueOf(side.query, area);
    if (q) console.log(`${area}: ${q.leads ? "D1" : "Supabase"} saves first; ${q.keys.size} in the queue${q.keys.size ? `, the oldest of ${Math.round((Date.now() - q.oldest) / 60_000)} minutes, ${q.tries} tries at most` : ""}`);
    for (const table of code.AREAS[area].tables) {
      const r = await compareTable(side.rpc, side.query, area, table); bad += r.missing + r.different + r.extra;
      console.log(`${area} · ${table}: ${r.source} in Supabase, ${r.copy} in D1; same ${r.same}, missing ${r.missing}, different ${r.different}, extra ${r.extra}${r.waiting ? `, waiting ${r.waiting}` : ""}`);
    }
  }
} finally { await side.close(); }
console.log(bad ? `${bad} differences` : "0 differences");
process.exitCode = bad ? 1 : 0;
