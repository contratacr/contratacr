// The loads of the directory with `negocios` out of Supabase (docs/infra/puerta-de-datos.md), from one end to the other and only on this computer:
//   node scripts/datos/cargas.mjs
// 1. What did not move (the bulk imports and the old businesses) is refused by the real functions while the area is away, and nothing is left half done.
// 2. The loader of every day (scripts/directory/load-prod-daily.mjs), as another process, through the door for the scripts: the real route, the engine in workerd over D1, and the real migrations over a
//    Postgres and a PostgREST of its own, that are deleted at the end. Also run again with the mirror behind and with its state lost.
// 3. health-cleanup, osm-reclassify-cleanup and taxonomy-reclassify through the same door.
// 4. The backfills, osm-filter-attributes, osm-import-sections and migrate-legacy-businesses three times over the same rows: with psql, with --api over Supabase and with --api through the door with the
//    area in D1. What is left in Supabase is compared row by row.
// Everybody is invented. It takes no address, no key and no env file: it cannot reach a hosted database.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import sharp from "sharp";
import { modulo, motor, uid } from "../../tests/datos/_motor.mjs";
import { va } from "../../tests/datos/_supabase.mjs";
import { DB_DEL_ENSAYO, enciende, SERVICIO, sql, URL_REST } from "./_base.mjs";

const root = resolve(import.meta.dirname, "../.."), SISTEMA = "c0a7f0e5-0000-4000-8000-000000000536", JEFE = uid(4), AT = "2026-12-01T12:00:00+00:00";
const di = (x, y = "") => console.log(`ok  ${x}${y ? ` · ${y}` : ""}`);
const lit = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'`;
const mete = (tabla, filas) => `insert into public.${tabla}(${Object.keys(filas[0])}) overriding system value select ${Object.keys(filas[0])} from jsonb_populate_recordset(null::public.${tabla},${lit(filas)}) on conflict (id) do update set ${Object.keys(filas[0]).filter((c) => c !== "id").map((c) => `${c}=excluded.${c}`)};`;
/** As whoever the database says, so that a failure says which statement. */
const replica = (q) => sql(`set client_min_messages=warning;set session_replication_role=replica;${q}`, "supabase_admin");

const SECCIONES = { restaurant: ["cuisines"], health: ["kind"], grocery: ["format"], food_shop: ["kind"], retail: ["kind"], hardware: ["kind"] };
const VERTICALES = Object.entries(SECCIONES).map(([id, attribute_keys], i) => ({ id, attribute_keys, active: true, requires_license: false, name_es: `Es ${id}`, name_en: `En ${id}`, path_es: id.replaceAll("_", "-"), path_en: id.replaceAll("_", "-"), sort: i }));
const FUENTES = [["osm", "osm"], ["contratacr", "staff"], ["owner", "owner"], ["staff", "staff"], ["google-maps", "web"], ["website", "web"]].map(([id, kind]) => ({ id, kind, name: `Fuente ${id}`, active: true, allows_phone: true, license: "prueba", attribution: "prueba", public_attribution: false }));

/** The businesses of the archive: [vertical, name, attributes]. Their OSM reference is node/<its number>. */
const NEGOCIOS = [
  ["restaurant", "Soda Uno", {}], ["restaurant", "Soda Dos", {}], ["restaurant", "Soda Tres", {}], ["restaurant", "Soda Cuatro", {}], ["restaurant", "Soda Cinco", {}], ["restaurant", "Soda Cerrada", {}],
  ["health", "Terapias Alternativas Luz", {}], ["grocery", "Verduleria La Huerta", {}], ["retail", "Vivero La Palma", { kind: "other" }], ["grocery", "A169 Deposito Aduanero", {}], ["grocery", "Bodega de pescaderia", {}],
];
const POIS = [
  { type: "node", id: 7, tags: { amenity: "clinic", healthcare: "alternative", name: "Terapias Alternativas Luz" } },
  { type: "node", id: 8, tags: { shop: "greengrocer", name: "Verduleria La Huerta" } },
  { type: "node", id: 10, tags: { shop: "wholesale", name: "A169 - DEPOSITO ADUANERO" } },
  { type: "node", id: 11, tags: { shop: "supermarket", name: "Bodega de pescaderia" } },
];
const lugar = (i) => `c0000000-0000-4000-8000-${String(i).padStart(12, "0")}`, slug = (i) => `negocio-inventado-${String(i).padStart(2, "0")}`;

