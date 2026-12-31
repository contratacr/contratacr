// Run: node --test tests/datos/*.test.mjs
// What the photos and the claim documents of `negocios` promise besides answering as Postgres (docs/infra/puerta-de-datos.md): two at once over a cap, the way there and back with the real 987, 997, 998 and 999, and an account that is
// deleted. Everybody is invented.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { ANA, LUIS } from "./_llamadas.mjs";
import { filtra } from "./_api.mjs";
import { cliente, modulo, motor, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";
import { funcion, migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; }, varios = (n, f) => Promise.all(Array.from({ length: n }, (_, k) => f(k)));
const codigos = (all) => all.map((r) => r.error?.code ?? "sí").sort(), huella = (n) => n.toString(16).padStart(64, "0");
const sube = (d, slug, n, actor = ANA, mas = {}) => d.rpc("dir_place_photo_add", { p_actor: actor, p_member: null, p_input: { actionId: uid(n + 500_000), mediaId: uid(n), slug, sha256: huella(n), width: 800, height: 600, path1600: `dir-places/${uid(n)}/1600.webp`, path800: `dir-places/${uid(n)}/800.webp`, path320: `dir-places/${uid(n)}/320.webp`, url: `https://contratacr.com/api/fotos-lugar/${uid(n)}`, ...mas } });
const denuncia = (d, id, n, mas = {}) => d.rpc("dir_place_photo_flag_create", { p_actor: null, p_input: { flagId: uid(n), mediaId: id, reason: "spam", visitorHash: "b".repeat(64), ...mas } });

let m; before(async () => { m = await motor(); await siembra(m); }); after(() => m.stop());
test("two at once: eighty on a place, twenty a day, the same picture once, and each request once", { timeout: 300_000 }, async () => {
  const d = cliente(m, SITIO, { suelto: true }), fila = (n, place, uploader) => ({ id: uid(n), place_id: place, kind: "photo", url: `https://contratacr.com/api/fotos-lugar/${uid(n)}`, source_id: "community", origin: "user", uploader_id: uploader, sha256: huella(n), width: 400, height: 400, path_1600: `dir-places/${uid(n)}/1600.webp`, path_800: `dir-places/${uid(n)}/800.webp`, path_320: `dir-places/${uid(n)}/320.webp`, created_at: "2020-01-01T00:00:00Z" });
  for (let i = 0; i < 2; i++) {
    const lleno = uid(8001 + i), slug = ["foto-uno", "foto-dos"][i], de = (n) => 600_000 + i * 1000 + n, yo = uid(70 + i);
    const antes = Number((await d.from("dir_place_media").select("id", { count: "exact", head: true }).eq("place_id", lleno).in("status", ["pending", "active"])).count);
    bien(await d.from("dir_place_media").insert(Array.from({ length: 77 - antes }, (_, k) => fila(de(100 + k), lleno, uid(79)))));
    assert.deepEqual(codigos(await varios(6, (k) => sube(d, slug, de(k), yo))), ["54000", "54000", "54000", "sí", "sí", "sí"]);
    const otro = uid(72 + i); bien(await d.from("dir_place_media").insert(Array.from({ length: 18 }, (_, k) => ({ ...fila(de(300 + k), uid(8005), otro), created_at: new Date().toISOString() }))));
    assert.deepEqual(codigos(await varios(4, (k) => sube(d, "foto-lleno", de(20 + k), otro))), ["54000", "54000", "sí", "sí"]);
  }
  const doble = await varios(2, () => sube(d, "foto-lleno", 650_000, LUIS)); assert.equal(codigos(doble)[1], codigos(doble)[0]); assert.deepEqual(doble[0].data, doble[1].data);
});

test("the same picture and the same report sent at once are kept once", { timeout: 200_000 }, async () => {
  const n = await motor(); try {
    await siembra(n); const e = cliente(n, SITIO, { suelto: true });
    assert.deepEqual(codigos(await varios(3, (k) => sube(e, "foto-uno", 660_000 + k, ANA, { sha256: huella(42) }))), ["23505", "23505", "sí"]);
    const una = bien(await e.from("dir_place_media").select("id").eq("sha256", huella(42)))[0].id;
    assert.deepEqual(codigos(await varios(4, (k) => denuncia(e, una, 670_000 + k))), ["sí", "sí", "sí", "sí"]); assert.equal(bien(await e.from("dir_place_media_flags").select("id").eq("media_id", una)).length, 1);
  } finally { await n.stop(); }
});

const registra = (d, claim, n, actor = ANA) => d.rpc("dir_claim_upload_record", { p_actor: actor, p_input: { claimId: claim, path: `dir-claims/${claim}/utility_bill-${n}.pdf`, kind: "utility_bill", mime: "application/pdf", size: 100, sha256: huella(n) } });
test("claim documents at once: five a claim, twenty a day, one owner of a claim, and the same file once", { timeout: 200_000 }, async () => {
  const d = cliente(m, SITIO, { suelto: true });
  for (let i = 0; i < 2; i++) {
    const claim = uid(9500 + i), yo = uid(90 + i);
    assert.deepEqual(codigos(await varios(7, (k) => registra(d, claim, 800 + i * 100 + k, yo))), ["54000", "54000", "sí", "sí", "sí", "sí", "sí"]);
    const disputado = uid(9510 + i);
    assert.deepEqual(codigos(await varios(2, (k) => registra(d, disputado, 850 + i * 10 + k, uid(94 + i * 2 + k)))), ["42501", "sí"]);
    const mismo = uid(9520 + i), dos = await varios(2, () => registra(d, mismo, 880 + i, uid(92 + i)));
    assert.deepEqual(codigos(dos), ["sí", "sí"]); assert.deepEqual(dos[0].data, dos[1].data);
    const muchas = uid(98 + i); for (let k = 0; k < 18; k++) bien(await registra(d, uid(9600 + i * 100 + k), k, muchas));
    assert.deepEqual(codigos(await varios(4, (k) => registra(d, uid(9650 + i * 100 + k), 30 + k, muchas))), ["54000", "54000", "sí", "sí"]);
  }
});

// The real 987 and 997 over the tables as their migrations make them (without what does not count here), and the real erasing of photos and reports of 819, which has to find nothing left to do.
const TABLAS = `create table dir_place_media(id uuid primary key,place_id uuid not null,kind text not null,url text not null,alt_es text,alt_en text,source_id text not null,sort smallint not null default 0,status text not null default 'active',created_at timestamptz not null default clock_timestamp(),origin text not null default 'seed',uploader_id uuid,member_id uuid,review_id uuid,sha256 text,width int,height int,path_1600 text,path_800 text,path_320 text,caption text,revision int not null default 1,moderated_by uuid,moderated_at timestamptz,moderation_reason text,updated_at timestamptz not null default clock_timestamp(),photo_store text not null default 'supabase',attribution jsonb,category text);
 create table dir_place_media_flags(id uuid primary key,media_id uuid not null references dir_place_media(id),reporter_id uuid,visitor_hash text,reason text not null,message text,input_hash text not null,status text not null default 'open',resolved_by uuid,resolved_at timestamptz,resolution_action uuid,created_at timestamptz not null default clock_timestamp());
 create table dir_review_flags(reporter_id uuid,visitor_hash text,input_hash text,message text,status text);create table dir_qa_flags(reporter_id uuid,message text,status text);
 create table dir_field_provenance(id bigint generated by default as identity primary key,place_id uuid not null,field text not null,source_id text not null,source_ref text,observed_at timestamptz,action_id uuid not null,recorded_at timestamptz not null default clock_timestamp());
 create table dir_place_actions(actor_id uuid not null,action_id uuid not null,input jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(actor_id,action_id));
 create table dir_moderation_log(id bigint generated by default as identity primary key,actor_id uuid not null,action_id uuid not null,kind text not null,target_id uuid not null,place_id uuid,decision text not null,reason text,before jsonb,after jsonb,at timestamptz not null default now(),unique(actor_id,action_id));`;
const DOCS = "create table dir_claim_uploads(path text primary key,claim_id uuid not null,uploader_id uuid not null,kind text not null,mime text not null,size integer not null,sha256 text not null,created_at timestamptz not null default clock_timestamp());";
const LUGARES = `create table dir_places(id uuid primary key,slug text not null unique,vertical_id text not null,name text not null,name_normalized text generated always as (lower(name)) stored,country_code text not null default 'CR',currency text not null default 'CRC',admin_area_1 text,admin_area_2 text,admin_area_3 text,locality text,address_line text,lat numeric(9,6),lng numeric(9,6),location_precision text not null default 'unknown',phone text,website text,email text,attributes jsonb not null default '{}',status text not null default 'draft',verification_level text not null default 'unverified',rating_avg numeric(3,2),rating_count int not null default 0,revision int not null default 1,created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),claim_status text not null default 'unclaimed',search_haystack text generated always as (lower(name)) stored);
 create table dir_reports(id uuid primary key,place_id uuid,listing_id uuid,kind text not null,message text not null,contact_email text,reporter_id uuid,input_hash text not null,status text not null default 'open',resolution_note text,resolved_by uuid,resolved_at timestamptz,created_at timestamptz not null default clock_timestamp());
 create table dir_place_phone_checks(place_id uuid primary key,user_id uuid not null,otp_hash text,otp_expires_at timestamptz,otp_attempts smallint not null default 0,sends smallint not null default 0,window_started_at timestamptz not null default clock_timestamp(),last_sent_at timestamptz,verified_at timestamptz,created_at timestamptz not null default clock_timestamp());
 create table dir_place_permits(id uuid primary key,place_id uuid not null,permit_number text not null,authority text not null,evidence jsonb not null,verified_by uuid not null,action_id uuid not null,created_at timestamptz not null default clock_timestamp());
 create table dir_place_hours(place_id uuid not null,weekday smallint not null,seq smallint not null,opens time not null,closes time not null,primary key(place_id,weekday,seq));
 create table dir_place_history(id bigint generated by default as identity primary key,place_id uuid not null,action_id uuid not null,actor_id uuid not null,action text not null,revision int not null,before jsonb,after jsonb not null,at timestamptz not null default clock_timestamp());
 create table dir_place_managers(id uuid primary key,place_id uuid not null,user_id uuid not null,role text not null,status text not null default 'active',claim_id uuid,granted_by uuid not null,granted_at timestamptz not null default clock_timestamp(),revoked_by uuid,revoked_at timestamptz,revoke_reason text);
 create table dir_place_claims(id uuid primary key,place_id uuid not null,claimant_id uuid not null,method text not null,status text not null default 'open',is_dispute boolean not null default false,self_signup boolean not null default false,contact_email text,evidence jsonb not null default '{}',note text,otp_hash text,otp_expires_at timestamptz,otp_sends smallint not null default 0,otp_attempts smallint not null default 0,otp_last_sent_at timestamptz,decision_reason text,reviewed_by uuid,reviewed_at timestamptz,expires_at timestamptz not null,created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),resolved_at timestamptz);
 create table dir_place_claim_events(id bigint generated always as identity primary key,claim_id uuid not null references dir_place_claims(id),actor_id uuid not null,event text not null,from_status text,to_status text not null,at timestamptz not null default clock_timestamp());`;
// The bulk loads (271, 278), empty: the trip reads them too (989).
const CARGAS = `create table dir_import_batches(id uuid primary key,source_id text not null,file_name text,file_sha256 text not null,part int not null default 1,status text not null default 'staged',row_count int not null,created_by uuid not null,action_id uuid not null,created_at timestamptz not null default clock_timestamp(),committed_by uuid,committed_at timestamptz);
 create table dir_import_extra_batches(id uuid primary key,source_id text not null,file_name text,file_sha256 text not null,part int not null default 1,status text not null default 'staged',row_count int not null,created_by uuid not null,action_id uuid not null,created_at timestamptz not null default clock_timestamp(),committed_by uuid,committed_at timestamptz);
 create table dir_import_rows(batch_id uuid not null,row_no int not null,source_ref text not null,vertical_id text,name text,name_normalized text generated always as (lower(name)) stored,admin_area_1 text,admin_area_2 text,admin_area_3 text,locality text,address_line text,lat numeric(9,6),lng numeric(9,6),location_precision text not null default 'exact',phone text,attributes jsonb,status text not null default 'staged',reason text,duplicate_of_place uuid,duplicate_of_row int,place_id uuid,decided_at timestamptz,primary key(batch_id,row_no));
 create table dir_import_extra_rows(batch_id uuid not null,row_no int not null,source_ref text not null,hours_raw text,hours jsonb,website_raw text,website text,place_id uuid,email_raw text,email text,email_edited_at timestamptz,hours_status text,website_status text,email_status text,decided_at timestamptz,primary key(batch_id,row_no));`;
const conEllas = (sin = []) => supabase({ antes: TABLAS + DOCS + LUGARES + CARGAS, despues: [funcion("819_what_is_left_of_an_account.sql", "dir_account_erase_photos"), funcion("819_what_is_left_of_an_account.sql", "dir_account_erase_flags"), ...["989_data_imports.sql", "997_data_business_photos.sql", "998_data_claim_documents.sql", "999_data_business_places.sql"].filter((f) => !sin.includes(f)).flatMap((f) => [...migracion(f).matchAll(/^(?:insert into|update) public\.datos_tablas[\s\S]*?;$/gm)].map(([q]) => q))] });
const canonica = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
/** The same moment, however each side writes it. */
const iguales = (rows) => rows.map((r) => canonica(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toISOString() : v])))).sort();
const TODAS = ["dir_place_media", "dir_place_media_flags", "dir_claim_uploads", "dir_places", "dir_place_hours", "dir_place_history", "dir_place_managers", "dir_place_claims", "dir_place_claim_events"];

