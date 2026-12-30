import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {donde} from '../moderacion';
import {columnas,type Permisos,type Quien,type Tabla} from '../tipos';
import {esObjeto,largoJsonb,letras} from './jsonb';

// The résumés and letters of a person, the file that a professional shows, and what somebody was writing to apply for a job (migrations 268, 291, 235 and 781 of Supabase).
// What they say is a document of a person: always in the encrypted base.
const suyo=(q:Quien)=>q.rol==='authenticated'&&{user_id:q.persona};
const ahora=(x:{ahora:string})=>x.ahora,azar=()=>crypto.randomUUID();
/** Migrations 268 and 660. */
const todo:Permisos={select:true,insert:true,update:true,delete:true},propias={authenticated:todo,service_role:todo};
/** `default auth.uid()`: nobody for the site. */
const deQuien=(c:Cambio)=>c.quien.rol==='authenticated'?c.quien.persona:null;

export const DOCUMENTOS=20;
/** The mark of set_public_cv_document, which has already read which one was public. */
export const ELIGE='cv_publico';
type Suyos={ids:Set<unknown>;publico:unknown};
/** What each person had before this step, read once, and what the step has done to it since: several documents may come in one call. */
const leidos=new WeakMap<Cambio,Map<unknown,Suyos>>();
async function suyos(c:Cambio,persona:unknown):Promise<Suyos>{
 let all=leidos.get(c);if(!all)leidos.set(c,all=new Map());let s=all.get(persona);
 if(!s){const rows=await c.lee([documentos.en],['id','publico'],`select t.id c0,t.publico c1 from ${documentos.en} t where t.user_id=?1`,persona);all.set(persona,s={ids:new Set(rows.map(r=>r.id)),publico:rows.find(r=>r.publico)?.id??null});}
 return s;
}
export const documentos:Tabla={permisos:propias,
 nombre:'cv_documents',en:'datos_cv_documents',clave:['id'],
 columnas:columnas('id:uuid user_id:uuid tipo:texto titulo:texto datos:json created_at:hora updated_at:hora publico:si'),selladas:['titulo','datos'],
 pone:{id:azar,titulo:()=>'',created_at:ahora,updated_at:ahora,publico:()=>false},
 lee:suyo,escribe:suyo,
 revisa:f=>!esObjeto(f.datos)||largoJsonb(f.datos)>300_000?'cv_documents_datos_check':f.publico&&f.tipo!=='cv'?'cv_documents_publico_solo_cv':f.tipo!=='cv'&&f.tipo!=='carta'?'cv_documents_tipo_check':letras(f.titulo)>120?'cv_documents_titulo_check':null,
 antes:async(v,n,c)=>{
  if(!n)return v;
  // cv_documents_touch
  if(v)n={...n,updated_at:c.ahora,user_id:v.user_id,created_at:v.created_at};else n.user_id??=deQuien(c);
  if(n.user_id==null||c.marcas.has(ELIGE)||(v&&v.publico===n.publico))return n;
  const s=await suyos(c,n.user_id),libre=async()=>{if(!v&&c.vacio)await c.llaveLibre(documentos,n!);};
  if(!v&&s.ids.has(n.id))return n;// its key is taken: the engine says so
  // cv_documents_limit: the advisory lock is the step, which looks again at what it read.
  if(!v){if(s.ids.size>=DOCUMENTOS){await libre();throw new Falla('23514','cv_documents_limit');}s.ids.add(n.id);}
  // cv_documents_un_publico: a unique index would compare in the middle of the step.
  if(n.publico){if(s.publico!==null&&s.publico!==n.id){await libre();throw new Falla('23505','duplicate key value violates unique constraint "cv_documents_un_publico"',c.quien.rol==='service_role'?{details:`Key (user_id)=(${String(n.user_id)}) already exists.`}:{});}s.publico=n.id;}
  else if(s.publico===n.id)s.publico=null;
  return n;
 },
};
const TIPOS=['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
/** Migration 263: a session only sees whether there is one. */
const seVe:Permisos={select:['professional_id','visible']};
export const archivos:Tabla={permisos:{anon:seVe,authenticated:seVe,service_role:todo},
 nombre:'professional_cv_files',en:'datos_professional_cv_files',clave:['professional_id'],columnas:columnas('professional_id:uuid path:texto mime:texto size:entero visible:si version:uuid'),
 unicas:{professional_cv_files_path_key:['path']},pone:{visible:()=>false,version:azar},
 lee:()=>({visible:true}),
 revisa:f=>!TIPOS.includes(String(f.mime))?'professional_cv_files_mime_check':letras(f.path)>=300?'professional_cv_files_path_check':!(Number(f.size)>0&&Number(f.size)<=5_242_880)?'professional_cv_files_size_check':null,
};
export const borradores:Tabla={permisos:propias,
 nombre:'job_application_drafts',en:'datos_job_application_drafts',clave:['user_id','job_id'],columnas:columnas('user_id:uuid job_id:uuid datos:json updated_at:hora'),selladas:['datos'],
 pone:{datos:()=>({}),updated_at:ahora},lee:suyo,escribe:suyo,
 antes:(v,n,c)=>{if(n)n.user_id??=deQuien(c);return n??v;},
 // Its job is there, here or in Supabase: the mirror could not take it otherwise.
 despues:async(v,n,c)=>{
  if(!n||v)return;const t=c.busca('job_posts'),e=t?await donde(c,'empleos'):'base';
  if(!(e!=='base'&&t?await c.una(t,{id:n.job_id}):(await c.fuera.lee(`job_posts?select=id&id=eq.${n.job_id}`))[0]))throw new Falla('23503','insert or update on table "job_application_drafts" violates foreign key constraint "job_application_drafts_job_id_fkey"',{details:c.quien.rol==='service_role'?`Key (job_id)=(${String(n.job_id)}) is not present in table "job_posts".`:'Key is not present in table "job_posts".'});
 },
 revisa:f=>!esObjeto(f.datos)||largoJsonb(f.datos)>8000?'job_application_drafts_datos_check':null,
};
