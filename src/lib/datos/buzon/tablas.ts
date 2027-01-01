import {pone} from '../directorio';
import {columnas,type Tabla} from '../tipos';

// Conversations between a person and a business (migration 581 of Supabase). RLS without a policy: only the site. The places are of `negocios` or its copy: no key to them is checked here, the function
// that writes has already looked for its place. The words are in the encrypted base.
const permisos={service_role:{select:true,insert:true,update:true,delete:true}} as const;
const letras=(s:unknown)=>[...String(s)].length;
export const hilos:Tabla={permisos,
 nombre:'dir_place_threads',en:'datos_dir_place_threads',clave:['id'],selladas:['subject'],
 columnas:columnas('id:uuid place_id:uuid customer_id:uuid kind:texto subject:texto? review_id:uuid? request_group:uuid? created_by:texto created_at:hora last_message_at:hora customer_read_at:hora? business_read_at:hora?'),
 pone:{id:()=>crypto.randomUUID(),...pone('created_at','last_message_at')},
 revisa:f=>!['message','quote','review'].includes(String(f.kind))?'dir_place_threads_kind_check':f.subject!==null&&(letras(f.subject)<1||letras(f.subject)>120)?'dir_place_threads_subject_check':!['customer','business'].includes(String(f.created_by))?'dir_place_threads_created_by_check':null,
 relaciones:[{tabla:'dir_place_thread_messages',aqui:'id',alla:'thread_id',uno:false,llave:'dir_place_thread_messages_thread_id_fkey',alBorrar:'borra'}],
};
export const mensajes:Tabla={permisos,
 nombre:'dir_place_thread_messages',en:'datos_dir_place_thread_messages',clave:['id'],selladas:['body'],
 columnas:columnas('id:uuid thread_id:uuid action_id:uuid sender:texto author_id:uuid body:texto created_at:hora'),
 unicas:{dir_place_thread_messages_action_id_thread_id_key:['action_id','thread_id']},pone:{id:()=>crypto.randomUUID(),...pone('created_at')},
 revisa:f=>!['customer','business'].includes(String(f.sender))?'dir_place_thread_messages_sender_check':letras(f.body)<1||letras(f.body)>2000?'dir_place_thread_messages_body_check':null,
 relaciones:[{tabla:'dir_place_threads',aqui:'thread_id',alla:'id',uno:true,llave:'dir_place_thread_messages_thread_id_fkey'}],
};