test("without 989 the trip does not leave: nothing is closed, and it says why", { timeout: 200_000 }, async () => {
  const { pg, url, cierra } = await conEllas(["989_data_imports.sql"]), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    const ida = await va(n, "negocios"); assert.equal(ida.estado, "base"); assert.match(ida.aviso, /apply its SQL/);
    assert.equal((await pg.query("select count(*)::int n from datos_tablas where cerrada")).rows[0].n, 0);
  } finally { await n.stop(); await cierra(); }
});

test("a load that waits goes to D1, one is staged there and committed, and Supabase has each moment of it", { timeout: 200_000 }, async () => {
  const { pg, url, cierra } = await conEllas(), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    const importador = "c0a7f0e5-0000-4000-8000-000000000536", [VIEJO, NUEVO] = [uid(991), uid(992)];
    await pg.exec(`create table dir_data_sources(id text primary key,kind text,allows_phone bool,active bool);insert into dir_data_sources values('osm','osm',true,true);
     create table dir_verticals(id text primary key,attribute_keys text[],active bool);insert into dir_verticals values('restaurant','{}',true);
     insert into dir_import_batches(id,source_id,file_name,file_sha256,row_count,created_by,action_id) values('${VIEJO}','osm','a','${huella(1)}',1,'${importador}','${uid(993)}');
     insert into dir_import_rows(batch_id,row_no,source_ref,vertical_id,name,phone,status) values('${VIEJO}',1,'n/1','restaurant','Soda Vieja','2222 0001','staged')`);
    await n.datos.prepare("update datos_areas set estado='d1' where area='resenas'").run(); // `negocios` moves after the reviews.
    const ida = await va(n, "negocios"); assert.equal(ida.estado, "d1", ida.aviso);
    await n.datos.prepare("insert into dir_verticals(_k,_h,_at,_seen,id,active,requires_license,name_es,name_en) values('restaurant','x',1,1,'restaurant',1,0,'Es','En')").run();
    await n.fresca();
    const d = cliente(n, SITIO); let ms = 1_000_000; const minuto = () => n.claro("minuto", [], { ms: ms += 20_000 }), alla = async () => (await pg.query("select batch_id,row_no,phone from dir_import_rows order by 1,2")).rows;
    bien(await d.rpc("dir_import_stage", { p_actor: importador, p_input: { actionId: uid(994), batchId: NUEVO, sourceId: "osm", fileName: "b", fileSha256: huella(2), lean: true, rows: [{ ref: "n/2", vertical: "restaurant", name: "Soda Nueva", lat: 9.9, lng: -84, phone: "2222 0002" }] } }));
    await minuto(); await minuto();
    assert.deepEqual(await alla(), [{ batch_id: VIEJO, row_no: 1, phone: "2222 0001" }, { batch_id: NUEVO, row_no: 1, phone: "2222 0002" }]);
    bien(await d.rpc("dir_import_commit", { p_actor: importador, p_input: { actionId: uid(995), batchId: NUEVO, lean: true, publish: true } }));
    await minuto(); await minuto();
    assert.deepEqual((await alla()).map((r) => r.batch_id), [VIEJO], "its rows left also there");
    assert.equal((await pg.query(`select status from dir_import_batches where id='${NUEVO}'`)).rows[0].status, "committed");
    await n.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='negocios'").run();
    for (let i = 0; i < 12 && (await n.filas("select estado from datos_areas where area='negocios'"))[0].estado === "volviendo"; i++) await minuto();
    assert.deepEqual(await n.filas("select estado,aviso from datos_areas where area='negocios'"), [{ estado: "base", aviso: null }]);
    assert.deepEqual((await alla()).map((r) => r.phone), ["2222 0001"]);
  } finally { await n.stop(); await cierra(); }
});

