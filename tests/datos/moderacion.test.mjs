// Run: node --test tests/datos/*.test.mjs
// Moderation with the publications in D1 (docs/infra/moderacion-en-d1.md): what is decided is in both places, or it is halfway, said, hidden, and repeating it ends it. With the real functions of
// Supabase (261, 775, 987, 993) in PGlite and the real engine. Everybody is invented.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { cliente, de, modulo, motor, NADIE, SITIO, uid } from "./_motor.mjs";
import { funcion, migracion, supabase, va } from "./_supabase.mjs";

const JEFE = uid(80_000), YO = uid(80_001), FICHA = uid(80_002), OTRA = uid(80_003), SUYA = uid(80_004), T261 = "261_moderacion_y_salud_operativa.sql", motivo = "Motivo de prueba";
const tabla = (name) => new RegExp(`create table public\\.${name} \\([\\s\\S]*?\\n\\);`).exec(migracion(T261))[0].replace(/ references public\.\w+\(\w+\)( on delete cascade)?/g, "");
const ANTES = `create table profiles(id uuid primary key,role text not null default 'client');create table professionals(id uuid primary key,profile_id uuid not null,is_banned boolean not null default false,banned_reason text,banned_at timestamptz);
 create table reports(id uuid primary key,target_type text,target_id uuid,professional_id uuid,subject_user_id uuid);create table projects(id uuid primary key,client_id uuid,allow_direct_contact boolean);create table job_posts(id uuid primary key,employer_id uuid,employer_profile_id uuid,status text,approved_at timestamptz,approved_by uuid,review_note text,updated_at timestamptz);create table reviews(id uuid primary key,client_id uuid);
 create table professional_offers(id uuid primary key default gen_random_uuid(),professional_id uuid not null,title text not null,description text not null,offer_type text not null default 'service_offer',service_label text,image_urls text[] not null default '{}',price_now integer,price_before integer,currency text not null default 'CRC',price_unit text not null default 'total',location_label text,valid_until date,quantity_available integer,status text not null default 'published',created_at timestamptz not null default now(),updated_at timestamptz not null default now(),service_category_id text,contact_whatsapp text);
 ${["moderation_actions", "moderation_holds", "moderation_restrictions"].map(tabla).join("\n")} create function public.admin_can_moderate() returns boolean language sql as $$select coalesce(current_setting('prueba.jefe',true),'yes')='yes'$$;create function public.content_is_held(text,uuid) returns boolean language sql as $$select exists(select 1 from public.moderation_holds where target_type=$1 and target_id=$2 and active)$$;
 ${funcion(T261, "moderate_content")} ${funcion("775_empleos_de_clientes.sql", "admin_publication_state")}
 insert into profiles values('${JEFE}','admin'),('${YO}','professional'),('${OTRA}','professional');insert into professionals values('${FICHA}','${YO}'),('${SUYA}','${OTRA}');select set_config('prueba.quien','${JEFE}',false);`;
