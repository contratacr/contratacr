import {columnas,type Area,type Tabla} from '../tipos';
import {deMs} from '../valores';

// Whom somebody contacted and the question that follows, and what a professional said of its week (migrations 049 to 141 and 219 of Supabase). RLS without a policy: only the site reads and writes them.
// `anonymous_token_hash` is the mark of the random cookie of a browser: with it, somebody without an account is recognised. It is kept encrypted, and looked for by its exact value.
const ahora=(x:{ahora:string})=>x.ahora,azar=()=>crypto.randomUUID(),CINCO_DIAS=5*86_400_000;
export const contactos:Tabla={
 nombre:'whatsapp_contact_followups',en:'datos_whatsapp_contact_followups',clave:['id'],
 columnas:columnas('id:uuid professional_id:uuid client_id:uuid? anonymous_token_hash:texto? professional_name:texto service_name:texto? status:texto contacted_at:hora follow_up_at:hora responded_at:hora? created_at:hora updated_at:hora contact_method:texto'),selladas:['anonymous_token_hash'],huellas:['anonymous_token_hash'],
 pone:{id:azar,status:()=>'contacted',contacted_at:ahora,follow_up_at:x=>deMs(Date.parse(x.ahora)+CINCO_DIAS),created_at:ahora,updated_at:ahora,contact_method:()=>'whatsapp'},
 relaciones:[{tabla:'professionals',aqui:'professional_id',alla:'id',uno:true,llave:'whatsapp_contact_followups_professional_id_fkey'},{tabla:'profiles',aqui:'client_id',alla:'id',uno:true,llave:'whatsapp_contact_followups_client_id_fkey'}],
 revisa:f=>f.client_id===null&&f.anonymous_token_hash===null?'whatsapp_contact_followups_check':!['whatsapp','phone','email'].includes(String(f.contact_method))?'whatsapp_contact_followups_contact_method_check'
  :!['contacted','hire_intent','hired','dismissed','reviewed','no_response'].includes(String(f.status))?'whatsapp_contact_followups_status_check':null,
};
export const semanas:Tabla={
 nombre:'trabajos_reportados',en:'datos_trabajos_reportados',clave:['id'],columnas:columnas('id:uuid professional_id:uuid semana:dia contactos:entero cerrados:entero? enviado_en:hora respondido_en:hora?'),
 unicas:{trabajos_reportados_semana_uidx:['professional_id','semana']},pone:{id:azar,contactos:()=>0,enviado_en:ahora},
 relaciones:[{tabla:'professionals',aqui:'professional_id',alla:'id',uno:true,llave:'trabajos_reportados_professional_id_fkey'}],
 revisa:f=>f.cerrados!==null&&(Number(f.cerrados)<0||Number(f.cerrados)>100)?'trabajos_reportados_cerrados_check':Number(f.contactos)<0?'trabajos_reportados_contactos_check':null,
};
export const seguimientos:Area={
 nombre:'seguimientos',tablas:[contactos,semanas],funciones:{},
 // What hangs from its professional profile is taken away before by account-deletion/ficha.ts: the profiles are not in this base.
 olvida:async(c,persona)=>{for(const f of await c.filas(contactos,{client_id:persona}))await c.borra(contactos,f);},
};
