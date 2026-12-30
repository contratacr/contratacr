import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {argumentos,columnas,type Area,type Fila,type Tabla} from '../tipos';

// The switches of the rules of the publications and what their round did (migrations 936 and 937 of Supabase). Only the site reads them.
const ahora=(x:{ahora:string})=>x.ahora,largo=(s:unknown)=>[...String(s)].length;
const REGLAS=['channel','proposals','jobs','expired','messages','stale','closing_email','whatsapp_backup'];
/** The step of publication_rule_set: nobody else has the permission to write a rule, not even the site. */
const cambia=new WeakSet<Cambio>();
export const reglas:Tabla={
 nombre:'publication_rules',en:'datos_publication_rules',clave:['rule'],columnas:columnas('rule:texto state:texto since:hora? updated_at:hora'),pone:{state:()=>'off',updated_at:ahora},negado:true,
 antes:(v,n,c)=>{if(!cambia.has(c))throw new Falla('42501','permission denied for table publication_rules');return n??v;},
 revisa:f=>f.state!=='off'&&f.since===null?'publication_rules_check':!REGLAS.includes(String(f.rule))?'publication_rules_rule_check':f.state!=='off'&&f.state!=='on'?'publication_rules_state_check':null,
};
export const hechos:Tabla={
 nombre:'publication_round_log',en:'datos_publication_round_log',clave:['id'],columnas:columnas('id:uuid rule:texto action:texto ref_id:uuid episode:texto person_id:uuid via:texto at:hora'),
 unicas:{publication_round_log_rule_action_ref_id_episode_person_id_key:['rule','action','ref_id','episode','person_id']},pone:{id:()=>crypto.randomUUID(),episode:()=>'',via:()=>'ninguno',at:ahora},negado:true,
 relaciones:[{tabla:'profiles',aqui:'person_id',alla:'id',uno:true,llave:'publication_round_log_person_id_fkey'}],
 revisa:f=>!/^[a-z_]{2,32}$/.test(String(f.action))?'publication_round_log_action_check':largo(f.episode)>200?'publication_round_log_episode_check':!/^[a-z_]{2,32}$/.test(String(f.rule))?'publication_round_log_rule_check':!['correo','aviso','ninguno'].includes(String(f.via))?'publication_round_log_via_check':null,
};
/** publication_rule_set (936): since when it counts is the moment it went from off to on. */
async function pone(c:Cambio,{p_rule,p_state}:Fila):Promise<unknown>{
 if(p_state!=='off'&&p_state!=='on')throw new Falla('22023','Invalid state');
 const r=p_rule===null?null:await c.una(reglas,{rule:p_rule});if(!r)throw new Falla('22023','Unknown rule');
 cambia.add(c);const n=await c.cambia(reglas,r,{state:p_state,updated_at:c.ahora,...p_state==='on'&&r.state==='off'?{since:c.ahora}:{}});
 return {rule:n.rule,state:n.state,since:n.since};
}
export const rondas:Area={
 nombre:'rondas',tablas:[reglas,hechos],funciones:{publication_rule_set:{args:argumentos('p_rule:texto p_state:texto'),pueden:['service_role'],escribe:pone}},
 olvida:async(c,persona)=>{for(const f of await c.filas(hechos,{person_id:persona}))await c.borra(hechos,f);},
};
