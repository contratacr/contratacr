import {PUBLICO} from '../copias';
import type {Cambio} from '../decidir';
import {administra,BORRADO,corta,DIA,entre,esPedido,letras,limpio,NADIE,olvidaRecibos,permite,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Fuera,type Lectura} from '../tipos';
import {deLlegar} from './llegadas';
import {bitacora,conEnlace,denuncias,llegadas,MOTIVOS,preguntas as tabla,recibos,respuestas} from './tablas';

const TOPES={preguntas:5,delLugar:30,respuestas:20,porPregunta:3,denuncias:20},tope=(m:string,hint:string)=>new Falla('54000',m,{hint});
/** Whether the place is seen by everybody (dir_place_public), and its state. */
const lugar=async(c:Cambio,col:'id'|'slug',v:unknown)=>{const L=c.busca('dir_places')!.en;return (await c.lee([L],['id','open','status'],`select p.id c0,${PUBLICO} c1,p.status c2 from ${L} p where p.${col}=?1`,v))[0];};

/** dir_question_ask. The lock by person is the step: what is counted is counted again when it is saved. */
async function pregunta(c:Cambio,{p_actor,p_input}:Fila,maneja:unknown):Promise<unknown>{
 if(p_actor===null)throw new Falla('42501','Sign in to ask',{hint:'dir_qa_login'});
 const mal=()=>new Falla('22023','Invalid question'),quien=p_actor as string;if(!esPedido(p_input,'actionId','questionId','slug','body','authorName'))throw mal();
 const aid=uuidDe(p_input,'actionId'),qid=uuidDe(p_input,'questionId'),body=limpio(p_input,'body'),name=limpio(p_input,'authorName');
 if(!aid||!qid||!entre(body,5,300)||conEnlace(body)||!entre(name,2,80))throw mal();
 const prior=await recibo(c,recibos,quien,aid,p_input);if(prior)return prior;
 const p=await lugar(c,'slug',texto(p_input,'slug'));if(!p?.open||p.status!=='published')throw new Falla('P0002','Place unavailable');
 if((maneja as Set<string>).has(String(p.id)))throw new Falla('42501','Managers answer, they do not ask',{hint:'dir_qa_own_place'});
 if(await c.una(tabla,{id:qid}))throw new Falla('22023','Question id reused');
 if(await c.cuenta(tabla,'t.author_id=?1 and t.created_at>?2',quien,c.hace(DIA))>=TOPES.preguntas||await c.cuenta(tabla,'t.place_id=?1 and t.created_at>?2',p.id,c.hace(DIA))>=TOPES.delLugar)throw tope('Too many questions','dir_qa_cap');
 const q=await c.inserta(tabla,{id:qid,place_id:p.id,author_id:quien,author_name_snapshot:name,body}),result={questionId:q.id,status:q.status};
 await c.inserta(recibos,{actor_id:quien,action_id:aid,input:p_input,result});return result;
}
type Equipo={maneja:Set<string>;puede:boolean};
/** dir_answer_post */
async function responde(c:Cambio,{p_actor,p_member,p_input}:Fila,antes:unknown):Promise<unknown>{
 if(p_actor===null)throw new Falla('42501','Sign in to answer',{hint:'dir_qa_login'});
 const mal=()=>new Falla('22023','Invalid answer'),actor=p_actor as string,who=(p_member??p_actor) as string,{maneja,puede}=antes as Equipo;if(!esPedido(p_input,'actionId','answerId','questionId','body','authorName'))throw mal();
 const aid=uuidDe(p_input,'actionId'),id=uuidDe(p_input,'answerId'),qid=uuidDe(p_input,'questionId'),body=limpio(p_input,'body'),name=limpio(p_input,'authorName');
 if(!aid||!id||!qid||!entre(body,1,500)||conEnlace(body)||!entre(name,2,80))throw mal();
 const prior=await recibo(c,recibos,who,aid,p_input);if(prior)return prior;
 const q=await c.una(tabla,{id:qid});if(!q||q.status!=='published'||!(await lugar(c,'id',q.place_id))?.open)throw new Falla('P0002','Question not found');
 const owner=maneja.has(String(q.place_id));
 if(p_member!==null&&p_member!==actor){
  if(!owner)throw new Falla('42501','Only the business team answers as the business',{hint:'dir_tool_not_manager'});
  if(!puede)throw new Falla('42501','Role does not allow public answers',{hint:'dir_tool_role'});
 }
 if(q.author_id===who)throw new Falla('42501','Cannot answer your own question',{hint:'dir_qa_own_question'});
 if(await c.una(respuestas,{id}))throw new Falla('22023','Answer id reused');
 if(await c.cuenta(respuestas,'t.author_id=?1 and t.created_at>?3 and coalesce(t.member_id,?1)=?2',actor,who,c.hace(DIA))>=TOPES.respuestas||await c.cuenta(respuestas,'t.question_id=?1 and t.author_id=?2 and coalesce(t.member_id,?2)=?3',qid,actor,who)>=TOPES.porPregunta)throw tope('Too many answers','dir_qa_cap');
 const a=await c.inserta(respuestas,{id,question_id:qid,author_id:actor,member_id:p_member,author_name_snapshot:name,is_owner:owner,body}),result={answerId:a.id,isOwner:a.is_owner,status:a.status};
 await c.inserta(recibos,{actor_id:who,action_id:aid,input:p_input,result});return result;
}
/** dir_qa_flag_create */
async function denuncia(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 if(p_actor===null)throw new Falla('42501','Sign in to report',{hint:'dir_qa_login'});
 const mal=()=>new Falla('22023','Invalid report');if(!esPedido(p_input,'flagId','targetKind','targetId','reason','message'))throw mal();
 const id=uuidDe(p_input,'flagId'),target=uuidDe(p_input,'targetId'),kind=texto(p_input,'targetKind'),reason=texto(p_input,'reason'),message=corta(texto(p_input,'message')??'')||null,long=letras(message??'');
 if(!id||!target||(kind!=='question'&&kind!=='answer')||!MOTIVOS.includes(reason??'')||(reason==='other'&&long<5)||long>500)throw mal();
 const x=await c.una(kind==='question'?tabla:respuestas,{id:target}),up=x?.status!=='published'?null:kind==='question'?x:await c.una(tabla,{id:x.question_id});
 if(up?.status!=='published')throw new Falla('P0002','Not found');if(x!.author_id===p_actor)throw new Falla('42501','Cannot report your own text',{hint:'dir_flag_own_review'});
 if(await c.una(denuncias,{target_kind:kind,target_id:target,reporter_id:p_actor}))return {ok:true};
 if(await c.cuenta(denuncias,'t.reporter_id=?1 and t.created_at>?2',p_actor,c.hace(DIA))>=TOPES.denuncias)throw tope('Too many reports','dir_flag_cap');
 if(await c.una(denuncias,{id}))throw new Falla('22023','Flag id reused');
 await c.inserta(denuncias,{id,target_kind:kind,target_id:target,reporter_id:p_actor,reason,message});return {ok:true};
}
/** dir_admin_qa_moderate */
async function modera(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid moderation');if(p_actor===null||!esPedido(p_input,'actionId','targetKind','targetId','decision','reason','expectedStatus'))throw mal();
 const actor=p_actor as string,aid=uuidDe(p_input,'actionId'),target=uuidDe(p_input,'targetId'),kind=texto(p_input,'targetKind'),dec=texto(p_input,'decision'),why=corta(texto(p_input,'reason')??''),seen=texto(p_input,'expectedStatus');
 if(!aid||!target||(kind!=='question'&&kind!=='answer')||!['hide','restore','dismiss'].includes(dec??'')||!['published','hidden'].includes(seen??'')||!entre(why,3,1000))throw mal();
 const prior=await recibo(c,recibos,actor,aid,p_input);if(prior)return prior;
 const t=kind==='question'?tabla:respuestas,x=await c.una(t,{id:target});if(!x)throw new Falla('P0002','Not found');const place=kind==='question'?x.place_id:(await c.una(tabla,{id:x.question_id}))!.place_id;
 if(x.author_id===actor)throw new Falla('42501','Cannot moderate your own text',{hint:'dir_review_self_moderation'});if(x.status!==seen)throw new Falla('PT409','Changed');
 const next=dec==='hide'?'hidden':dec==='restore'?'published':x.status;if(dec!=='dismiss'&&next===x.status)throw new Falla('22023','Nothing to change');
 const open=await c.filas(denuncias,{target_kind:kind,target_id:target,status:'open'});
 if(dec!=='dismiss'){c.marcas.add('modera');await c.cambia(t,x,{status:next,moderation_reason:why,moderated_by:actor,moderated_at:c.ahora});c.marcas.delete('modera');}
 for(const f of open)await c.cambia(denuncias,f,{status:dec==='hide'?'upheld':'dismissed',resolved_by:actor,resolved_at:c.ahora});
 await c.inserta(bitacora,{actor_id:actor,action_id:aid,kind,target_id:target,place_id:place,decision:dec,reason:why,before:{status:x.status},after:{status:next}});
 const result={targetKind:kind,targetId:target,status:next};await c.inserta(recibos,{actor_id:actor,action_id:aid,input:p_input,result});return result;
}
/** dir_place_questions_public */
async function publicas(x:Lectura,{p_slug}:Fila):Promise<unknown>{
 const donde=`(select p.id from ${x.en('dir_places')} p where p.slug=?1 and ${PUBLICO})`,last=`select q.id from ${tabla.en} q where q.place_id=${donde} and q.status='published' order by q.created_at desc,q.id desc limit 30`;
 const [n,qs,as]=await x.db.batch<Fila>([x.db.prepare(`select ${donde} id,(select count(*) from ${tabla.en} q where q.place_id=${donde} and q.status='published') n`).bind(p_slug),
  x.db.prepare(`select q.id,q.author_name_snapshot name,q.body,q.created_at from ${tabla.en} q where q.id in(${last}) order by q.created_at desc,q.id desc`).bind(p_slug),
  x.db.prepare(`select a.question_id,a.id,a.author_name_snapshot name,a.body,a.is_owner,a.created_at from ${respuestas.en} a where a.question_id in(${last}) and a.status='published' order by a.is_owner desc,a.created_at,a.id`).bind(p_slug)]);
 if(n!.results[0]!.id===null)return null;
 return {total:n!.results[0]!.n,items:qs!.results.map(q=>({id:q.id,name:q.name,body:q.body,createdAt:q.created_at,answers:as!.results.filter(a=>a.question_id===q.id).map(a=>({id:a.id,name:a.name,body:a.body,isOwner:a.is_owner===1,createdAt:a.created_at}))}))};
}
/** dir_admin_qa_queue */
async function cola(x:Lectura,{p_filter,p_limit}:Fila):Promise<unknown>{
 const most=Math.min(Math.max(Number(p_limit??50),1),200),filter=p_filter??'flagged';
 const of=(kind:string)=>{const en=kind==='question'?tabla.en:respuestas.en,flagged=`exists(select 1 from ${denuncias.en} f where f.target_kind='${kind}' and f.target_id=t.id and f.status='open')`;
  // Each one by its own index: what is reported is found from the reports.
  const w=filter==='flagged'?`t.id in(select f.target_id from ${denuncias.en} f where f.target_kind='${kind}' and f.status='open') and ${flagged}`:filter==='hidden'?"t.status='hidden'":'t.created_at>?2';
  return kind==='question'?`select 'question' kind,t.id,t.place_id,t.author_id,t.author_name_snapshot name,t.body,0 is_owner,t.status,t.moderation_reason reason,t.created_at at,null question from ${en} t where ${w}`
   :`select 'answer',t.id,q.place_id,t.author_id,t.author_name_snapshot,t.body,t.is_owner,t.status,t.moderation_reason,t.created_at,q.body from ${en} t cross join ${tabla.en} q on q.id=t.question_id where ${w}`;};
 const part=(kind:string)=>`select * from(${of(kind)} order by t.created_at desc limit ?1)`,q=x.db.prepare(`select i.*,p.slug,p.name place from(${part('question')} union all ${part('answer')}) i join ${x.en('dir_places')} p on p.id=i.place_id order by i.at desc limit ?1`);
 const {results}=await(filter==='flagged'||filter==='hidden'?q.bind(most):q.bind(most,new Date(Date.parse(x.ahora)-30*DIA).toISOString())).all<Fila>();if(!results.length)return [];
 const {results:fs}=await x.db.prepare(`select f.* from json_each(?1) j cross join ${denuncias.en} f where f.target_kind=j.value->>'$[0]' and f.target_id=j.value->>'$[1]' and f.status='open' order by f.created_at`).bind(JSON.stringify(results.map(i=>[i.kind,i.id]))).all<Fila>(),flags=await x.abre(denuncias,fs);
 return results.map(i=>({targetKind:i.kind,targetId:i.id,slug:i.slug,placeName:i.place,authorId:i.author_id,name:i.name,body:i.body,isOwner:i.is_owner===1,status:i.status,reason:i.reason,createdAt:i.at,question:i.question,
  flags:flags.filter(f=>f.target_kind===i.kind&&f.target_id===i.id).map(f=>({reason:f.reason,message:f.message,at:f.created_at}))}));
}

