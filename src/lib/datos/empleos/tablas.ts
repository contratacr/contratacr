import type {Cambio} from '../decidir';
import {esObjeto,igual,largoJsonb,letras} from '../curriculum/jsonb';
import {misFichas,retirados} from '../fuera';
import {donde,sinSancion} from '../moderacion';
import {cuentaDe} from '../promociones';
import {Detenida,Falla} from '../errores';
import {columnas,type Fila,type Fuera,type Permisos,type Quien,type Tabla} from '../tipos';
import {avisaCambio,avisaNueva} from './avisos';

// The jobs and who applies for them (migrations 149, 155, 209, 275, 660, 775 and 941 of Supabase). Who publishes is a professional profile or, since 775, the employer profile of a client; both are still in Supabase.
// Encrypted: the number of each job, and of each application everything that it says of a person.
const sinEspacios=(s:unknown)=>String(s).replace(/^ +| +$/g,''),entre=(s:unknown,a:number,b:number)=>{const n=letras(sinEspacios(s));return n>=a&&n<=b;},menos=(n:unknown)=>n!==null&&Number(n)<0,uno=(v:unknown,...all:string[])=>all.includes(String(v));
const ahora=(x:{ahora:string})=>x.ahora,azar=()=>crypto.randomUUID(),nada=()=>[],todo={insert:true,update:true,delete:true} as const,todas:Permisos={select:true,...todo};

/** The account behind an employer profile. */
const cuentaDeEmpleador=async(c:Cambio,id:unknown):Promise<string|null>=>String((await c.fuera.lee(`employer_profiles?select=profile_id&id=eq.${id}`))[0]?.profile_id??'')||null;
/** Who published it. */
export const quienPublica=(c:Cambio,f:Fila)=>f.employer_profile_id!==null?cuentaDeEmpleador(c,f.employer_profile_id):cuentaDe(c,f.employer_id);
/** The employer profile of who asks: is_my_employer_profile (775), which moderation does not hide. */
export const misEmpleadores=async(x:Fuera,q:Quien):Promise<string[]>=>q.persona?(await x.lee(`employer_profiles?select=id&profile_id=eq.${q.persona}`)).map(r=>String(r.id)):[];