test("there and back with the real 987, 997, 998 and 999, and an account that is deleted: its photos, reports, claim documents and what it managed leave D1 first and Supabase's own erasing finds nothing to do", { timeout: 200_000 }, async () => {
  const { pg, url, cierra } = await conEllas(), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    const yo = uid(60), otra = uid(61), equipo = uid(62), lugar = uid(901), mia = uid(910), suya = uid(911), T = "2026-01-02T03:04:05.123456+00:00", H = "0".repeat(64);
    const foto = (id, who, cap) => `('${id}','${lugar}','photo','https://contratacr.com/api/fotos-lugar/${id}','community','user','${who}','${huella(Number(id.slice(-4)))}',400,400,'dir-places/${id}/1600.webp','dir-places/${id}/800.webp','dir-places/${id}/320.webp','${cap}','${cap}','${T}','${T}')`;
    await pg.exec(`insert into dir_place_media(id,place_id,kind,url,source_id,origin,uploader_id,sha256,width,height,path_1600,path_800,path_320,caption,alt_es,created_at,updated_at) values ${foto(mia, yo, "Mi mesa")},${foto(suya, otra, "Su mesa")};
     insert into dir_place_media_flags(id,media_id,reporter_id,reason,message,input_hash,created_at) values('${uid(920)}','${suya}','${yo}','spam','Algo mío','${H}','${T}');
     insert into dir_claim_uploads values ${[[yo, 940], [otra, 941]].map(([who, n]) => `('dir-claims/${uid(n)}/utility_bill-1.pdf','${uid(n)}','${who}','utility_bill','application/pdf',100,'${H}','${T}')`).join()};
     insert into dir_field_provenance(place_id,field,source_id,action_id) values('${lugar}','media','community','${uid(930)}'),('${lugar}','phone','osm','${uid(931)}');
     insert into dir_place_actions(actor_id,action_id,input,result,created_at) values('${equipo}','${uid(932)}','{"mediaId":"${mia}"}','{"caption":"Mi mesa","decision":"approve"}','${T}'),('${yo}','${uid(933)}','{"mediaId":"${mia}","caption":"Mi mesa"}','{"photo":{"id":"x","caption":"Mi mesa"}}','${T}'),('${yo}','${uid(934)}','{"reviewId":"r"}','{}','${T}');
     insert into dir_moderation_log(actor_id,action_id,kind,target_id,decision,before,after,at) values('${equipo}','${uid(932)}','photo','${mia}','approve','{}','{"caption":"Mi mesa","decision":"approve"}','${T}'),('${equipo}','${uid(935)}','review','${uid(936)}','hide','{}','{}','${T}')`);
    // Two places it managed: one by itself, and one with somebody else. Another account manages a third.
    const sola = uid(950), compartida = uid(951), ajena = uid(952), RECLAMO = uid(953);
    await pg.exec(`insert into dir_places(id,slug,vertical_id,name,claim_status,verification_level,attributes,lat,lng,location_precision,created_at,updated_at) values ${[[sola, "sola", "claimed"], [compartida, "compartida", "verified"], [ajena, "ajena", "claimed"]].map(([id, slug, level]) => `('${id}','${slug}','restaurant','Lugar ${slug}','claimed','${level}','{"wifi":"sí"}',9.933333,-84.083333,'exact','${T}','${T}')`).join()};
     insert into dir_place_hours values('${sola}',1,0,'08:00','17:30'),('${sola}',0,0,'09:00','12:00');
     insert into dir_place_history(place_id,action_id,actor_id,action,revision,before,after,at) values('${sola}','${uid(960)}','${equipo}','verify',1,'{"verificationLevel":"imported"}','{"verificationLevel":"claimed"}','${T}');
     insert into dir_place_managers(id,place_id,user_id,role,claim_id,granted_by,granted_at) values('${uid(970)}','${sola}','${yo}','owner','${RECLAMO}','${equipo}','${T}'),('${uid(971)}','${compartida}','${yo}','manager',null,'${equipo}','${T}'),('${uid(972)}','${compartida}','${otra}','owner','${RECLAMO}','${equipo}','${T}'),('${uid(973)}','${ajena}','${otra}','owner','${RECLAMO}','${equipo}','${T}')`);
    // Claims: one open by itself on a place of nobody, a dispute of a place of somebody else, one already approved with what it showed, and one of another account. And the receipts: of a claim, of a sweep and of a claim of a brand.
    const pendiente = uid(954), [C1, C2, C3, C4] = [uid(980), uid(981), uid(982), uid(983)];
    await pg.exec(`insert into dir_places(id,slug,vertical_id,name,claim_status,attributes,created_at,updated_at) values('${pendiente}','pendiente','restaurant','Lugar pendiente','claim_pending','{}','${T}','${T}');
     update dir_places set claim_status='disputed' where id='${ajena}';
     insert into dir_place_claims(id,place_id,claimant_id,method,status,is_dispute,contact_email,evidence,note,otp_hash,otp_expires_at,otp_sends,reviewed_by,reviewed_at,expires_at,created_at,updated_at,resolved_at) values
     ('${C1}','${pendiente}','${yo}','email_domain','code_sent',false,'yo@negocio.test','{}',null,'${H}','${T}',1,null,null,'${T}','${T}','${T}',null),
     ('${C2}','${ajena}','${yo}','document_review','open',true,null,'{"documents":[{"path":"mi-recibo","kind":"other"}]}','Mi nota propia',null,null,0,null,null,'${T}','${T}','${T}',null),
     ('${C3}','${sola}','${yo}','document_review','approved',false,null,'{"documents":[{"path":"otro-recibo","kind":"other"}]}','Mi nota vieja',null,null,0,'${equipo}','${T}','${T}','${T}','${T}','${T}'),
     ('${C4}','${compartida}','${otra}','document_review','rejected',false,null,'{}','Su nota',null,null,0,'${equipo}','${T}','${T}','${T}','${T}','${T}');
     insert into dir_place_claim_events(claim_id,actor_id,event,from_status,to_status,at) values('${C1}','${yo}','opened',null,'open','${T}'),('${C4}','${equipo}','rejected','open','rejected','${T}');
     insert into dir_place_actions(actor_id,action_id,input,result,created_at) values('${yo}','${uid(990)}','{"claimId":"${C1}","codeHash":"${H}"}','{"claimId":"${C1}","destination":"yo@negocio.test","status":"code_sent","sendsLeft":2}','${T}'),('${equipo}','${uid(991)}','{"actionId":"x"}','{"expired":2}','${T}'),('${yo}','${uid(992)}','{"claimId":"${uid(993)}","brandSlug":"marca","documents":[]}','{"claimId":"${uid(993)}","status":"open"}','${T}'),('${equipo}','${uid(994)}','{"claimId":"${uid(993)}","decision":"approve"}','{"claimId":"${uid(993)}","status":"approved"}','${T}');
     insert into dir_moderation_log(actor_id,action_id,kind,target_id,decision,before,after,at) values('${equipo}','${uid(995)}','claim','${C4}','reject','{}','{}','${T}')`);
    // Reports: two of places that it wrote, one still open, and one of a listing, which is of the ads and stays in Supabase.
    const [R1, R2, DE_ANUNCIO] = [uid(996), uid(997), uid(998)];
    await pg.exec(`insert into dir_reports(id,place_id,listing_id,kind,message,contact_email,reporter_id,input_hash,status,created_at) values
     ('${R1}','${lugar}',null,'wrong_info','El horario está mal','yo@negocio.test','${yo}','${H.replace(/0/g, "a")}','open','${T}'),('${R2}','${lugar}',null,'other','Algo que escribí','yo@negocio.test','${yo}','${H.replace(/0/g, "b")}','accepted','${T}'),
     ('${DE_ANUNCIO}',null,'${uid(999)}','abuse','De un anuncio','yo@negocio.test','${yo}','${H.replace(/0/g, "c")}','open','${T}')`);
    await pg.exec(`update dir_reports set resolved_by='${equipo}',resolved_at='${T}' where id='${R2}'`);
    const reportesAlla = async () => (await pg.query("select id,listing_id,message,contact_email,reporter_id,input_hash from dir_reports order by id")).rows;
    const filas = async (t) => (await pg.query(`select to_jsonb(t) j from ${t} t`)).rows.map((r) => r.j), enPg = async () => Object.fromEntries(await Promise.all(TODAS.map(async (t) => [t, await filas(t)])));
    const antes = await enPg(), d = cliente(n, SITIO); await n.datos.prepare("update datos_areas set estado='base',paso=null").run();
    const ida = await va(n, "negocios"); assert.equal(ida.estado, "d1", ida.aviso); const enD1 = async () => Object.fromEntries(await Promise.all(TODAS.map(async (t) => [t, bien(await d.from(t).select("*"))])));
    let hay = await enD1(); for (const t of TODAS) assert.deepEqual(iguales(hay[t]), iguales(antes[t]), t);
    for (const t of TODAS) await assert.rejects(pg.exec(`delete from ${t}`), /saved in another place/, t);
    // Only its part of the tables of the whole directory came.
    assert.deepEqual((await n.filas("select field from datos_dir_field_provenance_negocios")).map((r) => r.field).sort(), ["media", "phone"]); assert.deepEqual((await n.filas("select kind from datos_dir_moderation_log_negocios order by kind")).map((r) => r.kind), ["claim", "photo"]);
    // Of the photos two, and of the claims the one of a code and the sweep; nothing of a claim of a brand.
    assert.equal((await n.filas("select * from datos_dir_place_actions_negocios")).length, 4);
    const enClaro = async () => JSON.stringify(await Promise.all(["datos_dir_place_claims", "datos_dir_place_actions_negocios"].map((t) => n.filas(`select * from ${t}`))));
    assert.doesNotMatch(await enClaro(), /negocio\.test|Mi nota|Su nota|recibo|codeHash/, "what is of who claims is encrypted"); assert.ok(!JSON.stringify(await n.filas("select message from datos_dir_place_media_flags")).includes("Algo"), "the words of a report are encrypted");

    assert.deepEqual((await n.filas("select id from datos_dir_reports_negocios order by id")).map((r) => r.id), [R1, R2], "only the reports of places came");
    assert.doesNotMatch(JSON.stringify(await n.filas("select * from datos_dir_reports_negocios")), /horario|escrib|negocio\.test/);
    // The table is shared, so it is never closed: those of a listing are still written there while the area is away.
    await pg.exec(`update dir_reports set status='accepted' where id='${DE_ANUNCIO}'`);

    let ms = 1_000_000; const minuto = () => n.claro("minuto", [], { ms: ms += 20_000 });
    await n.claro("olvida", [yo]); await n.claro("olvida", [yo]); await minuto(); await minuto(); hay = await enD1();
    const de = (t, id) => hay[t].find((r) => r.id === id);
    assert.deepEqual([970, 971, 972, 973].map((n) => [de("dir_place_managers", uid(n)).status, de("dir_place_managers", uid(n)).revoke_reason]), [["revoked", "left"], ["revoked", "left"], ["active", null], ["active", null]]);
    assert.deepEqual([sola, compartida, ajena].map((id) => [de("dir_places", id).claim_status, de("dir_places", id).verification_level, de("dir_places", id).revision]), [["unclaimed", "imported", 2], ["claimed", "verified", 1], ["claimed", "claimed", 2]]);
    const nota = hay.dir_place_history.find((r) => r.place_id === sola && r.actor_id === yo);
    assert.deepEqual([nota.action, nota.before.claimStatus, nota.after.claimStatus, nota.after.verificationLevel, nota.after.hours], ["verify", "claimed", "unclaimed", "imported", [{ weekday: 0, opens: "09:00", closes: "12:00" }, { weekday: 1, opens: "08:00", closes: "17:30" }]]);
    assert.deepEqual((await n.filas("select field,source_ref from datos_dir_field_provenance_negocios where field='verification'")), [{ field: "verification", source_ref: "account-deleted" }]);
    assert.deepEqual([C1, C2, C3, C4].map((id) => { const r = de("dir_place_claims", id); return [r.status, r.contact_email, r.note, r.evidence, r.otp_hash, r.otp_expires_at]; }), [["withdrawn", null, null, {}, null, null], ["withdrawn", null, null, {}, null, null], ["approved", null, null, {}, null, null], ["rejected", null, "Su nota", {}, null, null]]);
    assert.deepEqual([pendiente, ajena].map((id) => de("dir_places", id).claim_status), ["unclaimed", "claimed"], "what waited is free again, and what was disputed stays with who had it");
    assert.deepEqual(hay.dir_place_claim_events.filter((r) => r.event === "withdrawn").map((r) => [r.claim_id, r.actor_id]).sort(), [[C1, yo], [C2, yo]]);
    assert.equal((await pg.query(`select count(*)::int n from dir_place_claims where claimant_id='${yo}' and (status in('open','code_sent') or num_nonnulls(contact_email,note,otp_hash)>0 or evidence<>'{}')`)).rows[0].n, 0);
    // The trigger of Supabase that runs when the account goes finds nothing of this left to change.
    await pg.query(`update dir_place_managers set status='revoked' where user_id='${yo}' and status='active'`);
    const borrada = hay.dir_place_media.find((r) => r.id === mia), denunciada = hay.dir_place_media_flags[0];
    assert.deepEqual([borrada.status, borrada.caption, borrada.alt_es, borrada.revision], ["removed", null, null, 2]); assert.equal(hay.dir_place_media.find((r) => r.id === suya).caption, "Su mesa");
    assert.deepEqual(hay.dir_claim_uploads.map((r) => r.uploader_id), [otra]);
    assert.deepEqual([denunciada.reporter_id, denunciada.input_hash, denunciada.message], [null, H, "Algo mío"]); assert.match(denunciada.visitor_hash, /^[a-f0-9]{64}$/);
    const alla = await enPg(); for (const t of TODAS) assert.deepEqual(iguales(alla[t]), iguales(hay[t]), t);
    assert.ok(!JSON.stringify([await filas("dir_place_actions"), await filas("dir_moderation_log"), await n.filas("select * from datos_dir_place_actions_negocios"), await n.filas("select * from datos_dir_moderation_log_negocios")]).includes("Mi mesa"));
    const borradas = (await reportesAlla()).filter((r) => r.listing_id === null);
    assert.deepEqual(borradas.map((r) => [r.reporter_id, r.contact_email, r.input_hash, r.message]), [[null, null, H, "El horario está mal"], [null, null, H, (await reportesAlla()).find((r) => r.id === R2).message]]);
    assert.notEqual(borradas[1].message, "Algo que escribí", "what was already closed is emptied");
    assert.equal((await reportesAlla()).find((r) => r.id === DE_ANUNCIO).reporter_id, yo, "that of a listing is left to Supabase");
    // What Supabase does when it deletes the account does not touch a row of the closed tables, so nothing stops it.
    await pg.query(`select dir_account_erase_photos('${yo}')`); await pg.query(`select dir_account_erase_flags('${yo}')`);

    // And back.
    const ultimo = await enD1(); await n.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='negocios'").run(); assert.equal((await d.from("dir_place_media").update({ sort: 1 }).eq("id", suya)).status, 503);
    for (let i = 0; i < 12 && (await n.filas("select estado from datos_areas where area='negocios'"))[0].estado === "volviendo"; i++) await minuto();
    assert.deepEqual(await n.filas("select estado,aviso from datos_areas where area='negocios'"), [{ estado: "base", aviso: null }]);
    const vuelta = await enPg(); for (const t of TODAS) assert.deepEqual(iguales(vuelta[t]), iguales(ultimo[t]), t);
    await pg.exec(`update dir_place_media set sort=2 where id='${suya}'`);
  } finally { await n.stop(); await cierra(); }
});

