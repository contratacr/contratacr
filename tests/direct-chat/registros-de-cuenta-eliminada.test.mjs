// Run: node --test tests/direct-chat/registros-de-cuenta-eliminada.test.mjs
// Migration 815: what the directory keeps of an account that is deleted. The real process (request, 165, 166) over the real reservations and
// reports, on an in-memory Postgres (PGlite), before and after 815. Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, [ANA, LUIS, EVA, GONE, ADMIN] = [1, 2, 3, 4, 9].map(uid), book = (n) => `00000${n}-0000-4000-8000-000000000000`, PLACE = uid(101), hash = (n) => String(n).padStart(64, "0");
const SQL815 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/815_records_end_with_the_account.sql`).find((f) => existsSync(f)), UNDO = "docs/infra/rollback/815_records_end_with_the_account.sql";
const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
const day = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const ERASED = "Cuenta eliminada", GONE_TEXT = "[Contenido eliminado por solicitud del usuario]", SECRETS = ["Ana Solano", "8888-1111", "ana@correo.test", "Alergia al maní", hash(601)];

/** The tables of the rest of the site that the deletion goes through, with only the columns it names. */
const REST = {
  professionals: "id uuid,profile_id uuid", bookings: "id uuid,client_id uuid,professional_id uuid", projects: "id uuid,client_id uuid", proposals: "id uuid,professional_id uuid,project_id uuid", job_posts: "id uuid,employer_id uuid",
  job_applications: "id uuid,applicant_id uuid,job_id uuid,resume_url text", professional_offers: "id uuid,professional_id uuid", professional_activity: "id uuid,professional_id uuid", professional_follows: "id uuid,follower_id uuid,professional_id uuid",
  reviews: "id uuid primary key,client_id uuid,professional_id uuid,moderation_status text", reports: "id uuid,reported_client_id uuid,professional_id uuid,professional_slug text,professional_name text,reporter_professional_id uuid,reporter_email text,reason text",
  support_tickets: "id uuid,user_id uuid,name text,email text,subject text,detail text,message text,handled_by uuid,handled_by_name text", support_ticket_messages: "sender_id uuid,sender_name text,body text,ticket_id uuid", support_messages: "user_id uuid,name text,email text,subject text,message text",
  direct_conversations: "id uuid,client_id uuid,professional_profile_id uuid,professional_id uuid", direct_messages: "conversation_id uuid,attachment_urls jsonb", whatsapp_contact_followups: "id uuid,client_id uuid,professional_id uuid", interaction_events: "viewer_user_id uuid", saved_items: "item_type text,item_id uuid",
  category_suggestions: "suggested_by uuid,suggested_name text,approved boolean", insurers: "suggested_by uuid,suggested_name text,approved boolean", provider_verification_log: "admin_id uuid,admin_name text", subscription_payments: "recorded_by uuid,reviewed_by uuid,note text",
  user_action_audit: "actor_user_id uuid,entity_owner_user_id uuid,actor_role text,entity_table text,entity_id text,request_method text,request_path text,request_host text,request_ip text,user_agent text,referer text,before_data jsonb,after_data jsonb,metadata jsonb",
  notifications: "id uuid default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text]))",
};
async function site() {
  const pg = new PGlite(), j = async (sql, args) => (await pg.query(sql, args)).rows[0]?.j;
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;
   create table auth.users(id uuid primary key,email text);create table storage.objects(bucket_id text,name text,owner_id text);
   create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.who',true),'')::uuid$$;create function auth.role() returns text language sql as $$select 'service_role'::text$$;
   create table profiles(id uuid primary key references auth.users on delete cascade,full_name text,email text,role text default 'client',is_disabled boolean default false,disabled_reason text,disabled_at timestamptz,updated_at timestamptz);
   ${Object.entries(REST).map(([t, c]) => `create table ${t}(${c})`).join(";")};
   create function content_is_held(text,uuid) returns boolean language sql as 'select false';create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["165", "166", "270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284"]) await pg.exec(migration(n));
  await pg.exec(`insert into auth.users values('${ANA}','ana@correo.test'),('${LUIS}','luis@correo.test'),('${EVA}','eva@correo.test');insert into profiles(id,full_name,email) select id,'Persona',email from auth.users;
   insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${PLACE}','soda-uno','Soda Uno','restaurant','published','claimed');insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(401)}','${PLACE}','${LUIS}','manager','${ADMIN}');
   insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,min_notice_minutes,updated_by,slots) values('${PLACE}',true,true,0,'${LUIS}','${JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, time: "23:45", capacity: 20 })))}')`);
  let n = 0; const act = () => uid(9000 + ++n), rpc = (name, ...args) => j(`select ${name}(${args.map((_, i) => `$${i + 1}`)}) j`, args);
  const reserve = (who, id, when, extra = {}) => rpc("dir_reservation_request", who, { actionId: act(), reservationId: book(id), slug: "soda-uno", day: when, time: "23:45", partySize: 2, name: "Ana Solano", phone: "8888-1111", email: "ana@correo.test", note: "Alergia al maní", accessHash: hash(id), ...extra });
  const decide = (id, revision, action) => rpc("dir_reservation_decide", LUIS, null, { actionId: act(), reservationId: book(id), revision, action });
  // Two to come, one of them confirmed; one cancelled by its link; one of the waitlist; and those of others.
  await reserve(ANA, 601, day(2)); await decide(601, 1, "confirm"); await reserve(ANA, 602, day(3)); await reserve(ANA, 603, day(4)); await rpc("dir_reservation_customer_cancel", { actionId: act(), accessHash: hash(603), revision: 1 });
  await rpc("dir_waitlist_join", ANA, { actionId: act(), reservationId: book(604), slug: "soda-uno", partySize: 3, name: "Ana Solano", phone: "8888-1111", accessHash: hash(604) });
  await reserve(EVA, 605, day(2), { name: "Eva Mora", email: "eva@correo.test", phone: "7777-1111", note: "Mesa afuera" }); await reserve(null, 606, day(2), { name: "Sin Cuenta", email: "otra@correo.test", phone: "7777-2222", note: "Silla para bebé", visitorHash: "ab".repeat(32) });
  // Past ones, and one of an account deleted before today.
  await pg.exec(`insert into dir_reservations(id,place_id,kind,reference,day,slot_time,party_size,name,phone,email,note,customer_id,status,access_hash) values('${book(607)}','${PLACE}','booking','PASADA','${day(-3)}','19:00',5,'Ana Solano','8888-1111',null,'Alergia al maní','${ANA}','confirmed','${hash(607)}'),('${book(608)}','${PLACE}','booking','VIEJAA','${day(5)}','19:00',5,'Persona Vieja','8888-2222',null,null,'${GONE}','confirmed',null)`);
  const report = (id, who, email, message) => rpc("dir_report_create", who, "soda-uno", { reportId: uid(id), kind: "wrong_info", message, ...(email ? { email } : {}) });
  await report(701, ANA, "ana@correo.test", "El horario ya no es ese"); await report(702, ANA, "ana@correo.test", "Texto ya resuelto"); await report(703, ANA, null, "Sin correo de contacto"); await report(704, EVA, "eva@correo.test", "Otra persona lo reporta");
  await rpc("dir_report_resolve", ADMIN, { actionId: act(), reportId: uid(702), decision: "reject" });
  const close = async (who) => { await pg.exec(`set app.who='${who}'`); const id = await rpc("request_my_account_deletion"); assert.equal(await rpc("finalize_account_deletion", id), true); };
  return { pg, j, rpc, decide, close, act, all: async (t, order = "id") => (await pg.query(`select to_jsonb(x) j from ${t} x order by ${order}`)).rows.map((r) => r.j) };
}
const traces = async (s) => { const text = JSON.stringify([await s.all("dir_reservations"), await s.all("dir_place_actions", "action_id"), await s.all("dir_reports")]); return SECRETS.filter((x) => text.includes(x)); };

test("before 815, the deletion leaves the reservations and the reports as they were written", async () => {
  const s = await site(), before = [await s.all("dir_reservations"), await s.all("dir_reports")]; await s.close(ANA);
  assert.equal(await s.j("select count(*)::int j from profiles where id=$1", [ANA]), 0); assert.deepEqual([await s.all("dir_reservations"), await s.all("dir_reports")], before); assert.deepEqual(await traces(s), SECRETS);
});

test("with 815 they end with the account; the business keeps its history, and nothing of others changes", async () => {
  const s = await site(); await s.pg.exec(readFileSync(SQL815, "utf8")); const before = Object.fromEntries((await s.all("dir_reservations")).map((r) => [r.id, r])), receipts = await s.all("dir_place_actions", "action_id"), reports = await s.all("dir_reports"); assert.deepEqual(await traces(s), SECRETS, "applying it erases nothing by itself");
  await s.close(ANA); const after = await s.all("dir_reservations"); assert.equal(after.length, 8); assert.deepEqual(await traces(s), []);
  const ends = { [book(601)]: "cancelled", [book(602)]: "cancelled", [book(603)]: "cancelled", [book(604)]: "left", [book(607)]: "confirmed" };
  for (const r of after) {
    const was = before[r.id]; if (!ends[r.id]) { assert.deepEqual(r, was, "of someone else, of a guest or of an account deleted before"); continue; }
    assert.deepEqual([r.name, r.phone, r.email, r.note, r.access_hash, r.status], [ERASED, null, null, null, null, ends[r.id]]); for (const k of ["place_id", "kind", "reference", "day", "slot_time", "party_size", "customer_id", "created_at"]) assert.equal(r[k], was[k], k); assert.equal(r.revision, was.revision + 1);
  }
  const events = (await s.all("dir_reservation_events")).filter((e) => e.actor_id === null && e.action === "customer_cancel"); assert.deepEqual(events.map((e) => [e.reservation_id, e.from_status, e.to_status]), [[book(601), "confirmed", "cancelled"], [book(602), "pending", "cancelled"], [book(604), "waiting", "left"]]);
  const now = await s.all("dir_place_actions", "action_id"); assert.equal(now.length, receipts.length); assert.equal(now.filter((r, i) => JSON.stringify(r) !== JSON.stringify(receipts[i])).length, 6); assert.ok(JSON.stringify(now).includes("Eva Mora"));
  const [open, done, plain, other] = await s.all("dir_reports"); assert.deepEqual([open, done, plain].map((r) => [r.reporter_id, r.contact_email, r.message, r.status]), [[null, null, "El horario ya no es ese", "open"], [null, null, GONE_TEXT, "rejected"], [null, null, "Sin correo de contacto", "open"]]); assert.deepEqual(other, reports[3]);
  // The business still reads and closes its day; the place of the table is free again, and its owner may resolve the report.
  const list = await s.rpc("dir_reservation_owner_read", LUIS, null, PLACE, day(-3)); assert.deepEqual(list.items.map((r) => [r.name, r.partySize, r.status]), [[ERASED, 5, "confirmed"]]); await s.decide(607, 2, "seated");
  assert.equal((await s.rpc("dir_reservation_availability", "soda-uno", day(2)))[0].left, 16); assert.equal(await s.rpc("dir_reservation_by_access", hash(601)), null); await s.rpc("dir_report_resolve", ADMIN, { actionId: s.act(), reportId: uid(701), decision: "reject" });
});

test("the history cannot be changed in any other way", async () => {
  const s = await site(); await s.pg.exec(readFileSync(SQL815, "utf8")); const no = (sql, why) => assert.rejects(s.pg.exec(sql), /immutable|never deleted|violates check/, why);
  const erase = (id) => `update dir_reservations set name='${ERASED}',phone=null,email=null,note=null,access_hash=null where id='${book(id)}'`;
  await no(erase(601), "the account exists"); await no(erase(606), "without an account"); await no(`update dir_reservations set name='Otra' where id='${book(608)}'`); await no(`update dir_reservations set phone=null where id='${book(608)}'`); await no(`${erase(608).replace("name=", "party_size=1,name=")}`); await no(`delete from dir_reservations where id='${book(608)}'`);
  await no("update dir_place_actions set input=dir_reservation_receipt_without_person(input),result=dir_reservation_receipt_without_person(result)"); await no("delete from dir_place_actions"); await no("update dir_place_actions set result='{}'");
  await s.close(ANA); await no("update dir_place_actions set result='{}'"); await no("delete from dir_place_actions"); await no(`update dir_reservations set party_size=9 where id='${book(601)}'`);
  for (const f of ["dir_records_end_with_account()", "dir_place_actions_guard()", "dir_reservation_receipt_without_person(jsonb)"]) for (const role of ["anon", "authenticated"]) assert.equal(await s.j("select has_function_privilege($1,$2,'execute') j", [role, f]), false, `${role} ${f}`);
});

test("undone before anything was erased, it can be applied again as it is", async () => {
  const s = await site(); for (const f of [SQL815, UNDO, SQL815]) await s.pg.exec(readFileSync(f, "utf8"));
  await s.close(ANA); assert.ok((await s.all("dir_reservations")).some((r) => r.name === ERASED));
});

test("undone, everything is as before, also with accounts already erased", async () => {
  const s = await site(); await s.pg.exec(readFileSync(SQL815, "utf8")); await s.close(ANA); await s.pg.exec(readFileSync(UNDO, "utf8")); await s.decide(607, 2, "no_show");
  const eva = (await s.all("dir_reservations")).find((r) => r.id === book(605)); await s.close(EVA); assert.deepEqual((await s.all("dir_reservations")).find((r) => r.id === book(605)), eva); await assert.rejects(s.pg.exec("update dir_place_actions set result='{}'"), /immutable/);
  await s.pg.exec(readFileSync(SQL815, "utf8").replace(/do \$\$declare c record[\s\S]*?end \$\$;\nalter table[^;]*;/, "")); // the rule of the contact stayed
});
