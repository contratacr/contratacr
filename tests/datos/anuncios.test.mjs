// Run: node --test tests/datos/anuncios.test.mjs
// Listings with the real tables of 310, 599 and the part of 999 (docs/infra/puerta-de-datos.md): there and back, another account cannot, what is private only encrypted, and an account that is deleted. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, de, motor, SITIO, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const VENDE = uid(93_001), COMPRA = uid(93_002), OTRA = uid(93_003), L = uid(93_100), F = (n) => uid(93_200 + n), A = (n) => uid(93_300 + n);
const tablasDe = (f) => [...migracion(f).matchAll(/^create table if not exists public\.dir_(?:listing|fx)\w*\([\s\S]*?\);$|^create (?:unique )?index if not exists \w+ on public\.dir_listing\w*[^;]*;$|^alter table public\.dir_listing\w* [^;]*;$/gm)].map(([q]) => q);
const TABLAS = `create table profiles(id uuid primary key);create table dir_places(id uuid primary key,slug text,name text,status text,claim_status text,vertical_id text,verification_level text,attributes jsonb default '{}');
 create table dir_place_managers(id uuid primary key default gen_random_uuid(),place_id uuid,user_id uuid,role text,status text);
 create table ref_vehicle_makes(id bigint primary key,slug text,name text,active boolean);create table ref_vehicle_models(id bigint primary key,make_id bigint,slug text,name text,vehicle_type text,active boolean);
 create table dir_reports(id uuid primary key,place_id uuid,kind text,message text,contact_email text,reporter_id uuid,input_hash text,status text not null default 'open',resolution_note text,resolved_by uuid,resolved_at timestamptz,created_at timestamptz not null default now());`;