test("the places arrive with the stars of the reviews that D1 has, also of one written while they were on their way, and Supabase gets them back", { timeout: 200_000 }, async () => {
  const { pg, url, cierra } = await conEllas(), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    const lugar = uid(960), T = "2026-01-02T03:04:05.123456+00:00";
    await pg.exec(`insert into dir_places(id,slug,vertical_id,name,attributes,rating_avg,rating_count,created_at,updated_at) values('${lugar}','estrellas','restaurant','Estrellas','{}',5,1,'${T}','${T}')`);
    await n.datos.prepare("update datos_areas set estado='d1' where area='resenas'").run();
    for (const [k, rating, estado] of [[1, 4, "published"], [2, 3, "published"], [3, 1, "hidden"]])
      await n.datos.prepare("insert into datos_dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,moderation_reason,revision,created_at,updated_at) values(?1,?2,?3,'Visita',?4,'Bien',?5,?6,1,?7,?7)").bind(uid(970 + k), lugar, uid(60 + k), rating, estado, estado === "hidden" ? "Publicidad" : null, T).run();
    const ida = await va(n, "negocios"); assert.equal(ida.estado, "d1", ida.aviso);
    assert.deepEqual(await n.filas("select rating_count,rating_avg from datos_dir_places where id=?1", lugar), [{ rating_count: 2, rating_avg: 3.5 }]);
    await n.claro("minuto", [], { ms: (n.reloj += 20_000) });
    assert.deepEqual((await pg.query("select rating_count,rating_avg::float a from dir_places where id=$1", [lugar])).rows, [{ rating_count: 2, a: 3.5 }]);
  } finally { await n.stop(); await cierra(); }
});

