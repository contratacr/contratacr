import {autoriza,corta,entre,esPedido,maneja,texto,uuidDe,DIA} from '../directorio';
import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Fuera,type Lectura,type Tabla} from '../tipos';
import {saca} from '../valores';
import {hilos,mensajes} from './tablas';

// The conversations with a business (581 and 840 of Supabase) over D1. The notice of a new message is still written by Postgres, when the message gets there (dir_place_mirror_notice, 999): one per
// conversation, with its push, as dir_place_thread_notify does it.
const invalido=()=>new Falla('22023','Invalid message');
const DIRECCION=/(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|cr|io|co|info|biz|site|online|shop)(\/|\s|$))/i;
const vale=(s:string,max:number)=>entre(corta(s),1,max)&&!DIRECCION.test(corta(s));
const usada=()=>new Falla('22023','Action already used',{hint:'dir_message_reused'});
const limite=()=>new Falla('42501','Daily limit',{hint:'dir_message_limit'});

/** Places and whether somebody manages them: from their tables when `negocios` is here, and asked of Supabase while it is not. */
async function lugares(x:Fuera,por:'id'|'slug',valores:readonly string[]):Promise<Fila[]>{
 if(x.negocios)return x.negocios.lugares(por,valores);
 const out:Fila[]=[];for(let i=0;i<valores.length;i+=100)out.push(...await x.lee(`dir_places?${new URLSearchParams({select:'id,slug,name,status,claim_status',[por]:`in.(${valores.slice(i,i+100).join(',')})`})}`));return out;
}
/** Whether anybody manages it now (dir_place_messaging_ok). */
async function conEncargado(c:Cambio,lugar:string):Promise<boolean>{
 const t=c.busca('dir_place_managers');
 if(c.fuera.negocios&&t)return await c.cuenta(t,"t.place_id=?1 and t.status='active'",lugar)>0;
 return (await c.fuera.lee(`dir_place_managers?select=id&place_id=eq.${lugar}&status=eq.active&limit=1`)).length>0;
}
const recibe=async(c:Cambio,p:Fila|undefined)=>!!p&&p.status==='published'&&p.claim_status==='claimed'&&await conEncargado(c,String(p.id));
/** Sent with this action by this person, in any conversation. */
const conAccion=(c:Cambio,aid:string,actor:unknown)=>c.filas(mensajes,{action_id:aid,author_id:actor});
const enElDia=(c:Cambio,actor:unknown)=>c.cuenta(mensajes,'t.author_id=?1 and t.created_at>?2',actor,c.hace(DIA));
const mensaje=(c:Cambio,thread_id:unknown,action_id:string,sender:string,author_id:unknown,body:string)=>c.inserta(mensajes,{thread_id,action_id,sender,author_id,body});

