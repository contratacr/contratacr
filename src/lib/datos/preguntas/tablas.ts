import type {Cambio} from '../decidir';
import {bitacoraDe,BORRADO,corta,entre,NADIE,pone,recibosDe} from '../directorio';
import {Falla} from '../errores';
import {columnas,type Fila,type Tabla} from '../tipos';
import {canonica} from '../valores';

// Questions and answers of a business, and who reported them (migrations 285, 817 and 819 of Supabase). RLS without a policy: only the site, that never deletes.
const permisos={service_role:{select:true,insert:true,update:true}} as const,PARECE=/(https?:\/\/|www\.|@[a-z0-9_.-]+)/i;
export const conEnlace=(s:string)=>PARECE.test(s);
const sin=(f:Fila,...cols:string[])=>canonica(Object.fromEntries(Object.entries(f).filter(([k])=>!cols.includes(k))));
const STAFF=['status','moderation_reason','moderated_by','moderated_at'];
/** dir_qa_protect. `modera`: the function of the team; `olvida`: its account goes away. */
const protege=(v:Fila|null,n:Fila|null,c:Cambio):Fila|null=>{
 if(!n)throw new Falla('23514','Questions and answers are hidden, never deleted');
 if(!v){if(n.status!=='published'||n.moderated_by!==null)throw new Falla('42501','Moderation fields are managed by staff');return n;}
 if(c.marcas.has('olvida'))return n;
 if(v.author_name_snapshot===NADIE&&v.body===BORRADO&&n.status!=='hidden')throw new Falla('23514','What a deleted account wrote is final');
 if(sin(v,...STAFF)!==sin(n,...STAFF))throw new Falla('23514','Questions and answers are never edited');
 if(!c.marcas.has('modera'))throw new Falla('42501','Moderation fields are managed by staff');return n;
};
const revisa=(t:string,min:number,max:number)=>(f:Fila)=>!entre(corta(String(f.author_name_snapshot)),2,80)?`${t}_author_name_snapshot_check`:!entre(f.body,min,max)||conEnlace(String(f.body))?`${t}_body_check`:f.status!=='published'&&f.moderation_reason===null?`${t}_check`
 :(f.moderated_by===null)!==(f.moderated_at===null)?`${t}_check1`:f.moderation_reason!==null&&!entre(f.moderation_reason,3,1000)?`${t}_moderation_reason_check`:f.status!=='published'&&f.status!=='hidden'?`${t}_status_check`:null;
export const preguntas:Tabla={permisos,
 nombre:'dir_questions',en:'datos_dir_questions',clave:['id'],columnas:columnas('id:uuid place_id:uuid author_id:uuid author_name_snapshot:texto body:texto status:texto moderation_reason:texto? moderated_by:uuid? moderated_at:hora? created_at:hora'),
 pone:{status:()=>'published',...pone('created_at')},revisa:revisa('dir_questions',5,300),antes:protege,
 relaciones:[{tabla:'dir_places',aqui:'place_id',alla:'id',uno:true,llave:'dir_questions_place_id_fkey'},{tabla:'dir_answers',aqui:'id',alla:'question_id',uno:false,llave:'dir_answers_question_id_fkey'}],
};
export const respuestas:Tabla={permisos,
 nombre:'dir_answers',en:'datos_dir_answers',clave:['id'],columnas:columnas('id:uuid question_id:uuid author_id:uuid member_id:uuid? author_name_snapshot:texto is_owner:si body:texto status:texto moderation_reason:texto? moderated_by:uuid? moderated_at:hora? created_at:hora'),
 pone:{status:()=>'published',...pone('created_at')},revisa:revisa('dir_answers',1,500),antes:protege,
 relaciones:[{tabla:'dir_questions',aqui:'question_id',alla:'id',uno:true,llave:'dir_answers_question_id_fkey'}],
};
export const MOTIVOS=['spam','offensive','fake','conflict_of_interest','private_info','other'];
/** What somebody wrote to the team is private: in the encrypted base. */
export const denuncias:Tabla={permisos,
 nombre:'dir_qa_flags',en:'datos_dir_qa_flags',clave:['id'],columnas:columnas('id:uuid target_kind:texto target_id:uuid reporter_id:uuid? reason:texto message:texto? status:texto resolved_by:uuid? resolved_at:hora? created_at:hora'),selladas:['message'],
 unicas:{dir_qa_flags_target_kind_target_id_reporter_id_key:['target_kind','target_id','reporter_id']},pone:{status:()=>'open',...pone('created_at')},
 revisa:f=>(f.status==='open')!==(f.resolved_at===null)?'dir_qa_flags_check':(f.resolved_by===null)!==(f.resolved_at===null)?'dir_qa_flags_check1':f.message!==null&&!entre(f.message,1,500)?'dir_qa_flags_message_check':!MOTIVOS.includes(String(f.reason))?'dir_qa_flags_reason_check'
  :!['open','upheld','dismissed'].includes(String(f.status))?'dir_qa_flags_status_check':!['question','answer'].includes(String(f.target_kind))?'dir_qa_flags_target_kind_check':null,
 // dir_qa_flags_guard, and then dir_report_text_ends
 antes:(v,n,c)=>{
  if(!v)return n;if(!n)throw new Falla('23514','Flags are never deleted');if(c.marcas.has('olvida'))return n;
  if(sin(v,'status','resolved_by','resolved_at')!==sin(n,'status','resolved_by','resolved_at'))throw new Falla('23514','Flag identity is immutable');
  if(v.status!=='open')throw new Falla('23514','A resolved flag is final');return n.status!=='open'&&v.reporter_id===null?{...n,message:null}:n;
 },
};
export const recibos=recibosDe('preguntas','and=(or(input->>questionId.not.is.null,input->>targetKind.in.(question,answer)))');
export const bitacora=bitacoraDe('preguntas','kind=in.(question,answer)',1_000_000_000_000);
/** "Estoy aquí" (603). */
export const llegadas:Tabla={permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 nombre:'dir_place_checkins',en:'datos_dir_place_checkins',clave:['id'],columnas:columnas('id:uuid place_id:uuid user_id:uuid day:dia verified:si created_at:hora'),
 unicas:{dir_place_checkins_place_id_user_id_day_key:['place_id','user_id','day']},pone:{verified:()=>false,...pone('created_at')},
 relaciones:[{tabla:'dir_places',aqui:'place_id',alla:'id',uno:true,llave:'dir_place_checkins_place_id_fkey'}],
};
