// The three risks of the data door (docs/infra/puerta-de-datos.md), with a real Postgres and a real PostgREST on one side and the real Worker in workerd on the other. Only on this computer:
//   node scripts/datos/riesgo.mjs [--rondas=200]
import assert from "node:assert/strict";
import { cliente, motor, NADIE, SITIO, uid } from "../../tests/datos/_motor.mjs";
import { ANA } from "../../tests/datos/_llamadas.mjs";
import { cortes, cuenta, cuentaResenas, cupos, listas, preguntas, RESENAS, resenas } from "../../tests/datos/_riesgo.mjs";
import { siembra } from "../../tests/datos/_siembra.mjs";
import { CLIENTES, enciende, SERVICIO, sql, URL_REST } from "./_base.mjs";

const rondas = Number(process.argv.find((a) => a.startsWith("--rondas="))?.slice(9) ?? 200), di = (x, y = "") => console.log(`ok  ${x}${y ? ` · ${y}` : ""}`), base = await enciende(); let m;
try {
  const pg = CLIENTES().sitio; m = await motor({ fuente: { url: URL_REST, llave: SERVICIO } }); await siembra(m); const d1 = cliente(m, SITIO, { suelto: true });
  const ruido = () => Number(sql("select count(*) from zz_ruido"));

  // b) Two people at once.
  let at = Date.now(); const a = await cupos(pg, rondas); di("cupo con for update, Postgres", `${rondas} rondas, ${Date.now() - at} ms`);
  at = Date.now(); const b = await cupos(d1, rondas); assert.deepEqual(b, a); di("el mismo cupo, D1: igual y sin pasarse", `${rondas} rondas, ${Date.now() - at} ms`);
  const la = await listas(pg, 10), lb = await listas(d1, 10); assert.deepEqual(lb.map((x) => x.slice(0, 3)), la.map((x) => x.slice(0, 3)));
  // The same request twice at once: Postgres looks for the receipt before its lock, and the second one may be told to reload; here both get the answer.
  for (const x of lb) assert.deepEqual(x[3], [2, 2]); di("tope de 50 listas con candado por persona: igual en los dos", JSON.stringify(la[0]));

  const ya = "2020-01-01T00:00:00+00:00", pa = await preguntas(pg, 5, () => sql(`set session_replication_role=replica;update dir_questions set created_at='${ya}'`)), pb = await preguntas(d1, 20, () => m.datos.prepare("update datos_dir_questions set created_at=?1").bind(ya).run());
  // In Postgres only the caps of questions and answers of a person have a lock: reports and the 30 of a business may go over with several at once, and the same request twice may be told to reload. Here none.
  for (const [cinco, doble, tres] of pa) { assert.deepEqual([cinco, tres], [2, 3]); assert.ok(doble.includes("published")); } for (const x of pb) assert.deepEqual(x, [2, ["published", "published"], 3, 2, 2]); di("topes de preguntas, respuestas y denuncias, varias a la vez", `D1 exacto; Postgres deja pasar ${pa.map((x) => x[3])} denuncias de 2 y ${pa.map((x) => x[4])} preguntas del negocio de 2`);
  const ra = await resenas(pg, 10), rb = await resenas(d1, 20), distintas = ra.filter((x) => JSON.stringify(x) !== JSON.stringify(RESENAS)); for (const x of rb) assert.deepEqual(x, RESENAS); di("reseñas, votos, denuncias y respuestas, varias a la vez: D1 exacto", `${rb.length} rondas; Postgres distinto en ${distintas.length} de ${ra.length} ${JSON.stringify(distintas[0] ?? "")}`);
  // An account that is deleted: the same is left of it.
  const alta = () => sql(`set session_replication_role=replica;insert into auth.users(id,email) values('${uid(70_001)}','p@ensayo.invalid') on conflict do nothing;insert into profiles(id,full_name,email) values('${uid(70_001)}','Persona Real','p@ensayo.invalid') on conflict do nothing`), baja = () => sql(`delete from profiles where id='${uid(70_001)}'`);
  alta(); const ca = await cuenta(pg, baja); alta(); const cb = await cuenta(d1, (p) => m.claro("olvida", [p]).catch((e) => { if (!/does not have the last/.test(e.message)) throw e; })); assert.deepEqual(cb, ca); assert.ok(!JSON.stringify(cb).includes("Real"));
  alta(); const cc = await cuentaResenas(pg, () => sql(`delete from profiles where id='${uid(70_001)}';delete from auth.users where id='${uid(70_001)}'`)); alta(); const cd = await cuentaResenas(d1, (p) => m.claro("olvida", [p]).catch((e) => { if (!/does not have the last/.test(e.message)) throw e; })); assert.deepEqual(cd, cc); /* What a report said stays while it is open, and not one moment more. */ assert.match(JSON.stringify(cd[0]), /vecina/); assert.ok(!/Real|familia|vecina/.test(JSON.stringify(cd.slice(1)))); di("borrar una cuenta: queda lo mismo en los dos");

  // From here the areas are of D1, and closed in Postgres, as the trip leaves them.
  const suelto = sql("select string_agg(tgrelid::regclass||tgname||tgenabled::text,' ' order by tgrelid::regclass::text,tgname) from pg_trigger where not tgisinternal"); for (const p_area of ['prueba', 'listas', 'preguntas', 'resenas']) assert.equal((await pg.rpc('datos_cerrar', { p_area, p_cerrada: true })).error, null);
  // a) The mirror: what D1 has goes to Postgres, and nothing runs there.
  sql("insert into area_sync_state(area,read_at) select a,now() from unnest(array['resenas','ficha','preguntas','listas','guardados','moderacion','colas']) a on conflict(area) do update set read_at=excluded.read_at;set session_replication_role=replica;delete from zz_hija;delete from zz_padre;delete from zz_ruido;delete from area_sync_log;delete from dir_moderation_log;delete from dir_review_reply_history;delete from dir_review_helpful_votes;delete from dir_review_flags;delete from dir_reviews;delete from dir_answers;delete from dir_questions;delete from dir_qa_flags;delete from dir_place_actions;delete from dir_saved_list_changes;delete from dir_saved_list_items;delete from dir_saved_lists");
  for (let i = 0; i < 100; i++) { await m.claro("minuto"); if (!(await m.filas("select count(*) n from datos_espejo"))[0].n) break; }
  const igual = async () => { for (const t of ["zz_padre", "zz_hija", "dir_saved_lists", "dir_saved_list_items", "dir_saved_list_changes", "dir_questions", "dir_answers", "dir_qa_flags", "dir_reviews", "dir_review_flags", "dir_review_helpful_votes", "dir_review_reply_history"]) { const of = async (c) => { const all = []; for (let i = 0; ; i += 1000) { const { data, error } = await c.from(t).select("*").order({ dir_saved_list_items: "place_id", dir_review_helpful_votes: "voter_id" }[t] ?? "id").order({ dir_saved_list_items: "list_id", dir_review_helpful_votes: "review_id" }[t] ?? "id").range(i, i + 999); assert.equal(error, null); all.push(...data); if (data.length < 1000) return all; } }; const [x, y] = [await of(pg), await of(d1)]; assert.deepEqual(y, x, t); di(`espejo de ${t}`, `${x.length} filas iguales`); } };
  await igual(); assert.equal(ruido(), 0); const avisadas = sql("select string_agg(distinct tbl,',' order by tbl) from area_sync_log"); assert.equal(avisadas, "dir_answers,dir_places,dir_questions,dir_review_flags,dir_review_helpful_votes,dir_review_reply_history,dir_reviews"); di("el espejo no disparó ningún trigger; solo avisa a las copias que siguen, las de preguntas y reseñas, y el promedio del negocio");
  await d1.from("zz_padre").insert({ id: uid(77), owner_id: ANA, nombre: "x" }); await d1.from("zz_padre").update({ nombre: "y" }).eq("id", uid(77)); await d1.from("zz_padre").delete().eq("id", uid(10_000)); await m.claro("minuto"); await igual(); assert.equal(ruido(), 0);
  // And with the tables closed, Supabase deletes the account by itself.
  const media = (t) => sql(`select ${t === "p" ? "rating_count,rating_avg from dir_places where id" : "count(*),round(avg(rating),2) from dir_reviews where moderation_status='published' and place_id"}='${uid(102)}'`); assert.equal(media("p"), media("r")); di("el promedio del negocio, al día en Supabase", media("p"));
  sql(`delete from auth.users where id='${uid(70_001)}'`); baja(); assert.equal(sql(`select count(*) from profiles where id='${uid(70_001)}'`), "0"); di("con las tablas cerradas, la cuenta se borra en Supabase");
  const anon = cliente(m, NADIE); assert.deepEqual((await anon.from("zz_padre").select("id")).data, []); assert.equal((await CLIENTES().ana.rpc("datos_espejo", { p_filas: [] })).error.code, "42501"); di("nadie más que el sitio puede llamar al espejo");

  // c) Cut between the encrypted base and the other one.
  const c = await cortes(m, d1); di("corte en cada operación, antes y después", JSON.stringify(c));

  // The way back and the way there, with somebody writing.
  await m.estado("prueba", "volviendo"); assert.equal((await d1.from("zz_padre").insert({ id: uid(78), owner_id: ANA })).status, 503); assert.equal((await d1.from("zz_padre").select("id").eq("id", uid(77))).data.length, 1);
  const estado = async () => (await m.filas("select estado,aviso from datos_areas where area='prueba'"))[0]; await m.claro("minuto"); await m.claro("minuto", [], { ms: 20_000 }); assert.equal((await estado()).estado, "base", JSON.stringify(await estado()));
  assert.equal((await d1.from("zz_padre").select("id")).status, 421); assert.equal((await m.filas("select count(*) n from datos_zz_padre"))[0].n, 0); const next = await pg.from("zz_hija").insert({ padre_id: uid(77), texto: "sigue" }).select("id").single(); assert.equal(next.error, null); di("regreso: Supabase abierta, con sus números al día", `siguiente ${next.data.id}`);
  assert.ok(ruido() > 0); await pg.from("zz_padre").insert(Array.from({ length: 1300 }, (_, i) => ({ id: uid(50_000 + i), owner_id: ANA, nombre: `n${i}`, correo: i % 3 ? null : `c${i}@correo.test`, codigo: i % 100 ? null : i.toString(16).padStart(32, "0") })));
  await m.estado("prueba", "yendo"); base.puerta.corta = true; await m.claro("minuto"); assert.equal((await estado()).estado, "yendo"); base.puerta.corta = false;
  let n = 0; while ((await estado()).estado === "yendo" && n++ < 20) { await m.claro("minuto", [], { ms: 20_000 * (n + 1) }); if (n === 1) { const w = await pg.from("zz_padre").insert({ id: uid(79), owner_id: ANA }); assert.deepEqual([w.status, w.error.code, w.error.hint], [503, "PT503", "datos_cerrada"]); } } assert.equal((await estado()).estado, "d1", JSON.stringify(await estado()));
  await igual(); const h = await d1.from("zz_hija").insert({ padre_id: uid(77), texto: "después" }).select("id").single(); assert.ok(h.data.id > next.data.id); di("ida con Supabase cortada a la mitad y alguien que escribía por fuera", `${n} minutos`);
  await m.claro("minuto"); for (const p_area of ["prueba", "listas", "preguntas", "resenas"]) await pg.rpc("datos_cerrar", { p_area, p_cerrada: false }); assert.equal(sql("select string_agg(tgrelid::regclass||tgname||tgenabled::text,' ' order by tgrelid::regclass::text,tgname) from pg_trigger where not tgisinternal"), suelto); di("los triggers quedaron exactamente como estaban");
  console.log("\nlas tres pasan");
} finally { await m?.stop(); base.cierra(); }
