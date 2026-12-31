import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila} from '../tipos';
import {archivos,borradores,documentos,ELIGE} from './tablas';

/** set_public_cv_document (291): the one that is opened in the public address, or none. False: it is not a résumé of this person. */
async function elegirPublico(c:Cambio,{p_id}:Fila):Promise<boolean>{
 const persona=c.quien.rol==='authenticated'?c.quien.persona:null;if(!persona)throw new Falla('42501','not_authenticated');
 const este=p_id===null?null:await c.una(documentos,{id:p_id,user_id:persona,tipo:'cv'});if(p_id!==null&&!este)return false;
 const antes=await c.filas(documentos,{user_id:persona,publico:true});c.marcas.add(ELIGE);
 for(const d of antes)if(d.id!==p_id)await c.cambia(documentos,d,{publico:false});
 if(este)await c.cambia(documentos,este,{publico:true});
 return true;
}

export const curriculum:Area={
 nombre:'curriculum',tablas:[documentos,archivos,borradores],
 // has_public_cv_document stays in Supabase, for the copy of the profiles; the site asks for the document itself (queries/professionals.ts).
 funciones:{set_public_cv_document:{args:argumentos('p_id:uuid'),pueden:['authenticated','service_role'],escribe:elegirPublico}},
 // Which profiles are of the account is still in Supabase, and all of them count, also one that moderation took down.
 antesDeOlvidar:async(x,persona)=>(await x.lee(`professionals?select=id&profile_id=eq.${persona}`)).map(r=>r.id),
 olvida:async(c,persona,fichas)=>{
  const mios=await c.filas(documentos,{user_id:persona}),escritos=await c.filas(borradores,{user_id:persona}),subidos=await c.filas(archivos,{sql:'t.professional_id in(select value from json_each(?1))',valores:[JSON.stringify(fichas)]});
  for(const [t,filas] of [[documentos,mios],[borradores,escritos],[archivos,subidos]] as const)for(const f of filas)await c.borra(t,f);
 },
};