async function envia(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 if(p_actor===null||!esPedido(p_input,'actionId','slug','kind','subject','body','alsoSlugs'))throw invalido();
 const aid=uuidDe(p_input,'actionId'),k=texto(p_input,'kind'),body=corta(texto(p_input,'body')??''),subj=corta(texto(p_input,'subject')??'')||null;
 if(!aid||(k!=='message'&&k!=='quote')||!vale(body,2000)||(subj!==null&&!vale(subj,120))||(k==='quote'&&subj===null))throw invalido();
 // Same action again: the same receipt. With another text it is another message.
 const antes=await conAccion(c,aid,p_actor);
 if(antes.some(m=>m.body!==body))throw usada();
 if(antes.length){
  const suyos=await c.filas(hilos,{sql:'t.id in(select value from json_each(?1))',valores:[JSON.stringify(antes.map(m=>m.thread_id))]}),de=await lugares(c.fuera,'id',suyos.map(h=>String(h.place_id)));
  return {replayed:true,threads:suyos.flatMap(h=>{const p=de.find(x=>x.id===h.place_id);return p?[{threadId:h.id,slug:p.slug,name:String(p.name)}]:[];}).sort((a,b)=>a.name.localeCompare(b.name,'es'))};
 }
 const slug=texto(p_input,'slug'),origen=slug===null?undefined:(await lugares(c.fuera,'slug',[slug]))[0];
 if(!await recibe(c,origen))throw new Falla('42501','Place does not take messages',{hint:'dir_message_unavailable'});
 if(await maneja(c.fuera,origen!.id,p_actor))throw new Falla('42501','Own place',{hint:'dir_message_own_place'});
 // 20 new conversations a day per person; 60 messages a day.
 if(await c.cuenta(hilos,"t.customer_id=?1 and t.created_by='customer' and t.created_at>?2",p_actor,c.hace(DIA))>=20||await enElDia(c,p_actor)>=60)throw limite();
 const destinos:Fila[]=[origen!],tambien=p_input.alsoSlugs===undefined?[]:p_input.alsoSlugs;
 if(!Array.isArray(tambien)||(k==='message'&&tambien.length)||tambien.length>4)throw invalido();
 if(tambien.length){
  const candidatos=await c.fuera.llama('dir_place_quote_candidates',{p_slug:origen!.slug,p_actor}) as {slug:string}[];
  for(const s of tambien){
   if(!candidatos.some(x=>x.slug===s))throw new Falla('22023','Not a candidate',{hint:'dir_message_candidate'});
   const p=(await lugares(c.fuera,'slug',[String(s)]))[0];if(!p||destinos.some(d=>d.id===p.id))throw invalido();destinos.push(p);
  }
 }
 // A general conversation is one per pair, and a message only has one destination; each quote is a new one. Nothing of these tables is read after the first one is written.
 const abierta=k==='message'?(await c.filas(hilos,{place_id:origen!.id,customer_id:p_actor,kind:'message'}))[0]:undefined;
 const threads=[];
 for(const p of destinos){
  let h:Fila;
  if(abierta)h=await c.cambia(hilos,abierta,{last_message_at:c.ahora,customer_read_at:c.ahora});
  else h=await c.inserta(hilos,{place_id:p.id,customer_id:p_actor,kind:k,subject:subj,request_group:k==='quote'?aid:null,created_by:'customer',customer_read_at:c.ahora});
  await mensaje(c,h.id,aid,'customer',p_actor,body);
  threads.push({threadId:h.id,slug:p.slug,name:p.name});
 }
 return {replayed:false,threads};
}
/** dir_place_thread_side. */
async function lado(c:Cambio,actor:unknown,id:unknown):Promise<{h:Fila;lado:'business'|'customer'}>{
 const h=await c.una(hilos,{id});if(!h)throw new Falla('P0002','Conversation not found');
 if(await maneja(c.fuera,h.place_id,actor))return {h,lado:'business'};
 if(h.customer_id===actor&&actor!==null)return {h,lado:'customer'};
 throw new Falla('42501','Not part of this conversation',{hint:'dir_message_not_party'});
}
async function responde(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 if(p_actor===null||!esPedido(p_input,'actionId','threadId','body'))throw invalido();
 const aid=uuidDe(p_input,'actionId'),tid=uuidDe(p_input,'threadId'),body=corta(texto(p_input,'body')??'');
 if(!aid||!tid||!vale(body,2000))throw invalido();
 const {h,lado:quien}=await lado(c,p_actor,tid),ya=(await c.filas(mensajes,{action_id:aid,thread_id:tid,author_id:p_actor}))[0];
 if(ya){if(ya.body!==body)throw usada();return {messageId:ya.id,replayed:true};}
 if(await enElDia(c,p_actor)>=(quien==='business'?300:60))throw limite();
 if(quien==='business'&&!['published','hidden','draft'].includes(String((await lugares(c.fuera,'id',[String(h.place_id)]))[0]?.status)))throw new Falla('42501','Place cannot answer',{hint:'dir_message_unavailable'});
 const m=await mensaje(c,tid,aid,quien,p_actor,body);
 await c.cambia(hilos,h,{last_message_at:c.ahora,[`${quien}_read_at`]:c.ahora});
 return {messageId:m.id,replayed:false,sender:quien};
}
/** A review, from its table when `resenas` is here (inside of the decision), and asked of Supabase while it is not. */
async function resena(c:Cambio,id:string):Promise<Fila|null>{
 const [estado]=await c.lee(['datos_areas'],['e'],"select estado c0 from datos_areas where area='resenas'");
 if(estado&&['d1','volviendo'].includes(String(estado.e)))return c.una(c.busca('dir_reviews') as Tabla,{id});
 const r=(await c.fuera.lee(`dir_reviews?select=id,place_id,author_id,rating,comment,moderation_status&id=eq.${id}`))[0];
 return r?{...r,rating:saca('numero',r.rating)}:null;
}
async function aQuienOpino(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 if(p_actor===null||!esPedido(p_input,'actionId','reviewId','body'))throw invalido();
 const aid=uuidDe(p_input,'actionId'),rid=uuidDe(p_input,'reviewId'),body=corta(texto(p_input,'body')??'');
 if(!aid||!rid||!vale(body,2000))throw invalido();
 const r=await resena(c,rid);if(!r)throw new Falla('P0002','Review not found');
 if(!await maneja(c.fuera,r.place_id,p_actor))throw new Falla('42501','Only the business',{hint:'dir_tool_not_manager'});
 if(r.author_id===null||r.author_id===p_actor||r.moderation_status!=='published')throw new Falla('42501','No private message for this review',{hint:'dir_message_no_author'});
 const abierta=(await c.filas(hilos,{place_id:r.place_id,review_id:r.id,kind:'review'}))[0],dichos=abierta?await c.filas(mensajes,{thread_id:abierta.id}):[];
 const ya=dichos.find(m=>m.action_id===aid&&m.author_id===p_actor);
 if(ya){if(ya.body!==body)throw usada();return {threadId:abierta!.id,messageId:ya.id,replayed:true};}
 // One private message per review until the author answers (no follow-up pressure).
 if(dichos.length&&!dichos.some(m=>m.sender==='customer'))throw new Falla('42501','Wait for the answer',{hint:'dir_message_wait'});
 const h=abierta?await c.cambia(hilos,abierta,{last_message_at:c.ahora,business_read_at:c.ahora})
  :await c.inserta(hilos,{place_id:r.place_id,customer_id:r.author_id,kind:'review',review_id:r.id,created_by:'business',business_read_at:c.ahora});
 const m=await mensaje(c,h.id,aid,'business',p_actor,body);
 return {threadId:h.id,messageId:m.id,replayed:false};
}
/** The first name only, as the business sees a customer. */
const pila=(nombre:unknown)=>corta(String(nombre??'').split(' ')[0]!)||'Cliente';
async function perfiles(x:Fuera,ids:readonly string[]):Promise<Map<unknown,unknown>>{
 const out=new Map<unknown,unknown>();for(let i=0;i<ids.length;i+=100)for(const p of await x.lee(`profiles?select=id,full_name&id=in.(${ids.slice(i,i+100).join(',')})`))out.set(p.id,p.full_name);return out;
}
/** Opening a conversation marks it read for that side: it writes. */
async function abre(c:Cambio,{p_actor,p_thread}:Fila):Promise<unknown>{
 const {h,lado:quien}=await lado(c,p_actor,p_thread),p=(await lugares(c.fuera,'id',[String(h.place_id)]))[0];
 const r=h.review_id===null?null:await resena(c,String(h.review_id)),dichos=await c.filas(mensajes,{thread_id:h.id},{orden:'t.created_at'});
 const cliente=quien==='business'?(await perfiles(c.fuera,[String(h.customer_id)])):null;
 await c.cambia(hilos,h,{[`${quien}_read_at`]:c.ahora});
 return {threadId:h.id,kind:h.kind,subject:h.subject,side:quien,placeSlug:p?.slug??null,placeName:p?.name??null,customerName:cliente?.has(h.customer_id)?pila(cliente.get(h.customer_id)):null,
  review:r?{rating:r.rating,comment:r.comment}:null,messages:dichos.map(m=>({id:m.id,sender:m.sender,body:m.body,at:m.created_at}))};
}
/** Rows of a table of this area, with what is encrypted opened. */
async function ve(x:Lectura,t:Tabla,resto:string,...valores:unknown[]):Promise<Fila[]>{
 const {results}=await x.db.prepare(`select t.* from ${t.en} t where ${resto}`).bind(...valores).all<Fila>();
 return x.abre(t,results.map(r=>Object.fromEntries(Object.entries(t.columnas).map(([k,c])=>[k,t.selladas?.includes(k)?r[k]:saca(c.tipo,r[k])]))));
}
async function lista(x:Lectura,{p_actor,p_side,p_place}:Fila):Promise<unknown>{
 if(p_actor===null||(p_side!=='customer'&&p_side!=='business'))throw new Falla('22023','Invalid list');
 const negocio=p_side==='business';if(negocio)await autoriza(x.fuera,p_actor,null,p_place,'read');
 const suyos=await ve(x,hilos,`t.${negocio?'place_id':'customer_id'}=?1 order by t.last_message_at desc`,negocio?p_place:p_actor);if(!suyos.length)return [];
 const ultimos=await ve(x,mensajes,'t.thread_id in(select value from json_each(?1)) and t.created_at=(select max(m.created_at) from datos_dir_place_thread_messages m where m.thread_id=t.thread_id)',JSON.stringify(suyos.map(h=>h.id)));
 const de=new Map((await lugares(x.fuera,'id',[...new Set(suyos.map(h=>String(h.place_id)))])).map(p=>[p.id,p])),nombres=negocio?await perfiles(x.fuera,[...new Set(suyos.map(h=>String(h.customer_id)))]):null,ultimo=new Map(ultimos.map(m=>[m.thread_id,{sender:m.sender,body:m.body}]));
 return suyos.flatMap(h=>{const p=de.get(h.place_id),leido=h[`${String(p_side)}_read_at`];return p?[{threadId:h.id,kind:h.kind,subject:h.subject,placeSlug:p.slug,placeName:p.name,customerName:nombres?pila(nombres.get(h.customer_id)):null,
  lastMessageAt:h.last_message_at,requestGroup:negocio?null:h.request_group,unread:leido===null||String(leido)<String(h.last_message_at),last:ultimo.get(h.id)??null}]:[];});
}

