import {PUBLICO} from '../copias';
import type {Cambio} from '../decidir';
import {corta,DIA,entre,esPedido,limpio,olvidaRecibos,permite,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Fuera,type Lectura} from '../tipos';
import {valor} from '../valores';
import {acerca,bitacora,conEnlace,eventos,historia,ofertas,recibos} from './tablas';

// The offers, the text "about" and the events of a business. Who manages a place and its state are asked of Supabase until `negocios` is here.
const TOPES={ofertas:5,eventosDia:10,eventosVivos:60};
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
/** CR has no summer time. */
const hoy=(ahora:string)=>new Date(Date.parse(ahora)-6*3_600_000).toISOString().slice(0,10);
/** dir_tool_authorize */
async function autoriza(x:Fuera,actor:unknown,miembro:unknown,lugar:unknown,que:'read'|'listing.publish'):Promise<Fila>{
 if(typeof actor!=='string'||typeof lugar!=='string')throw new Falla('22023','Invalid tool access');
 const p=(await x.lee(`dir_places?select=id,slug,name,vertical_id,claim_status&id=eq.${lugar}`))[0];
 if(!p)throw new Falla('P0002','Place not found');
 if(p.claim_status!=='claimed'||!(await x.lee(`dir_place_managers?select=id&place_id=eq.${lugar}&user_id=eq.${actor}&status=eq.active&limit=1`)).length)throw new Falla('42501','Only the manager of a claimed place',{hint:'dir_tool_not_manager'});
 if(typeof miembro==='string'&&miembro!==actor&&!await permite(x,miembro,actor,que))throw new Falla('42501','Role does not allow this',{hint:'dir_tool_role'});
 return p;
}
/** dir_place_text_ok */
const textoBien=(v:unknown,max:number)=>typeof v==='string'&&entre(corta(v),1,max)&&!/(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|cr|io|co|info|biz|site|online|shop)(\/|\s|$))/i.test(corta(v));

