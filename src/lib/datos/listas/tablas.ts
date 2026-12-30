import {Falla} from '../errores';
import {columnas,type Fila,type Tabla} from '../tipos';

// The saved lists of businesses (migrations 286 and 270 of Supabase). RLS without a policy: only the site reads and writes them.
const pone=(...cols:string[])=>Object.fromEntries(cols.map(c=>[c,(x:{ahora:string})=>x.ahora]));
/** btrim() of Postgres: only spaces. */
const largo=(s:unknown)=>[...String(s).replace(/^ +| +$/g,'')].length;
const nunca=()=>{throw new Falla('23514','Directory history, receipts and provenance are immutable');};

/** Migration 286: nobody but the site, that never deletes. */
const permisos={service_role:{select:true,insert:true,update:true}} as const;
export const listas:Tabla={permisos,
 nombre:'dir_saved_lists',en:'datos_dir_saved_lists',clave:['id'],
 columnas:columnas('id:uuid owner_id:uuid name:texto status:texto share_token:texto? revision:entero created_at:hora updated_at:hora shared:si'),generadas:{shared:f=>f.share_token!==null},
 unicas:{dir_saved_lists_share_token_key:['share_token']},selladas:['share_token'],huellas:['share_token'],
 pone:{status:()=>'active',revision:()=>1,...pone('created_at','updated_at')},
 relaciones:[{tabla:'dir_saved_list_items',aqui:'id',alla:'list_id',uno:false},{tabla:'dir_saved_list_changes',aqui:'id',alla:'list_id',uno:false}],
 revisa:f=>f.status!=='active'&&f.share_token!==null?'dir_saved_lists_check':largo(f.name)<1||largo(f.name)>80||/https?:\/\/|www\./i.test(String(f.name))?'dir_saved_lists_name_check':!(Number(f.revision)>0)?'dir_saved_lists_revision_check'
  :f.share_token!==null&&!/^[a-f0-9]{32}$/.test(String(f.share_token))?'dir_saved_lists_share_token_check':f.status!=='active'&&f.status!=='deleted'?'dir_saved_lists_status_check':null,
 // dir_saved_lists_guard
 antes:(v,n,c)=>{
  if(!v)return n;if(!n)throw new Falla('23514','Lists are never deleted');
  if(n.id!==v.id||n.owner_id!==v.owner_id||n.created_at!==v.created_at)throw new Falla('23514','List identity is immutable');
  if(v.status==='deleted')throw new Falla('23514','A deleted list is final');
  return {...n,updated_at:c.ahora};
 },
};
export const items:Tabla={permisos,
 nombre:'dir_saved_list_items',en:'datos_dir_saved_list_items',clave:['list_id','place_id'],columnas:columnas('list_id:uuid place_id:uuid added_at:hora removed_at:hora?'),pone:pone('added_at'),
 relaciones:[{tabla:'dir_saved_lists',aqui:'list_id',alla:'id',uno:true,llave:'dir_saved_list_items_list_id_fkey'},{tabla:'dir_places',aqui:'place_id',alla:'id',uno:true,llave:'dir_saved_list_items_place_id_fkey'}],
 antes:(v,n)=>{if(!v)return n;if(!n)throw new Falla('23514','Lists are never deleted');if(n.list_id!==v.list_id||n.place_id!==v.place_id)throw new Falla('23514','Item identity is immutable');return n;},
};
export const cambios:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_saved_list_changes',en:'datos_dir_saved_list_changes',clave:['id'],auto:'id',columnas:columnas('id:grande list_id:uuid actor_id:uuid action_id:uuid action:texto place_id:uuid? at:hora'),pone:pone('at'),
 relaciones:[{tabla:'dir_saved_lists',aqui:'list_id',alla:'id',uno:true,llave:'dir_saved_list_changes_list_id_fkey'}],
 revisa:f=>['create','rename','delete','share_on','share_off','add','remove'].includes(String(f.action))?null:'dir_saved_list_changes_action_check',
 antes:(v,n)=>v?nunca():n,
};
/** The receipts of these actions. The rest of the table is of the whole directory and stays where it is: it is not asked by its name (areas.ts). */
export const recibos:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_place_actions',en:'datos_dir_place_actions',clave:['actor_id','action_id'],columnas:columnas('actor_id:uuid action_id:uuid input:json result:json created_at:hora'),selladas:['result'],pone:pone('created_at'),
 parte:'input->>listId=not.is.null',antes:(v,n)=>v?nunca():n,
};
export type {Fila};
