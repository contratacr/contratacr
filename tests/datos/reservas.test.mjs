// Run: node --test tests/datos/reservas.test.mjs
// Table reservations with the real 989 and 815 (docs/infra/puerta-de-datos.md): there and back, another account cannot, who asked only encrypted, and an account that is deleted. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, de, motor, SITIO, uid } from "./_motor.mjs";
import { funcion, migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const DUENNA = uid(90_001), YO = uid(90_002), OTRA = uid(90_003), LOCAL = uid(90_004);
const TABLAS = `create table profiles(id uuid primary key);create table dir_places(id uuid primary key,slug text,name text,status text,claim_status text,vertical_id text,verification_level text,attributes jsonb default '{}');
 create table dir_place_managers(id uuid primary key default gen_random_uuid(),place_id uuid,user_id uuid,status text);
 create table dir_place_actions(actor_id uuid not null,action_id uuid not null,input jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(actor_id,action_id));
 create table dir_reports(id uuid primary key,reporter_id uuid,contact_email text,input_hash text,status text,message text,listing_id uuid);
 create table dir_reservation_settings(place_id uuid primary key,enabled boolean not null,waitlist_enabled boolean not null,party_max smallint not null,horizon_days smallint not null,min_notice_minutes smallint not null,slots jsonb not null,revision integer not null default 1,updated_by uuid not null,member_id uuid,updated_at timestamptz not null default now());
 create table dir_reservation_settings_history(id bigint generated always as identity primary key,place_id uuid not null,revision integer not null,snapshot jsonb not null,actor_id uuid not null,member_id uuid,action_id uuid not null,at timestamptz not null default now(),unique(place_id,revision));
 create table dir_reservations(id uuid primary key,place_id uuid not null,kind text not null,reference text not null unique,day date not null,slot_time time,party_size smallint not null,name text not null,phone text,email text,note text,customer_id uuid,visitor_hash text,status text not null,revision integer not null default 1,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),access_hash text unique);
 create table dir_reservation_events(id bigint generated always as identity primary key,reservation_id uuid not null,actor_id uuid,member_id uuid,action_id uuid not null,action text not null,from_status text,to_status text not null,at timestamptz not null default now());
 create table dir_reservation_notices(id bigint generated always as identity primary key,reservation_id uuid not null,kind text not null,channel text not null,sender text not null,action_id uuid not null,at timestamptz not null default now(),unique(reservation_id,action_id));
 create table rastro(de text);create function area_sync_note_view() returns trigger language plpgsql as $$begin insert into public.rastro values('copia');return null;end$$;
 create trigger area_sync_queue_insert after insert on dir_reservations for each row execute function area_sync_note_view();`;

test("there and back, another account cannot, and an account that is deleted leaves its reservations without a person", { timeout: 180_000 }, async () => {
  const mil = migracion("989_data_imports.sql"), de989 = [...mil.matchAll(/^insert into public\.datos_tablas[\s\S]*?;$/gm)].map(([q]) => q).filter((q) => q.includes("'reservas'")).join("\n");
  const nueva = /create or replace function public\.dir_records_end_with_account[\s\S]*?\$function\$[\s\S]*?\$function\$;|create or replace function public\.dir_records_end_with_account[\s\S]*?\$\$[\s\S]*?\$\$;/i.exec(mil)[0];
  const puede = `create or replace function public.dir_reservation_customer_can_cancel(r dir_reservations) returns boolean language sql stable as $$select case when r.kind='booking' then r.status in('pending','confirmed') and r.day+r.slot_time>(clock_timestamp() at time zone 'America/Costa_Rica') else r.status in('waiting','notified') and r.day=(clock_timestamp() at time zone 'America/Costa_Rica')::date end$$;`;
  const despues = [`create or replace function public.dir_derived_uuid(p_base uuid,p_label text) returns uuid language sql immutable as $$select (substr(h,1,8)||'-'||substr(h,9,4)||'-4'||substr(h,14,3)||'-8'||substr(h,18,3)||'-'||substr(h,21,12))::uuid from(select md5('ccr-dir:'||p_base::text||':'||p_label) h)x$$;`,
    puede, funcion("815_records_end_with_the_account.sql", "dir_reservation_receipt_without_person"), de989, nueva, "create trigger zz_records_end after delete on profiles for each row execute function dir_records_end_with_account()"];
  const { pg, url, cierra } = await supabase({ antes: TABLAS, despues });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows, manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  const manana = new Date(Date.now() + 48 * 3_600_000).toISOString().slice(0, 10);
  try {
    await pg.exec(`insert into profiles values('${YO}'),('${OTRA}'),('${DUENNA}');insert into dir_places values('${LOCAL}','mesa','Mesa Uno','published','claimed','restaurant','claimed','{}');insert into dir_place_managers(place_id,user_id,status) values('${LOCAL}','${DUENNA}','active');`);
    // The section of the place is read from its copy.
    await m.datos.prepare("insert into dir_verticals(_k,_h,_at,_seen,id,active,requires_license) values('restaurant','x',1,1,'restaurant',1,0)").run(); await m.fresca();
    assert.equal((await va(m, "reservas")).estado, "d1");
    const sitio = cliente(m, SITIO);
    bien(await sitio.rpc("dir_reservation_settings_mutate", { p_actor: DUENNA, p_member: null, p_input: { actionId: uid(91_001), placeId: LOCAL, revision: 0, enabled: true, waitlistEnabled: true, partyMax: 4, horizonDays: 30, minNoticeMinutes: 0, slots: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, time: "19:00", capacity: 4 })) } }));
    const pide = (n, actor, name) => sitio.rpc("dir_reservation_request", { p_actor: actor, p_input: { actionId: uid(91_100 + n), reservationId: `${n}0000000-0000-4000-8000-000000000000`, slug: "mesa", day: manana, time: "19:00", partySize: 2, name, phone: "8888 7777", email: "secreto@ensayo.invalid", accessHash: String(n).repeat(64) } });
    bien(await pide(1, YO, "Nombre-secreto")); await m.fresca(); bien(await pide(2, OTRA, "Otro-nombre"));
    // Two places were left; who comes after does not fit.
    assert.equal((await pide(3, DUENNA, "Tarde")).error.hint, "dir_reservation_full");
    // At once: four places at that time and five who ask for two; two get them. And two decisions over the same revision: one.
    const otroDia = new Date(Date.now() + 96 * 3_600_000).toISOString().slice(0, 10);
    const juntos = await Promise.all([4, 5, 6, 7, 8].map((n) => sitio.rpc("dir_reservation_request", { p_actor: uid(92_000 + n), p_input: { actionId: uid(91_300 + n), reservationId: `${String(n).repeat(8)}-${String(n).repeat(4)}-4000-8000-000000000000`, slug: "mesa", day: otroDia, time: "19:00", partySize: 2, name: "A la vez", phone: "8888 6666", accessHash: String(n).repeat(64) } })));
    assert.deepEqual(juntos.map((r) => r.error?.hint ?? "bien").sort(), ["bien", "bien", "dir_reservation_full", "dir_reservation_full", "dir_reservation_full"]);
    const gana = juntos.find((r) => !r.error).data.reservationId, dos = await Promise.all(["confirm", "decline"].map((action, i) => sitio.rpc("dir_reservation_decide", { p_actor: DUENNA, p_member: null, p_input: { actionId: uid(91_400 + i), reservationId: gana, revision: 1, action } })));
    assert.deepEqual(dos.map((r) => r.error?.code ?? "bien").sort(), ["PT409", "bien"]);
    // Another account: neither reads the book of the business, nor decides, nor sees mine, nor reads a table.
    assert.equal((await sitio.rpc("dir_reservation_owner_read", { p_actor: OTRA, p_member: null, p_place: LOCAL })).error.code, "42501");
    assert.equal((await sitio.rpc("dir_reservation_decide", { p_actor: OTRA, p_member: null, p_input: { actionId: uid(91_200), reservationId: "10000000-0000-4000-8000-000000000000", revision: 1, action: "confirm" } })).error.code, "42501");
    assert.deepEqual(bien(await sitio.rpc("dir_reservation_mine", { p_actor: OTRA })).map((r) => r.name), ["Otro-nombre"]);
    for (const quien of [cliente(m, de(YO)), cliente(m, de(OTRA)), cliente(m, de(null))]) { assert.equal((await quien.from("dir_reservations").select("id")).error.code, "42501"); assert.equal((await quien.rpc("dir_reservation_mine", { p_actor: YO })).error.code, "42501"); }
    // Who asked can not be read in either base.
    for (const base of [m.datos, m.contacto]) for (const { name } of (await base.prepare("select name from sqlite_master where type='table' and name like 'datos_%'").all()).results) { const all = JSON.stringify((await base.prepare(`select * from ${name}`).all()).results); for (const x of ["Nombre-secreto", "secreto@ensayo.invalid", "8888 7777", "1".repeat(64)]) assert.ok(!all.includes(x), `${x} is readable in ${name}`); }
    await manda();
    assert.deepEqual((await una("select name,status from dir_reservations where name<>'A la vez' order by id")).map((r) => [r.name, r.status]), [["Nombre-secreto", "pending"], ["Otro-nombre", "pending"]]);
    assert.equal((await una("select count(*)::int n from dir_place_actions"))[0].n, 6); assert.ok((await una("select 1 from rastro")).length, "what tells the copy goes on running with the mirror");
    await assert.rejects(pg.exec("delete from dir_reservations"), /saved in another place/);
    // The account goes: first the engine, then Supabase, whose trigger does not touch a closed table.
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]);
    await pg.exec(`delete from profiles where id='${YO}'`); await manda();
    const mia = async () => (await una("select name,status,phone,email,access_hash,customer_id from dir_reservations where customer_id=$1", YO))[0];
    assert.deepEqual(await mia(), { name: "Cuenta eliminada", status: "cancelled", phone: null, email: null, access_hash: null, customer_id: YO });
    assert.deepEqual(await una("select 1 from dir_place_actions a where to_jsonb(a)::text ~ 'Nombre-secreto|8888 7777' and actor_id=$1", YO), []);
    assert.equal(bien(await sitio.rpc("dir_reservation_owner_read", { p_actor: DUENNA, p_member: null, p_place: LOCAL, p_day: manana })).items.length, 2);
    // Back: what is left, the same there, and with the table open 815 does its part again.
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='reservas'").run(); for (let i = 0; i < 20 && (await m.filas("select estado from datos_areas where area='reservas'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='reservas'"), [{ estado: "base", aviso: null }]);
    await pg.exec(`delete from profiles where id='${OTRA}'`);
    assert.equal((await una("select name from dir_reservations where customer_id=$1", OTRA))[0].name, "Cuenta eliminada");
    // The number of the next event goes on after the ones of D1.
    await pg.exec("insert into dir_reservation_events(reservation_id,action_id,action,to_status) values(gen_random_uuid(),gen_random_uuid(),'join','waiting')");
    await pg.exec(readFileSync("docs/infra/rollback/989_data_imports.sql", "utf8").replace(/^(begin|commit|set local[^;]*);/gm, "").replace(/delete from public\.datos_tablas where area='negocios'[^;]*;/, ""));
    assert.equal((await una("select 1 from datos_tablas where area='reservas'")).length, 0);
  } finally { await m.stop(); await cierra(); }
});