/** dir_owner_offer_write. The lock of the place is the step: what is counted is counted again when it is saved. */
async function oferta(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid offer');if(p_actor===null||(p_input!==null&&!objeto(p_input)))throw mal();
 const i=(p_input??{}) as Fila,id=uuidDe(i,'offerId'),pid=uuidDe(i,'placeId'),op=texto(i,'op');
 if(!id||!pid||(op!==null&&op!=='create'&&op!=='end'))throw mal();
 await autoriza(c.fuera,p_actor,p_member,pid,'listing.publish');
 const antes=await c.una(ofertas,{id});
 if(op==='end'){
  if(antes?.place_id!==pid)throw new Falla('P0002','Offer not found');
  if(antes.status!=='active')return {offerId:id,status:'ended',replayed:true};
  await c.cambia(ofertas,antes,{status:'ended',ended_at:c.ahora});return {offerId:id,status:'ended',replayed:false};
 }
 const s0=texto(i,'startsOn')??'',e0=texto(i,'endsOn')??'',FECHA=/^\d{4}-\d{2}-\d{2}$/;
 if(!esPedido(i,'op','offerId','placeId','title','terms','startsOn','endsOn','onCheckin')||('title' in i&&typeof i.title!=='string')||('terms' in i&&typeof i.terms!=='string')||('onCheckin' in i&&typeof i.onCheckin!=='boolean')
  ||!FECHA.test(s0)||!FECHA.test(e0)||!textoBien(i.title,80)||!entre(corta(String(i.title)),3,80)||!textoBien(i.terms,500))throw mal();
 const s=valor('dia',s0) as string,e=valor('dia',e0) as string,day=hoy(c.ahora),mas=(d:string,n:number)=>new Date(Date.parse(d)+n*DIA).toISOString().slice(0,10);
 if(e<s||e<day||e>mas(s,366)||s>mas(day,180))throw new Falla('22023','Invalid offer dates',{hint:'dir_offer_dates'});
 if(antes){if(antes.place_id!==pid)throw mal();return {offerId:id,status:antes.status,replayed:true};}
 if(await c.cuenta(ofertas,"t.place_id=?1 and t.status='active' and t.ends_on>=?2",pid,day)>=TOPES.ofertas)throw new Falla('42501','Too many offers',{hint:'dir_offer_cap'});
 await c.inserta(ofertas,{id,place_id:pid,title:corta(String(i.title)),terms:corta(String(i.terms)),starts_on:s,ends_on:e,on_checkin:i.onCheckin??null,created_by:p_member??p_actor});
 return {offerId:id,status:'active',replayed:false};
}
/** dir_owner_place_about_write */
async function escribeAcerca(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid about'),i=p_input;
 if(p_actor===null||(i!==null&&!objeto(i))||!esPedido(i??{},'actionId','placeId','revision','about'))throw mal();
 const o=(i??{}) as Fila;
 if(('revision' in o&&typeof o.revision!=='number')||('about' in o&&typeof o.about!=='string')||!uuidDe(o,'actionId'))throw mal();
 const pid=uuidDe(o,'placeId'),rev=valor('entero',texto(o,'revision'),true) as number|null,txt=typeof o.about==='string'?corta(o.about):null;
 if(!pid||(txt!==null&&txt!==''&&!textoBien(txt,1500)))throw mal();
 await autoriza(c.fuera,p_actor,p_member,pid,'listing.publish');
 const cur=await c.una(acerca,{place_id:pid});
 if(rev!==null&&Number(cur?.revision??0)!==rev){
  if(cur&&cur.about===txt&&cur.revision===rev+1)return {revision:cur.revision,replayed:true};
  throw new Falla('PT409','Stale about');
 }
 if(txt===''){if(cur)await c.borra(acerca,cur);return {revision:0,replayed:false};}
 if(cur)await c.cambia(acerca,cur,{about:txt,revision:Number(cur.revision)+1,updated_by:p_actor,updated_at:c.ahora});
 else await c.inserta(acerca,{place_id:pid,about:txt,revision:1,updated_by:p_actor});
 return {revision:rev===null?null:rev+1,replayed:false};
}
/** dir_event_json */
const comoEvento=(e:Fila):Fila=>({id:e.id,title:e.title,startsAt:e.starts_at,endsAt:e.ends_at,priceText:e.price_text,description:e.description,status:e.status,moderationStatus:e.moderation_status,moderationReason:e.moderation_reason,revision:e.revision,updatedAt:e.updated_at});
const hora=(v:string|null,mal:()=>Falla)=>{try{return valor('hora',v) as string|null;}catch{throw mal();}};
/** dir_event_mutate */
async function evento(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid event');if(p_actor===null||!objeto(p_input)||!esPedido(p_input,'actionId','action','eventId','placeId','revision','event'))throw mal();
 const i=p_input,act=texto(i,'action'),ev=i.event as Fila|null|undefined,actor=p_actor as string,who=(p_member??p_actor) as string;
 // As in SQL, a key that is left out compares with nothing.
 if(!['create','update','cancel'].includes(act??'')||(act==='create')!==('placeId' in i)||('event' in i&&(act!=='cancel')!==objeto(ev))||('revision' in i&&(act!=='create')!==(typeof i.revision==='number')))throw mal();
 const aid=uuidDe(i,'actionId'),eid=uuidDe(i,'eventId');if(!aid||!eid)throw mal();
 let rev:number|null=null;if(act!=='create')try{rev=valor('entero',texto(i,'revision'),true) as number|null;}catch{throw mal();}
 let t:string|null=null,pr:string|null=null,ds:string|null=null,st:string|null=null,en:string|null=null;
 if('event' in i){
  if(!objeto(ev)||!esPedido(ev,'title','startsAt','endsAt','priceText','description'))throw mal();
  t=limpio(ev,'title');pr=corta(texto(ev,'priceText')??'')||null;ds=corta(texto(ev,'description')??'')||null;st=hora(texto(ev,'startsAt'),mal);en=hora(texto(ev,'endsAt'),mal);
  if(!entre(t,3,120)||st===null||(en!==null&&(Date.parse(en)<Date.parse(st)||Date.parse(en)>Date.parse(st)+14*DIA))||!entre(pr??'x',1,60)||!entre(ds??'x',1,1000)||conEnlace([t,pr,ds].filter(x=>x!==null).join(' ')))throw new Falla('22023','Invalid event',{hint:'dir_event_fields'});
  if(Date.parse(st)<c.ms-DIA||Date.parse(st)>c.ms+366*DIA)throw new Falla('22023','Invalid date',{hint:'dir_event_date'});
 }
 const prior=await recibo(c,recibos,who,aid,i);if(prior)return prior;
 let e=await c.una(eventos,{id:eid});
 const pid=act==='create'?uuidDe(i,'placeId'):(e?.place_id as string|undefined);
 if(!pid)throw act==='create'?mal():new Falla('P0002','Event not found');
 const p=await autoriza(c.fuera,p_actor,p_member,pid,'listing.publish');
 if(p.vertical_id==='banking')throw new Falla('22023','No events in this section',{hint:'dir_event_section_off'});
 if(act==='create'){
  if(e)throw new Falla('22023','Event id reused');
  if(await c.cuenta(eventos,'t.place_id=?1 and t.created_at>?2',pid,c.hace(DIA))>=TOPES.eventosDia||await c.cuenta(eventos,"t.place_id=?1 and t.status='published' and coalesce(t.ends_at,t.starts_at)>=?2 and t.starts_at>=?3",pid,c.ahora,c.hace(14*DIA))>=TOPES.eventosVivos)throw new Falla('54000','Too many events',{hint:'dir_event_cap'});
  e=await c.inserta(eventos,{id:eid,place_id:pid,title:t,starts_at:st,ends_at:en,price_text:pr,description:ds,created_by:actor,member_id:p_member});
 }else{
  if(rev!==null&&e!.revision!==rev)throw new Falla('PT409','Event changed');
  if(e!.status==='cancelled')throw new Falla('22023','A cancelled event is final',{hint:'dir_event_cancelled'});
  c.marcas.add('modera');
  e=await c.cambia(eventos,e!,{...act==='update'?{title:t,starts_at:st,ends_at:en,price_text:pr,description:ds,reviewed:false}:{status:'cancelled'},revision:Number(e!.revision)+1,member_id:p_member});
  c.marcas.delete('modera');
 }
 await c.inserta(historia,{event_id:eid,revision:e.revision,action:act,actor_id:actor,member_id:p_member,action_id:aid,snapshot:comoEvento(e)});
 const {moderationReason:_,...result}=comoEvento(e);void _;
 await c.inserta(recibos,{actor_id:who,action_id:aid,input:i,result});return result;
}
/** dir_admin_event_moderate */
async function modera(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid moderation');
 if(p_actor===null||!objeto(p_input)||('expectedRevision' in p_input&&typeof p_input.expectedRevision!=='number')||!esPedido(p_input,'actionId','eventId','decision','reason','expectedRevision'))throw mal();
 const i=p_input,actor=p_actor as string,aid=uuidDe(i,'actionId'),eid=uuidDe(i,'eventId'),dec=texto(i,'decision'),why=corta(texto(i,'reason')??'')||null;
 if(!aid||!eid||!['approve','hide','restore'].includes(dec??'')||(why===null?dec!=='approve':!entre(why,3,1000)))throw mal();
 const prior=await recibo(c,recibos,actor,aid,i);if(prior)return prior;
 let e=await c.una(eventos,{id:eid});if(!e)throw new Falla('P0002','Event not found');
 if(e.created_by===actor||e.member_id===actor)throw new Falla('42501','Cannot moderate your own event',{hint:'dir_review_self_moderation'});
 if('expectedRevision' in i&&e.revision!==valor('entero',texto(i,'expectedRevision'),true))throw new Falla('PT409','Event changed');
 if((dec==='hide'&&e.moderation_status==='hidden')||(dec==='restore'&&e.moderation_status==='published')||(dec==='approve'&&(e.reviewed||e.moderation_status==='hidden')))throw new Falla('22023','Nothing to change');
 const before=comoEvento(e);c.marcas.add('modera');
 e=await c.cambia(eventos,e,{reviewed:true,moderated_by:actor,moderated_at:c.ahora,...dec==='approve'?{}:{moderation_status:dec==='hide'?'hidden':'published',moderation_reason:why}});
 c.marcas.delete('modera');
 await c.inserta(historia,{event_id:eid,revision:e.revision,action:dec==='approve'?'dismiss':dec,actor_id:actor,action_id:aid,snapshot:comoEvento(e)});
 await c.inserta(bitacora,{actor_id:actor,action_id:aid,kind:'event',target_id:eid,place_id:e.place_id,decision:dec,reason:why,before,after:comoEvento(e)});
 const result={eventId:eid,moderationStatus:e.moderation_status,reviewed:e.reviewed};
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}