test("there and back, another account cannot, and an account that is deleted leaves its listings without a person", { timeout: 180_000 }, async () => {
  const propias = ["310_pro_19_directory_listings.sql", "590_dir_listing_requests.sql", "598_dir_listing_request_notice.sql", "599_dir_listing_financing_metrics.sql"].flatMap(tablasDe);
  const nueva = migracion("999_data_business_places.sql"), pares = [...nueva.matchAll(/^insert into public\.datos_tablas[\s\S]*?;$/gm)].map(([q]) => q).filter((q) => q.includes("'anuncios'")), bloque = /^do \$anuncios\$[\s\S]*?^end \$anuncios\$;$/m.exec(nueva)[0];
  const despues = ["create function area_sync_note_view() returns trigger language plpgsql as $$begin return null;end$$;", "alter table dir_reports add column listing_id uuid;", ...propias, ...pares, bloque];
  const { pg, url, cierra } = await supabase({ antes: TABLAS, despues });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows, manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  try {
    await pg.exec(`insert into profiles values('${VENDE}'),('${COMPRA}'),('${OTRA}');insert into ref_vehicle_makes values(1,'marca','Marca',true);insert into ref_vehicle_models values(2,1,'modelo','Modelo','car',true);`);
    await m.fresca(); assert.equal((await va(m, "anuncios")).estado, "d1");
    const sitio = cliente(m, SITIO);
    const muta = (n, action, revision, mas = {}, actor = VENDE) => sitio.rpc("dir_listing_mutate", { p_actor: actor, p_input: { action, actionId: A(n), listingId: L, revision, ...mas } });
    const alta = bien(await muta(1, "create", 0, { listing: { vertical: "vehiculos", sellerKind: "private", title: "Titulo-secreto del carro", description: "Un carro inventado para el viaje de ida y vuelta.", priceMinor: 1000000, currency: "CRC", adminArea1: "San José", adminArea2: "Escazú", lat: 9.934567, lng: -84.087654 }, vehicle: { makeId: 1, modelId: 2, year: 2015, condition: "used", platePrivate: "PLK-987", vinPrivate: "1HGBH41JXMN109186" } }));
    for (const f of [1, 2, 3, 4]) bien(await sitio.rpc("dir_listing_media_mutate", { p_actor: VENDE, p_input: { action: "add", actionId: A(10 + f), listingId: L, media: { id: F(f), sha256: String(f).repeat(64), width: 800, height: 600, path1600: `dir-listings/${F(f)}/1600.webp`, path800: `dir-listings/${F(f)}/800.webp`, path320: `dir-listings/${F(f)}/320.webp`, exifStripped: true } } }));
    bien(await muta(20, "status", 1, { status: "published" }));
    await manda();
    // A change of order moves rows that share (listing, sort), unique in Postgres and deferred.
    bien(await sitio.rpc("dir_listing_media_mutate", { p_actor: VENDE, p_input: { action: "reorder", actionId: A(30), listingId: L, order: [F(4), F(3), F(2), F(1)] } }));
    bien(await sitio.rpc("dir_listing_request_create", { p_actor: COMPRA, p_code: alta.code, p_input: { requestId: A(31), kind: "interest", name: "Nombre-secreto", email: "secreto@ensayo.invalid", phone: "8888 7777", message: "Mensaje-secreto" } }));
    bien(await sitio.rpc("dir_listing_save_set", { p_actor: COMPRA, p_code: alta.code, p_saved: true }));
    bien(await sitio.rpc("dir_listing_report_create", { p_actor: OTRA, p_code: alta.code, p_input: { reportId: A(32), kind: "other", message: "Denuncia-secreta del anuncio", email: "otra@ensayo.invalid" } }));
    // At once: two decisions over the same revision, one.
    const dos = await Promise.all(["reserved", "archived"].map((status, i) => muta(40 + i, "status", 2, { status })));
    assert.deepEqual(dos.map((r) => r.error?.code ?? "bien").sort(), ["PT409", "bien"]);
    // Another account, and who has no session.
    assert.equal((await muta(50, "status", 3, { status: "archived" }, OTRA)).error.code, "P0002");
    assert.equal((await sitio.rpc("dir_listing_request_set_status", { p_actor: OTRA, p_input: { requestId: A(31), status: "closed" } })).error.code, "P0002");
    assert.deepEqual(bien(await sitio.rpc("dir_listing_request_owner_list", { p_actor: OTRA, p_vertical: "vehiculos" })).items, []);
    for (const quien of [cliente(m, de(VENDE)), cliente(m, de(OTRA)), cliente(m, de(null))]) { assert.equal((await quien.from("dir_listings").select("id")).error.code, "42501"); assert.equal((await quien.rpc("dir_listing_owner_list", { p_actor: VENDE, p_vertical: "vehiculos" })).error.code, "42501"); }
    for (const base of [m.datos, m.contacto]) for (const { name } of (await base.prepare("select name from sqlite_master where type='table' and name like 'datos_%'").all()).results) { const all = JSON.stringify((await base.prepare(`select * from ${name}`).all()).results); for (const x of ["PLK-987", "1HGBH41JXMN109186", "Nombre-secreto", "secreto@ensayo.invalid", "8888 7777", "Mensaje-secreto", "Denuncia-secreta", "9.934567"]) assert.ok(!all.includes(x), `${x} is readable in ${name}`); }
    await manda();
    assert.deepEqual(await una("select l.title,v.plate_private,l.lat::float8 lat from dir_listings l join dir_listing_vehicle v on v.listing_id=l.id"), [{ title: "Titulo-secreto del carro", plate_private: "PLK-987", lat: 9.934567 }]);
    assert.deepEqual((await una("select id from dir_listing_media where status='active' order by sort")).map((r) => r.id), [F(4), F(3), F(2), F(1)]);
    assert.equal((await una("select count(*)::int n from dir_reports where listing_id=$1", L))[0].n, 1);
    await assert.rejects(pg.exec("delete from dir_listing_saves"), /saved in another place/);
    // Asking for the account to be deleted takes the listing off at once; in Supabase the same call does nothing while the area is there.
    await pg.exec(`select public.dir_account_close_listings('${VENDE}',false)`);
    bien(await sitio.rpc("dir_account_close_listings", { p_user: VENDE, p_all: false })); await manda();
    assert.equal((await una("select status from dir_listings"))[0].status, "archived");
    // The accounts go.
    for (const quien of [VENDE, COMPRA, OTRA]) { await m.claro("olvida", [quien]); await m.claro("olvida", [quien]); }
    await pg.exec("select public.dir_account_erase_listings('" + VENDE + "')"); await manda();
    assert.deepEqual(await una("select title,description,lat,status from dir_listings"), [{ title: "Cuenta eliminada", description: null, lat: null, status: "archived" }]);
    assert.deepEqual(await una("select plate_private,vin_private from dir_listing_vehicle"), [{ plate_private: null, vin_private: null }]);
    assert.deepEqual(await una("select name,phone,message,status from dir_listing_requests"), [{ name: "Cuenta eliminada", phone: null, message: null, status: "closed" }]);
    assert.deepEqual(await una("select reporter_id,contact_email from dir_reports"), [{ reporter_id: null, contact_email: null }]);
    assert.equal((await una("select count(*)::int n from dir_listing_saves"))[0].n, 0);
    assert.deepEqual(await una("select 1 from dir_listing_history h where to_jsonb(h)::text ~ 'PLK-987|Titulo-secreto|9.934567'"), []);
    assert.deepEqual(await una("select 1 from dir_listing_actions a where to_jsonb(a)::text ~ 'PLK-987|Titulo-secreto|9.934567'"), []);
    // Back, and the number of the next history goes on after the ones of D1.
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='anuncios'").run(); for (let i = 0; i < 20 && (await m.filas("select estado from datos_areas where area='anuncios'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='anuncios'"), [{ estado: "base", aviso: null }]);
    await pg.exec(`insert into dir_listing_history(listing_id,action_id,actor_id,action,revision,after) values('${L}',gen_random_uuid(),'${VENDE}','update',99,'{}')`);
    await pg.exec(readFileSync("docs/infra/rollback/999_data_business_places.sql", "utf8").match(/^-- The part of the listings[\s\S]*?^end \$anuncios\$;/m)[0]);
    assert.equal((await una("select 1 from datos_tablas where area='anuncios'")).length, 0);
  } finally { await m.stop(); await cierra(); }
});
