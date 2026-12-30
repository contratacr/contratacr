// Run: node --test tests/datos/*.test.mjs
// What `vitrina` promises besides answering as Postgres (docs/infra/puerta-de-datos.md): two at once over a cap, the way there and back with the real 987 and 996, and an account that is deleted. Everybody is invented.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { ANA, LUIS } from "./_llamadas.mjs";
import { cliente, motor, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";
import { funcion, migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; }, varios = (n, f) => Promise.all(Array.from({ length: n }, (_, k) => f(k)));
const dia = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10), codigos = (all) => all.map((r) => r.error?.code ?? "sí").sort();
const oferta = (d, place, n, actor = ANA) => d.rpc("dir_owner_offer_write", { p_actor: actor, p_member: null, p_input: { op: "create", offerId: uid(n), placeId: place, title: `Oferta ${n}`, terms: "x", startsOn: dia(0), endsOn: dia(5), onCheckin: false } });
const evento = (d, place, n, action = n + 500_000, actor = ANA) => d.rpc("dir_event_mutate", { p_actor: actor, p_member: null, p_input: { actionId: uid(action), action: "create", eventId: uid(n), placeId: place, event: { title: `Evento ${n}`, startsAt: `${dia(5)}T18:00:00Z` } } });
const acerca = (d, place, about, revision, actor = ANA) => d.rpc("dir_owner_place_about_write", { p_actor: actor, p_member: null, p_input: { actionId: crypto.randomUUID(), placeId: place, revision, about } });

let m; before(async () => { m = await motor(); await siembra(m); }); after(() => m.stop());
test("two at once: five offers in force, ten events a day, one change of each version, and each request once", { timeout: 300_000 }, async () => {
  const d = cliente(m, SITIO, { suelto: true });
  for (const [i, place] of [uid(7001), uid(7002), uid(7006)].entries()) {
    const de = (n) => 800_000 + i * 1000 + n;
    assert.deepEqual(codigos(await varios(9, (k) => oferta(d, place, de(k)))), ["42501", "42501", "42501", "42501", "sí", "sí", "sí", "sí", "sí"]);
    assert.equal(bien(await d.from("dir_place_offers").select("id").eq("place_id", place)).length, 5);
    const doble = await varios(2, () => evento(d, place, de(100))); assert.deepEqual(codigos(doble), ["sí", "sí"]); assert.deepEqual(doble[0].data, doble[1].data);
    assert.deepEqual(codigos(await varios(12, (k) => evento(d, place, de(101 + k)))), ["54000", "54000", "54000", "sí", "sí", "sí", "sí", "sí", "sí", "sí", "sí", "sí"]);
    assert.deepEqual(codigos(await varios(3, (k) => acerca(d, place, `Texto ${k}`, 0))), ["PT409", "PT409", "sí"]);
    const fin = await varios(3, () => d.rpc("dir_owner_offer_write", { p_actor: ANA, p_member: null, p_input: { op: "end", offerId: bien(doble[0]) && uid(de(0)), placeId: place } }));
    for (const r of fin) if (r.error) assert.equal(r.error.code, "P0002"); else assert.equal(r.data.status, "ended");
  }
});

// The real 987 and what 996 adds, over the tables as their migrations make them (without what does not count here). The rule of which drafts are erased and the erasing itself are the real ones.
const TABLAS = `create table profiles(id uuid primary key);create table dir_places(id uuid primary key,slug text,name text,status text,claim_status text,vertical_id text,revision int not null default 1,admin_area_3 text,locality text,address_line text,lat numeric,lng numeric,location_precision text,phone text,website text,email text,attributes jsonb,updated_at timestamptz not null default now());
 create table dir_place_managers(id uuid primary key default gen_random_uuid(),place_id uuid not null,user_id uuid not null,status text not null default 'active');
 create table dir_place_claims(id uuid primary key default gen_random_uuid(),place_id uuid not null,claimant_id uuid not null,method text not null default 'owner_created',self_signup boolean not null default false,status text not null default 'approved');
 create table dir_place_history(place_id uuid,action_id uuid,actor_id uuid,action text,revision int,before jsonb,after jsonb);create table dir_place_hours(place_id uuid);create table dir_field_provenance(place_id uuid,field text,source_id text,source_ref text,action_id uuid);
 create table dir_place_order_links(place_id uuid,channel text,value text,revision int,updated_at timestamptz);create table dir_place_order_link_history(place_id uuid,channel text,value text);
 create table dir_place_offers(id uuid primary key,place_id uuid not null,title text not null,terms text not null,starts_on date not null,ends_on date not null,on_checkin boolean not null default false,status text not null default 'active',created_by uuid not null,created_at timestamptz not null default clock_timestamp(),ended_at timestamptz);
 create table dir_place_about(place_id uuid primary key,about text not null,revision integer not null default 1,updated_by uuid not null,updated_at timestamptz not null default clock_timestamp());
 create table dir_events(id uuid primary key,place_id uuid not null,title text not null,starts_at timestamptz not null,ends_at timestamptz,price_text text,description text,status text not null default 'published',moderation_status text not null default 'published',moderation_reason text,moderated_by uuid,moderated_at timestamptz,reviewed boolean not null default false,revision integer not null default 1,created_by uuid not null,member_id uuid,created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp());
 create table dir_event_history(id bigint generated always as identity primary key,event_id uuid not null references dir_events(id),revision integer not null,action text not null,actor_id uuid not null,member_id uuid,action_id uuid not null,snapshot jsonb not null,at timestamptz not null default clock_timestamp());
 create table dir_place_actions(actor_id uuid not null,action_id uuid not null,input jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(actor_id,action_id));
 create table dir_moderation_log(id bigint generated by default as identity primary key,actor_id uuid not null,action_id uuid not null,kind text not null,target_id uuid not null,place_id uuid,decision text not null,reason text,before jsonb,after jsonb,at timestamptz not null default now(),unique(actor_id,action_id));
 create function dir_place_snapshot(p uuid) returns jsonb language sql stable as $$select jsonb_build_object('status',status) from dir_places where id=p$$;create function dir_receipt_without_place(j jsonb) returns jsonb language sql as $$select j$$;create function dir_snapshot_without_place(j jsonb) returns jsonb language sql as $$select j$$;`;
