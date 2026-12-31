import {Falla} from '../errores';
import {columnas,type Permisos,type Quien,type Tabla} from '../tipos';

// What each person saves: promotions, jobs and requests (`saved_items`, migration 158) and professionals (`saved_professionals`, 002 and 127). Each one sees and changes only theirs.
// The card is what the browser of its owner wrote: nothing is promised about what it holds, so it is always in the encrypted base.
const todo:Permisos={select:true,insert:true,update:true,delete:true},permisos={anon:todo,authenticated:todo,service_role:todo};
const ahora=(x:{ahora:string})=>x.ahora,azar=()=>crypto.randomUUID();
const deUsuario=(q:Quien)=>q.rol==='authenticated'&&{user_id:q.persona};
const deCliente=(q:Quien)=>q.rol==='authenticated'&&{client_id:q.persona};

export const items:Tabla={permisos,
 nombre:'saved_items',en:'datos_saved_items',clave:['id'],
 columnas:columnas('id:uuid user_id:uuid item_type:texto item_id:uuid snapshot:json created_at:hora'),selladas:['snapshot'],
 unicas:{saved_items_user_id_item_type_item_id_key:['user_id','item_type','item_id']},
 pone:{id:azar,snapshot:()=>({}),created_at:ahora},
 lee:deUsuario,escribe:deUsuario,
 relaciones:[{tabla:'profiles',aqui:'user_id',alla:'id',uno:true,llave:'saved_items_user_id_fkey'}],
 revisa:f=>['offer','job','project'].includes(String(f.item_type))?null:'saved_items_item_type_check',
};
export const profesionales:Tabla={permisos,
 nombre:'saved_professionals',en:'datos_saved_professionals',clave:['id'],
 columnas:columnas('id:uuid client_id:uuid professional_id:uuid created_at:hora snapshot:json?'),selladas:['snapshot'],
 unicas:{saved_professionals_client_id_professional_id_key:['client_id','professional_id']},
 pone:{id:azar,created_at:ahora},
 // There is no policy to change one: nobody but the site does.
 lee:deCliente,escribe:(q,que)=>que!=='update'&&deCliente(q),
 // The engine does not look at a key to what is still in Supabase, and anybody with a session writes here: a card of a profile that is not there would wait in the mirror for ever.
 antes:async(v,n,c)=>{
  if(n&&v?.professional_id!==n.professional_id&&!(await c.fuera.lee(`professionals?select=id&id=eq.${n.professional_id}`)).length)throw new Falla('23503','insert or update on table "saved_professionals" violates foreign key constraint "saved_professionals_professional_id_fkey"',
   {details:c.quien.rol==='service_role'?`Key (professional_id)=(${n.professional_id}) is not present in table "professionals".`:'Key is not present in table "professionals".'});
  // A delete is given its row back: nothing would be deleted otherwise, as with a trigger of Postgres that returns null.
  return n??v;
 },
 relaciones:[{tabla:'profiles',aqui:'client_id',alla:'id',uno:true,llave:'saved_professionals_client_id_fkey'},{tabla:'professionals',aqui:'professional_id',alla:'id',uno:true,llave:'saved_professionals_professional_id_fkey'}],
};