const escribe=(args:string,escribe:(c:Cambio,a:Fila)=>Promise<unknown>)=>({args:argumentos(args),pueden:['service_role'] as const,escribe});
export const buzon:Area={
 nombre:'buzon',tablas:[hilos,mensajes],
 funciones:{
  dir_place_message_send:escribe('p_actor:uuid p_input:json',envia),
  dir_place_message_reply:escribe('p_actor:uuid p_input:json',responde),
  dir_place_message_to_reviewer:escribe('p_actor:uuid p_input:json',aQuienOpino),
  dir_place_thread_read:escribe('p_actor:uuid p_thread:uuid',abre),
  dir_place_threads_list:{args:argumentos('p_actor:uuid p_side:texto p_place:uuid?'),pueden:['service_role'] as const,lee:lista},
 },
 // The keys of Postgres: the conversations of the account go with its profile. The engine takes them out before, because there the tables are closed.
 // Both are read before anything goes out: after a delete, the engine does not read that table again, so it does not go down by itself.
 olvida:async(c,persona)=>{
  const suyos=await c.filas(hilos,{customer_id:persona}),dichos=await c.filas(mensajes,{sql:'t.thread_id in(select value from json_each(?1))',valores:[JSON.stringify(suyos.map(h=>h.id))]});
  for(const m of dichos)await c.borra(mensajes,m);
  for(const h of suyos)await c.borra({...hilos,relaciones:[]},h);
 },
};