/** valid_job_screening_questions (775). As there, a part that is missing is not looked at: `null<>'string'` is nothing. */
export function preguntasBien(v:unknown):boolean{
 const texto=(x:unknown,a:number,b:number,limpia=true)=>x===undefined||(typeof x==='string'&&(limpia?entre(x,a,b):letras(x)>=a&&letras(x)<=b));
 if(!Array.isArray(v)||v.length>3||largoJsonb(v)>8000)return false;
 return v.every(q=>esObjeto(q)&&texto(q.id,1,40,false)&&typeof q.tipo==='string'&&uno(q.tipo,'si_no','opciones','texto')&&texto(q.texto,3,200)&&(q.obligatoria===undefined||typeof q.obligatoria==='boolean')
  &&(q.tipo!=='opciones'||q.opciones===undefined||(Array.isArray(q.opciones)&&q.opciones.length>=2&&q.opciones.length<=6&&q.opciones.every(o=>typeof o==='string'&&entre(o,1,80)))));
}
const COLUMNAS='id:uuid employer_id:uuid? title:texto description:texto responsibilities:lista requirements:lista benefits:lista employment_type:texto workplace_type:texto provincia_id:texto? canton_id:texto? location_label:texto? salary_min:entero? salary_max:entero? salary_period:texto currency:texto show_salary:si openings:corto application_deadline:dia? status:texto created_at:hora updated_at:hora service_category_id:texto? duration_label:texto? experience_level:texto screening_questions:json employer_profile_id:uuid? approved_at:hora? approved_by:uuid? review_note:texto?';
const sesion={select:COLUMNAS.split(' ').map(c=>c.split(':')[0]!),...todo} as const,APRUEBA=['status','updated_at','approved_at','approved_by','review_note'];
/** enforce_client_job_review (775): what a client publishes is approved by the team, and once it is changed, again. The site writes without a session, as the team. */
function revisado(vieja:Fila|null,nueva:Fila,q:Quien):Fila{
 if(nueva.employer_profile_id===null||q.rol!=='authenticated')return nueva;
 if(!vieja){if(!uno(nueva.status,'draft','pending_review'))throw new Falla('42501','Un empleo nuevo de un cliente debe pasar por revision.');return {...nueva,approved_at:null,approved_by:null,review_note:null};}
 const f:Fila={...nueva,approved_at:vieja.approved_at,approved_by:vieja.approved_by,review_note:vieja.review_note,employer_profile_id:vieja.employer_profile_id};
 if(Object.keys(f).some(k=>!APRUEBA.includes(k)&&!igual(f[k],vieja[k])))return {...f,approved_at:null,approved_by:null,...f.status==='published'?{status:'pending_review'}:{}};
 if(f.status==='published'&&(vieja.approved_at===null||vieja.status==='pending_review'))throw new Falla('42501','Este empleo debe ser aprobado antes de publicarse.');
 return f;
}
const falta=(c:Cambio,columna:string,valor:unknown,otra:string)=>new Falla('23503',`insert or update on table "job_posts" violates foreign key constraint "job_posts_${columna}_fkey"`,{details:c.quien.rol==='service_role'?`Key (${columna})=(${String(valor)}) is not present in table "${otra}".`:`Key is not present in table "${otra}".`});
export const empleos:Tabla={permisos:{anon:sesion,authenticated:sesion,service_role:todas},
 nombre:'job_posts',en:'datos_job_posts',clave:['id'],columnas:columnas(`${COLUMNAS} contact_whatsapp:texto?`),selladas:['contact_whatsapp'],
 pone:{id:azar,responsibilities:nada,requirements:nada,benefits:nada,salary_period:()=>'monthly',currency:()=>'CRC',show_salary:()=>true,openings:()=>1,status:()=>'published',created_at:ahora,updated_at:ahora,experience_level:()=>'any',screening_questions:nada},
 relaciones:[{tabla:'professionals',aqui:'employer_id',alla:'id',uno:true,llave:'job_posts_employer_id_fkey'},{tabla:'employer_profiles',aqui:'employer_profile_id',alla:'id',uno:true,llave:'job_posts_employer_profile_id_fkey'},{tabla:'job_applications',aqui:'id',alla:'job_id',uno:false,llave:'job_applications_job_id_fkey',alBorrar:'borra'}],
 sabe:async(x,q)=>{const [mias,contrata,fuera]=await Promise.all([misFichas(x,q),misEmpleadores(x,q),retirados(x,'job')]);return {mias,contrata,fuera};},
 // "Published jobs are public", "Employer profile owners read their jobs" and moderation_visibility.
 lee:(_,s)=>({$y:[{$o:[{status:'published'},{$es:['employer_id','en',s.mias]},{$es:['employer_profile_id','en',s.contrata]}]},{$no:{$es:['id','en',s.fuera]}}]}),
 escribe:(q,que,s)=>{
  if(!q.persona)return false;const cliente={$es:['employer_profile_id','en',s.contrata]} as {$es:[string,'en',unknown]};
  return {$o:[{$es:['employer_id','en',s.mias]},que==='insert'?{$y:[cliente,{$es:['status','en',['draft','pending_review']]}]}:que==='delete'?{$y:[cliente,{$es:['status','<>','published']}]}:cliente]};
 },
 // By the name of each one, which is the order of Postgres.
 revisa:f=>f.salary_max!==null&&f.salary_min!==null&&Number(f.salary_max)<Number(f.salary_min)?'job_posts_check':f.workplace_type!=='remote'&&(f.location_label===null||sinEspacios(f.location_label)==='')?'job_posts_check1':!uno(f.currency,'CRC','USD')?'job_posts_currency_check'
  :!entre(f.description,30,5000)?'job_posts_description_check':f.duration_label!==null&&!entre(f.duration_label,0,80)?'job_posts_duration_label_check':!uno(f.employment_type,'full_time','part_time','contract','temporary','internship')?'job_posts_employment_type_check'
  :!uno(f.experience_level,'any','one_plus','two_plus','three_plus','five_plus')?'job_posts_experience_level_check':(f.employer_id===null)===(f.employer_profile_id===null)?'job_posts_one_employer':Number(f.openings)<1||Number(f.openings)>100?'job_posts_openings_check'
  :f.review_note!==null&&letras(f.review_note)>1000?'job_posts_review_note_check':menos(f.salary_max)?'job_posts_salary_max_check':menos(f.salary_min)?'job_posts_salary_min_check':!uno(f.salary_period,'hourly','biweekly','monthly','annual','project')?'job_posts_salary_period_check'
  :!preguntasBien(f.screening_questions)?'job_posts_screening_questions_valid':!uno(f.status,'draft','published','paused','closed','pending_review')?'job_posts_status_check':!entre(f.title,3,120)?'job_posts_title_check':!uno(f.workplace_type,'onsite','hybrid','remote')?'job_posts_workplace_type_check':null,
 antes:async(vieja,nueva,c)=>{
  if(!nueva)return vieja;const f=revisado(vieja,nueva,c.quien);await sinSancion(c,{persona:await quienPublica(c,f),...vieja?{kind:'job',id:String(f.id)}:{}});
  return vieja?{...f,updated_at:c.ahora}:f;
 },
 despues:async(vieja,nueva,c)=>{
  if(!nueva){if(!c.marcas.has('olvida'))await sinBorradores(c,[vieja!]);return;}
  const cambia=(k:string)=>nueva[k]!==null&&nueva[k]!==vieja?.[k];
  if(cambia('employer_id')&&!await cuentaDe(c,nueva.employer_id))throw falta(c,'employer_id',nueva.employer_id,'professionals');
  if(cambia('approved_by')&&!(await c.fuera.lee(`profiles?select=id&id=eq.${nueva.approved_by}`)).length)throw falta(c,'approved_by',nueva.approved_by,'profiles');
  if(cambia('employer_profile_id')&&!await cuentaDeEmpleador(c,nueva.employer_profile_id))throw falta(c,'employer_profile_id',nueva.employer_profile_id,'employer_profiles');
 },
};
/** What somebody was writing for a job goes with it (781). Its area may still be in Supabase, and then the mirror takes it out there; on its way, nobody knows, and it waits. */
export async function sinBorradores(c:Cambio,jobs:readonly Fila[]):Promise<void>{
 const t=c.busca('job_application_drafts');if(!t||!jobs.length)return;const e=await donde(c,'curriculum');if(e==='base')return;if(e!=='d1')throw new Detenida();
 for(const b of await c.filas(t,{sql:'t.job_id in(select value from json_each(?1))',valores:[JSON.stringify(jobs.map(j=>j.id))]}))await c.borra(t,b);
}