async function archivo(folder) {
  const base = join(folder, "base"), arch = join(folder, "archivo"), col = join(arch, "collector");
  for (const d of [base, join(col, "data"), join(col, "review"), join(col, "img", slug(1)), join(arch, "filtro-fotos")]) mkdirSync(d, { recursive: true });
  const places = [], hours = [], prov = [];
  for (const [k, [vertical_id, name, attributes]] of NEGOCIOS.entries()) {
    const i = k + 1;
    places.push({ id: lugar(i), slug: slug(i), vertical_id, name, attributes, country_code: "CR", currency: "CRC", address_line: null, locality: "Centro", admin_area_1: "Heredia", admin_area_2: "Barva", admin_area_3: null, lat: 10 + i / 100, lng: -84.1, location_precision: "exact", phone: `+5062200${String(i).padStart(4, "0")}`, website: null, email: null, status: name === "Soda Cerrada" ? "closed_permanently" : "published", revision: 3, updated_at: AT });
    prov.push({ id: i * 2, place_id: lugar(i), field: "name", source_id: "osm", source_ref: `node/${i}`, observed_at: AT });
    if (i <= 5) { for (let d = 1; d < 6; d++) hours.push({ place_id: lugar(i), weekday: d, seq: 0, opens: "08:00:00", closes: "17:00:00" }); prov.push({ id: i * 2 + 1, place_id: lugar(i), field: "hours", source_id: "osm", source_ref: `node/${i}`, observed_at: AT }); }
  }
  for (const [f, l] of [["dir_places", places], ["dir_place_hours", hours], ["dir_field_provenance", prov], ["dir_data_sources", FUENTES]]) writeFileSync(join(base, `${f}.jsonl.gz`), gzipSync(l.map((r) => JSON.stringify(r)).join("\n") + "\n"));
  // One business that the collector found, reviewed, with one photo that the screener accepted.
  const dibujo = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="700"><rect width="100%" height="100%" fill="#4477aa"/>${Array.from({ length: 40 }, (_, k) => `<circle cx="${(k * 97) % 900}" cy="${(k * 61) % 700}" r="${12 + ((k * 7) % 40)}" fill="hsl(${(k * 23) % 360},70%,60%)"/>`).join("")}</svg>`;
  const foto = await sharp(Buffer.from(dibujo)).jpeg({ quality: 85 }).toBuffer(), file = `img/${slug(1)}/1-foto.jpg`;
  writeFileSync(join(col, file), foto);
  writeFileSync(join(col, "data", `${slug(1)}.json`), JSON.stringify({ slug: slug(1), name: "Soda Uno", collectedAt: AT, priority: 1, match: { confidence: "alta", nameScore: 1, phoneMatch: true, distanceM: 5 }, google: { placeUrl: "https://www.google.com/maps/place/inventado", website: "https://soda-uno.test", kept: [{ file, origin: "google-maps", kind: "interior", sourceUrl: "https://www.google.com/maps/place/inventado", author: null }] } }));
  writeFileSync(join(col, "review", "inventado.decisions.json"), JSON.stringify({ places: { [slug(1)]: { match: "alta", keep: { 1: "interior" } } } }));
  writeFileSync(join(arch, "filtro-fotos", "aceptadas.json"), JSON.stringify({ version: 1, files: { [`collector/${file}`]: createHash("sha256").update(foto).digest("hex") } }));
  writeFileSync(join(arch, "filtro-fotos", "rechazadas.json"), JSON.stringify({ version: 1, files: {}, sha: {} }));
  const pois = join(folder, "pois.json"); writeFileSync(pois, JSON.stringify({ elements: POIS }));
  return { base, arch, pois };
}

// ── 1. With the area away, the functions of Supabase refuse ─────────────────────────────────────────────────────────────────────────────────
/** Every function of the group that did not move, each with a request that does write while Supabase keeps the area: that is checked first, inside a transaction that is rolled back. */
function rechazos() {
  const lugarYa = uid(9001), pro = uid(9002), legado = uid(9004), dueño = uid(9003), otroDueño = uid(9006);
  replica(`insert into public.dir_places(id,slug,vertical_id,name,status,lat,lng,location_precision) values('${lugarYa}','ya-importado','grocery','Ya Importado','published',10,-84,'exact');
    insert into public.dir_field_provenance(place_id,field,source_id,source_ref,action_id) values('${lugarYa}','name','osm','node/900','${uid(9005)}');
    insert into auth.users(id,email) values('${JEFE}','jefe@ensayo.invalid'),('${dueño}','duenno@ensayo.invalid'),('${otroDueño}','otro@ensayo.invalid') on conflict do nothing`);
  const llama = (fn, input, actor = SISTEMA) => `set role service_role;select public.${fn}('${actor}'::uuid,${lit(input)}::jsonb);`;
  // The batches are staged while the area is open: staging writes only its own tables.
  const lote = uid(9100), extras = uid(9200);
  sql(llama("dir_import_stage", { actionId: uid(9101), batchId: lote, sourceId: "osm", fileName: "a.geojson", fileSha256: "a".repeat(64), rows: [{ ref: "node/901", vertical: "grocery", name: "Nuevo del Lote", lat: 10.5, lng: -84.5 }] }));
  sql(llama("dir_import_extras_stage", { actionId: uid(9201), batchId: extras, sourceId: "osm", fileName: "e.json", fileSha256: "b".repeat(64), rows: [{ ref: "node/900", websiteRaw: "https://ya.test", website: "https://ya.test" }] }));
  // An old business, moved while the area is open so that there is something to take back.
  replica([[pro, dueño, "Negocio Viejo", "negocio-viejo"], [legado, otroDueño, "Negocio Ya Pasado", "negocio-ya-pasado"]].map(([id, cuenta, name, suyo], i) => `insert into public.profiles(id,full_name,email,role) values('${cuenta}','Duenno Viejo ${i}','duenno${i}@ensayo.invalid','professional') on conflict (id) do nothing;
    insert into public.professionals(id,profile_id,business_name,category_id,slug,whatsapp) values('${id}','${cuenta}','${name}','veterinaria','${suyo}','8888777${i}');`).join(""));
  sql(llama("dir_legacy_business_migrate", { professionalId: legado, categoryId: "veterinaria", vertical: "grocery", grantOwner: false }, JEFE));
  const casos = [
    ["dir_import_commit", llama("dir_import_commit", { actionId: uid(9102), batchId: lote, publish: true })],
    ["dir_import_extras_commit", llama("dir_import_extras_commit", { actionId: uid(9202), batchId: extras })],
    ["dir_import_reclassify", llama("dir_import_reclassify", { actionId: uid(9301), sourceId: "osm", from: "grocery", to: "food_shop", rows: [{ ref: "node/900" }] })],
    ["dir_legacy_business_migrate", llama("dir_legacy_business_migrate", { professionalId: pro, categoryId: "veterinaria", vertical: "grocery" }, JEFE)],
    ["dir_legacy_business_rollback", llama("dir_legacy_business_rollback", { professionalId: legado, reason: "De prueba" }, JEFE)],
  ];
  const TABLAS = ["dir_places", "dir_place_hours", "dir_place_history", "dir_field_provenance", "dir_place_actions", "dir_import_batches", "dir_import_rows", "dir_import_extra_batches", "dir_import_extra_rows", "dir_place_managers", "dir_place_claims", "dir_place_claim_events", "dir_place_legacy_links", "professionals"];
  const FOTO = TABLAS.map((t) => `select '${t}',count(*),md5(coalesce(string_agg(x::text,'' order by x::text),'')) from public.${t} x;`).join(""), foto = () => sql(FOTO, "supabase_admin");
  const antes = foto();
  // What the tables say inside the transaction of the call, before it is undone.
  for (const [nombre, q] of casos) assert.notEqual(sql(`begin;${q}reset role;${FOTO}rollback;`, "supabase_admin").split("\n").slice(-TABLAS.length).join("\n"), antes, `${nombre} does write with the area here`);
  assert.equal(foto(), antes);
  sql("select public.datos_cerrar('negocios',true)", "supabase_admin");
  for (const [nombre, q] of casos) {
    assert.throws(() => sql(q, "supabase_admin"), (e) => /saved in another place|datos_cerrada/.test(String(e.stderr)), `${nombre} is refused`);
    assert.equal(foto(), antes, `${nombre} leaves nothing half done`);
  }
  sql("select public.datos_cerrar('negocios',false)", "supabase_admin");
  di("lo que no se trasladó se rechaza sin dejar nada", casos.map(([n]) => n).join(", "));
}

// ── 4. psql and --api ────────────────────────────────────────────────────────────────────────────────────
const LLAVES = ["kind", "cuisines", "soda", "brand", "chain", "publicService", "whatsapp", "social", "menuUrl", "format", "pool", "wifi", "atm"];
const TODAS_LAS_SECCIONES = ["restaurant", "banking", "fuel", "grocery", "health", "education", "lodging", "food_shop", "retail", "hardware", "parking", "car_wash", "attraction", "mall", "government", "transport", "tours", "auto_services", "vet_pets"]
  .map((id, i) => ({ id, attribute_keys: LLAVES, active: true, requires_license: false, name_es: `Es ${id}`, name_en: `En ${id}`, path_es: id.replaceAll("_", "-"), path_en: id.replaceAll("_", "-"), sort: i }));
const cuadro = (level, name) => ({ type: "relation", tags: { admin_level: level, name }, members: [{ type: "way", role: "outer", geometry: [[9, -85], [11, -85], [11, -83], [9, -83], [9, -85]].map(([lat, lon]) => ({ lat, lon })) }] });
const AREAS_ADMIN = { elements: [cuadro("4", "Provincia Inventada"), cuadro("6", "Canton Inventado")] };
/** [vertical, name, tags]: places that were already imported, node/<500+n>. */
const YA = [
  ["restaurant", "Soda La Esquina", { phone: "2222 1111", "website:menu": "soda.test/menu", cuisine: "chicken;pizza", "contact:whatsapp": "8888 0001", "contact:facebook": "sodaesquina" }],
  ["restaurant", "Rincon del Mar", { cuisine: "seafood", menu: "https://mar.test/carta" }],
  ["banking", "Banco Nacional Centro", { brand: "Banco Nacional", phone: "2222 3333" }],
  ["fuel", "Estacion Delta Norte", { brand: "Delta" }],
  ["grocery", "Pali del Sur", { phone: "2222 4444" }],
  ["health", "EBAIS Las Flores", { "operator:type": "public" }],
  ["lodging", "Cabinas El Sol", {}],
  ["restaurant", "Con Encargado", { phone: "2222 5555", cuisine: "pizza" }],
  ["restaurant", "Con Dato Propio", { phone: "2222 6666", cuisine: "pizza", menu: "propio.test/x" }],
  ["tours", "Mirador Viejo", { tourism: "attraction" }],
  ["auto_services", "Lavacar Viejo", { amenity: "car_wash" }],
];
const nodo = (id, n, tags) => ({ type: "node", id, lat: 9.5 + (n % 40) * 0.01, lon: -84.5 + Math.floor(n / 40) * 0.01, tags });
const NUEVOS = [
  { amenity: "parking", name: "Parqueo Central", opening_hours: "Mo-Fr 08:00-17:00", website: "https://parqueo.test", email: "Hola@Parqueo.test", phone: "2233 0001" },
  { amenity: "car_wash", name: "Lavacar Brillo", opening_hours: "Mo-Su 09:00-18:00" }, { tourism: "attraction", name: "Cascada Azul", website: "cascada.test" },
  { shop: "mall", name: "Plaza Grande" }, { shop: "butcher", name: "Carniceria El Corte" }, { amenity: "townhall", name: "Municipalidad Inventada" },
  { amenity: "school", name: "Escuela Inventada", operator: "MEP" }, { amenity: "bus_station", name: "Terminal Inventada" }, { tourism: "hotel", name: "Hotel Inventado", email: "info@hotel.test", opening_hours: "24/7" },
  { shop: "butcher", name: "Carniceria El Corte" }, { amenity: "parking", name: "Parqueo Central" },
  // More than the fifty that one batch of --api takes.
  ...Array.from({ length: 60 }, (_, i) => ({ shop: "clothes", name: `Tienda Inventada ${i + 1}`, ...(i % 7 ? {} : { opening_hours: "Sa 10:00-12:00", website: `https://t${i}.test` }) })),
];
const POIS_MODOS = { elements: [...YA.map(([, name, tags], i) => nodo(501 + i, 200 + i, { name, ...tags })), ...NUEVOS.map((tags, i) => nodo(1001 + i, i === 9 ? 4 : i === 10 ? 0 : i, tags))] };
function siembraModos() {
  replica("truncate public.dir_places,public.dir_field_provenance,public.dir_place_actions,public.dir_moderation_log,public.dir_reviews,public.dir_reports,public.profiles,public.professionals,public.dir_import_batches,public.dir_import_extra_batches,public.datos_versiones cascade");
  replica(mete("dir_verticals", TODAS_LAS_SECCIONES) + mete("dir_data_sources", FUENTES));
  replica(`insert into auth.users(id,email) values('${JEFE}','jefe@ensayo.invalid') on conflict do nothing;insert into public.profiles(id,full_name,email,role) values('${JEFE}','Jefe','jefe@ensayo.invalid','admin') on conflict (id) do nothing;
    insert into auth.users(id,email) values('${uid(9401)}','duenno@ensayo.invalid'),('${uid(9402)}','vet@ensayo.invalid') on conflict do nothing;
    insert into public.profiles(id,full_name,email,role) values('${uid(9401)}','Duenno','duenno@ensayo.invalid','client'),('${uid(9402)}','Vet','vet@ensayo.invalid','professional') on conflict (id) do nothing;
    insert into public.professionals(id,profile_id,business_name,category_id,slug,whatsapp) values('${uid(9403)}','${uid(9402)}','Veterinaria Vieja','veterinaria','veterinaria-vieja','8888 7777')`);
  for (const [i, [vertical, name]] of YA.entries()) {
    const id = lugar(500 + i), attrs = name === "Con Dato Propio" ? { menuUrl: "https://ya.test/menu" } : vertical === "tours" ? { kind: "other" } : {};
    replica(`insert into public.dir_places(id,slug,vertical_id,name,status,lat,lng,location_precision,attributes) values('${id}','ya-${501 + i}','${vertical}',${`'${name}'`},'published',${9.5 + i / 100},-83.5,'exact',${lit(attrs)});
      insert into public.dir_field_provenance(place_id,field,source_id,source_ref,action_id) values('${id}','name','osm','node/${501 + i}','${uid(9500 + i)}')`);
    if (name === "Con Encargado") replica(`insert into public.dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(9600)}','${id}','${uid(9401)}','manager','${JEFE}')`);
    if (name === "Con Dato Propio") replica(`insert into public.dir_field_provenance(place_id,field,source_id,action_id) values('${id}','attributes','owner','${uid(9601)}')`);
  }
}
/** What the scripts may have written, without the ids and the moments that each run makes its own. */
const FOTO_MODOS = {
  lugares: "select slug,name,vertical_id,status,verification_level,revision,claim_status,phone,website,email,attributes,lat,lng,admin_area_1,admin_area_2,admin_area_3,locality,address_line,location_precision from public.dir_places order by slug",
  horas: "select p.slug,h.weekday,h.seq,h.opens,h.closes from public.dir_place_hours h join public.dir_places p on p.id=h.place_id order by 1,2,3",
  procedencia: "select p.slug,f.field,f.source_id,f.source_ref,f.observed_at is null sin_fecha from public.dir_field_provenance f join public.dir_places p on p.id=f.place_id order by 1,2,3,4,5",
  historial: "select p.slug,h.action,h.revision from public.dir_place_history h join public.dir_places p on p.id=h.place_id order by 1,3",
  recibos: "select count(*) n from public.dir_place_actions",
  lotes: "select 'lugares' t,status,sum(row_count) filas from public.dir_import_batches group by status union all select 'extras',status,sum(row_count) from public.dir_import_extra_batches group by status order by 1,2",
  filas: "select (select count(*) from public.dir_import_rows)+(select count(*) from public.dir_import_extra_rows) n",
};
async function comparaModos({ directas, puerta, folder, audit, SUPABASE, DOOR, corre, alEspejo, otroMotor }) {
  const pois = join(folder, "pois-modos.json"), areas = join(folder, "areas.json"), bin = join(folder, "bin");
  writeFileSync(pois, JSON.stringify(POIS_MODOS)); writeFileSync(areas, JSON.stringify(AREAS_ADMIN)); mkdirSync(bin, { recursive: true });
  // `psql` of the scripts is the one inside of the database of this rehearsal.
  writeFileSync(join(bin, "psql"), `#!/bin/sh\nexec '${execFileSync("bash", ["-c", "command -v docker"], { encoding: "utf8" }).trim()}' exec -i -e PGPASSWORD=ensayo ${DB_DEL_ENSAYO} psql -U postgres -h 127.0.0.1 -d postgres "$@"\n`); chmodSync(join(bin, "psql"), 0o755);
  const api = { NEXT_PUBLIC_SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: SERVICIO }, foto = () => Object.fromEntries(Object.entries(FOTO_MODOS).map(([k, q]) => [k, JSON.parse(sql(`select coalesce(json_agg(t),'[]') from(${q}) t`, "supabase_admin"))]));
  const comun = ["--audit-dir", audit];
  async function corrida(modo) {
    const env = modo === "psql" ? { PGHOST: "127.0.0.1", PATH: `${bin}:${process.env.PATH}` } : modo === "puerta" ? { ...api, DATA_DOOR_URL: DOOR } : api, mas = modo === "psql" ? [] : ["--api"];
    const todos = [["osm-import-sections.mjs", ["--pois", pois, "--admin-areas", areas]], ["backfill-contacts.mjs", ["--pois", pois]], ["backfill-menu-links.mjs", ["--pois", pois]], ["osm-filter-attributes.mjs", ["--pois", pois]]];
    const antes = foto();
    for (const [script, args] of todos) await corre(script, [...args, ...comun, ...mas], env);
    if (modo === "puerta") await alEspejo();
    assert.deepEqual(foto(), antes, `${modo}: a dry run writes nothing`);
    for (const [script, args] of todos) { await corre(script, [...args, ...comun, ...mas, "--apply"], env); if (modo === "puerta") await alEspejo(); }
    const una = foto();
    for (const [script, args] of todos) { await corre(script, [...args, ...comun, ...mas, "--apply"], env); if (modo === "puerta") await alEspejo(); }
    // Run again: nothing of a place changes.
    const dos = foto(); for (const k of ["lugares", "horas", "historial"]) assert.deepEqual(dos[k], una[k], `${modo}: run again, ${k}`);
    return una;
  }
  const abre = () => { for (const area of ["negocios", "resenas"]) sql(`select public.datos_cerrar('${area}',false)`, "supabase_admin"); };
  // The sections before this one left the areas in D1 and their tables closed here.
  abre();
  const hechas = {};
  for (const modo of ["psql", "api", "puerta"]) {
    siembraModos(); if (modo === "puerta") await otroMotor();
    directas.length = 0; puerta.length = 0;
    hechas[modo] = await corrida(modo);
    if (modo === "puerta") {
      assert.deepEqual(directas, [], "nothing of the area straight to Supabase"); assert.deepEqual(puerta.filter((x) => !/ 20[0146]$/.test(x)), []);
      for (const f of ["dir_import_stage", "dir_import_commit", "dir_import_extras_stage", "dir_import_extras_commit", "dir_import_reclassify", "dir_place_mutate"]) assert.ok(puerta.some((p) => p.startsWith(`POST rpc/${f} `)), f);
    } else assert.equal(puerta.length, 0);
    if (modo === "puerta") abre();
  }
  const { psql } = hechas, de = (s) => psql.lugares.find((p) => p.name === s);
  assert.ok(psql.lugares.length > YA.length + 60, `${psql.lugares.length} places`); assert.equal(de("Soda La Esquina").phone, "+50622221111"); assert.ok(de("Soda La Esquina").attributes.menuUrl && de("Soda La Esquina").attributes.cuisines);
  assert.equal(de("Con Encargado").phone, null); assert.equal(de("Mirador Viejo").vertical_id, "attraction"); assert.equal(de("Lavacar Viejo").vertical_id, "car_wash"); assert.ok(psql.horas.length > 10);
  for (const modo of ["api", "puerta"]) for (const k of Object.keys(FOTO_MODOS)) assert.deepEqual(hechas[modo][k], psql[k], `${modo}: ${k} like psql`);
  di("psql, --api y --api por la puerta dejan las mismas filas", `${psql.lugares.length} lugares, ${psql.horas.length} horas, ${psql.procedencia.length} datos con su fuente`);

  // The old businesses: the same plan by one way and the other; their functions did not move.
  const plan = async (mas, env) => JSON.parse(/^\{$[\s\S]*^\}$/m.exec(await corre("migrate-legacy-businesses.mjs", ["--json", ...mas], env))[0]);
  const enPsql = { PGHOST: "127.0.0.1", PATH: `${bin}:${process.env.PATH}` };
  siembraModos(); const porPsql = await plan([], enPsql); assert.deepEqual(await plan(["--api"], api), porPsql); assert.equal(porPsql.rows.length, 1);
  await corre("migrate-legacy-businesses.mjs", ["--apply", "--actor", JEFE], enPsql); const movido = foto();
  siembraModos(); await corre("migrate-legacy-businesses.mjs", ["--apply", "--actor", JEFE, "--api"], api);
  for (const k of ["lugares", "horas", "procedencia"]) assert.deepEqual(foto()[k], movido[k], `migrate --api: ${k}`);
  di("migrate-legacy-businesses con --api", "mismo plan y mismas filas que con psql, con el área en Supabase");
}