test("what a claim leaves in a place: where its verification came from is written only when it goes up", { timeout: 100_000 }, async () => {
  const d = cliente(m, SITIO), lugar = uid(8001), claim = uid(9990);
  const pon = (n, nivel) => d.rpc("dir_claim_place_set", { p_place: lugar, p_actor: ANA, p_action: uid(9990 + n), p_claim_status: "claimed", p_level: nivel, p_claim: claim });
  const origenes = () => m.filas("select source_id,source_ref,action_id from datos_dir_field_provenance_negocios where place_id=?1 and field='verification' order by id", lugar);
  bien(await pon(1, "claimed")); bien(await pon(2, "claimed")); bien(await pon(3, "imported"));
  assert.deepEqual(await origenes(), [{ source_id: "contratacr", source_ref: `claim:${claim}`, action_id: uid(9991) }]);
  bien(await pon(4, "verified")); assert.equal((await origenes()).length, 2);
});

const reclama = (d, n, actor, mas = {}) => d.rpc("dir_claim_open", { p_actor: actor, p_input: { actionId: uid(n), claimId: uid(n + 1000), slug: "reclamo-diez", method: "email_listed", ...mas } });
test("claims at once: one open a place, each request once, and five wrong codes are five", { timeout: 200_000 }, async () => {
  const n = await motor(); try {
    await siembra(n); const d = cliente(n, SITIO, { suelto: true }), lugar = uid(9800), H = (c) => c.repeat(64);
    bien(await d.from("dir_places").insert({ id: lugar, slug: "reclamo-diez", vertical_id: "restaurant", name: "Reclamo Diez", status: "published", email: "duena@negocio.cr" }));
    await n.datos.prepare("insert into datos_dir_field_provenance_negocios(id,place_id,field,source_id,observed_at,action_id,recorded_at) values(950000,?1,'email','osm',?2,?3,?2)").bind(lugar, "2020-01-01T00:00:00+00:00", uid(1)).run();
    const dos = await varios(2, (k) => reclama(d, 9810 + k, uid(60 + k)));
    assert.deepEqual(codigos(dos), ["23505", "sí"]); const k = dos.findIndex((r) => !r.error), quien = uid(60 + k), reclamo = dos[k].data.claimId;
    assert.deepEqual(bien(await reclama(d, 9810 + k, quien)), dos[k].data);
    const manda = () => d.rpc("dir_claim_send_code", { p_actor: quien, p_input: { actionId: uid(9820), claimId: reclamo, codeHash: H("a") } }), envios = await varios(3, manda);
    assert.deepEqual(codigos(envios), ["sí", "sí", "sí"]); assert.deepEqual(envios[0].data, envios[2].data); assert.equal(envios[0].data.sendsLeft, 2);
    const malos = await varios(7, (i) => d.rpc("dir_claim_verify_code", { p_actor: quien, p_input: { actionId: uid(9830 + i), claimId: reclamo, codeHash: H("b") } }));
    assert.deepEqual(codigos(malos), ["PT409", "PT409", "sí", "sí", "sí", "sí", "sí"]);
    assert.deepEqual(malos.filter((r) => !r.error).map((r) => r.data.attemptsLeft).sort(), [0, 1, 2, 3, 4]);
    assert.deepEqual(bien(await d.from("dir_place_claims").select("status,otp_attempts,otp_hash").eq("id", reclamo)), [{ status: "rejected", otp_attempts: 5, otp_hash: null }]);
    assert.deepEqual(bien(await d.from("dir_places").select("claim_status").eq("id", lugar)), [{ claim_status: "unclaimed" }]);
  } finally { await n.stop(); }
});

