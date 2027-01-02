// Run: node --test tests/datos/moderacion-resenas.test.mjs
// The team over reviews of professionals and their photos (docs/infra/puerta-de-datos.md, resenas_pro stage 2), with the reviews still in Supabase and with them forced into D1, that nothing of the
// site can do yet. The real functions of Supabase (261, 987, 993) in PGlite and the real engine. Everybody is invented.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { cliente, modulo, motor, SITIO, uid } from "./_motor.mjs";
import { funcion, migracion, supabase } from "./_supabase.mjs";

const JEFE = uid(95_000), ANA = uid(95_001), DUENO = uid(95_002), PRO = uid(95_100), R = uid(95_200), VIEJA = uid(95_201), F = uid(95_300), motivo = "Motivo de prueba", T261 = "261_moderacion_y_salud_operativa.sql";
const tabla = (name) => new RegExp(`create table public\\.${name} \\([\\s\\S]*?\\n\\);`).exec(migracion(T261))[0].replace(/ references public\.\w+\(\w+\)( on delete cascade)?/g, "");
const ANTES = `create table profiles(id uuid primary key,role text not null default 'client',is_disabled boolean);create table professionals(id uuid primary key,profile_id uuid not null,is_banned boolean not null default false,banned_reason text,banned_at timestamptz);
 create table reports(id uuid primary key,target_type text,target_id uuid,professional_id uuid,subject_user_id uuid);create table projects(id uuid primary key,client_id uuid,allow_direct_contact boolean);create table job_posts(id uuid primary key,employer_id uuid,status text);create table professional_offers(id uuid primary key,professional_id uuid,status text);
 create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text not null default 'published',moderation_reason text,moderated_at timestamptz,moderated_by uuid);
 ${["moderation_actions", "moderation_holds", "moderation_restrictions"].map(tabla).join("\n")} create function public.admin_can_moderate() returns boolean language sql as $$select coalesce(current_setting('prueba.jefe',true),'yes')='yes'$$;
 ${funcion(T261, "moderate_content")}
 insert into profiles values('${JEFE}','admin'),('${ANA}','client'),('${DUENO}','professional');insert into professionals values('${PRO}','${DUENO}');
 insert into reviews(id,professional_id,client_id) values('${R}','${PRO}','${ANA}');insert into reviews(id,professional_id,client_id,moderation_status) values('${VIEJA}','${PRO}','${DUENO}','hidden');select set_config('prueba.quien','${JEFE}',false);`;
let b, m, decidir, decidirFoto, sitio, jefe;
const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const alla = async (q, v = []) => (await b.pg.query(q, v)).rows[0], aca = async (t, id) => (await m.filas(`select * from ${t} where id=?1`, id))[0];
const historia = async (id) => (await b.pg.query("select action,after_data from moderation_actions where target_id=$1 order by created_at,action", [id])).rows;
const haz = (id, action, antes = () => { throw new Error("the way of always"); }) => decidir(jefe, { kind: "review", id, action, reason: motivo }, antes, sitio);
before(async () => {
  b = await supabase({ antes: ANTES, despues: [migracion("993_data_moderation.sql")] });
  m = await motor({
    fuente: { url: b.url, llave: "llave-del-sitio", publica: "llave-de-cualquiera" },
    cambios: [["registro.ts", "import {anunciosArea} from './anuncios';", "import {anunciosArea} from './anuncios';import {resenasPro} from './resenas_pro';"], ["registro.ts", "anunciosArea,prueba]", "anunciosArea,resenasPro,prueba]"],
      ["trabajador.ts", "r.guardo&&e.fuente", "false"], ["trabajador.ts", "if(e.fuente){", "if(false){"]],
  });
  ({ decidir, decidirFoto } = await modulo("export * from './src/lib/moderation/decision-d1'", { "@/lib/supabase/admin": "export const createAdminClient=()=>null" }));
  sitio = cliente(m, SITIO);
  jefe = { rpc: async (f, a = {}) => { const r = await fetch(`${b.url}/rest/v1/rpc/${f}`, { method: "POST", body: JSON.stringify(a) }), j = await r.json(); return r.ok ? { data: j, error: null, status: r.status } : { data: null, error: j, status: r.status }; } };
});
after(async () => { await m?.stop(); await b?.cierra(); });

test("with the areas in Supabase, the decision is the one of always", { timeout: 60_000 }, async () => {
  let veces = 0; const antes = async () => { veces++; return { data: 1, error: null }; };
  // The door sends these calls to Supabase, where its functions say so.
  await decidir(jefe, { kind: "review", id: R, action: "hide", reason: motivo }, antes, jefe); await decidirFoto(jefe, { id: F, decision: "approve", expected: "pending", reason: null, actor: JEFE }, antes, jefe);
  // Without 993 neither function is there.
  const sin = { rpc: async (f) => f === "admin_can_moderate" ? { data: true, error: null } : { data: null, error: { code: "PGRST202", message: "not found" }, status: 404 } };
  await decidir(sin, { kind: "review", id: R, action: "hide", reason: motivo }, antes, sin); await decidirFoto(sin, { id: F, decision: "approve", expected: "pending", reason: null, actor: JEFE }, antes, sin);
  assert.equal(veces, 4); assert.equal(await aca("datos_moderation_marks", R), undefined);
});

