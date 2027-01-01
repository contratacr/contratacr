// Run: node --test tests/datos/buzon.test.mjs
// Conversations with a business with the real 581, 806, 840, 987 and 999 (docs/infra/puerta-de-datos.md): there and back, the notice that Postgres gives when a message arrives (one per conversation, with
// its push, read when it is read), another account cannot, the words only encrypted, and an account that is deleted. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, de, motor, SITIO, uid } from "./_motor.mjs";
import { funcion, migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const DUENNA = uid(90_001), YO = uid(90_002), OTRA = uid(90_003), LOCAL = uid(90_004), DOS = uid(90_005), RESENA = uid(90_006), NUEVA = uid(90_007), AUTOR = uid(90_008);
const TABLAS = `create table profiles(id uuid primary key,full_name text);
 create table dir_places(id uuid primary key,slug text,name text,status text,claim_status text,vertical_id text,country_code text default 'CR',admin_area_1 text,admin_area_2 text,admin_area_3 text,locality text,lat double precision,lng double precision);
 create table dir_place_managers(id uuid primary key default gen_random_uuid(),place_id uuid,user_id uuid,status text);
 create table dir_reviews(id uuid primary key,place_id uuid,author_id uuid,rating numeric(2,1),comment text,moderation_status text);
 create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text,title text,message text,data jsonb,read boolean not null default false,created_at timestamptz not null default now());
 create table notification_push_outbox(id bigint generated always as identity primary key,notification_id uuid,user_id uuid,status text not null default 'pending',completed_at timestamptz);
 create function dir_try_uuid(p text) returns uuid language plpgsql immutable as $$begin return p::uuid;exception when others then return null;end$$;
 create table rastro(de text);create function area_sync_note_view() returns trigger language plpgsql as $$begin insert into public.rastro values('copia');return null;end$$;`;
const trozo = (f, re) => { const m = re.exec(migracion(f)); assert.ok(m, `${re} is not in ${f}`); return m[0]; };
const de581 = (re) => trozo("581_dir_place_messages.sql", re), de806 = (re) => trozo("806_one_notice_per_conversation.sql", re);

test("there and back, one notice per conversation, another account cannot, and an account that is deleted", { timeout: 180_000 }, async () => {
  const despues = [
    de581(/create table if not exists public\.dir_place_threads\([\s\S]*?\n\);[\s\S]*?create index if not exists dir_place_thread_messages_author[^;]*;/),
    "create trigger area_sync_queue_insert after insert on dir_place_threads for each row execute function area_sync_note_view()",
    ...["dir_place_messaging_ok", "dir_place_text_ok", "dir_place_quote_candidates"].map((n) => funcion("581_dir_place_messages.sql", n)),
    funcion("806_one_notice_per_conversation.sql", "capture_notification_push_outbox"), "create trigger capture after insert on notifications for each row execute function capture_notification_push_outbox()",
    ...["dir_place_thread_notify", "sync_dir_thread_notice"].map((n) => de806(new RegExp(`create or replace function public\\.${n}\\([\\s\\S]*?end \\$\\$`))),
    de806(/create trigger trg_sync_dir_thread_notice[\s\S]*?sync_dir_thread_notice\(\)/),
    ...["dir_place_message_send", "dir_place_message_reply", "dir_place_message_to_reviewer"].map((n) => trozo("840_message_sent_once.sql", new RegExp(`create or replace function public\\.${n}\\([\\s\\S]*?end \\$\\$;`))),
    trozo("999_data_business_places.sql", /^insert into public\.datos_tablas\(tabla,area,siguen\) values\('dir_place_threads'[^\n]*$/m),
    trozo("999_data_business_places.sql", /do \$buzon\$[\s\S]*?end \$buzon\$;/),
  ];
  const { pg, url, cierra, estado } = await supabase({ antes: TABLAS, despues });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows, manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  const avisos = (quien) => una("select type,title,message,read from notifications where user_id=$1 order by created_at,id", quien), colas = async () => (await una("select count(*)::int n from notification_push_outbox"))[0].n;
  try {
    await pg.exec(`insert into profiles values('${YO}','Yo Mismo'),('${OTRA}','Otra Persona'),('${DUENNA}','La Dueña'),('${AUTOR}','Quien Opina');
     insert into dir_places(id,slug,name,status,claim_status,vertical_id) values('${LOCAL}','mesa','Mesa Uno','published','claimed','restaurant'),('${DOS}','otra','Mesa Dos','published','claimed','restaurant');
     insert into dir_place_managers(place_id,user_id,status) values('${LOCAL}','${DUENNA}','active'),('${DOS}','${DUENNA}','active');
     insert into dir_reviews values('${RESENA}','${LOCAL}','${AUTOR}',4,'Bueno','published');`);
    // With the area still in Supabase the functions of 840 give their notice, and the new trigger adds none.
    bien(await pg.query("select dir_place_message_send($1,$2) data", [OTRA, JSON.stringify({ actionId: uid(91_000), slug: "mesa", kind: "message", body: "Antes de pasar" })]).then((r) => ({ error: null, data: r.rows })));
    assert.equal((await avisos(DUENNA)).length, 1); await pg.exec("delete from notifications;delete from notification_push_outbox");
    assert.equal((await va(m, "buzon")).estado, "d1");
    const sitio = cliente(m, SITIO);
    const pide = (n, mas = {}) => sitio.rpc("dir_place_message_send", { p_actor: YO, p_input: { actionId: uid(91_100 + n), slug: "mesa", kind: "message", body: "Texto-secreto", ...mas } });
    const hilo = bien(await pide(1)).threads[0].threadId; await manda();
    assert.deepEqual(await avisos(DUENNA), [{ type: "dir_message_received", title: "Yo", message: "Texto-secreto", read: false }]); assert.equal(await colas(), 1);
    // A second one before it is read: still one, with the new words, and back to the phone.
    await pg.exec("update notification_push_outbox set status='sent'");
    bien(await pide(2, { body: "Sigo aquí" })); await manda();
    assert.deepEqual(await avisos(DUENNA), [{ type: "dir_message_received", title: "Yo", message: "Sigo aquí", read: false }]); assert.deepEqual(await una("select status from notification_push_outbox"), [{ status: "pending" }]);
    // Sent again by the mirror (as if its number had been forgotten, so the row is really written over), it tells nobody again.
    const [fila] = await una("select to_jsonb(m) j from dir_place_thread_messages m where body='Sigo aquí'"), [{ v: ultimo }] = await una("select max(v)::int v from datos_versiones");
    await pg.exec("delete from datos_versiones where tabla='dir_place_thread_messages'; update notification_push_outbox set status='sent'");
    assert.deepEqual((await una("select datos_espejo($1::jsonb) r", JSON.stringify([{ t: "dir_place_thread_messages", a: "buzon", k: { id: fila.j.id }, r: fila.j, v: ultimo }])))[0].r, []);
    assert.equal((await una("select count(*)::int n from datos_versiones where tabla='dir_place_thread_messages'"))[0].n, 1, "it was written");
    assert.deepEqual(await avisos(DUENNA), [{ type: "dir_message_received", title: "Yo", message: "Sigo aquí", read: false }]); assert.deepEqual(await una("select status from notification_push_outbox"), [{ status: "sent" }]);
    // Opening it reads it there too.
    assert.equal(bien(await sitio.rpc("dir_place_thread_read", { p_actor: DUENNA, p_thread: hilo })).customerName, "Yo"); await manda();
    assert.deepEqual((await avisos(DUENNA)).map((a) => a.read), [true]);
    bien(await sitio.rpc("dir_place_message_reply", { p_actor: DUENNA, p_input: { actionId: uid(91_200), threadId: hilo, body: "Respuesta-secreta" } })); await manda();
    assert.deepEqual(await avisos(YO), [{ type: "dir_message_received", title: "Mesa Uno", message: "Respuesta-secreta", read: false }]);
    // Read before it arrives (Supabase did not answer meanwhile): no notice of something already seen.
    estado.al = (q) => { if (q.startsWith("rpc/datos_espejo")) throw new Error("down"); };
    bien(await sitio.rpc("dir_place_message_reply", { p_actor: DUENNA, p_input: { actionId: uid(91_201), threadId: hilo, body: "Otra más" } })); bien(await sitio.rpc("dir_place_thread_read", { p_actor: YO, p_thread: hilo })); estado.al = null; m.reloj += 600_000; await manda();
    assert.equal((await una("select count(*)::int n from dir_place_thread_messages where body='Otra más'"))[0].n, 1);
    assert.deepEqual((await avisos(YO)).map((a) => [a.message, a.read]), [["Respuesta-secreta", true]]);
    // A quote to two businesses: a conversation and a notice each.
    await pg.exec("delete from notifications");
    const dos = bien(await pide(3, { kind: "quote", subject: "Asunto-secreto", alsoSlugs: ["otra"] })).threads; assert.deepEqual(dos.map((t) => t.slug), ["mesa", "otra"]); await manda();
    assert.deepEqual((await avisos(DUENNA)).map((a) => a.type), ["dir_quote_received", "dir_quote_received"]);
    assert.deepEqual(bien(await pide(3, { kind: "quote", subject: "Asunto-secreto", alsoSlugs: ["otra"] })).threads.map((t) => t.name), ["Mesa Dos", "Mesa Uno"]);
    // To whoever wrote a review: once until they answer. The review is asked of Supabase, and read in D1 when `resenas` is there.
    const opina = (n, reviewId = RESENA, actor = DUENNA) => sitio.rpc("dir_place_message_to_reviewer", { p_actor: actor, p_input: { actionId: uid(91_300 + n), reviewId, body: "Gracias" } });
    assert.equal((await opina(0, RESENA, OTRA)).error.hint, "dir_tool_not_manager");
    const primero = bien(await opina(1)); assert.equal(bien(await opina(1)).replayed, true); assert.equal((await opina(2)).error.hint, "dir_message_wait");
    assert.deepEqual(bien(await sitio.rpc("dir_place_thread_read", { p_actor: AUTOR, p_thread: primero.threadId })).review, { rating: 4, comment: "Bueno" });
    await m.estado("resenas", "d1"); assert.equal((await opina(3, NUEVA)).error.code, "P0002");
    await m.datos.prepare("insert into datos_dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,revision,created_at,updated_at) values(?1,?2,?3,'X',5,'Nueva','published',1,'2026-01-01T00:00:00+00:00','2026-01-01T00:00:00+00:00')").bind(NUEVA, DOS, AUTOR).run();
    await pg.exec(`insert into dir_reviews values('${NUEVA}','${DOS}','${AUTOR}',5,'Nueva','published')`); bien(await opina(4, NUEVA)); await m.estado("resenas", "base");
    // At once: one business, one action sent twice gives one message; and with room for two more in the day, five give two.
    const local = (n, quien, body = "A la vez") => sitio.rpc("dir_place_message_send", { p_actor: quien, p_input: { actionId: uid(92_000 + n), slug: "mesa", kind: "message", body } });
    const doble = await Promise.all([local(0, OTRA), local(0, OTRA)]); assert.deepEqual(doble.map((r) => bien(r).replayed).sort(), [false, true]);
    await m.datos.prepare("with recursive s(n) as(select 1 union all select n+1 from s where n<56) insert into datos_dir_place_thread_messages(id,thread_id,action_id,sender,author_id,body,created_at) select 'relleno'||n,'otro','a'||n,'customer',?1,'x',?2 from s").bind(OTRA, new Date().toISOString().replace("Z", "+00:00")).run();
    assert.deepEqual((await Promise.all([1, 2, 3, 4, 5].map((n) => local(n, OTRA)))).map((r) => r.error?.hint ?? "bien").sort(), ["bien", "bien", "dir_message_limit", "dir_message_limit", "dir_message_limit"]);
    await m.datos.prepare("delete from datos_dir_place_thread_messages where thread_id='otro'").run();
    // Another account: neither lists, reads nor answers; a session does not reach the tables.
    assert.equal((await sitio.rpc("dir_place_threads_list", { p_actor: OTRA, p_side: "business", p_place: LOCAL })).error.code, "42501");
    assert.equal((await sitio.rpc("dir_place_thread_read", { p_actor: OTRA, p_thread: hilo })).error.hint, "dir_message_not_party");
    assert.equal((await sitio.rpc("dir_place_message_reply", { p_actor: OTRA, p_input: { actionId: uid(91_400), threadId: hilo, body: "Hola" } })).error.hint, "dir_message_not_party");
    assert.deepEqual(bien(await sitio.rpc("dir_place_threads_list", { p_actor: OTRA, p_side: "customer", p_place: null })).map((t) => t.last.body), ["A la vez"]);
    for (const quien of [cliente(m, de(YO)), cliente(m, de(OTRA)), cliente(m, de(null))]) { assert.equal((await quien.from("dir_place_thread_messages").select("body")).error.code, "42501"); assert.equal((await quien.rpc("dir_place_threads_list", { p_actor: YO, p_side: "customer", p_place: null })).error.code, "42501"); }
    // The words can not be read in either base.
    for (const base of [m.datos, m.contacto]) for (const { name } of (await base.prepare("select name from sqlite_master where type='table' and name like 'datos_%'").all()).results) { const all = JSON.stringify((await base.prepare(`select * from ${name}`).all()).results); for (const x of ["Texto-secreto", "Respuesta-secreta", "Asunto-secreto"]) assert.ok(!all.includes(x), `${x} is readable in ${name}`); }
    await manda(); assert.ok((await una("select 1 from rastro")).length, "what tells the copy goes on running with the mirror");
    await assert.rejects(pg.exec("delete from dir_place_threads"), /saved in another place/);
    // The account goes: first the engine, then Supabase, whose keys find nothing left.
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]); await manda();
    assert.deepEqual(await una("select 1 from dir_place_threads where customer_id=$1", YO), []);
    await pg.exec(`delete from profiles where id='${YO}'`);
    // Back: what is left, the same there, and the functions of Supabase give their notices again.
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='buzon'").run(); for (let i = 0; i < 20 && (await m.filas("select estado from datos_areas where area='buzon'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='buzon'"), [{ estado: "base", aviso: null }]);
    assert.equal((await una("select count(*)::int n from dir_place_threads"))[0].n, 3);
    await pg.exec("delete from notifications");
    await pg.query("select dir_place_message_send($1,$2)", [OTRA, JSON.stringify({ actionId: uid(91_500), slug: "mesa", kind: "message", body: "De vuelta" })]);
    assert.equal((await avisos(DUENNA)).length, 1);
    await pg.exec(readFileSync("docs/infra/rollback/999_data_business_places.sql", "utf8").match(/do \$\$ begin\n if exists\(select 1 from public\.datos_tablas where area='buzon'[\s\S]*?drop function if exists public\.dir_place_mirror_notice\(\);/)[0]);
    assert.equal((await una("select 1 from datos_tablas where area='buzon'")).length, 0);
  } finally { await m.stop(); await cierra(); }
});
