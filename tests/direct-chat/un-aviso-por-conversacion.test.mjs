// Migrations 806 and 807 in a disposable in-memory PostgreSQL (PGlite). No external database, nothing is sent.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { before } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const leer = (ruta) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const SQL_806 = "supabase/migrations/806_one_notice_per_conversation.sql", SQL_807 = "supabase/migrations/807_push_token_locale.sql";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, PRO, OTRA, PROF, CONV, CONV_B, LUGAR, HILO] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const db = new PGlite();
const filas = async (sql, valores = []) => (await db.query(sql, valores)).rows;
const avisos = (persona) => filas("select id, type, title, message, read, data from notifications where user_id = $1 order by created_at, id", [persona]);
const cola = (aviso) => filas("select id, status from notification_push_outbox where notification_id = $1 order by created_at, id", [aviso]);
const escribir = (quien, texto, archivos = [], card = null, conversacion = CONV) => db.query("insert into direct_messages (conversation_id, sender_id, body, attachment_urls, card) values ($1,$2,$3,$4,$5)", [conversacion, quien, texto, JSON.stringify(archivos), card && JSON.stringify(card)]);

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table profiles (id uuid primary key, full_name text, avatar_url text);
    create table professionals (id uuid primary key, profile_id uuid, business_name text);
    create table notifications (id uuid primary key default gen_random_uuid(), user_id uuid, type text, title text, message text, data jsonb, read boolean not null default false, created_at timestamptz not null default clock_timestamp());
    create table direct_conversations (id uuid primary key, client_id uuid, professional_profile_id uuid, client_unread_count int not null default 0, professional_unread_count int not null default 0, client_deleted_at timestamptz, professional_deleted_at timestamptz);
    create table direct_messages (id uuid primary key default gen_random_uuid(), conversation_id uuid references direct_conversations(id), sender_id uuid, body text, attachment_urls jsonb default '[]', card jsonb);
    create table notification_push_outbox (id uuid primary key default gen_random_uuid(), notification_id uuid not null references notifications(id) on delete cascade, user_id uuid not null, status text not null default 'pending', completed_at timestamptz, created_at timestamptz not null default clock_timestamp());
    create unique index notification_push_outbox_notification_uidx on notification_push_outbox (notification_id);
    create function capture_notification_push_outbox() returns trigger language plpgsql as $$ begin return new; end $$;
    create trigger trg_capture_notification_push_outbox after insert on notifications for each row execute function capture_notification_push_outbox();
    create table dir_places (id uuid primary key, name text, slug text);
    create table dir_place_managers (place_id uuid, user_id uuid, status text);
    create table dir_place_threads (id uuid primary key, place_id uuid, customer_id uuid, customer_read_at timestamptz, business_read_at timestamptz);
    create table dir_place_thread_messages (id uuid primary key default gen_random_uuid(), thread_id uuid, body text, created_at timestamptz not null default clock_timestamp());
    create table user_push_tokens (id uuid primary key default gen_random_uuid(), user_id uuid, token text, platform text, transport text default 'fcm', device_id text, app_version text, is_active boolean, last_seen_at timestamptz, updated_at timestamptz, created_at timestamptz default now(), unique (user_id, platform, token));
    insert into profiles values ('${ANA}', 'Ana Ejemplo Prueba'), ('${PRO}', 'Nombre Legal Reservado'), ('${OTRA}', 'Otra Persona');
    insert into professionals values ('${PROF}', '${PRO}', 'Taller Ejemplo');
    insert into direct_conversations (id, client_id, professional_profile_id, professional_unread_count) values ('${CONV}', '${ANA}', '${PRO}', 0), ('${CONV_B}', '${OTRA}', '${PRO}', 2);
    insert into notifications (user_id, type, title, message, data, created_at) values
      ('${PRO}', 'direct_message', 'Nuevo mensaje', 'viejo', '{"conversation_id":"${CONV_B}","link":"/es/mensajes?conversation=x"}', '2026-01-01'),
      ('${PRO}', 'direct_message', 'Nuevo mensaje', 'reciente', '{"conversation_id":"${CONV_B}","link":"/es/mensajes?conversation=x"}', '2026-01-02'),
      ('${PRO}', 'direct_message', 'Nuevo mensaje', 'ya leído en el chat', '{"conversation_id":"${CONV}"}', '2026-01-02');
    insert into dir_places values ('${LUGAR}', 'Café Ejemplo', 'cafe-ejemplo');
    insert into dir_place_managers values ('${LUGAR}', '${PRO}', 'active');
    insert into dir_place_threads (id, place_id, customer_id) values ('${HILO}', '${LUGAR}', '${ANA}');`);
  for (const ruta of [SQL_806, SQL_806, SQL_807, SQL_807]) await db.exec(leer(ruta));
  await db.exec("create trigger t after insert on direct_messages for each row execute function notify_direct_message_recipient()");
});

test("what was stored: one entry per conversation, with its sender, read when the chat is read", async () => {
  const lista = await avisos(PRO);
  assert.deepEqual(lista.map((a) => [a.title, a.message, a.read]).sort(), [["Ana Ejemplo Prueba", "ya leído en el chat", true], ["Otra Persona", "reciente", false]]);
  assert.ok(lista.some((a) => a.data.link === `/mensajes?conversation=${CONV_B}`));
});

test("the notice says who wrote and what; the business name, never the legal name", async () => {
  await escribir(PRO, "Hola, ¿a qué hora le sirve?");
  const [aviso] = await avisos(ANA);
  assert.deepEqual([aviso.title, aviso.message, aviso.data.sender_name, aviso.data.actor_profile_id], ["Taller Ejemplo", "Hola, ¿a qué hora le sirve?", "Taller Ejemplo", PRO]);
  assert.doesNotMatch(JSON.stringify(aviso), /Legal/);
  assert.equal(aviso.data.link, `/mensajes?conversation=${CONV}`);
  assert.equal((await cola(aviso.id)).length, 1);
});

test("another message updates the same entry and reaches the phone, also while the first push is being sent", async () => {
  const [antes] = await avisos(ANA);
  await db.query("update notification_push_outbox set status = 'processing' where notification_id = $1", [antes.id]);
  await escribir(PRO, "", [{ type: "image/jpeg" }]);
  let lista = await avisos(ANA);
  assert.deepEqual(lista.map((a) => [a.id, a.message]), [[antes.id, "Foto"]]);
  assert.deepEqual((await cola(antes.id)).map((f) => f.status), ["processing", "pending"]);
  await escribir(PRO, "", [{ type: "image/jpeg" }, { type: "image/png" }]);
  assert.equal((await avisos(ANA))[0].message, "2 fotos");
  await escribir(PRO, "", [{ type: "application/pdf" }]);
  assert.equal((await avisos(ANA))[0].message, "Archivo");
  await escribir(PRO, "Nota de voz (0:23)");
  lista = await avisos(ANA);
  assert.deepEqual([lista.length, lista[0].message], [1, "Nota de voz (0:23)"]);
  assert.deepEqual((await cola(antes.id)).map((f) => f.status), ["processing", "pending"]);
});

test("reading the chat reads its entry; the next message is a new unread one; deleting the chat removes it", async () => {
  await db.query("update direct_conversations set client_unread_count = 5 where id = $1", [CONV]);
  await db.query("update direct_conversations set client_unread_count = 0 where id = $1", [CONV]);
  const [leido] = await avisos(ANA);
  assert.equal(leido.read, true);
  await escribir(PRO, "x".repeat(500));
  const [nuevo, ...resto] = await avisos(ANA);
  assert.equal(resto.length, 0);
  assert.equal(nuevo.read, false);
  assert.notEqual(nuevo.id, leido.id);
  assert.equal(nuevo.message.length, 241);
  await db.query("update direct_conversations set client_deleted_at = now() where id = $1", [CONV]);
  assert.deepEqual(await avisos(ANA), []);
});

test("a job application card keeps its own notice", async () => {
  await escribir(ANA, "Postulación", [], { type: "job_application" });
  assert.ok((await avisos(PRO)).every((a) => a.message !== "Postulación"));
});

test("conversations with a business: one entry, first name of the customer, read by either side", async () => {
  await db.query("delete from notifications");
  const mensaje = async (texto, para, tipo) => { await db.query("insert into dir_place_thread_messages (thread_id, body) values ($1, $2)", [HILO, texto]); await db.query("select dir_place_thread_notify($1, $2, $3)", [HILO, para, tipo]); };
  await mensaje("¿Hay mesa para dos?", "business", "dir_quote_received");
  await mensaje("Para hoy", "business", "dir_message_received");
  let [aviso, ...resto] = await avisos(PRO);
  assert.equal(resto.length, 0);
  assert.deepEqual([aviso.type, aviso.title, aviso.message, aviso.data.link], ["dir_message_received", "Ana", "Para hoy", `/dashboard/negocio/mensajes?conversacion=${HILO}`]);
  await db.query("update dir_place_threads set business_read_at = now() where id = $1", [HILO]);
  assert.equal((await avisos(PRO))[0].read, true);
  await mensaje("Sí, a las 7", "customer", "dir_message_received");
  [aviso] = await avisos(ANA);
  assert.deepEqual([aviso.title, aviso.message, aviso.read, aviso.data.link], ["Café Ejemplo", "Sí, a las 7", false, `/mis-mensajes?conversacion=${HILO}`]);
  await db.query("update dir_place_threads set customer_read_at = now() where id = $1", [HILO]);
  assert.equal((await avisos(ANA))[0].read, true);
});

test("a silent notice stays out of the phone", async () => {
  const [{ id: callado }] = await filas("insert into notifications (user_id, type, title, message, data) values ($1, 'support_reply', 't', 'm', '{\"push_suppressed\":true}') returning id", [ANA]);
  assert.deepEqual((await cola(callado)).map((f) => f.status), ["suppressed"]);
});

test("the phone's language: kept when an old app registers again, one function to call", async () => {
  await db.query("select set_config('test.uid', $1, false)", [ANA]);
  await db.query("select register_user_push_token('token-de-prueba', 'ios', null, null, 'fcm', 'en')");
  await db.query("select register_user_push_token('token-de-prueba', 'ios', null, null, 'fcm')");
  assert.deepEqual((await filas("select locale from user_push_tokens")).map((f) => f.locale), ["en"]);
  await db.query("select register_user_push_token('token-de-prueba', 'ios', null, null, 'fcm', 'fr')");
  assert.deepEqual((await filas("select locale from user_push_tokens")).map((f) => f.locale), ["en"]);
});

test("the rollbacks leave the previous functions working", async () => {
  for (const ruta of ["docs/infra/rollback/807_push_token_locale.sql", "docs/infra/rollback/806_one_notice_per_conversation.sql"]) await db.exec(leer(ruta));
  assert.equal((await filas("select to_regprocedure('public.direct_chat_public_name(uuid)') f"))[0].f, null);
  await db.exec("alter table direct_conversations add booking_id uuid, add project_id uuid");
  await db.query("delete from notifications");
  await escribir(PRO, "Uno"); await escribir(PRO, "Dos");
  assert.deepEqual((await avisos(ANA)).map((a) => [a.title, a.message]), [["Nuevo mensaje", "Dos"]]);
  await db.exec(leer(SQL_806)); await db.exec(leer(SQL_807));
});