test("reviews still in Supabase: what is taken down has its mark here, and it goes with giving it back", { timeout: 60_000 }, async () => {
  // Moderation here: the engine begins and ends, and Supabase keeps the decision.
  await m.datos.prepare("update datos_areas set estado='d1' where area='moderacion'").run();
  bien(await haz(R, "hide")); assert.equal((await aca("datos_moderation_marks", R)).retenida, 1); assert.equal((await alla("select moderation_status s from reviews where id=$1", [R])).s, "hidden");
  bien(await haz(R, "restore")); assert.equal(await aca("datos_moderation_marks", R), undefined); assert.equal((await alla("select moderation_status s from reviews where id=$1", [R])).s, "published");
});

test("reviews in D1: hidden and given back there, with who and why, and one line each in Supabase", { timeout: 60_000 }, async () => {
  await m.datos.prepare("insert into datos_areas(area) values('resenas_pro')").run(); await m.datos.prepare("drop trigger datos_areas_resenas_pro_ida").run(); await m.estado("resenas_pro", "d1");
  await b.pg.exec("insert into datos_tablas(tabla,area,cerrada) values('reviews','resenas_pro',true); delete from moderation_actions");
  bien(await sitio.from("reviews").insert({ id: R, professional_id: PRO, client_id: ANA, rating: 5, comment: "Muy bien" }));
  bien(await haz(R, "hide"));
  let f = await aca("datos_reviews", R); assert.deepEqual([f.moderation_status, f.moderation_reason, f.moderated_by], ["hidden", motivo, JEFE]); assert.ok(f.moderated_at);
  assert.equal((await aca("datos_moderation_marks", R)).retenida, 1); assert.equal((await alla("select active from moderation_holds where target_id=$1", [R])).active, true);
  assert.equal((await haz(R, "hide")).error.message, "Ya retirado por moderación");
  bien(await haz(R, "restore"));
  f = await aca("datos_reviews", R); assert.deepEqual([f.moderation_status, f.moderated_by], ["published", JEFE]); assert.equal(await aca("datos_moderation_marks", R), undefined);
  assert.deepEqual((await historia(R)).map((x) => x.action), ["hide", "restore"]);
  // Hidden before there were holds: it can be given back, as moderate_content does.
  bien(await sitio.from("reviews").insert({ id: VIEJA, professional_id: PRO, client_id: DUENO, rating: 2, comment: "Vieja", moderation_status: "hidden" }));
  bien(await haz(VIEJA, "restore")); assert.equal((await aca("datos_reviews", VIEJA)).moderation_status, "published");
  assert.equal((await haz(uid(9), "hide")).error.code, "P0002");
});

test("a photo: only who may moderate, never their own, the state they saw, and its line once", { timeout: 60_000 }, async () => {
  bien(await sitio.from("review_photos").insert({ id: F, review_id: R, uploader_id: ANA, slot: 1, sha256: "a".repeat(64), width: 800, height: 600, path_1600: `resenas/${F}/1600.webp`, path_800: `resenas/${F}/800.webp`, path_320: `resenas/${F}/320.webp`, photo_store: "r2" }));
  const da = (decision, expected, reason = null, actor = JEFE, d = jefe) => decidirFoto(d, { id: F, decision, expected, reason, actor }, () => { throw new Error("the way of always"); }, sitio);
  await b.pg.exec("select set_config('prueba.jefe','no',false)"); assert.equal((await da("approve", "pending")).error.code, "42501"); await b.pg.exec("select set_config('prueba.jefe','yes',false)");
  assert.equal((await aca("datos_review_photos", F)).status, "pending");
  assert.equal((await da("approve", "pending", null, ANA)).error.code, "42501");
  assert.equal((await da("hide", "pending", motivo)).error.code, "PT409");
  assert.equal((await da("reject", "pending", "no")).error.code, "22023");
  // The line is lost: said, and asking the same again writes it, once.
  const sin = { rpc: async (f, a) => f === "review_photo_note" ? { data: null, error: { message: "TypeError: fetch failed" }, status: 0 } : jefe.rpc(f, a) };
  assert.equal((await da("approve", "pending", null, JEFE, sin)).error.aMedias, true); assert.equal((await aca("datos_review_photos", F)).status, "approved");
  assert.deepEqual(await historia(R).then((h) => h.filter((x) => x.action.startsWith("photo_"))), []);
  assert.deepEqual(bien(await da("approve", "pending")), { status: "approved", professionalId: PRO }); bien(await da("approve", "pending"));
  assert.equal((await historia(R)).filter((x) => x.action === "photo_approve").length, 1);
  bien(await da("hide", "approved", motivo)); assert.deepEqual([(await aca("datos_review_photos", F)).status, (await aca("datos_review_photos", F)).slot], ["hidden", null]);
  bien(await da("restore", "hidden", motivo)); assert.equal((await aca("datos_review_photos", F)).slot, 1);
  assert.deepEqual((await historia(R)).filter((x) => x.action.startsWith("photo_")).map((x) => x.action), ["photo_approve", "photo_hide", "photo_restore"]);
});