export const preguntas:Area={
 nombre:'preguntas',tablas:[tabla,respuestas,denuncias,recibos,bitacora,llegadas],
 funciones:{
  dir_question_ask:{args:argumentos('p_actor:uuid p_input:json'),pueden:['service_role'],copias:['dir_places'],antes:(x,{p_actor})=>administra(x,p_actor),escribe:pregunta},
  dir_answer_post:{args:argumentos('p_actor:uuid p_member:uuid p_input:json'),pueden:['service_role'],copias:['dir_places'],escribe:responde,
   antes:async(x:Fuera,{p_actor,p_member}):Promise<Equipo>=>({maneja:await administra(x,p_actor),puede:typeof p_member==='string'&&typeof p_actor==='string'&&p_member!==p_actor?await permite(x,p_member,p_actor,'listing.publish'):true})},
  dir_qa_flag_create:{args:argumentos('p_actor:uuid p_input:json'),pueden:['service_role'],escribe:denuncia},
  dir_admin_qa_moderate:{args:argumentos('p_actor:uuid p_input:json'),pueden:['service_role'],escribe:modera},
  dir_place_questions_public:{args:argumentos('p_slug:texto'),pueden:['service_role'],copias:['dir_places'],lee:publicas},
  dir_admin_qa_queue:{args:argumentos('p_filter:texto? p_limit:entero?'),pueden:['service_role'],copias:['dir_places'],lee:cola},
  ...deLlegar,
 },
 // dir_claims_end_with_account and dir_account_erase_flags. What a person said leaves; what a business answered stays, with the name of the business.
 antesDeOlvidar:async(x,persona)=>(await x.lee(`profiles?select=full_name&id=eq.${persona}`))[0]?.full_name??null,
 olvida:async(c,persona,name)=>{
  const gone={status:'hidden',author_name_snapshot:NADIE,body:BORRADO},erase=async(t:typeof tabla,x:Fila)=>{if(x.status!=='hidden'||x.author_name_snapshot!==NADIE||x.body!==BORRADO)await c.cambia(t,x,{...gone,moderation_reason:x.status==='hidden'?x.moderation_reason:NADIE});};
  const qs=await c.filas(tabla,{author_id:persona}),as=await c.filas(respuestas,{sql:'t.author_id=?1 and t.member_id is null and t.is_owner=0',valores:[persona]}),flags=await c.filas(denuncias,{reporter_id:persona});
  const shown=[...corta(String(name??''))].slice(0,80).join(''),mine=name===null?[]:await c.filas(respuestas,{sql:'(t.member_id=?1 or(t.author_id=?1 and t.member_id is null)) and t.is_owner=1 and t.author_name_snapshot=?2',valores:[persona,shown]});
  const of=new Map<unknown,unknown>();for(const a of mine)of.set(a.id,(await c.una(tabla,{id:a.question_id}))!.place_id);
  const ids=[...new Set(of.values())].map(String),sus=!ids.length?[]:c.fuera.negocios?await c.fuera.negocios.lugares('id',ids):await c.fuera.lee(`dir_places?select=id,name&id=in.(${ids.join(',')})`);
  const names=new Map(sus.map(p=>[p.id,[...String(p.name)].slice(0,80).join('')]));
  for(const q of qs)await erase(tabla,q);for(const a of as)await erase(respuestas,a);
  for(const a of mine){const n=names.get(of.get(a.id));if(n&&n!==a.author_name_snapshot)await c.cambia(respuestas,a,{author_name_snapshot:n});}
  for(const f of flags)await c.cambia(denuncias,f,{reporter_id:null,message:f.status==='open'?f.message:null});
  await olvidaRecibos(c,recibos,persona);
  // Where the account has been goes with it, as the foreign key does there.
  for(const v of await c.filas(llegadas,{user_id:persona}))await c.borra(llegadas,v);
 },
};
