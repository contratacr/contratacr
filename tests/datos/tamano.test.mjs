// Run: node --test tests/datos/tamano.test.mjs   With TABLA=1, it also writes what each call reads (docs/infra/puerta-de-datos.md, "Tamaño").
// Every call of the areas of the directory with 100 000 businesses, and one of them with many reviews and questions. In memory; never a hosted database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { deArea, EVA, NOMBRES_DE_AREAS } from "./_llamadas.mjs";
import { cliente, de, motor, NADIE, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";

const N = 100_000, DOS = uid(102), B = "'2026-02-01T00:00:00.000+00:00'";
/** A code of its own for each number: `k` says of what. */
const id = (k, n = "n") => `printf('${k}%07x-0000-4000-9000-%012x',${n},${n})`, dia = `strftime('%Y-%m-%dT%H:%M:%f+00:00','2024-01-01','+'||(n*7919%900000)||' minutes')`;
const serie = (n) => `with recursive s(n) as(select 1 union all select n+1 from s where n<${n})`, H = "printf('%064x',n)";
/** Less than the smallest of those tables: one that is walked whole goes over it. "The most useful" counts the votes of every review of that business. */
const TOPE = 7_000, UTILES = 19_000;
const LLENA = [
  `insert into dir_places(_k,_h,_at,_seen,id,slug,name,vertical_id,status,rating_count) ${serie(N)} select 'g'||n,'x',1,1,${id(1)},'negocio-'||n,'Negocio '||n,'restaurant','published',3 from s`,
  `insert into dir_place_details(_k,_h,_at,_seen,id,attributes) select _k,_h,_at,_seen,id,'{}' from dir_places`,
  `insert into datos_dir_place_attribute_answers(place_id,key,user_id,answer,created_at,updated_at) ${serie(N)} select iif(n<=1000,'${DOS}',${id(1)}),'parking',${id(9)},'yes',${dia},${dia} from s`,
  `insert into dir_place_managers(_k,_h,_at,_seen,id,place_id,user_id,status) ${serie(20_000)} select 'g'||n,'x',1,1,${id(2)},${id(1)},${id(9)},'active' from s`,
  `insert into datos_dir_questions(id,place_id,author_id,author_name_snapshot,body,status,created_at) ${serie(N)} select ${id(3)},iif(n<=800,'${DOS}',${id(1)}),${id(9)},'Persona','¿Abren hoy?',iif(n%50,'published','hidden'),${dia} from s`,
  `insert into datos_dir_answers(id,question_id,author_id,author_name_snapshot,is_owner,body,status,created_at) ${serie(N)} select ${id(4)},${id(3)},${id(9, "n+1")},'Persona',0,'Sí','published',${dia} from s`,
  `insert into datos_dir_qa_flags(id,target_kind,target_id,reporter_id,reason,status,resolved_by,resolved_at,created_at) ${serie(20_000)} select ${id(5)},'question',${id(3)},${id(9)},'spam',iif(n<=300,'open','dismissed'),iif(n<=300,null,'${uid(4)}'),iif(n<=300,null,${B}),${dia} from s`,
  `insert into datos_dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,moderation_reason,revision,created_at,updated_at) ${serie(3 * N)} select ${id(6)},iif(n<=3000,'${DOS}',${id(1, "(n%100000+1)")}),${id(9)},'Persona',1+(n%9)*0.5,'Buena',iif(n%50,'published','hidden'),iif(n%50,null,'Publicidad'),1,${dia},${dia} from s`,
  `insert into datos_dir_review_helpful_votes(review_id,voter_id,active,created_at,updated_at) ${serie(N)} select ${id(6, "iif(n<=6000,n%3000+1,n)")},${id(9)},1,${dia},${dia} from s`,
  `insert into datos_dir_review_flags(id,review_id,reporter_id,reason,input_hash,status,resolved_by,resolved_at,created_at) ${serie(20_000)} select ${id(7)},${id(6)},${id(9)},'spam',${H},iif(n<=300,'open','dismissed'),iif(n<=300,null,'${uid(4)}'),iif(n<=300,null,${B}),${dia} from s`,
  `insert into datos_dir_review_reply_history(id,review_id,revision,reply,edited_by,action_id,at) ${serie(20_000)} select n+1000,${id(6)},1,'Gracias',${id(9)},${id(8)},${dia} from s`,
  `insert into datos_dir_saved_lists(id,owner_id,name,status,revision,created_at,updated_at,shared) ${serie(N)} select ${id(10)},${id(9)},'Lista','active',1,${dia},${dia},0 from s`,
  `insert into datos_dir_saved_list_items(list_id,place_id,added_at) ${serie(N)} select ${id(10)},${id(1)},${dia} from s`,
  ...["", "_preguntas", "_resenas"].map((t) => `insert into datos_dir_place_actions${t}(actor_id,action_id,input,result,created_at) ${serie(20_000)} select ${id(9)},${id(8)},'{}','{}',${dia} from s`),
];

test("100 000 businesses: no call walks a whole table", { timeout: 900_000 }, async () => {
  const m = await motor(); try {
    for (const q of LLENA) await m.datos.prepare(q).run(); await siembra(m); await m.datos.prepare("analyze").run().catch(() => {});
    const llama = m.llama; let read = []; m.llama = async (...a) => { const r = await llama(...a); read.push(...r.leido ?? []); return r; };
    const who = { sitio: cliente(m, SITIO), anon: cliente(m, NADIE), ana: cliente(m, de(uid(1))), luis: cliente(m, de(uid(2))), eva: cliente(m, de(EVA, { sinFactor: true })) }, all = [];
    for (const area of NOMBRES_DE_AREAS.filter((a) => a !== "motor")) for (const [name, w, f] of (await deArea(area)).LLAMADAS) { read = []; try { await f(who[w]); } catch { /* some of them have to fail */ } all.push({ area, name, preguntas: read.length, filas: read.reduce((n, r) => n + r[2], 0), peor: read.toSorted((a, b) => b[2] - a[2])[0] }); }
    all.sort((a, b) => b.filas - a.filas); if (process.env.TABLA) for (const x of all.slice(0, +process.env.TABLA > 1 ? +process.env.TABLA : 40)) console.log(`${x.filas}\t${x.preguntas}\t${x.area}\t${x.name}\t${x.peor?.[2]}\t${x.peor?.[1].slice(0, 160)}`);
    assert.ok(all.length > 300); assert.deepEqual(all.filter((x) => x.filas > (/orden utiles/.test(x.name) ? UTILES : TOPE)).map((x) => `${x.name}: ${x.filas}`), []);
  } finally { await m.stop(); }
});
