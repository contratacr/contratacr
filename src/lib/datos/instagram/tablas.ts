import {columnas,type Tabla} from '../tipos';

// The Instagram connection of each person and what was brought from it (migration 542). Both are of the site alone: RLS without a policy and nothing granted to a session. The token is a key, and with the name and
// the number of the account and the link of each post it says who somebody is: all of that is kept encrypted.
const nuevo=()=>crypto.randomUUID(),ahora=(x:{ahora:string})=>x.ahora;
const largo=(v:unknown,max:number)=>{const n=[...String(v)].length;return n>=1&&n<=max;};

export const conexiones:Tabla={
 nombre:'instagram_connections',en:'datos_instagram_connections',clave:['user_id'],
 columnas:columnas('user_id:uuid provider:texto ig_user_id:texto username:texto? access_token:texto token_expires_at:hora? created_at:hora updated_at:hora'),
 selladas:['ig_user_id','username','access_token','token_expires_at'],pone:{created_at:ahora,updated_at:ahora},
 revisa:f=>!['meta','sandbox'].includes(String(f.provider))?'instagram_connections_provider_check':!largo(f.ig_user_id,64)?'instagram_connections_ig_user_id_check'
  :f.username!==null&&[...String(f.username)].length>64?'instagram_connections_username_check':!largo(f.access_token,4096)?'instagram_connections_access_token_check':null,
};
export const importadas:Tabla={
 nombre:'instagram_media_imports',en:'datos_instagram_media_imports',clave:['id'],
 columnas:columnas('id:uuid user_id:uuid target_kind:texto target_id:texto media_id:texto permalink:texto? result_ref:texto created_at:hora'),
 selladas:['permalink'],pone:{id:nuevo,created_at:ahora},
 unicas:{instagram_media_imports_user_id_target_kind_target_id_media_key:['user_id','target_kind','target_id','media_id']},
 revisa:f=>!['place','portfolio'].includes(String(f.target_kind))?'instagram_media_imports_target_kind_check':!largo(f.target_id,80)?'instagram_media_imports_target_id_check'
  :!/^[A-Za-z0-9_-]{1,64}$/.test(String(f.media_id))?'instagram_media_imports_media_id_check':f.permalink!==null&&!([...String(f.permalink)].length<=400&&String(f.permalink).startsWith('https://'))?'instagram_media_imports_permalink_check'
  :!largo(f.result_ref,600)?'instagram_media_imports_result_ref_check':null,
};
