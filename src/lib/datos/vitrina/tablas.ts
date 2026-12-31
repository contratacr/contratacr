import {bitacoraDe,entre,corta,nunca,pone,recibosDe} from '../directorio';
import {Falla} from '../errores';
import {columnas,type Fila,type Tabla} from '../tipos';

// What a business shows besides its data: offers, the text about it, and its events with their history (migrations 287, 581 and 603 of Supabase). RLS without a policy: only the site.
const permisos={service_role:{select:true,insert:true,update:true}} as const,DIA=86_400_000;
export const conEnlace=(s:string)=>/(https?:\/\/|www\.)/i.test(s);
const delLugar={tabla:'dir_places',aqui:'place_id',alla:'id',uno:true} as const;

export const ofertas:Tabla={permisos:{service_role:{...permisos.service_role,delete:true}},
 nombre:'dir_place_offers',en:'datos_dir_place_offers',clave:['id'],
 columnas:columnas('id:uuid place_id:uuid title:texto terms:texto starts_on:dia ends_on:dia on_checkin:si status:texto created_by:uuid created_at:hora ended_at:hora?'),
 pone:{on_checkin:()=>false,status:()=>'active',...pone('created_at')},
 revisa:f=>String(f.ends_on)<String(f.starts_on)||Date.parse(String(f.ends_on))>Date.parse(String(f.starts_on))+366*DIA?'dir_place_offers_check':f.status!=='active'&&f.status!=='ended'?'dir_place_offers_status_check'
  :!entre(f.terms,1,500)?'dir_place_offers_terms_check':!entre(f.title,3,80)?'dir_place_offers_title_check':null,
 relaciones:[{...delLugar,llave:'dir_place_offers_place_id_fkey'}],
};
export const acerca:Tabla={permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 nombre:'dir_place_about',en:'datos_dir_place_about',clave:['place_id'],columnas:columnas('place_id:uuid about:texto revision:entero updated_by:uuid updated_at:hora'),
 pone:{revision:()=>1,...pone('updated_at')},revisa:f=>!entre(f.about,1,1500)?'dir_place_about_about_check':null,
 relaciones:[{...delLugar,llave:'dir_place_about_place_id_fkey'}],
};
const STAFF=['moderation_status','moderation_reason','moderated_by','moderated_at'];
/** dir_events_guard. `modera`: the functions that may touch what is of the team. */
const protege=(v:Fila|null,n:Fila|null,c:{marcas:Set<string>;ahora:string}):Fila=>{
 if(!n)throw new Falla('23514','Events are cancelled or hidden, never deleted');
 if(!v){if(n.moderation_status!=='published'||n.moderated_by!==null||n.reviewed)throw new Falla('42501','Moderation fields are managed by staff');return n;}
 if(['id','place_id','created_by','created_at'].some(k=>v[k]!==n[k]))throw new Falla('23514','Event identity is immutable');
 if(!c.marcas.has('modera')&&(STAFF.some(k=>v[k]!==n[k])||(n.reviewed&&!v.reviewed)))throw new Falla('42501','Moderation fields are managed by staff');
 return {...n,updated_at:c.ahora};
};
const texto=(v:unknown,max:number)=>v===null||(entre(corta(String(v)),1,max)&&!conEnlace(String(v)));
export const eventos:Tabla={permisos,
 nombre:'dir_events',en:'datos_dir_events',clave:['id'],
 columnas:columnas('id:uuid place_id:uuid title:texto starts_at:hora ends_at:hora? price_text:texto? description:texto? status:texto moderation_status:texto moderation_reason:texto? moderated_by:uuid? moderated_at:hora? reviewed:si revision:entero created_by:uuid member_id:uuid? created_at:hora updated_at:hora'),
 pone:{status:()=>'published',moderation_status:()=>'published',reviewed:()=>false,revision:()=>1,...pone('created_at','updated_at')},
 revisa:f=>{const t='dir_events_';return f.ends_at!==null&&(Date.parse(String(f.ends_at))<Date.parse(String(f.starts_at))||Date.parse(String(f.ends_at))>Date.parse(String(f.starts_at))+14*DIA)?`${t}check`
  :f.moderation_status!=='published'&&f.moderation_reason===null?`${t}check1`:(f.moderated_by===null)!==(f.moderated_at===null)?`${t}check2`:!texto(f.description,1000)?`${t}description_check`
  :f.moderation_reason!==null&&!entre(f.moderation_reason,3,1000)?`${t}moderation_reason_check`:f.moderation_status!=='published'&&f.moderation_status!=='hidden'?`${t}moderation_status_check`
  :!texto(f.price_text,60)?`${t}price_text_check`:Number(f.revision)<=0?`${t}revision_check`:f.status!=='published'&&f.status!=='cancelled'?`${t}status_check`
  :!entre(corta(String(f.title)),3,120)||conEnlace(String(f.title))?`${t}title_check`:null;},
 antes:protege,
 relaciones:[{...delLugar,llave:'dir_events_place_id_fkey'},{tabla:'dir_event_history',aqui:'id',alla:'event_id',uno:false,llave:'dir_event_history_event_id_fkey'}],
};
/** Every version of every event. */
export const historia:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_event_history',en:'datos_dir_event_history',clave:['id'],auto:'id',columnas:columnas('id:grande event_id:uuid revision:entero action:texto actor_id:uuid member_id:uuid? action_id:uuid snapshot:json at:hora'),
 pone:pone('at'),revisa:f=>['create','update','cancel','hide','restore','dismiss'].includes(String(f.action))?null:'dir_event_history_action_check',
 antes:(v,n)=>{if(!v)return n;throw nunca();},
 relaciones:[{tabla:'dir_events',aqui:'event_id',alla:'id',uno:true,llave:'dir_event_history_event_id_fkey'}],
};
export const recibos=recibosDe('vitrina','input->>eventId=not.is.null');
export const bitacora=bitacoraDe('vitrina','kind=in.(event)',3_000_000_000_000);