test("the phone and the e-mail of a business are never in clear in D1: not as a draft, published nor hidden, nor in its history and receipts; Supabase gets them as they are", { timeout: 200_000 }, async () => {
  const { pg, url, cierra } = await conEllas(), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    await pg.exec(`create table dir_data_sources(id text primary key,kind text not null,allows_phone boolean not null,active boolean not null);insert into dir_data_sources values('staff','staff',true,true);
     insert into dir_data_sources values('owner','owner',true,true),('equipo','staff',true,true);
     create table dir_verticals(id text primary key,active boolean not null,attribute_keys text[] not null);insert into dir_verticals values('restaurant',true,'{}')`);
    await n.datos.prepare("insert into dir_verticals(_k,_h,_at,_seen,id,active,requires_license) values('restaurant','x',1,1,'restaurant',1,0)").run(); await n.fresca();
    await n.datos.prepare("update datos_areas set estado='d1' where area='resenas'").run();
    const ida = await va(n, "negocios"); assert.equal(ida.estado, "d1", ida.aviso);
    const d = cliente(n, SITIO), lugar = uid(970), yo = uid(62), pide = (k, input) => d.rpc("dir_place_mutate", { p_actor: yo, p_input: { actionId: uid(970 + k), placeId: lugar, source: { id: "staff" }, ...input } });
    const crudo = async () => { const tablas = (await n.filas("select name from sqlite_master where type='table' and name like 'datos\\_%' escape '\\'")).map((r) => r.name); return JSON.stringify(await Promise.all(tablas.map((t) => n.filas(`select * from ${t}`)))); };
    const limpio = async (cuando) => assert.doesNotMatch(await crudo(), /2222 ?3333|7777 ?8888|secreto@|otro@/, cuando);
    bien(await pide(1, { action: "create", revision: 0, place: { slug: "cifrado-uno", vertical: "restaurant", name: "Cifrado Uno", phone: "2222 3333", email: "secreto@negocio.test" } })); await limpio("a draft");
    bien(await pide(2, { action: "update", revision: 1, place: { phone: "7777 8888", email: "otro@negocio.test" } })); await limpio("changed");
    bien(await pide(3, { action: "status", revision: 2, status: "published" })); await limpio("published");
    bien(await pide(4, { action: "status", revision: 3, status: "hidden" })); await limpio("hidden");
    // The three ways a business is born, with their receipts and the log of the team.
    const nace = (k) => ({ slug: `cifrado-${k}`, vertical: "restaurant", name: `Cifrado ${k}`, adminArea1: "Heredia", adminArea2: `Cantón ${k}`, phone: "2222 3333" });
    bien(await d.rpc("dir_place_owner_create", { p_actor: uid(63), p_input: { actionId: uid(1101), claimId: uid(1102), placeId: uid(1103), place: nace("propio") } })); await limpio("added by its owner");
    bien(await d.rpc("dir_place_self_signup", { p_actor: uid(64), p_input: { actionId: uid(1104), claimId: uid(1105), placeId: uid(1106), method: "document_review", place: nace("pedido") } })); await limpio("asked for with documents");
    const delEquipo = { ...nace("equipo"), slug: undefined };
    bien(await d.rpc("dir_admin_place_create", { p_actor: uid(65), p_input: { actionId: uid(1107), place: delEquipo } })); await limpio("written by the team");
    // The site reads them as always.
    assert.deepEqual(bien(await d.from("dir_places").select("phone,email").eq("id", lugar).not("phone", "is", null)), [{ phone: "7777 8888", email: "otro@negocio.test" }]);
    assert.deepEqual(bien(await d.from("dir_place_history").select("before,after").eq("place_id", lugar).eq("revision", 2))[0].before.phone, "2222 3333");
    await assert.rejects(async () => bien(await d.from("dir_places").select("id").eq("phone", "7777 8888")), /encrypted|could not do it/i);
    await n.claro("minuto", [], { ms: (n.reloj += 20_000) });
    assert.deepEqual((await pg.query("select phone,email,status from dir_places where id=$1", [lugar])).rows, [{ phone: "7777 8888", email: "otro@negocio.test", status: "hidden" }]);
    assert.equal((await pg.query("select after->>'phone' p from dir_place_history where place_id=$1 and revision=1", [lugar])).rows[0].p, "2222 3333");
    assert.deepEqual((await pg.query("select distinct field from dir_field_provenance where place_id=$1 order by 1", [lugar])).rows.map((r) => r.field), ["email", "name", "phone", "status", "vertical"]);
    assert.deepEqual((await pg.query("select kind,after->'snapshot'->>'phone' p,after->'input'->'place'->>'phone' q from dir_moderation_log")).rows, [{ kind: "place", p: "2222 3333", q: "2222 3333" }]);
    assert.equal((await pg.query("select count(*)::int n from dir_places where phone='2222 3333'")).rows[0].n, 3);
    // And back at once.
    await n.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='negocios'").run();
    for (let i = 0; i < 12 && (await n.filas("select estado from datos_areas where area='negocios'"))[0].estado === "volviendo"; i++) await n.claro("minuto", [], { ms: (n.reloj += 20_000) });
    assert.deepEqual(await n.filas("select estado,aviso from datos_areas where area='negocios'"), [{ estado: "base", aviso: null }]);
    assert.deepEqual(await n.filas("select count(*) n from datos_dir_places"), [{ n: 0 }]);
  } finally { await n.stop(); await cierra(); }
});