let b, m, decidir, aMedias, sitio, jefe, yo, nadie, n = 81_000;
const uno = async (q, v = []) => (await b.pg.query(q, v)).rows[0], historia = async (id) => Number((await uno("select count(*) n from moderation_actions where target_id=$1", [id])).n), bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const una = (id, mas) => ({ id, professional_id: FICHA, title: "Promoción de prueba", description: "Una promoción inventada para la prueba", ...mas });
const publicada = async (mas) => { const id = uid(n++); bien(await sitio.from("professional_offers").insert(una(id, mas))); return id; }, estado = async (id) => bien(await sitio.from("professional_offers").select("status").eq("id", id).single()).status, seVe = async (id) => bien(await nadie.from("professional_offers").select("id").eq("id", id)).length === 1;
const marca = async (id) => (await m.filas("select * from datos_moderation_marks where id=?1", id))[0], espeja = async () => { for (let i = 0; i < 3; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select * from datos_espejo"), []); };
const haz = (kind, id, action, mas = {}, d = jefe, s = sitio) => decidir(d, { kind, id, action, reason: motivo, actor: JEFE, ...mas }, () => { throw new Error("the way of always"); }, s);
/** The one it is asked through, with an answer that is lost: `antes`, nothing was done; `despues`, it was. */
const roto = (d, name, cuando, left = 1) => { return { rpc: async (f, a) => { const mine = f === name && left-- > 0, r = mine && cuando === "antes" ? null : await d.rpc(f, a); return mine ? { data: null, error: { message: "TypeError: fetch failed" }, status: 0 } : r; } }; };
before(async () => {
  b = await supabase({ antes: ANTES, despues: [migracion("993_data_moderation.sql")] }); m = await motor({ fuente: { url: b.url, llave: "llave-del-sitio", publica: "llave-de-cualquiera" } });
  ({ decidir, aMedias } = await modulo("export * from './src/lib/moderation/decision-d1'", { "@/lib/supabase/admin": "export const createAdminClient=()=>null" }));
  sitio = cliente(m, SITIO); yo = cliente(m, de(YO)); nadie = cliente(m, NADIE);
  jefe = { rpc: async (f, a) => { const r = await fetch(`${b.url}/rest/v1/rpc/${f}`, { method: "POST", body: JSON.stringify(a) }), j = await r.json(); return r.ok ? { data: j, error: null, status: r.status } : { data: null, error: j, status: r.status }; } };
  // What was decided before going: a promotion taken down with its line of history, and somebody restricted.
  await b.pg.exec(`insert into professional_offers(id,professional_id,title,description) values('${uid(80_100)}','${FICHA}','Vieja','Una promoción inventada para la prueba');select moderate_content('offer','${uid(80_100)}','hide','${motivo}');select moderate_content('account','${OTRA}','restrict','${motivo}',null,3);`);
  await m.datos.prepare("update datos_areas set estado='base',paso=null").run();
});
after(async () => { await m?.stop(); await b?.cierra(); });

test("before its area goes, everything is as always; and what goes is what was decided", { timeout: 120_000 }, async () => {
  assert.equal((await uno("select moderation_marks_different() n")).n, 0); assert.deepEqual((await uno("select moderation_begin('offer',$1,'hide',$2) j", [uid(1), uid(2)])).j, { base: true });
  assert.deepEqual(await va(m, "moderacion"), { estado: "d1", aviso: null }); assert.deepEqual(await va(m, "promociones"), { estado: "d1", aviso: null });
  assert.equal((await marca(uid(80_100))).retenida, 1); assert.ok((await marca(OTRA)).hasta);
  assert.equal((await yo.from("professional_offers").update({ status: "published" }).eq("id", uid(80_100)).select("id")).data.length, 0); const r = await cliente(m, de(OTRA)).from("professional_offers").insert(una(uid(n++), { professional_id: SUYA })); assert.deepEqual([r.error.code, r.error.message], ["42501", "Cuenta restringida temporalmente; consulta soporte."]);
  // Whoever decides without going through here is refused: nothing is taken down in one place only.
  await assert.rejects(b.pg.query("select moderate_content('offer',$1,'restore',$2)", [uid(80_100), motivo]), /saved in another place/); await assert.rejects(b.pg.query("select moderate_content('account',$1,'unrestrict',$2)", [OTRA, motivo]), /saved in another place/); await assert.rejects(b.pg.query("select admin_publication_state('offer',$1,'paused',$2)", [uid(80_100), motivo]));
  assert.equal(await historia(uid(80_100)), 1); bien(await haz("offer", uid(80_100), "restore")); assert.equal(await estado(uid(80_100)), "published"); bien(await haz("account", OTRA, "unrestrict")); assert.equal(await marca(OTRA), undefined);
});
test("taken down and given back: seen, hidden, seen; with what it had and one line for each", { timeout: 60_000 }, async () => {
  for (const status of ["published", "paused", "draft"]) {
    const id = await publicada({ status }); bien(await haz("offer", id, "hide")); assert.equal(await estado(id), "paused"); assert.equal(await seVe(id), false);
    const no = await sitio.from("professional_offers").update({ status: "published" }).eq("id", id); assert.deepEqual([no.error.code, no.error.message], ["42501", "Contenido retirado por moderación; solicita revisión en soporte."]);
    const otra = await haz("offer", id, "hide"); assert.equal(otra.error.message, "Ya retirado por moderación"); assert.equal((await haz("offer", id, "publication_state", { status: "published" })).error.code, "42501");
    bien(await haz("offer", id, "restore")); assert.equal(await estado(id), status); assert.equal(await historia(id), 2); assert.equal(await marca(id), undefined);
    const nada = await haz("offer", id, "restore"); assert.equal(nada.error.message, "No hay retiro activo que restaurar"); assert.equal(await marca(id), undefined); assert.equal(await historia(id), 2);
  }
  const id = await publicada(); bien(await haz("offer", id, "publication_state", { status: "sold_out" })); assert.equal(await estado(id), "sold_out"); bien(await haz("offer", id, "publication_state", { status: "published" })); assert.equal(await estado(id), "published");
  assert.deepEqual((await b.pg.query("select action,actor_id,before_data,after_data from moderation_actions where target_id=$1 order by created_at", [id])).rows, [["published", "sold_out"], ["sold_out", "published"]].map(([x, y]) => ({ action: "publication_state", actor_id: JEFE, before_data: { status: x }, after_data: { status: y } })));
  // A profile is in Supabase, and its mark here.
  bien(await haz("professional", SUYA, "hide")); assert.equal((await uno("select is_banned from professionals where id=$1", [SUYA])).is_banned, true); assert.equal((await marca(SUYA)).retenida, 1); bien(await haz("professional", SUYA, "restore")); assert.equal(await marca(SUYA), undefined); assert.equal(await historia(SUYA), 2);
  for (const [kind, action] of [["offer", "hide"], ["professional", "hide"], ["account", "restrict"]]) { assert.equal((await haz(kind, uid(9), action)).error.code, "P0002"); assert.equal(await marca(uid(9)), undefined); }
});
/** Each decision, from where it begins, how it is while it is halfway, and at the end. */
const CASOS = {
  hide: { listo: () => publicada(), kind: "offer", medias: async (id) => assert.equal(await seVe(id), false), fin: async (id) => { assert.equal(await seVe(id), false); assert.equal((await marca(id)).retenida, 1); } },
  restore: { listo: async () => { const id = await publicada(); bien(await haz("offer", id, "hide")); return id; }, kind: "offer", antes: 1, medias: async (id) => assert.equal(await seVe(id), false), fin: async (id) => { assert.equal(await seVe(id), true); assert.equal(await marca(id), undefined); } },
  "publication_state paused": { listo: () => publicada(), kind: "offer", mas: { status: "paused" }, medias: async (id) => assert.equal(await seVe(id), false), fin: async (id) => { assert.equal(await estado(id), "paused"); assert.equal(await marca(id), undefined); } },
  "publication_state published": { listo: () => publicada({ status: "paused" }), kind: "offer", mas: { status: "published" }, medias: async (id) => assert.equal(await seVe(id), false), fin: async (id) => { assert.equal(await seVe(id), true); assert.equal(await marca(id), undefined); } },
  restrict: { listo: async () => YO, kind: "account", mas: { days: 3 }, medias: () => cerrada(), fin: async () => { await cerrada(); assert.ok(Date.parse((await marca(YO)).hasta) > Date.now() + 2 * 86_400_000); } },
  unrestrict: { listo: async () => { bien(await haz("account", YO, "restrict")); return YO; }, kind: "account", antes: 1, medias: () => cerrada(), fin: async () => { assert.equal(await marca(YO), undefined); bien(await yo.from("professional_offers").insert(una(uid(n++)))); } },
};
const cerrada = async () => assert.equal((await yo.from("professional_offers").insert(una(uid(n++)))).error?.message, "Cuenta restringida temporalmente; consulta soporte.");
async function cortada(nombre, corta) {
  const c = CASOS[nombre], action = nombre.split(" ")[0], id = await c.listo(), antes = await historia(id), r = await corta(c.kind, id, action, c.mas), k = await marca(id);
  if (r.error) {
    assert.ok([409, 503].includes(r.error.status), `${nombre}: ${JSON.stringify(r.error)}`); assert.ok((await historia(id)) - antes <= 1);
    if (k?.accion) { await c.medias(id); assert.equal(bien(await sitio.from("moderation_marks").select("id").not("accion", "is", null)).length, 1); const [x] = await aMedias(sitio); assert.equal(x.id, id); assert.equal(x.que, action === "publication_state" ? `state:${c.mas.status}` : action === "restrict" ? "restrict:3" : action);
      // Nothing else is decided about it meanwhile.
      if (c.kind === "offer") { const no = await haz("offer", id, action === "hide" ? "restore" : "hide"); assert.deepEqual([no.error.status, no.error.aMedias], [409, true]); } }
    // With both places done and only the last answer lost there is nothing to end.
    if (k?.accion || (await historia(id)) === antes) bien(await haz(c.kind, id, action, c.mas));
  }
  await c.fin(id); assert.equal((await historia(id)) - antes, 1, nombre); assert.deepEqual(await aMedias(sitio), []);
  // What it had before is not lost by having been cut.
  if (action === "hide") { bien(await haz("offer", id, "restore")); assert.equal(await estado(id), "published", `${nombre}: what it had`); }
  if (action === "restrict") bien(await haz("account", YO, "unrestrict")); return !!r.error;
}
test("cut at each point between the two places: hidden, said, and the same again ends it with one line of history", { timeout: 300_000 }, async () => {
  for (const nombre of Object.keys(CASOS)) for (const cuando of ["antes", "despues"]) for (const [f, quien, veces, dice] of [["moderation_begin", "sitio", 1, true], ["moderate_content_once", "jefe", 1, true], ["moderation_finish", "sitio", 1, false], ["moderation_finish", "sitio", 2, true]])
    assert.equal(await cortada(nombre, (kind, id, action, mas) => haz(kind, id, action, mas, quien === "jefe" ? roto(jefe, f, cuando, veces) : jefe, quien === "sitio" ? roto(sitio, f, cuando, veces) : sitio)), dice, `${nombre} ${f} ${cuando}`);
});
test("cut at each operation of the bases of D1", { timeout: 600_000 }, async () => {
  let cuts = 0;
  for (const nombre of Object.keys(CASOS)) for (const despues of [false, true]) for (const paso of ["moderation_begin", "moderation_finish"]) for (let en = 1; en < 60; en++) {
    let ops = 0; const cortado = { ...m, llama: async (q, a, mas) => { const r = await m.llama(q, a, { ...mas, corte: { en, despues } }); ops = r.ops; await m.llama(null, [], { corte: null }); return r; } }, malo = cliente(cortado, SITIO), s = { rpc: (f, a) => (f === paso ? malo.rpc(f, a) : sitio.rpc(f, a)).then((r) => r, (e) => ({ data: null, error: { message: e.message }, status: 0 })) };
    if (await cortada(nombre, (kind, id, action, mas) => haz(kind, id, action, mas, jefe, s))) cuts++; if (ops < en) break;
  }
  assert.ok(cuts > 20, `${cuts}`);
});
test("each number ends its own decision, and one that began before its publications came goes on with its number", { timeout: 60_000 }, async () => {
  const id = await publicada(), empieza = (p_id, p_que, p_action_id) => sitio.rpc("moderation_begin", { p_kind: "offer", p_id, p_que, p_action_id }); assert.equal(bien(await empieza(id, "hide", uid(70_001))).accion, uid(70_001));
  assert.deepEqual(bien(await sitio.rpc("moderation_finish", { p_kind: "offer", p_id: id, p_action_id: uid(70_002), p_ok: false })), { ya: true }); assert.equal((await marca(id)).accion, uid(70_001)); assert.equal(await seVe(id), false); bien(await haz("offer", id, "hide"));
  await assert.rejects(b.pg.query("select moderate_content_once($1,'offer',$2,'publication_state',$3,null,7,'{\"status\":\"paused\",\"nuevo\":\"published\"}')", [uid(70_003), id, motivo]), /insufficient_privilege/); bien(await haz("offer", id, "restore"));
  const x = await publicada(); await m.datos.prepare("insert into datos_moderation_marks(kind,id,retenida,accion,que,at) values('offer',?1,0,?2,'hide','2026-01-01T00:00:00+00:00')").bind(x, uid(70_004)).run(); assert.equal(await seVe(x), true);
  const i = bien(await empieza(x, "hide", uid(70_005))); assert.deepEqual([i.accion, i.estado.status], [uid(70_004), "published"]); assert.equal(await seVe(x), false); bien(await haz("offer", x, "hide")); assert.equal(await historia(x), 1);
});
test("a no of Supabase leaves it as it was; without permission nothing is hidden", { timeout: 60_000 }, async () => {
  const id = await publicada(), mal = { rpc: (f, a) => jefe.rpc(f, { ...a, p_reason: "x" }) }; let r = await haz("offer", id, "hide", {}, mal); assert.equal(r.error.code, "22023"); assert.equal(await seVe(id), true); assert.equal(await marca(id), undefined); assert.equal(await historia(id), 0);
  r = await haz("account", JEFE, "restrict"); assert.equal(r.error.code, "42501"); assert.equal(await marca(JEFE), undefined);
  await b.pg.exec("select set_config('prueba.jefe','no',false)"); try { r = await haz("offer", id, "hide"); assert.equal(r.error.code, "42501"); assert.equal(await seVe(id), true); bien({ error: null }); } finally { await b.pg.exec("select set_config('prueba.jefe','yes',false)"); }
  // Restricted again while it was: a no leaves the days that it had.
  bien(await haz("account", YO, "restrict", { days: 2 })); const h = (await marca(YO)).hasta; r = await haz("account", YO, "restrict", { days: 5 }, mal); assert.equal(r.error.code, "22023"); assert.equal((await marca(YO)).hasta, h); bien(await haz("account", YO, "unrestrict"));
});
test("two at once: the same decision is one, and two different ones do not mix", { timeout: 120_000 }, async () => {
  for (let i = 0; i < 12; i++) {
    const id = await publicada(), all = await Promise.all([haz("offer", id, "hide"), haz("offer", id, "hide")]); assert.ok(all.some((r) => !r.error)); assert.equal(await historia(id), 1); assert.equal(await seVe(id), false); assert.equal((await marca(id)).accion, null);
    const dos = await Promise.all([haz("offer", id, "restore"), haz("offer", id, "restore")]); assert.ok(dos.some((r) => !r.error)); assert.equal(await seVe(id), true); assert.equal(await historia(id), 2); assert.equal(await marca(id), undefined);
    const x = await publicada(), mix = await Promise.all([haz("offer", x, "hide"), haz("offer", x, "publication_state", { status: "sold_out" })]); assert.ok(mix.some((r) => !r.error)); const k = await marca(x); assert.equal(k?.accion ?? null, null); assert.equal(await seVe(x), false);
  }
});
test("a restriction that enters between what was read and what is saved stops it, and without knowing nothing is saved", { timeout: 120_000 }, async () => {
  // The same code, that waits at that point.
  const y = await motor({ fuente: { url: b.url, llave: "llave-del-sitio", publica: "x" }, cambios: [["promociones/index.ts", " despues:async(vieja,nueva,c)=>{", " despues:async(vieja,nueva,c)=>{await c.fuera.lee('profiles?select=id&limit=1');"]] });
  try {
    await y.datos.prepare("update datos_areas set estado='d1',desde=0,paso=null").run(); const s = cliente(y, SITIO), d = cliente(y, de(YO), { suelto: true }); let times = 0;
    b.estado.al = async (q) => { if (q.startsWith("profiles") && !times++) bien(await s.rpc("moderation_begin", { p_kind: "account", p_id: YO, p_que: "restrict:7", p_action_id: uid(5) })); };
    const r = await d.from("professional_offers").insert(una(uid(n++))); assert.equal(times, 1); assert.equal(r.error?.message, "Cuenta restringida temporalmente; consulta soporte."); assert.deepEqual(await y.filas("select id from datos_professional_offers"), []);
    b.estado.al = null; await s.rpc("moderation_finish", { p_kind: "account", p_id: YO, p_action_id: uid(5), p_ok: false }); bien(await d.from("professional_offers").insert(una(uid(n++))));
    // Its area back in Supabase while this one is here: nobody knows, nothing is saved.
    await y.estado("moderacion", "base"); assert.equal((await d.from("professional_offers").insert(una(uid(n++)))).status, 503); assert.equal((await y.filas("select id from datos_professional_offers")).length, 1);
  } finally { b.estado.al = null; await y.stop(); }
});
test("the mirror leaves Supabase the same, and an account that is deleted leaves no mark", { timeout: 120_000 }, async () => {
  const id = await publicada(); bien(await haz("offer", id, "hide")); bien(await haz("account", OTRA, "restrict", { days: 9 })); await espeja();
  assert.equal((await uno("select moderation_marks_different() n")).n, 0); assert.equal((await uno("select status from professional_offers where id=$1", [id])).status, "paused");
  await m.claro("olvida", [OTRA]); assert.equal(await marca(OTRA), undefined); assert.ok(await marca(id)); await m.claro("olvida", [YO]); assert.deepEqual(await m.filas("select id from datos_professional_offers where professional_id=?1", FICHA), []); assert.equal((await uno("select count(*)::int n from professional_offers where professional_id=$1", [FICHA])).n, 0);
});
