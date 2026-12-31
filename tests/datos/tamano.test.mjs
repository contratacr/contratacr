// Run: node --test tests/datos/tamano.test.mjs   With TABLA=1, it also writes what each call reads (docs/infra/puerta-de-datos.md, "Tamaño").
// Every call of the areas with 100 000 businesses, one of them with many reviews and questions, and 20 000 rows in each table of the publications. In memory; never a hosted database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { deArea, EVA, NOMBRES_DE_AREAS } from "./_llamadas.mjs";
import { cliente, de, motor, NADIE, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";
import { REALES } from "./_reales.mjs";

const N = 100_000, DOS = uid(102), B = "'2026-02-01T00:00:00.000+00:00'";
/** A code of its own for each number: `k` says of what. */
const id = (k, n = "n") => `printf('${k}%07x-0000-4000-9000-%012x',${n},${n})`, dia = `strftime('%Y-%m-%dT%H:%M:%f+00:00','2024-01-01','+'||(n*7919%900000)||' minutes')`;
const serie = (n) => `with recursive s(n) as(select 1 union all select n+1 from s where n<${n})`, H = "printf('%064x',n)";
/** Less than the smallest of those tables: one that is walked whole goes over it. "The most useful" counts the votes of every review of that business. */
const TOPE = 7_000, UTILES = 19_000;
/** Calls of the comparator that ask without saying of whom or of which one, to see what each person sees: they walk the table. What the site reads of a whole table is in _reales.mjs. */
const SIN_FILTRO = /^(?:(?:postulación|solicitud|propuesta): cuáles ve|propuesta: (?:con su solicitud|solo de las abiertas)|solicitud: sin categoría|empleo: ese se quita|promoción: esa se quita|contacto: los de prueba se quitan)$/;
/** Reads of the whole directory that the site makes: the door sends them to the mirror in Supabase (delEspejo, areas.ts; puerta.test.mjs checks it), so the engine never walks the table for them. */
const AL_ESPEJO = /^negocios: consulta (?:mapa del sitio|mapa con horario|bloque de búsqueda|guiones: (?:publicados|con ubicación)|teléfonos por comprobar|equipo: buscar|buscar negocio|crear: (?:del cantón|por nombre)|cifras: negocios|cerca: (?:con foto|caja)|preguntar: (?:reclamados|del cantón))/;
/** Run by hand by the loading scripts and by nothing of the site: they go to the engine although they walk, so that a file just put to use is not deleted. */
const DE_GUION = /^negocios: consulta guiones: (?:por atribución|un logo por huella)/;
const LLENA = [
  // The publications of the people: few of them open, as they are. What is encrypted stays empty, or is a reference to nothing.
  ...[["datos_job_posts", "employer_id"], ["datos_professional_offers", "professional_id"]].map(([t, own]) => `insert into ${t}(id,${own},title,description,status,created_at,updated_at,currency,service_category_id,${own === "employer_id" ? "responsibilities,requirements,benefits,employment_type,workplace_type,salary_period,show_salary,openings,experience_level,screening_questions" : "offer_type,image_urls,price_unit"}) ${serie(20_000)} select ${id(1)},${id(2)},'Uno','Otro',iif(n<=300,'published','closed'),${dia},${dia},'CRC','pintura',${own === "employer_id" ? "'[]','[]','[]','contract','remote','monthly',1,1,'any','[]'" : "'product','[]','total'"} from s`),
  `insert into datos_job_applications(id,job_id,applicant_id,status,created_at,updated_at,answers,letter_source) ${serie(20_000)} select ${id(3)},${id(1)},${id(9)},iif(n<=300,'submitted','rejected'),${dia},${dia},'nada','none' from s`,
  `insert into datos_projects(id,client_id,category_id,title,description,status,created_at,updated_at,client_identity_status,archived_by_client,for_someone_else,beneficiary_is_minor,allow_direct_contact,allow_phone_contact,guided_answers,contact_mode,accepted_professional_id) ${serie(20_000)} select ${id(4)},${id(9)},'pintura','Una','Otra',iif(n<=300,'open','cancelled'),${dia},${dia},'unverified',0,0,0,1,0,'{}','proposals',iif(n%5,null,${id(2)}) from s`,
  `insert into datos_proposals(id,project_id,professional_id,message,status,created_at,updated_at,archived_by_professional,needs_visit) ${serie(20_000)} select ${id(5)},${id(4)},${id(2)},'Yo',iif(n<=300,'pending','declined'),${dia},${dia},0,0 from s`,
  `insert into datos_request_whatsapp_backup(project_id,accepted_at) ${serie(20_000)} select ${id(4)},${dia} from s`,
  `insert into datos_cv_documents(id,user_id,tipo,titulo,datos,created_at,updated_at,publico) ${serie(20_000)} select ${id(6)},${id(9)},'cv','nada','nada',${dia},${dia},0 from s`,
  `insert into datos_professional_cv_files(professional_id,path,mime,size,visible,version) ${serie(20_000)} select ${id(2)},'a/'||n,'application/pdf',1,1,${id(7)} from s`,
  `insert into datos_job_application_drafts(user_id,job_id,datos,updated_at) ${serie(20_000)} select ${id(9)},${id(1)},'nada',${dia} from s`,
  `insert into datos_whatsapp_contact_followups(id,professional_id,client_id,professional_name,status,contacted_at,follow_up_at,responded_at,created_at,updated_at,contact_method) ${serie(20_000)} select ${id(7)},${id(2)},${id(9)},'Uno',iif(n<=300,'pending','no_response'),${dia},${dia},iif(n<=300,null,${dia}),${dia},${dia},'whatsapp' from s`,
  `insert into datos_trabajos_reportados(id,professional_id,semana,contactos,enviado_en) ${serie(20_000)} select ${id(8)},${id(2)},'2025-01-06',1,${dia} from s`,
  `insert into datos_publication_round_log(id,rule,action,ref_id,episode,person_id,via,at) ${serie(20_000)} select ${id(8)},'jobs','aviso',${id(1)},'',${id(9)},'aviso',${dia} from s`,
  `insert into datos_moderation_marks(kind,id,retenida,at) ${serie(1_000)} select 'offer',${id(8)},1,${dia} from s`,
  `insert into dir_places(_k,_h,_at,_seen,id,slug,name,vertical_id,status,rating_count) ${serie(N)} select 'g'||n,'x',1,1,${id(1)},'negocio-'||n,'Negocio '||n,'restaurant','published',3 from s`,
  `insert into dir_place_details(_k,_h,_at,_seen,id,attributes) select _k,_h,_at,_seen,id,'{}' from dir_places`,
  // With `negocios` here they are read from its tables: as many as in the copy.
  `insert into datos_dir_places(id,slug,vertical_id,name,status,rating_count) ${serie(N)} select ${id(1)},'negocio-'||n,'restaurant','Negocio '||n,'published',3 from s`,
  `insert into datos_dir_place_attribute_answers(place_id,key,user_id,answer,created_at,updated_at) ${serie(N)} select iif(n<=1000,'${DOS}',${id(1)}),'parking',${id(9)},'yes',${dia},${dia} from s`,
  `insert into dir_place_managers(_k,_h,_at,_seen,id,place_id,user_id,status) ${serie(20_000)} select 'g'||n,'x',1,1,${id(2)},${id(1)},${id(9)},'active' from s`,
  `insert into datos_dir_place_managers(id,place_id,user_id,role,granted_by) ${serie(20_000)} select ${id(2)},${id(1)},${id(9)},'manager',${id(9)} from s`,
  `insert into datos_dir_questions(id,place_id,author_id,author_name_snapshot,body,status,created_at) ${serie(N)} select ${id(3)},iif(n<=800,'${DOS}',${id(1)}),${id(9)},'Persona','¿Abren hoy?',iif(n%50,'published','hidden'),${dia} from s`,
  `insert into datos_dir_answers(id,question_id,author_id,author_name_snapshot,is_owner,body,status,created_at) ${serie(N)} select ${id(4)},${id(3)},${id(9, "n+1")},'Persona',0,'Sí','published',${dia} from s`,
  `insert into datos_dir_qa_flags(id,target_kind,target_id,reporter_id,reason,status,resolved_by,resolved_at,created_at) ${serie(20_000)} select ${id(5)},'question',${id(3)},${id(9)},'spam',iif(n<=300,'open','dismissed'),iif(n<=300,null,'${uid(4)}'),iif(n<=300,null,${B}),${dia} from s`,
  `insert into datos_dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,moderation_reason,revision,created_at,updated_at) ${serie(3 * N)} select ${id(6)},iif(n<=3000,'${DOS}',${id(1, "(n%100000+1)")}),${id(9)},'Persona',1+(n%9)*0.5,'Buena',iif(n%50,'published','hidden'),iif(n%50,null,'Publicidad'),1,${dia},${dia} from s`,
  `insert into datos_dir_review_helpful_votes(review_id,voter_id,active,created_at,updated_at) ${serie(N)} select ${id(6, "iif(n<=6000,n%3000+1,n)")},${id(9)},1,${dia},${dia} from s`,
  `insert into datos_dir_review_flags(id,review_id,reporter_id,reason,input_hash,status,resolved_by,resolved_at,created_at) ${serie(20_000)} select ${id(7)},${id(6)},${id(9)},'spam',${H},iif(n<=300,'open','dismissed'),iif(n<=300,null,'${uid(4)}'),iif(n<=300,null,${B}),${dia} from s`,
  `insert into datos_dir_review_reply_history(id,review_id,revision,reply,edited_by,action_id,at) ${serie(20_000)} select n+1000,${id(6)},1,'Gracias',${id(9)},${id(8)},${dia} from s`,
  `insert into datos_dir_saved_lists(id,owner_id,name,status,revision,created_at,updated_at,shared) ${serie(N)} select ${id(10)},${id(9)},'Lista','active',1,${dia},${dia},0 from s`,
  `insert into datos_dir_saved_list_items(list_id,place_id,added_at) ${serie(N)} select ${id(10)},${id(1)},${dia} from s`,
  `insert into datos_dir_claim_uploads(path,claim_id,uploader_id,kind,mime,size,sha256,created_at) ${serie(20_000)} select 'dir-claims/'||${id(8)}||'/utility_bill-'||n||'.pdf',${id(8)},${id(9)},'utility_bill','application/pdf',100,${H},${dia} from s`,
  `insert into datos_dir_place_offers(id,place_id,title,terms,starts_on,ends_on,on_checkin,status,created_by,created_at) ${serie(N)} select ${id(11)},iif(n<=800,'${uid(7001)}',${id(1)}),'Oferta','x','2024-01-01','2024-02-01',0,'ended',${id(9)},${dia} from s`,
  `insert into datos_dir_place_about(place_id,about,revision,updated_by,updated_at) ${serie(N)} select ${id(1)},'Texto',1,${id(9)},${dia} from s`,
  `insert into datos_dir_events(id,place_id,title,starts_at,status,moderation_status,reviewed,revision,created_by,created_at,updated_at) ${serie(N)} select ${id(12)},iif(n<=800,'${uid(7001)}',${id(1)}),'Feria',${dia},'published','published',1,1,${id(9)},${dia},${dia} from s`,
  `insert into datos_dir_event_history(id,event_id,revision,action,actor_id,action_id,snapshot,at) ${serie(20_000)} select n+1000,${id(12)},1,'create',${id(9)},${id(8)},'{}',${dia} from s`,
  `insert into datos_dir_place_media(id,place_id,kind,url,source_id,sort,status,created_at,origin,uploader_id,sha256,revision,updated_at,photo_store) ${serie(N)} select ${id(13)},iif(n<=800,'${uid(8001)}',${id(1)}),'photo','https://x.test/aaaaaaaa','community',0,iif(n<=300,'pending',iif(n<=800,'removed','active')),${dia},'user',${id(9)},${H},1,${dia},'r2' from s`,
  `insert into datos_dir_place_media_flags(id,media_id,reporter_id,reason,input_hash,status,resolved_by,resolved_at,created_at) ${serie(20_000)} select ${id(14)},${id(13)},${id(9)},'spam',${H},iif(n<=300,'open','dismissed'),iif(n<=300,null,'${uid(4)}'),iif(n<=300,null,${B}),${dia} from s`,
  ...["", "_preguntas", "_resenas", "_vitrina", "_negocios"].map((t) => `insert into datos_dir_place_actions${t}(actor_id,action_id,input,result,created_at) ${serie(20_000)} select ${id(9)},${id(8)},'{}','{}',${dia} from s`),
];

test("100 000 businesses: no call walks a whole table", { timeout: 900_000 }, async () => {
  const m = await motor(); try {
    for (const q of LLENA) await m.datos.prepare(q).run(); await siembra(m); await m.datos.prepare("analyze").run().catch(() => {});
    const llama = m.llama; let read = []; m.llama = async (...a) => { const r = await llama(...a); read.push(...r.leido ?? []); return r; };
    const who = { sitio: cliente(m, SITIO), anon: cliente(m, NADIE), ana: cliente(m, de(uid(1))), luis: cliente(m, de(uid(2))), eva: cliente(m, de(EVA, { sinFactor: true })) }, all = [];
    for (const area of NOMBRES_DE_AREAS.filter((a) => a !== "motor")) for (const [name, w, f] of (await deArea(area)).LLAMADAS) { read = []; try { await f(who[w]); } catch { /* some of them have to fail */ } all.push({ area, name, preguntas: read.length, filas: read.reduce((n, r) => n + r[2], 0), peor: read.toSorted((a, b) => b[2] - a[2])[0] }); }
    for (const [name, f] of REALES) { read = []; const r = await f(who.sitio); assert.equal(r.error, null, `${name}: ${r.error?.message}`); all.push({ area: "real", name, preguntas: read.length, filas: read.reduce((n, x) => n + x[2], 0), peor: read.toSorted((a, b) => b[2] - a[2])[0] }); }
    all.sort((a, b) => b.filas - a.filas); if (process.env.TABLA) for (const x of all.slice(0, +process.env.TABLA > 1 ? +process.env.TABLA : 40)) console.log(`${x.filas}\t${x.preguntas}\t${x.area}\t${x.name}\t${x.peor?.[2]}\t${x.peor?.[1].slice(0, 160)}`);
    assert.ok(all.length > 300); assert.deepEqual(all.filter((x) => !SIN_FILTRO.test(x.name) && !AL_ESPEJO.test(x.name) && !DE_GUION.test(x.name) && x.filas > (/orden utiles/.test(x.name) ? UTILES : TOPE)).map((x) => `${x.name}: ${x.filas}`), []);
  } finally { await m.stop(); }
});
