import {NoSabe} from '../errores';
import {columnas,type Area,type Fila,type Tabla} from '../tipos';

// What fails in the browser and in the server (client_errors, 196) and what somebody did from the site (user_action_audit, 100). The site only adds rows. What a person wrote or that says who they are
// is kept encrypted. Of the second table only the part of the site is here (with `request_method`): the triggers of Postgres and the deletion of an account go on writing theirs there, so it is never
// closed and every read of it is answered by Supabase (areas.ts, SOLO_ESCRITURA).

/** Neither table takes any permission away: RLS without a policy. A session reads nothing and writes nothing. */
const TODO={select:true,insert:true,update:true,delete:true} as const,permisos={anon:TODO,authenticated:TODO,service_role:TODO};
const nuevo=()=>crypto.randomUUID(),ahora=(x:{ahora:string})=>x.ahora;
export const errores:Tabla={permisos,
 nombre:'client_errors',en:'datos_client_errors',clave:['id'],
 columnas:columnas('id:uuid user_id:uuid? pathname:texto? message:texto? stack:texto? origen:texto? user_agent:texto? native:si app_environment:texto? created_at:hora'),
 selladas:['pathname','message','stack','user_agent'],pone:{id:nuevo,native:()=>false,created_at:ahora},
};
export const acciones:Tabla={permisos,
 nombre:'user_action_audit',en:'datos_user_action_audit',clave:['id'],parte:'request_method=not.is.null',
 columnas:columnas('id:uuid created_at:hora actor_user_id:uuid? actor_role:texto? action:texto entity_table:texto entity_id:texto? entity_owner_user_id:uuid? request_method:texto? request_path:texto? request_host:texto? request_ip:texto? user_agent:texto? referer:texto? app_environment:texto supabase_project_ref:texto? source:texto before_data:json? after_data:json? metadata:json'),
 selladas:['request_path','request_ip','user_agent','referer','before_data','after_data','metadata'],
 pone:{id:nuevo,created_at:ahora,app_environment:()=>'unknown',source:()=>'api',metadata:()=>({})},
 // One without its request would not be of the part of the site, and the mirror could not take it.
 antes:(_,n)=>{if(n&&n.request_method===null)throw new NoSabe('a line of the record without its request');return n;},
};
export const registros:Area={
 nombre:'registros',tablas:[errores,acciones],funciones:{},
 // Which of theirs Supabase has already left without the number of what it was about (account_deletion_refs, 993, runs before): it stays that way when the row is sent again.
 antesDeOlvidar:async(x,persona)=>(await x.lee(`user_action_audit?select=id&entity_id=is.null&request_method=not.is.null&or=(actor_user_id.eq.${persona},entity_owner_user_id.eq.${persona})&limit=1000`)).map(f=>String(f.id)),
 // As finalize_account_deletion with what it keeps, and as the foreign key of the errors: before the account goes, so that nothing sent later names it.
 olvida:async(c,persona,antes)=>{
  for(const f of await c.filas(errores,{user_id:persona}))await c.cambia(errores,f,{user_id:null});
  const sinNumero=new Set(antes as string[]);
  for(const f of await c.filas(acciones,{sql:'t.actor_user_id=?1 or t.entity_owner_user_id=?1',valores:[persona]}))
   await c.cambia(acciones,f,{actor_user_id:null,entity_owner_user_id:null,before_data:null,after_data:null,metadata:{...f.metadata as Fila,account_deleted:true},...sinNumero.has(String(f.id))?{entity_id:null}:{}});
 },
};