// Each receipt of the whole directory is of one area or of none (those that stay in Supabase): with what each function of SQL keeps.
test("receipts: the filter of dir_place_mutate takes its own and nothing of another area nor of what stays in Supabase", { timeout: 60_000 }, async () => {
  const { REGISTRO } = await modulo("export {REGISTRO} from './src/lib/datos/registro'"), partes = REGISTRO.flatMap((a) => a.tablas.filter((t) => (t.alla ?? t.nombre) === "dir_place_actions").map((t) => [a.nombre, new URLSearchParams([[t.parte.slice(0, t.parte.indexOf("=")), t.parte.slice(t.parte.indexOf("=") + 1)]])]));
  const de = (input, result) => partes.filter(([, p]) => filtra(p, [{ input, result }]).length).map(([a]) => a);
  const lugar = uid(1), mutado = (action) => [{ action, actionId: uid(2), placeId: lugar, revision: 0 }, { action, placeId: lugar, slug: "x", revision: 1, status: "draft", verificationLevel: "unverified" }];
  for (const a of ["create", "update", "status", "hours", "verify"]) assert.deepEqual(de(...mutado(a)), ["negocios"], a);
  assert.deepEqual(de({ actionId: uid(2), claimId: uid(4), placeId: lugar, place: {} }, { placeId: lugar, slug: "x", claimId: uid(4), placeStatus: "draft" }), ["negocios"], "a business added by its owner");
  assert.deepEqual(de({ actionId: uid(2), claimId: uid(4), placeId: lugar, method: "document_review", place: {} }, { placeId: lugar, claimId: uid(4), placeStatus: "draft", status: "open" }), ["negocios"], "a business asked for with documents");
  assert.deepEqual(de({ actionId: uid(2), reportId: uid(3), decision: "accept" }, { reportId: uid(3), status: "accepted", place: { placeId: lugar, verificationLevel: "claimed" } }), ["negocios"], "a report resolved");
  assert.deepEqual(de({ actionId: uid(2), reportId: uid(3), decision: "recategorize" }, { reportId: uid(3), placeId: lugar, revision: 2, placeStatus: "published" }), ["negocios"], "a report decided by the team");
  assert.deepEqual(de({ actionId: uid(2), sourceId: "osm", from: "a", to: "b", rows: [] }, { from: "a", to: "b", moved: 0, skipped: {} }), ["negocios"], "a move between sections");
  for (const [nombre, input, result] of [
        ["an order link", { actionId: uid(2), placeId: lugar, revision: 1, channel: "web" }, { placeId: lugar, revision: 2, channel: "web", value: "x" }],
    ["reservation settings", { actionId: uid(2), placeId: lugar, revision: 1 }, { placeId: lugar, revision: 2 }],
    ["a brand claim", { claimId: uid(4), brandSlug: "m", documents: [] }, { claimId: uid(4), status: "open" }],
    ["an import", { actionId: uid(2), rows: [] }, { created: 1 }],
  ]) assert.deepEqual(de(input, result), [], nombre);
});