const NUEVA = /create function public\.dir_account_draft_places[\s\S]*?\$\$;/.exec(migracion("996_data_showcase.sql"))[0];
const conEllas = () => supabase({ antes: TABLAS, despues: [funcion("819_what_is_left_of_an_account.sql", "dir_account_erase_drafts"), NUEVA, ...[...migracion("996_data_showcase.sql").matchAll(/^insert into public\.datos_tablas[^;]*;/gm)].map(([q]) => q)] });
const canonica = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
/** The same moment, however each side writes it. */
const iguales = (rows) => rows.map((r) => canonica(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toISOString() : v])))).sort();
const TODAS = ["dir_place_offers", "dir_place_about", "dir_events", "dir_event_history"];

test("there and back with the real 987 and 996, and an account that is deleted: what is about its draft leaves first, so that Supabase can erase the draft", { timeout: 200_000 }, async () => {
  const { pg, url, cierra } = await conEllas(), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    const yo = uid(60), otra = uid(61), vivo = uid(901), borrador = uid(902), publicado = uid(903), compartido = uid(904), T = "2026-01-02T03:04:05.123456+00:00";
    await pg.exec(`insert into profiles values('${yo}'),('${otra}');insert into dir_places(id,slug,name,status,claim_status,vertical_id) values('${vivo}','vivo','Vivo','published','claimed','restaurant'),('${borrador}','borrador','Borrador','hidden','claimed','restaurant'),('${publicado}','estuvo','Estuvo','hidden','claimed','restaurant'),('${compartido}','dos','Dos','draft','claimed','restaurant');
     insert into dir_place_managers(place_id,user_id) values('${vivo}','${otra}'),('${borrador}','${yo}'),('${publicado}','${yo}'),('${compartido}','${yo}'),('${compartido}','${otra}');
     insert into dir_place_claims(place_id,claimant_id) values('${borrador}','${yo}'),('${publicado}','${yo}'),('${compartido}','${yo}');insert into dir_place_history(place_id,before,after) values('${publicado}',null,'{"status":"published"}');
     insert into dir_place_about(place_id,about,updated_by,updated_at) select id,'Sobre '||name,'${yo}','${T}' from dir_places;
     insert into dir_place_offers(id,place_id,title,terms,starts_on,ends_on,created_by,created_at) values('${uid(910)}','${vivo}','Oferta','x','2026-01-01','2026-02-01','${otra}','${T}');
     insert into dir_events(id,place_id,title,starts_at,created_by,created_at,updated_at) values('${uid(920)}','${vivo}','Feria','2026-02-01T10:00:00Z','${otra}','${T}','${T}');
     insert into dir_event_history(event_id,revision,action,actor_id,action_id,snapshot,at) values('${uid(920)}',1,'create','${otra}','${uid(921)}','{"id":"x","title":"Feria ñ"}','${T}');
     insert into dir_place_actions(actor_id,action_id,input,result,created_at) values('${yo}','${uid(930)}','{"eventId":"${uid(920)}","comment":"algo mío"}','{"a":1}','${T}'),('${yo}','${uid(931)}','{"reviewId":"r"}','{}','${T}');
     insert into dir_moderation_log(actor_id,action_id,kind,target_id,decision,before,after,at) values('${uid(62)}','${uid(932)}','event','${uid(920)}','approve','{}','{}','${T}'),('${uid(62)}','${uid(933)}','review','${uid(934)}','hide','{}','{}','${T}')`);
    const enPg = async () => Object.fromEntries(await Promise.all(TODAS.map(async (t) => [t, (await pg.query(`select to_jsonb(t) j from ${t} t`)).rows.map((r) => r.j)])));
    const antes = await enPg(), d = cliente(n, SITIO); await n.datos.prepare("update datos_areas set estado='base',paso=null").run();
    const ida = await va(n, "vitrina"); assert.equal(ida.estado, "d1", ida.aviso); const enD1 = async () => Object.fromEntries(await Promise.all(TODAS.map(async (t) => [t, bien(await d.from(t).select("*"))])));
    let hay = await enD1(); for (const t of TODAS) { assert.deepEqual(iguales(hay[t]), iguales(antes[t]), t); await assert.rejects(pg.exec(`delete from ${t}`), /saved in another place/, t); }
    // Only its part of the two tables of the whole directory came.
    assert.deepEqual((await n.filas("select action_id from datos_dir_place_actions_vitrina")).map((r) => r.action_id), [uid(930)]); assert.deepEqual((await n.filas("select kind from datos_dir_moderation_log_vitrina")).map((r) => r.kind), ["event"]);

    // Saved in D1, it arrives to Supabase; the numbers of the history go on.
    await n.fresca(); await n.datos.prepare("insert into dir_places(_k,_h,_at,_seen,id,slug,name,vertical_id,status) values(?1,'x',1,1,?1,'vivo','Vivo','restaurant','published')").bind(vivo).run();
    bien(await evento(d, vivo, 940, 941, otra)); bien(await oferta(d, vivo, 942, otra)); bien(await acerca(d, vivo, "Nuevo texto", 1, otra)); bien(await d.rpc("dir_admin_event_moderate", { p_actor: uid(62), p_input: { actionId: uid(943), eventId: uid(940), decision: "hide", reason: "Publicidad", expectedRevision: 1 } }));
    for (const who of [yo, LUIS]) for (const r of [await evento(d, vivo, 950, 951, who), await oferta(d, vivo, 952, who), await acerca(d, vivo, "x", 2, who)]) assert.equal(r.error?.code, "42501", who);
    let ms = 1_000_000; const minuto = () => n.claro("minuto", [], { ms: ms += 20_000 }); await minuto(); await minuto();
    hay = await enD1(); let alla = await enPg(); for (const t of TODAS) assert.deepEqual(iguales(alla[t]), iguales(hay[t]), t); assert.deepEqual(await n.filas("select * from datos_espejo"), []);

    // Without the engine taking it first, the erasing of the draft stops at the closed table. The rule of 996 says exactly which drafts those are.
    await assert.rejects(pg.query(`select dir_account_erase_drafts('${yo}')`), /saved in another place/);
    assert.deepEqual((await pg.query(`select dir_account_draft_places('${yo}') j`)).rows[0].j, [borrador]);
    await n.claro("olvida", [yo]); await n.claro("olvida", [yo]); await minuto(); await minuto();
    assert.deepEqual((await enD1()).dir_place_about.map((r) => r.place_id).sort(), [vivo, publicado, compartido].sort()); assert.ok(!JSON.stringify(await n.filas("select * from datos_dir_place_actions_vitrina")).includes("algo mío"));
    await pg.query(`select dir_account_erase_drafts('${yo}')`); assert.deepEqual((await pg.query(`select status,name from dir_places where id='${borrador}'`)).rows[0], { status: "removed", name: "Cuenta eliminada" });
    assert.deepEqual((await pg.query("select place_id from dir_place_about order by 1")).rows.map((r) => r.place_id), [vivo, publicado, compartido].sort());

    // And back: Supabase has what D1 had, and it is written there again.
    const ultimo = await enD1(); await n.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='vitrina'").run(); assert.equal((await acerca(d, vivo, "tarde", 2, otra)).status, 503);
    for (let i = 0; i < 12 && (await n.filas("select estado from datos_areas where area='vitrina'"))[0].estado === "volviendo"; i++) await minuto();
    assert.deepEqual(await n.filas("select estado,aviso from datos_areas where area='vitrina'"), [{ estado: "base", aviso: null }]);
    alla = await enPg(); for (const t of TODAS) assert.deepEqual(iguales(alla[t]), iguales(ultimo[t]), t);
    const sigue = (await pg.query(`insert into dir_event_history(event_id,revision,action,actor_id,action_id,snapshot) values('${uid(920)}',2,'update','${otra}','${uid(960)}','{}') returning id`)).rows[0]; assert.ok(Number(sigue.id) > Math.max(...ultimo.dir_event_history.map((r) => r.id)));
  } finally { await n.stop(); await cierra(); }
});