const lugarDe=`(select p.id from dir_places p where p.slug=?1 and p.status in('published','closed_permanently'))`;
/** dir_place_about_public */
async function acercaPublico(x:Lectura,{p_slug}:Fila):Promise<unknown>{
 const r=await x.db.prepare(`select a.about from ${acerca.en} a where a.place_id=${lugarDe}`).bind(p_slug).all<Fila>();return r.results[0]?.about??null;
}
const corto=(o:Fila)=>({id:o.id,title:o.title,terms:o.terms,startsOn:o.starts_on,endsOn:o.ends_on,onCheckin:o.on_checkin===1});
/** dir_place_offers_public */
async function ofertasPublicas(x:Lectura,{p_slug}:Fila):Promise<unknown>{
 const {results}=await x.db.prepare(`select o.* from ${ofertas.en} o where o.place_id=(select p.id from dir_places p where p.slug=?1 and p.status='published') and o.status='active' and o.ends_on>=?2 and o.starts_on<=?2 order by o.ends_on,o.created_at`).bind(p_slug,hoy(x.ahora)).all<Fila>();
 return results.map(corto);
}
/** dir_place_events_public */
async function eventosDeLugar(x:Lectura,{p_slug}:Fila):Promise<unknown>{
 if(typeof p_slug!=='string'||!/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/.test(p_slug))return null;
 const [p,es]=await x.db.batch<Fila>([x.db.prepare(`select p.id from dir_places p where p.slug=?1 and ${PUBLICO}`).bind(p_slug),
  x.db.prepare(`select e.* from ${eventos.en} e where e.place_id=(select p.id from dir_places p where p.slug=?1 and ${PUBLICO}) and e.status='published' and e.moderation_status='published' and e.starts_at>=?3 and coalesce(e.ends_at,e.starts_at)>=?2 order by e.starts_at,e.id`).bind(p_slug,x.ahora,new Date(Date.parse(x.ahora)-14*DIA).toISOString().slice(0,19))]);
 if(!p!.results.length)return null;
 return es!.results.map(e=>({id:e.id,title:e.title,startsAt:e.starts_at,endsAt:e.ends_at,priceText:e.price_text,description:e.description}));
}
/** dir_events_public. An event lasts 14 days at most: what began before that is over, and the index goes straight there. */
async function cartelera(x:Lectura,{p_from,p_province,p_vertical,p_limit,p_offset}:Fila):Promise<unknown>{
 const d=(p_from??hoy(x.ahora)) as string,lim=Math.min(Math.max(Number(p_limit??30),1),60),off=Math.min(Math.max(Number(p_offset??0),0),5000);
 const desde=Date.parse(`${d}T06:00:00Z`),iso=(ms:number)=>`${new Date(ms).toISOString().slice(0,19)}+00:00`;
 const vigentes=`from ${eventos.en} e cross join dir_places p on p.id=e.place_id where e.status='published' and e.moderation_status='published' and e.starts_at>=?2 and coalesce(e.ends_at,e.starts_at)>=?1 and p.status='published'`;
 const filtro=`${vigentes} and (?3 is null or p.admin_area_1=?3) and (?4 is null or p.vertical_id=?4) and ${PUBLICO}`,a=[iso(desde),iso(desde-14*DIA)],b=[...a,p_province??null,p_vertical??null];
 const [n,ps,es]=await x.db.batch<Fila>([x.db.prepare(`select count(*) n ${filtro}`).bind(...b),x.db.prepare(`select distinct p.admin_area_1 a ${vigentes} and p.admin_area_1 is not null`).bind(...a),
  x.db.prepare(`select e.id,e.title,e.starts_at,e.ends_at,e.price_text,e.description,p.slug,p.name,p.vertical_id,p.admin_area_1,p.locality ${filtro} order by e.starts_at,e.id limit ?5 offset ?6`).bind(...b,lim,off)]);
 return {from:d,total:n!.results[0]!.n,provinces:ps!.results.map(r=>String(r.a)).sort((y,z)=>y.localeCompare(z,'es')),
  items:es!.results.map(e=>({id:e.id,title:e.title,startsAt:e.starts_at,endsAt:e.ends_at,priceText:e.price_text,description:e.description,place:{slug:e.slug,name:e.name,vertical:e.vertical_id,province:e.admin_area_1,area:[e.locality,e.admin_area_1].filter(y=>y!==null).join(', ')}}))};
}
const filaDeEvento=(e:Fila)=>comoEvento(e);
/** dir_owner_offers_read */
async function misOfertas(x:Lectura,_:Fila,p:unknown):Promise<unknown>{
 const day=hoy(x.ahora),{results}=await x.db.prepare(`select o.* from ${ofertas.en} o where o.place_id=?1 order by o.created_at desc`).bind((p as Fila).id).all<Fila>();
 return results.map(o=>({...corto(o),status:o.status==='ended'?'ended':String(o.ends_on)<day?'expired':String(o.starts_on)>day?'scheduled':'active'}));
}
/** dir_owner_place_about_read */
async function miAcerca(x:Lectura,_:Fila,p:unknown):Promise<unknown>{
 const a=(await x.db.prepare(`select a.about,a.revision from ${acerca.en} a where a.place_id=?1`).bind((p as Fila).id).all<Fila>()).results[0];
 return a?{about:a.about,revision:a.revision}:{about:null,revision:0};
}
/** dir_events_owner_list */
async function misEventos(x:Lectura,_:Fila,antes:unknown):Promise<unknown>{
 const p=antes as Fila,{results}=await x.db.prepare(`select e.* from ${eventos.en} e where e.place_id=?1 order by e.starts_at desc,e.id`).bind(p.id).all<Fila>();
 return {placeId:p.id,slug:p.slug,name:p.name,allowed:p.vertical_id!=='banking',items:results.map(filaDeEvento)};
}
/** dir_admin_event_queue */
async function cola(x:Lectura,{p_filter,p_limit}:Fila):Promise<unknown>{
 const most=Math.min(Math.max(Number(p_limit??50),1),200),filtro=p_filter??'new';
 const w=filtro==='new'?"t.reviewed=0 and t.moderation_status='published'":filtro==='hidden'?"t.moderation_status='hidden'":'t.updated_at>?2';
 const q=x.db.prepare(`select e.*,p.slug,p.name place from(select * from ${eventos.en} t where ${w} order by t.updated_at desc limit ?1) e cross join dir_places p on p.id=e.place_id order by e.updated_at desc`);
 const {results}=await(filtro==='new'||filtro==='hidden'?q.bind(most):q.bind(most,new Date(Date.parse(x.ahora)-30*DIA).toISOString())).all<Fila>();
 return results.map(e=>({...comoEvento(e),slug:e.slug,placeName:e.place,reviewed:e.reviewed===1}));
}
const mio=(x:Fuera,{p_actor,p_member,p_place}:Fila)=>autoriza(x,p_actor,p_member,p_place,'read');