const DOCUMENTO=['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
/** The checks of a résumé and of a letter (660). An `upload` without its kind of file passes in Postgres, where null is not a no. */
const papel=(f:Fila,k:'cv'|'letter')=>f[`${k}_source`]==='builder'?f[`${k}_snapshot`]!==null&&esObjeto(f[`${k}_snapshot`])&&largoJsonb(f[`${k}_snapshot`])<=300_000:f[`${k}_source`]==='upload'&&f[`${k}_file_path`]!==null&&letras(f[`${k}_file_path`])<300&&(f[`${k}_file_mime`]===null||DOCUMENTO.includes(String(f[`${k}_file_mime`])));
const largo=(v:unknown,n:number)=>v!==null&&letras(v)>n;
export const postulaciones:Tabla={permisos:{authenticated:{select:true},service_role:todas},
 nombre:'job_applications',en:'datos_job_applications',clave:['id'],
 columnas:columnas('id:uuid job_id:uuid applicant_id:uuid cover_letter:texto? phone:texto? resume_url:texto? portfolio_url:texto? status:texto created_at:hora updated_at:hora applicant_email:texto? note:texto? answers:json cv_source:texto? cv_document_id:uuid? cv_snapshot:json? cv_file_path:texto? cv_file_mime:texto? letter_source:texto letter_document_id:uuid? letter_snapshot:json? letter_file_path:texto? letter_file_mime:texto? conversation_id:uuid? withdrawn_at:hora?'),
 selladas:['cover_letter','phone','resume_url','portfolio_url','applicant_email','note','answers','cv_snapshot','cv_file_path','letter_snapshot','letter_file_path'],
 unicas:{job_applications_job_id_applicant_id_key:['job_id','applicant_id']},pone:{id:azar,status:()=>'submitted',created_at:ahora,updated_at:ahora,answers:nada,letter_source:()=>'none'},
 relaciones:[{tabla:'job_posts',aqui:'job_id',alla:'id',uno:true,llave:'job_applications_job_id_fkey'},{tabla:'profiles',aqui:'applicant_id',alla:'id',uno:true,llave:'job_applications_applicant_id_fkey'}],
 sabe:async(x,q)=>{const [mias,contrata]=await Promise.all([misFichas(x,q),misEmpleadores(x,q)]);return {mias,contrata};},
 // "Applicants view their applications": theirs, and whoever published the job, when they can see it.
 lee:(q,s)=>q.persona?{$o:[{applicant_id:q.persona},{$hay:{tabla:'job_posts',une:{id:'job_id'},y:{$o:[{$es:['employer_id','en',s.mias]},{$es:['employer_profile_id','en',s.contrata]}]}}}]}:false,
 revisa:f=>!Array.isArray(f.answers)||f.answers.length>3||largoJsonb(f.answers)>6000?'job_applications_answers_shape':largo(f.cover_letter,3000)?'job_applications_cover_letter_len':f.cv_source!==null&&!papel(f,'cv')?'job_applications_cv_source_valid'
  :f.letter_source!=='none'&&!papel(f,'letter')?'job_applications_letter_source_valid':largo(f.note,600)?'job_applications_note_len':!uno(f.status,'submitted','reviewing','shortlisted','rejected','hired','withdrawn')?'job_applications_status_check':null,
 antes:async(vieja,nueva,c)=>{if(!nueva)return vieja;if(!vieja)await sinSancion(c,{persona:nueva.applicant_id as string|null});return vieja?{...nueva,updated_at:c.ahora}:nueva;},
 // notify_job_application_received and _status (775).
 despues:async(vieja,nueva,c)=>{if(!nueva)return;if(!vieja)await avisaNueva(c,nueva,await delEmpleo(c,nueva));else if(vieja.status!==nueva.status)await avisaCambio(c,nueva,await delEmpleo(c,nueva));},
};
/** Of the job: its title, who published it, and whether it is a client. */
async function delEmpleo(c:Cambio,f:Fila){const j=await c.una(empleos,{id:f.job_id});return {titulo:j?String(j.title):null,persona:j?await quienPublica(c,j):null,cliente:!!j&&j.employer_profile_id!==null};}
