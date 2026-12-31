import type {Cambio} from '../decidir';
import {bitacoraDe,BORRADO,corta,entre,NADIE,nunca,pone,recibosDe} from '../directorio';
import {Falla} from '../errores';
import {sumaDe} from '../promedio';
import {columnas,type Fila,type Tabla} from '../tipos';
import {canonica} from '../valores';

// Reviews of a business (migrations 270 and later of Supabase). RLS without a policy: only the site, that never deletes.
const permisos={service_role:{select:true,insert:true,update:true}} as const,CERO='0'.repeat(64),HUELLA=/^[a-f0-9]{64}$/,MINUTO=60_000;
export const conEnlace=(s:string)=>/(https?:\/\/|www\.|@[a-z0-9_.-]+)/i.test(s),conDireccion=(s:string)=>/(https?:\/\/|www\.)/i.test(s);
const iguales=(v:Fila,n:Fila,...cols:string[])=>cols.every(c=>v[c]===n[c]),menos=(f:Fila,...cols:string[])=>canonica(Object.fromEntries(Object.entries(f).filter(([k])=>!cols.includes(k))));
const deEquipo=()=>new Falla('42501','Review moderation fields are managed by administrators',{hint:'dir_review_moderation_only'});
const final=(m:string)=>new Falla('23514',m,{hint:'dir_review_reply_final'});
/** dir_reviews_protect. `modera`: the functions of the team; `edita`: the one that changes a reply; `olvida`: its account goes away. */
function protege(v:Fila|null,n:Fila|null,c:Cambio):Fila{
 if(!n)throw new Falla('23514','Reviews are hidden, never deleted');const modera=c.marcas.has('modera');
 if(!v){if(!modera&&(n.moderation_status!=='published'||n.moderation_reason!==null||n.moderated_by!==null||n.owner_reply!==null))throw deEquipo();return n;}
 if(c.marcas.has('olvida'))return {...n,updated_at:c.ahora};
 if(v.author_name_snapshot===NADIE&&v.comment===BORRADO&&n.moderation_status!=='hidden')throw new Falla('23514','The review of a deleted account is final');
 if(!iguales(v,n,'id','place_id','author_id','guest_contact_id','guest_visitor_hash','created_at'))throw new Falla('23514','Review identity is immutable');
 const out:Fila={...n,updated_at:c.ahora};if(v.owner_reply===null&&n.owner_reply!==null)out.owner_reply_revision??=1;
 if(v.owner_reply!==null){
  if(c.marcas.has('edita')){if(n.owner_reply===null||!iguales(v,n,'owner_reply_by','owner_reply_at')||n.owner_reply_revision!==Number(v.owner_reply_revision??1)+1)throw final('Invalid reply edit');}
  else if(!iguales(v,n,'owner_reply','owner_reply_by','owner_reply_at')||(n.owner_reply_revision??1)!==(v.owner_reply_revision??1))throw final('The owner reply changes only through its edit function');
 }
 if(!modera&&(!iguales(v,n,'moderation_status','moderation_reason','moderated_at','moderated_by')||(v.owner_reply_status!==null&&v.owner_reply_status!==n.owner_reply_status)))throw deEquipo();
 return out;
}
/** dir_review_author_free: somebody whom moderation restricted neither writes nor changes a review. It is asked of Supabase. */
async function libre(v:Fila|null,n:Fila,c:Cambio):Promise<void>{
 if(v?iguales(v,n,'rating','comment')||(n.moderation_status==='hidden'&&n.comment===BORRADO):String(n.created_at)<c.hace(MINUTO))return;if(n.author_id===null)return;
 if((await c.fuera.lee(`moderation_restrictions?${new URLSearchParams({select:'user_id',user_id:`eq.${String(n.author_id)}`,expires_at:`gt.${c.ahora}`,limit:'1'})}`)).length)throw new Falla('42501','Restricted account',{hint:'dir_review_restricted'});
}
const suya=(aqui:string,llave:string)=>({tabla:'dir_reviews',aqui,alla:'id',uno:true,llave});
export const resenas:Tabla={permisos,
 nombre:'dir_reviews',en:'datos_dir_reviews',clave:['id'],
 columnas:columnas('id:uuid place_id:uuid author_id:uuid? guest_contact_id:uuid? guest_visitor_hash:texto? author_name_snapshot:texto rating:numero(2,1) comment:texto moderation_status:texto moderation_reason:texto? moderated_at:hora? moderated_by:uuid? owner_reply:texto? owner_reply_by:uuid? owner_reply_at:hora? owner_reply_status:texto? revision:entero created_at:hora updated_at:hora owner_reply_revision:entero?'),
 unicas:{dir_reviews_guest_contact:['guest_contact_id'],dir_reviews_guest_device:['place_id','guest_visitor_hash'],dir_reviews_person_place:['author_id','place_id']},
 pone:{moderation_status:()=>'published',revision:()=>1,...pone('created_at','updated_at')},
 revisa:f=>{const t='dir_reviews_',r=Number(f.rating),reply=f.owner_reply===null?null:String(f.owner_reply);
  return !entre(corta(String(f.author_name_snapshot)),2,80)?`${t}author_name_snapshot_check`:(f.author_id===null)===(f.guest_contact_id===null)?`${t}check`:(f.guest_contact_id===null)!==(f.guest_visitor_hash===null)?`${t}check1`
   :['owner_reply_by','owner_reply_at','owner_reply_status'].some(c=>(f[c]===null)!==(reply===null))?`${t}check2`:f.moderation_status!=='published'&&f.moderation_reason===null?`${t}check3`:(f.moderated_by===null)!==(f.moderated_at===null)?`${t}check4`
   :!entre(f.comment,1,300)||conEnlace(String(f.comment))?`${t}comment_check`:f.guest_visitor_hash!==null&&!HUELLA.test(String(f.guest_visitor_hash))?`${t}guest_visitor_hash_check`:f.moderation_reason!==null&&!entre(f.moderation_reason,3,500)?`${t}moderation_reason_check`
   :!['published','hidden'].includes(String(f.moderation_status))?`${t}moderation_status_check`:reply!==null&&(!entre(corta(reply),1,1000)||conDireccion(reply))?`${t}owner_reply_check`:f.owner_reply_revision!==null&&Number(f.owner_reply_revision)<=0?`${t}owner_reply_revision_check`
   :f.owner_reply_status!==null&&!['published','hidden'].includes(String(f.owner_reply_status))?`${t}owner_reply_status_check`:r<0.5||r>5||r*2!==Math.floor(r*2)?`${t}rating_check`:Number(f.revision)<=0?`${t}revision_check`:null;},
 antes:async(v,n,c)=>{const out=protege(v,n,c);await libre(v,out,c);return out;},
 // With the places here, their stars are summed here; in Supabase, its trigger does it when the review arrives.
 total:(cambios,c)=>{
  if(c.busca('dir_places')?.en!=='datos_dir_places')return null;
  const lugares=[...new Set(cambios.filter(([v,n])=>n&&(!v||v.rating!==n.rating||v.moderation_status!==n.moderation_status)).map(([,n])=>n!.place_id))];
  return lugares.length?{en:'dir_places',claves:lugares.map(id=>({id})),...sumaDe(lugares)}:null;
 },
 relaciones:[{tabla:'dir_places',aqui:'place_id',alla:'id',uno:true,llave:'dir_reviews_place_id_fkey'},{tabla:'dir_review_flags',aqui:'id',alla:'review_id',uno:false,llave:'dir_review_flags_review_id_fkey'},{tabla:'dir_review_helpful_votes',aqui:'id',alla:'review_id',uno:false,llave:'dir_review_helpful_votes_review_id_fkey'},
  {tabla:'dir_review_reply_history',aqui:'id',alla:'review_id',uno:false,llave:'dir_review_reply_history_review_id_fkey'}],
};
export const MOTIVOS=['spam','offensive','fake','conflict_of_interest','private_info','other'];
/** What somebody wrote to the team is private: in the encrypted base. */
export const denuncias:Tabla={permisos,
 nombre:'dir_review_flags',en:'datos_dir_review_flags',clave:['id'],selladas:['message'],
 columnas:columnas('id:uuid review_id:uuid reporter_id:uuid? visitor_hash:texto? reason:texto message:texto? input_hash:texto status:texto resolved_by:uuid? resolved_at:hora? resolution_action:uuid? created_at:hora'),
 unicas:{dir_review_flags_device:['review_id','visitor_hash'],dir_review_flags_person:['review_id','reporter_id']},pone:{status:()=>'open',...pone('created_at')},
 revisa:f=>{const t='dir_review_flags_';return (f.reporter_id===null)===(f.visitor_hash===null)?`${t}check`:(f.status==='open')!==(f.resolved_at===null)?`${t}check1`:(f.resolved_by===null)!==(f.resolved_at===null)?`${t}check2`:!HUELLA.test(String(f.input_hash))?`${t}input_hash_check`
  :f.message!==null&&!entre(f.message,1,500)?`${t}message_check`:!MOTIVOS.includes(String(f.reason))?`${t}reason_check`:!['open','upheld','dismissed'].includes(String(f.status))?`${t}status_check`:f.visitor_hash!==null&&!HUELLA.test(String(f.visitor_hash))?`${t}visitor_hash_check`:null;},
 // dir_review_flags_guard, and then dir_report_text_ends: of a deleted account what it wrote stays only while it is open.
 antes:(v,n,c)=>{
  if(!v)return n;if(!n)throw new Falla('23514','Review flags are never deleted');if(c.marcas.has('olvida'))return n;const SUYAS=['status','resolved_by','resolved_at','resolution_action'];
  if(menos(v,...SUYAS)!==menos(n,...SUYAS))throw new Falla('23514','Flag identity is immutable');if(v.status!=='open')throw new Falla('23514','A resolved flag is final');
  return n.status!=='open'&&v.input_hash===CERO?{...n,message:null}:n;
 },
 relaciones:[suya('review_id','dir_review_flags_review_id_fkey')],
};
export const votos:Tabla={permisos,
 nombre:'dir_review_helpful_votes',en:'datos_dir_review_helpful_votes',clave:['review_id','voter_id'],columnas:columnas('review_id:uuid voter_id:uuid active:si created_at:hora updated_at:hora'),pone:{active:()=>true,...pone('created_at','updated_at')},
 relaciones:[suya('review_id','dir_review_helpful_votes_review_id_fkey')],
};
/** Every text that a reply has had. */
export const historia:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_review_reply_history',en:'datos_dir_review_reply_history',clave:['id'],auto:'id',columnas:columnas('id:grande review_id:uuid revision:entero reply:texto edited_by:uuid member_id:uuid? action_id:uuid at:hora'),
 unicas:{dir_review_reply_history_review_id_revision_key:['review_id','revision']},pone:pone('at'),
 revisa:f=>!entre(corta(String(f.reply)),1,1000)?'dir_review_reply_history_reply_check':Number(f.revision)<=0?'dir_review_reply_history_revision_check':null,
 antes:(v,n)=>{if(!v)return n;throw nunca();},relaciones:[suya('review_id','dir_review_reply_history_review_id_fkey')],
};
export const recibos=recibosDe('resenas','input->>reviewId=not.is.null');
export const bitacora=bitacoraDe('resenas','kind=in.(review,reply)',2_000_000_000_000);