// dir_account_erase_drafts with `negocios` here. The history of Supabase takes back only what its guard of 819 lets through, so the guard is the real rule.
test("an account that is deleted leaves its unpublished business with nothing of it, here and in Supabase; a published one and one that somebody else manages stay", { timeout: 200_000 }, async () => {
  const { pg, url, cierra } = await conEllas(), n = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  try {
    const yo = uid(60), otra = uid(61), T = "2026-01-02T03:04:05.123456+00:00", [mio, publicado, compartido] = [uid(990), uid(991), uid(992)];
    await pg.exec(`create table if not exists profiles(id uuid primary key);create table dir_place_about(place_id uuid primary key,about text not null);
     create table dir_place_order_links(place_id uuid primary key,channel text,value text,revision int not null default 1,updated_at timestamptz);create table dir_place_order_link_history(place_id uuid not null,channel text,value text)`);
    for (const f of ["dir_place_is_erased", "dir_snapshot_without_place"]) await pg.exec(funcion("819_what_is_left_of_an_account.sql", f));
    await pg.exec(funcion("999_data_business_places.sql", "dir_account_erase_drafts"));
    await pg.exec(`create function guarda() returns trigger language plpgsql as $g$ begin
      if tg_op='UPDATE' and to_jsonb(new)=to_jsonb(old)||jsonb_build_object('before',dir_snapshot_without_place(to_jsonb(old)->'before'),'after',dir_snapshot_without_place(to_jsonb(old)->'after')) and dir_place_is_erased(old.place_id) then return new;end if;
      raise exception 'Directory history, receipts and provenance are immutable' using errcode='23514';end $g$;
     create trigger guarda before update or delete on dir_place_history for each row execute function guarda()`);
    let k = 0;
    for (const [lugar, slug, status] of [[mio, "mio", "draft"], [publicado, "publicado", "published"], [compartido, "compartido", "draft"]]) {
      const foto = JSON.stringify({ slug, name: `Negocio ${slug}`, phone: "2222 3333", status, vertical: "restaurant", hours: [{ weekday: 1, opens: "08:00", closes: "17:00" }] });
      await pg.exec(`insert into dir_places(id,slug,vertical_id,name,phone,email,address_line,status,claim_status,attributes,lat,lng,location_precision,created_at,updated_at) values('${lugar}','${slug}','restaurant','Negocio ${slug}','2222 3333','negocio@correo.test','Calle 1','${status}','claimed','{"wifi":true}',9.9,-84.1,'exact','${T}','${T}');
       insert into dir_place_hours values('${lugar}',1,0,'08:00','17:00');
       insert into dir_place_history(place_id,action_id,actor_id,action,revision,before,after,at) values('${lugar}','${uid(1000 + k)}','${yo}','create',1,null,'${foto}','${T}');
       insert into dir_place_claims(id,place_id,claimant_id,method,status,evidence,reviewed_by,reviewed_at,resolved_at,expires_at,created_at,updated_at) values('${uid(1010 + k)}','${lugar}','${yo}','owner_created','approved','{}','${yo}','${T}','${T}','${T}','${T}','${T}');
       insert into dir_place_managers(id,place_id,user_id,role,claim_id,granted_by,granted_at) values('${uid(1020 + k)}','${lugar}','${yo}','owner','${uid(1010 + k)}','${yo}','${T}');
       insert into dir_place_actions(actor_id,action_id,input,result,created_at) values('${yo}','${uid(1000 + k)}','{"actionId":"${uid(1000 + k)}","claimId":"${uid(1010 + k)}","placeId":"${lugar}","place":{"phone":"2222 3333"},"hours":[]}','{"placeId":"${lugar}","slug":"${slug}","claimId":"${uid(1010 + k)}","placeStatus":"draft"}','${T}');
       insert into dir_place_about values('${lugar}','Sobre ${slug}');insert into dir_place_order_links(place_id,channel,value) values('${lugar}','whatsapp','88887777');insert into dir_place_order_link_history values('${lugar}','whatsapp','88887777')`);
      k++;
    }
    await pg.exec(`insert into dir_place_managers(id,place_id,user_id,role,claim_id,granted_by,granted_at) values('${uid(1030)}','${compartido}','${otra}','manager',null,'${yo}','${T}')`);
    // A code to a phone of each of two persons, and a permit: the mark of a code is encrypted here, and the one of who leaves goes away.
    const [MIA, SUYA] = ["c".repeat(64), "d".repeat(64)];
    await pg.exec(`insert into dir_place_phone_checks(place_id,user_id,otp_hash,otp_expires_at,window_started_at,created_at) values('${mio}','${yo}','${MIA}','${T}','${T}','${T}'),('${publicado}','${otra}','${SUYA}','${T}','${T}','${T}');
     insert into dir_place_permits values('${uid(1040)}','${publicado}','PS-1','Ministerio de Salud','{"kind":"document","reference":"abc"}','${otra}','${uid(1041)}','${T}')`);
    await n.datos.prepare("update datos_areas set estado='base',paso=null").run(); await n.datos.prepare("update datos_areas set estado='d1' where area='resenas'").run();
    const ida = await va(n, "negocios"); assert.equal(ida.estado, "d1", ida.aviso);
    const d = cliente(n, SITIO), de = async (tabla, lugar, campos) => bien(await d.from(tabla).select(campos).eq("place_id", lugar));
    const lugar = async (id) => bien(await d.from("dir_places").select("slug,name,status,phone,email,address_line,lat,attributes,revision").eq("id", id))[0];
    assert.doesNotMatch(JSON.stringify(await n.filas("select * from datos_dir_place_phone_checks")), new RegExp(`${MIA}|${SUYA}`), "the mark of a code is encrypted");
    assert.equal(bien(await d.from("dir_place_phone_checks").select("otp_hash").eq("place_id", publicado))[0].otp_hash, SUYA);
    const otros = [await lugar(publicado), await lugar(compartido)];
    // While the area moves: an account with nothing is erased, and one with a business is told to try again, with nothing touched.
    const estado = (e) => n.datos.prepare("update datos_areas set estado=?1 where area='negocios'").bind(e).run();
    for (const e of ["yendo", "volviendo"]) { await estado(e); await n.claro("olvida", [uid(1099)]); }
    await assert.rejects(async () => n.claro("olvida", [yo]), /./, "volviendo");
    await estado("d1"); assert.equal((await lugar(mio)).status, "draft");
    await n.claro("olvida", [yo]); await n.claro("olvida", [yo]);
    const borrado = await lugar(mio);
    assert.match(borrado.slug, /^eliminado-[0-9a-f]{32}$/);
    assert.deepEqual({ ...borrado, slug: "" }, { slug: "", name: "Cuenta eliminada", status: "removed", phone: null, email: null, address_line: null, lat: null, attributes: {}, revision: borrado.revision });
    assert.deepEqual(await de("dir_place_hours", mio, "opens"), []);
    const historia = await de("dir_place_history", mio, "before,after,action");
    assert.ok(historia.length >= 2); assert.doesNotMatch(JSON.stringify(historia), /2222|Negocio mio|negocio@|Calle 1|"mio"/);
    assert.equal((await n.filas("select count(*) n from datos_dir_field_provenance_negocios where place_id=?1 and field='status' and source_ref='account-deleted'", mio))[0].n, 1, "asked twice, erased once");
    for (const [i, id] of [publicado, compartido].entries()) assert.deepEqual([(await lugar(id)).name, (await lugar(id)).phone], [otros[i].name, otros[i].phone]);
    assert.match(JSON.stringify(await de("dir_place_history", publicado, "after")), /Negocio publicado/);
    // Supabase takes it all, and its own erasing then takes what stayed there of the business that is gone.
    for (let i = 0; i < 3; i++) await n.claro("minuto", [], { ms: (n.reloj += 20_000) });
    assert.deepEqual((await pg.query("select place_id,otp_hash from dir_place_phone_checks")).rows, [{ place_id: publicado, otp_hash: SUYA }]);
    assert.deepEqual((await pg.query("select permit_number from dir_place_permits")).rows, [{ permit_number: "PS-1" }]);
    assert.deepEqual((await pg.query("select name,phone,status from dir_places where id=$1", [mio])).rows, [{ name: "Cuenta eliminada", phone: null, status: "removed" }]);
    assert.doesNotMatch(JSON.stringify([(await pg.query("select before,after from dir_place_history where place_id=$1", [mio])).rows, (await pg.query("select input,result from dir_place_actions where input->>'placeId'=$1", [mio])).rows]), /2222|Negocio mio|"mio"/);
    await pg.query(`select dir_account_erase_drafts('${yo}')`); await pg.query(`select dir_account_erase_drafts('${yo}')`);
    assert.deepEqual((await pg.query("select place_id from dir_place_about order by 1")).rows.map((r) => r.place_id), [publicado, compartido]);
    assert.deepEqual((await pg.query("select place_id from dir_place_order_links where channel is not null order by 1")).rows.map((r) => r.place_id), [publicado, compartido]);
    assert.equal((await pg.query("select count(*)::int n from dir_place_order_link_history where channel is not null")).rows[0].n, 2);
    await n.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='negocios'").run();
    for (let i = 0; i < 12 && (await n.filas("select estado from datos_areas where area='negocios'"))[0].estado === "volviendo"; i++) await n.claro("minuto", [], { ms: (n.reloj += 20_000) });
    assert.deepEqual(await n.filas("select estado,aviso from datos_areas where area='negocios'"), [{ estado: "base", aviso: null }]);
  } finally { await n.stop(); await cierra(); }
});

// The most that one call of dir_import_reclassify takes here (FILAS_POR_PEDIDO): each place with its hours and an attribute, the way the team does it, with history and receipt.
test("a hundred places change section in one call, and a hundred and one are refused without writing", { timeout: 300_000 }, async () => {
  const n = await motor(); try {
    await siembra(n); const d = cliente(n, SITIO), JEFE = uid(4), id = (k) => uid(700_000 + k), todos = Array.from({ length: 101 }, (_, k) => k);
    bien(await d.from("dir_places").insert(todos.map((k) => ({ id: id(k), slug: `cien-${k}`, status: "published", claim_status: "unclaimed", vertical_id: "fitness", verification_level: "imported", name: `Cien ${k}`, attributes: { kind: "gym" } }))));
    bien(await d.from("dir_place_hours").insert(todos.flatMap((k) => [1, 2, 3, 4, 5, 6, 0].map((weekday) => ({ place_id: id(k), weekday, seq: 0, opens: "08:00", closes: "17:00" })))));
    for (const k of todos) await n.datos.prepare("insert into datos_dir_field_provenance_negocios(place_id,field,source_id,source_ref,observed_at,action_id,recorded_at) values(?1,'name','osm',?2,'2026-01-01T00:00:00+00:00',?3,'2026-01-01T00:00:00+00:00')").bind(id(k), `cien/${k}`, uid(800_000 + k)).run();
    const mueve = (accion, cuantos) => d.rpc("dir_import_reclassify", { p_actor: JEFE, p_input: { actionId: uid(accion), sourceId: "osm", from: "fitness", to: "banking", rows: todos.slice(0, cuantos).map((k) => ({ ref: `cien/${k}`, attributes: { kind: "atm" } })) } });
    const movidos = async () => (await d.from("dir_places").select("id", { count: "exact", head: true }).eq("vertical_id", "banking").like("slug", "cien-%")).count;
    assert.equal((await mueve(900_001, 101)).error?.code, "DATOS1"); assert.equal(await movidos(), 0);
    assert.equal(bien(await mueve(900_002, 100)).moved, 100); assert.equal(await movidos(), 100);
    assert.equal(bien(await mueve(900_002, 100)).moved, 100); assert.equal(await movidos(), 100);
  } finally { await n.stop(); }
});