// ── 2 and 3. Through the door ────────────────────────────────────────────────────────────────────────────
const folder = mkdtempSync(join(tmpdir(), "cargas-")), servidores = [];
const escucha = async (atiende) => { const s = createServer(atiende); servidores.push(s); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return `http://127.0.0.1:${s.address().port}`; };
const cuerpoDe = async (q) => { const b = []; for await (const c of q) b.push(c); return b.length ? Buffer.concat(b) : undefined; };
const contesta = async (res, r) => { res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); };

let base, m;
try {
  base = await enciende();
  replica(`truncate public.dir_places,public.dir_field_provenance,public.dir_place_actions,public.dir_moderation_log,public.dir_reviews,public.dir_reports,public.profiles cascade;${mete("dir_verticals", VERTICALES)}${mete("dir_data_sources", FUENTES)}`);
  rechazos();

  replica("truncate public.dir_places,public.dir_field_provenance,public.dir_place_actions,public.dir_moderation_log,public.dir_reports,public.profiles,public.professionals,public.dir_import_batches,public.dir_import_extra_batches cascade");
  // What the engine asks Supabase goes through here: `atrasado` keeps the mirror from arriving.
  let atrasado = false;
  const DEL_MOTOR = await escucha(async (q, res) => {
    const body = await cuerpoDe(q), headers = { ...q.headers }; delete headers.host; delete headers.connection; delete headers["content-length"];
    if (atrasado && q.url.includes("/rpc/datos_espejo")) { res.writeHead(503).end("{}"); return; }
    await contesta(res, await fetch(`${URL_REST}${q.url}`, { method: q.method, headers, body }));
  });
  m = await motor({ fuente: { url: DEL_MOTOR, llave: SERVICIO } });
  for (const v of VERTICALES) await m.datos.prepare("insert into dir_verticals(_k,_h,_at,_seen,id,active,requires_license,name_es,name_en) values(?1,'x',1,1,?1,1,0,?2,?3)").bind(v.id, v.name_es, v.name_en).run();
  // The copy of the sections that the engine reads, as the job of every minute leaves it.
  await m.fresca();
  for (const area of ["resenas", "negocios"]) { const ida = await va(m, area); assert.equal(ida.estado, "d1", `${area}: ${ida.aviso}`); }
  const alEspejo = async () => { for (let i = 0; i < 100; i++) { await m.claro("minuto", [], { ms: (m.reloj += 20_000) }); if (!(await m.filas("select count(*) n from datos_espejo"))[0].n) break; } assert.deepEqual(await m.filas("select (select count(*) from datos_espejo) por_enviar,(select count(*) from datos_apartadas) apartadas"), [{ por_enviar: 0, apartadas: 0 }], JSON.stringify(await m.filas("select tabla,motivo from datos_espejo where motivo is not null limit 5"))); };

  // What goes to Supabase straight, and what goes to the site. Nothing of the area may write straight.
  const { AREAS } = await modulo("export {AREAS} from './src/lib/datos/areas'"), escribeArea = new Set(Object.values(AREAS).flatMap((a) => [...a.tablas, ...Object.entries(a.funciones).filter(([, c]) => c === "escribe").map(([f]) => `rpc/${f}`)]));
  const directas = [], puerta = [], archivos = [];
  const SUPABASE = await escucha(async (q, res) => {
    const u = new URL(q.url, "http://x");
    if (u.pathname.startsWith("/storage/v1/")) { await cuerpoDe(q); archivos.push(`${q.method} ${u.pathname}`); res.writeHead(200, { "content-type": "application/json" }).end('{"Key":"x","Id":"x"}'); return; }
    const que = u.pathname.replace("/rest/v1/", ""); if (!["GET", "HEAD"].includes(q.method) && escribeArea.has(que)) directas.push(`${q.method} ${que}`);
    const body = await cuerpoDe(q), headers = { ...q.headers }; delete headers.host; delete headers.connection; delete headers["content-length"];
    await contesta(res, await fetch(`${URL_REST}${q.url}`, { method: q.method, headers, body }));
  });
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: SUPABASE, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: SERVICIO, DATA_DOOR_D1: "1", DATA_SCRIPTS_D1: "1" });
  globalThis.__avisos = [];
  globalThis[Symbol.for("__cloudflare-context__")] = { env: { DATOS: Object.fromEntries(["pide", "estado", "avisos", "avisados", "olvida"].map((k) => [k, (...a) => m.claro(k, a)])) }, ctx: undefined };
  const ruta = await modulo(`export * from "./src/app/api/datos/rest/v1/[...ruta]/route";`, { "server-only": "", "../supabase/admin": "export const createAdminClient=()=>({});", "../notifications/avisar": "export const avisar=async()=>({error:null});" });
  const DOOR = await escucha(async (q, res) => {
    const body = await cuerpoDe(q), r = await ruta[q.method](new Request(`${DOOR}${q.url}`, { method: q.method, headers: q.headers, body }));
    puerta.push(`${q.method} ${new URL(q.url, DOOR).pathname.replace("/api/datos/rest/v1/", "")} ${r.status}`); await contesta(res, r);
  });

  const { base: exporte, arch, pois } = await archivo(folder), envFile = join(folder, "env"), state = join(folder, "estado.json"), audit = join(folder, "bitacora");
  writeFileSync(envFile, Object.entries({ NEXT_PUBLIC_SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: SERVICIO, DATA_DOOR_URL: DOOR }).map(([name, value]) => `${name}=${value}\n`).join(""));
  /** A script as another process, with nothing of this computer but what is said here. */
  const corre = (script, args, env = {}) => new Promise((ok) => {
    const child = spawn(process.execPath, [join(root, "scripts/directory", script), ...args], { cwd: root, env: { PATH: process.env.PATH, HOME: folder, ...env } });
    let out = ""; child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (out += d)); child.on("close", (code) => { assert.equal(code, 0, `${script}: ${out.slice(-2000)}`); ok(out); });
  });
  const carga = async (tanda) => { const out = await corre("load-prod-daily.mjs", ["--env-file", envFile, "--base", exporte, "--archive", arch, "--state", state, "--audit-dir", audit, "--include-unreviewed", "--n", "50", "--tanda", tanda, "--apply"]); assert.doesNotMatch(out, / ! |DETENIDO/, out.slice(-2000)); return out; };
  const d1 = async () => ({ lugares: await m.filas("select slug,status,vertical_id,revision from datos_dir_places order by slug"), horas: (await m.filas("select count(*) n from datos_dir_place_hours"))[0].n, nombres: (await m.filas("select count(*) n from datos_dir_field_provenance_negocios where field='name'"))[0].n, fotos: (await m.filas("select count(*) n from datos_dir_place_media"))[0].n });
  const alla = (q) => JSON.parse(sql(`select coalesce(json_agg(t),'[]') from(${q}) t`, "supabase_admin"));

  atrasado = true;
  let out = await carga("primera");
  const uno = await d1();
  assert.equal(uno.lugares.length, NEGOCIOS.length, out.slice(-2000)); assert.equal(uno.horas, 25); assert.equal(uno.nombres, NEGOCIOS.length); assert.equal(uno.fotos, 1, out.slice(-2000));
  assert.deepEqual(uno.lugares.map((p) => p.status).sort(), ["closed_permanently", ...Array(NEGOCIOS.length - 1).fill("published")]);
  assert.equal(alla("select id from public.dir_places").length, 0, "nothing was written straight in Supabase");
  di("carga diaria por la puerta", `${uno.lugares.length} negocios, ${uno.horas} horas, ${uno.fotos} foto en D1; Supabase todavía no los tiene`);
  // With the mirror behind: the same command finds nothing to do, and without its state it finds its places by the engine.
  out = await carga("primera"); assert.match(out, /Siguiente lote: 0/);
  rmSync(state); out = await carga("segunda"); assert.match(out, new RegExp(`Crear 0 .*ya existen ${NEGOCIOS.length} · conflictos 0`), out.slice(-2000));
  assert.deepEqual(await d1(), uno); di("repetida con el espejo atrasado, y sin su estado", "nada se crea dos veces");
  assert.equal(alla("select id from public.dir_places").length, 0);
  atrasado = false; await alEspejo();
  assert.deepEqual(alla("select slug,status,vertical_id,revision from public.dir_places order by slug"), uno.lugares);
  assert.equal(alla("select 1 x from public.dir_place_hours").length, uno.horas); assert.equal(alla("select 1 x from public.dir_place_media").length, 1);
  di("el espejo lleva todo a Supabase", "mismas filas, nada apartado");

  const env = { NEXT_PUBLIC_SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: SERVICIO, DATA_DOOR_URL: DOOR };
  const como = async (i) => (await m.filas("select status,vertical_id,revision,attributes from datos_dir_places where slug=?1", slug(i)))[0];
  replica(`insert into public.profiles(id,full_name,email,role) values('${JEFE}','Jefe','jefe@ensayo.invalid','admin') on conflict (id) do nothing`);
  const salud = ["--actor", JEFE, "--api", pois];
  out = await corre("health-cleanup.mjs", salud, env); assert.match(out, /would:hidden/); assert.equal((await como(7)).status, "published");
  await corre("health-cleanup.mjs", [...salud, "--apply"], env); assert.equal((await como(7)).status, "hidden");
  out = await corre("health-cleanup.mjs", [...salud, "--apply"], env); assert.match(out, /already_hidden/);
  di("health-cleanup por la puerta", "simula, esconde y repetido no hace nada");

  const limpieza = ["--osm", pois, "--actor", SISTEMA, "--audit-dir", audit];
  out = await corre("osm-reclassify-cleanup.mjs", limpieza, env); assert.match(out, /Dry run/); assert.equal((await como(10)).status, "published");
  out = await corre("osm-reclassify-cleanup.mjs", [...limpieza, "--apply"], env);
  assert.equal((await como(10)).status, "hidden", out); assert.equal((await como(11)).vertical_id, "food_shop", out);
  await alEspejo(); out = await corre("osm-reclassify-cleanup.mjs", [...limpieza, "--apply"], env); assert.match(out, /"hidden":0,"moved":0/);
  di("osm-reclassify-cleanup por la puerta", "esconde y mueve de sección; repetido no hace nada");

  const taxonomia = ["--pois", pois, "--api", "--audit-dir", audit];
  out = await corre("taxonomy-reclassify.mjs", taxonomia, env); assert.match(out, /Dry run/); assert.equal((await como(8)).vertical_id, "grocery");
  out = await corre("taxonomy-reclassify.mjs", [...taxonomia, "--apply"], env);
  assert.equal((await como(8)).vertical_id, "food_shop", out); assert.match((await como(9)).attributes, /garden_centre/, out);
  await alEspejo(); out = await corre("taxonomy-reclassify.mjs", [...taxonomia, "--apply"], env); assert.match(out, /Nada que cambiar/);
  di("taxonomy-reclassify por la puerta", "cambia el tipo y mueve de sección; repetido no hace nada");

  assert.deepEqual(directas, [], "nothing of the area was written straight to Supabase");
  assert.deepEqual(puerta.filter((x) => !/ 20[0146]$/.test(x)), [], "every request of the door was answered");
  for (const x of ["rpc/dir_place_mutate", "rpc/dir_import_reclassify", "dir_place_media"]) assert.ok(puerta.some((p) => p.startsWith(`POST ${x} `)), x);
  for (const t of ["slug,status,vertical_id,revision"]) assert.deepEqual(alla(`select ${t} from public.dir_places order by slug`), (await d1()).lugares);
  di("al final D1 y Supabase dicen lo mismo", `${puerta.length} pedidos por la puerta, ${archivos.length} archivos subidos, 0 escrituras del área directo`);
  // ── 4. psql and --api leave the same rows ────────────────────────────────────────────────────────────
  await comparaModos({ directas, puerta, folder, audit, SUPABASE, DOOR, corre, alEspejo: () => alEspejo(), otroMotor: async () => {
    await m.stop();
    m = await motor({ fuente: { url: DEL_MOTOR, llave: SERVICIO } });
    for (const v of TODAS_LAS_SECCIONES) await m.datos.prepare("insert into dir_verticals(_k,_h,_at,_seen,id,active,requires_license,name_es,name_en) values(?1,'x',1,1,?1,1,0,?2,?3)").bind(v.id, v.name_es, v.name_en).run();
    await m.fresca();
    for (const area of ["resenas", "negocios"]) { const ida = await va(m, area); assert.equal(ida.estado, "d1", `${area}: ${ida.aviso}`); }
  } });
  console.log("Cargas: todo bien.");
} catch (e) {
  console.error(String(e.stack ?? e).slice(0, 4000), String(e.stderr ?? "").split("\n").filter((l) => !l.startsWith("NOTICE")).join("\n").slice(0, 1500)); process.exitCode = 1;
} finally {
  for (const s of servidores) { s.closeAllConnections(); s.close(); }
  await m?.stop(); base?.cierra(); rmSync(folder, { recursive: true, force: true });
}
process.exit();