const solo=['service_role'] as const,escritura=(args:string,f:(c:Cambio,a:Fila)=>Promise<unknown>)=>({args:argumentos(args),pueden:solo,escribe:f});
export const vitrina:Area={
 nombre:'vitrina',tablas:[ofertas,acerca,eventos,historia,recibos,bitacora],
 funciones:{
  dir_owner_offer_write:escritura('p_actor:uuid p_member:uuid p_input:json',oferta),
  dir_owner_place_about_write:escritura('p_actor:uuid p_member:uuid p_input:json',escribeAcerca),
  dir_event_mutate:escritura('p_actor:uuid p_member:uuid p_input:json',evento),
  dir_admin_event_moderate:escritura('p_actor:uuid p_input:json',modera),
  dir_owner_offers_read:{args:argumentos('p_actor:uuid p_member:uuid p_place:uuid'),pueden:solo,antes:mio,lee:misOfertas},
  dir_owner_place_about_read:{args:argumentos('p_actor:uuid p_member:uuid p_place:uuid'),pueden:solo,antes:mio,lee:miAcerca},
  dir_events_owner_list:{args:argumentos('p_actor:uuid p_member:uuid p_place:uuid'),pueden:solo,antes:mio,lee:misEventos},
  dir_place_about_public:{args:argumentos('p_slug:texto'),pueden:solo,copias:['dir_places'],lee:acercaPublico},
  dir_place_offers_public:{args:argumentos('p_slug:texto'),pueden:solo,copias:['dir_places'],lee:ofertasPublicas},
  dir_place_events_public:{args:argumentos('p_slug:texto'),pueden:solo,copias:['dir_places'],lee:eventosDeLugar},
  dir_events_public:{args:argumentos('p_from:dia? p_province:texto? p_vertical:texto? p_limit:entero? p_offset:entero?'),pueden:solo,copias:['dir_places'],lee:cartelera},
  dir_admin_event_queue:{args:argumentos('p_filter:texto? p_limit:entero?'),pueden:solo,copias:['dir_places'],lee:cola},
 },
 // dir_account_erase_drafts takes away what is "about" the drafts of the account: it goes from here first, because on the closed table that deletion would stop it. Which ones: the same rule, asked of Supabase (996).
 antesDeOlvidar:(x,persona)=>x.llama('dir_account_draft_places',{p_user:persona}),
 olvida:async(c,persona,lugares)=>{
  for(const id of lugares as string[]){const a=await c.una(acerca,{place_id:id});if(a)await c.borra(acerca,a);}
  await olvidaRecibos(c,recibos,persona);
 },
};
