import {PUBLICO} from '../copias';
import type {Cambio} from '../decidir';
import {administra,BORRADO,corta,derivado,DIA,entre,enTexto,esPedido,letras,limpio,NADIE,olvidaRecibos,permite,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Fuera,type Lectura} from '../tipos';
import {hora,intentaUuid} from '../valores';
import {bitacora,conDireccion,conEnlace,denuncias,historia,MOTIVOS,recibos,resenas as tabla,votos} from './tablas';

const HUELLA=/^[a-f0-9]{64}$/,TOPES={resenas:10,denuncias:20,votos:60},tope=(m:string,hint:string)=>new Falla('54000',m,{hint});
const esObjeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
/** A number that has to be there as a number. What is missing is null, and Postgres lets it go on. */
const numero=(o:Fila,k:string,error:()=>Falla)=>{if(!Object.hasOwn(o,k))return null;if(typeof o[k]!=='number')throw error();return o[k] as number;};
const entero=(o:Fila,k:string,error:()=>Falla)=>{const n=numero(o,k,error);if(n!==null&&(!Number.isInteger(n)||n<0||n>2_147_483_647))throw error();return n;};
const lugar=async(c:Cambio,col:'id'|'slug',v:unknown)=>{const L=c.busca('dir_places')!.en;return (await c.lee([L],['id','slug','open'],`select p.id c0,p.slug c1,${PUBLICO} c2 from ${L} p where p.${col}=?1`,v))[0];};
const sha=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const guardaRecibo=(c:Cambio,actor:string,accion:string,input:unknown,result:Fila)=>c.inserta(recibos,{actor_id:actor,action_id:accion,input,result});

type Quien={maneja:Set<string>;contacto:Fila|null};
/** dir_review_submit. A visitor writes with the contact that they made: the review is of that contact. */
async function escribe(c:Cambio,{p_actor,p_input}:Fila,antes:unknown):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid review'),{maneja,contacto}=antes as Quien;if(!esPedido(p_input,'actionId','reviewId','slug','revision','rating','comment','authorName','contactId','visitorHash'))throw mal();
 const rating=numero(p_input,'rating',mal),rev=entero(p_input,'revision',mal),aid=uuidDe(p_input,'actionId'),rid=uuidDe(p_input,'reviewId'),msg=limpio(p_input,'comment'),nm=limpio(p_input,'authorName');
 if(!aid||!rid||(rating!==null&&(rating<0.5||rating>5||rating*2!==Math.floor(rating*2)))||!entre(msg,1,300)||conEnlace(msg)||!entre(nm,2,80))throw mal();
 const pideContacto=()=>new Falla('42501','Guest reviews need a registered contact',{hint:'dir_review_contact_required'}),cid=uuidDe(p_input,'contactId'),vh=texto(p_input,'visitorHash');let who:string;
 if(p_actor===null){if(!cid||!HUELLA.test(vh??''))throw pideContacto();who=derivado(cid,'guest');}
 else{if(Object.hasOwn(p_input,'contactId')||Object.hasOwn(p_input,'visitorHash'))throw mal();who=p_actor as string;}
 const prior=await recibo(c,recibos,who,aid,p_input);if(prior)return prior;
 const p=await lugar(c,'slug',texto(p_input,'slug'));if(!p?.open)throw new Falla('P0002','Place unavailable');
 if(p_actor!==null&&maneja.has(String(p.id)))throw new Falla('42501','Managers cannot review their own place',{hint:'dir_review_own_place'});
 let r:Fila|null;
 if(p_actor===null){
  if(!contacto||contacto.place_id!==p.id||contacto.visitor_hash!==vh||hora(contacto.created_at)<c.hace(90*DIA))throw pideContacto();
  // Each one by its own index.
  const mine=[...await c.filas(tabla,{guest_contact_id:cid}),...await c.filas(tabla,{place_id:p.id,guest_visitor_hash:vh})].sort((a,b)=>String(a.created_at)<String(b.created_at)?-1:1);r=mine[0]??null;
 }else r=await c.una(tabla,{author_id:p_actor,place_id:p.id});
 const cambio=()=>new Falla('PT409','Review changed');
 if(!r){
  if(rev!==null&&rev!==0)throw cambio();if(await c.una(tabla,{id:rid}))throw new Falla('22023','Review id reused');
  if(p_actor!==null&&await c.cuenta(tabla,'t.author_id=?1 and t.created_at>?2',p_actor,c.hace(DIA))>=TOPES.resenas)throw tope('Too many reviews','dir_review_cap');
  r=await c.inserta(tabla,{id:rid,place_id:p.id,author_id:p_actor,guest_contact_id:p_actor===null?cid:null,guest_visitor_hash:p_actor===null?vh:null,author_name_snapshot:nm,rating,comment:msg});
 }else{
  if(r.id!==rid||(rev!==null&&r.revision!==rev)||(p_actor===null&&r.guest_contact_id!==cid))throw cambio();
  r=await c.cambia(tabla,r,{rating,comment:msg,author_name_snapshot:nm,revision:Number(r.revision)+1});
 }
 const result={reviewId:r.id,revision:r.revision,status:r.moderation_status};await guardaRecibo(c,who,aid,p_input,result);return result;
}
/** dir_review_moderate */
async function modera(c:Cambio,{p_actor,p_input}:Fila):Promise<Fila>{
 const mal=()=>new Falla('22023','Invalid moderation');if(p_actor===null||!esPedido(p_input,'actionId','reviewId','target','status','reason'))throw mal();
 const actor=p_actor as string,aid=uuidDe(p_input,'actionId'),rid=uuidDe(p_input,'reviewId'),tgt=texto(p_input,'target'),st=texto(p_input,'status'),why=corta(texto(p_input,'reason')??'')||null,long=letras(why??'');
 if(!aid||!rid||(tgt!=='review'&&tgt!=='reply')||(st!=='published'&&st!=='hidden')||(st==='hidden'&&long<3)||long>500)throw mal();
 const prior=await recibo(c,recibos,actor,aid,p_input);if(prior)return prior as Fila;
 const r=await c.una(tabla,{id:rid});if(!r)throw new Falla('P0002','Review not found');
 if(r.author_id===actor||r.owner_reply_by===actor)throw new Falla('42501','Cannot moderate your own text',{hint:'dir_review_self_moderation'});
 if(tgt==='reply'&&r.owner_reply===null)throw new Falla('P0002','No reply to moderate');if((tgt==='review'?r.moderation_status:r.owner_reply_status)===st)throw new Falla('22023','Nothing to change');
 c.marcas.add('modera');const x=await c.cambia(tabla,r,{...tgt==='review'?{moderation_status:st}:{owner_reply_status:st},moderation_reason:why??r.moderation_reason,moderated_by:actor,moderated_at:c.ahora});c.marcas.delete('modera');
 const result={reviewId:rid,status:x.moderation_status,ownerReplyStatus:x.owner_reply_status};await guardaRecibo(c,actor,aid,p_input,result);return result;
}
/** dir_admin_review_moderate */
async function decideEquipo(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid moderation');if(p_actor===null||!esPedido(p_input,'actionId','reviewId','target','decision','reason','expectedStatus'))throw mal();
 const actor=p_actor as string,aid=uuidDe(p_input,'actionId'),rid=uuidDe(p_input,'reviewId'),tgt=texto(p_input,'target'),dec=texto(p_input,'decision'),why=corta(texto(p_input,'reason')??''),seen=texto(p_input,'expectedStatus');
 if(!aid||!rid||(tgt!=='review'&&tgt!=='reply')||!['hide','restore','dismiss'].includes(dec??'')||!['published','hidden'].includes(seen??'')||!entre(why,3,1000))throw mal();
 const prior=await recibo(c,recibos,actor,aid,p_input);if(prior)return prior;
 const r=await c.una(tabla,{id:rid});if(!r)throw new Falla('P0002','Review not found');if(tgt==='reply'&&r.owner_reply===null)throw new Falla('P0002','No reply to moderate');
 const cur=tgt==='review'?r.moderation_status:r.owner_reply_status;if(cur!==seen||(dec==='hide'&&cur==='hidden')||(dec==='restore'&&cur==='published'))throw new Falla('PT409','Review changed');
 const open=await c.filas(denuncias,{review_id:rid,status:'open'}),before={status:r.moderation_status,replyStatus:r.owner_reply_status,openFlags:open.length};let now={status:r.moderation_status,ownerReplyStatus:r.owner_reply_status} as Fila;
 if(dec!=='dismiss')now=await modera(c,{p_actor:actor,p_input:{actionId:derivado(aid,'moderate'),reviewId:rid,target:tgt,status:dec==='hide'?'hidden':'published',reason:why}});
 for(const f of open)await c.cambia(denuncias,f,{status:dec==='hide'?'upheld':'dismissed',resolved_by:actor,resolved_at:c.ahora,resolution_action:aid});
 const after={reviewId:rid,status:now.status,replyStatus:now.ownerReplyStatus,flagsClosed:open.length};
 await c.inserta(bitacora,{actor_id:actor,action_id:aid,kind:tgt,target_id:rid,place_id:r.place_id,decision:dec,reason:why,before,after});await guardaRecibo(c,actor,aid,p_input,after);return after;
}
const noEsta=()=>new Falla('P0002','Review not found');
/** dir_review_reply: the first one, without changes. */
async function contesta(c:Cambio,{p_actor,p_input}:Fila,maneja:unknown):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid reply');if(p_actor===null||!esObjeto(p_input))throw mal();const actor=p_actor as string,aid=uuidDe(p_input,'actionId'),rid=uuidDe(p_input,'reviewId'),txt=corta(texto(p_input,'reply')??'');
 if(!aid||!rid||!entre(txt,1,1000)||conDireccion(txt)||!esPedido(p_input,'actionId','reviewId','reply'))throw mal();
 const prior=await recibo(c,recibos,actor,aid,p_input);if(prior)return prior;const r=await c.una(tabla,{id:rid});if(r?.moderation_status!=='published')throw noEsta();
 if(!(maneja as Set<string>).has(String(r.place_id)))throw new Falla('42501','Only the place manager replies');if(r.author_id===actor)throw new Falla('42501','Cannot reply to your own review');
 if(r.owner_reply!==null)throw new Falla('23505','Already replied',{hint:'dir_review_reply_exists'});
 const x=await c.cambia(tabla,r,{owner_reply:txt,owner_reply_by:actor,owner_reply_at:c.ahora,owner_reply_status:'published'}),result={reviewId:rid,ownerReplyStatus:x.owner_reply_status,ownerReplyAt:x.owner_reply_at};
 await guardaRecibo(c,actor,aid,p_input,result);return result;
}
type Equipo={maneja:Set<string>;puede:boolean};
/** dir_review_reply_write */
async function contestaOCambia(c:Cambio,{p_actor,p_member,p_input}:Fila,antes:unknown):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid reply');if(p_actor===null||!esPedido(p_input,'actionId','reviewId','reply','replyRevision'))throw mal();
 const actor=p_actor as string,who=(p_member??p_actor) as string,{maneja,puede}=antes as Equipo,rev=entero(p_input,'replyRevision',mal),aid=uuidDe(p_input,'actionId'),rid=uuidDe(p_input,'reviewId'),txt=corta(texto(p_input,'reply')??'');
 if(!aid||!rid||!entre(txt,1,1000)||conDireccion(txt))throw mal();const prior=await recibo(c,recibos,who,aid,p_input);if(prior)return prior;
 const r=await c.una(tabla,{id:rid});if(r?.moderation_status!=='published')throw noEsta();
 if(!maneja.has(String(r.place_id)))throw new Falla('42501','Only the place manager replies',{hint:'dir_reply_not_manager'});if(!puede)throw new Falla('42501','Role does not allow public replies',{hint:'dir_reply_role'});
 if(r.author_id!==null&&(r.author_id===actor||r.author_id===who))throw new Falla('42501','Cannot reply to your own review',{hint:'dir_reply_not_manager'});
 const cambio=()=>new Falla('PT409','Reply changed');let x:Fila;
 if(r.owner_reply===null){if(rev!==null&&rev!==0)throw cambio();x=await c.cambia(tabla,r,{owner_reply:txt,owner_reply_by:who,owner_reply_at:c.ahora,owner_reply_status:'published',owner_reply_revision:1});}
 else{
  const cur=Number(r.owner_reply_revision??1);if(rev!==null&&rev!==cur)throw cambio();if(r.owner_reply===txt)throw new Falla('22023','Nothing to change');
  // One of before there was a history keeps its first text.
  if(!await c.una(historia,{review_id:rid,revision:cur}))await c.inserta(historia,{review_id:rid,revision:cur,reply:r.owner_reply,edited_by:r.owner_reply_by,member_id:null,action_id:derivado(rid,`reply-${cur}`),at:r.owner_reply_at});
  c.marcas.add('edita');x=await c.cambia(tabla,r,{owner_reply:txt,owner_reply_revision:cur+1});c.marcas.delete('edita');
 }
 await c.inserta(historia,{review_id:rid,revision:x.owner_reply_revision,reply:txt,edited_by:who,member_id:p_member,action_id:aid});
 const result={reviewId:rid,replyRevision:x.owner_reply_revision,ownerReplyStatus:x.owner_reply_status};await guardaRecibo(c,who,aid,p_input,result);return result;
}
/** dir_review_flag_create */
async function denuncia(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid flag');if(!esPedido(p_input,'flagId','reviewId','reason','message','visitorHash'))throw mal();
 const fid=uuidDe(p_input,'flagId'),rid=uuidDe(p_input,'reviewId'),vh=texto(p_input,'visitorHash'),reason=texto(p_input,'reason'),message=limpio(p_input,'message')||null,long=letras(message??'');
 if(!fid||!rid||!MOTIVOS.includes(reason??'')||long>500||(reason==='other'&&long<5)||(p_actor===null)===(vh===null)||(vh!==null&&!HUELLA.test(vh)))throw mal();
 const who=(p_actor??vh) as string,input_hash=await sha(enTexto({who,review:rid,reason,message})),prior=await c.una(denuncias,{id:fid});if(prior){if(prior.input_hash!==input_hash)throw new Falla('22023','Flag id reused');return {ok:true};}
 const r=await c.una(tabla,{id:rid});if(r?.moderation_status!=='published'||!(await lugar(c,'id',r.place_id))?.open)throw noEsta();
 if(p_actor!==null&&r.author_id===p_actor)throw new Falla('42501','Cannot flag your own review',{hint:'dir_flag_own_review'});
 if(await c.una(denuncias,p_actor!==null?{review_id:rid,reporter_id:p_actor}:{review_id:rid,visitor_hash:vh}))return {ok:true};
 if(await c.cuenta(denuncias,'coalesce(t.reporter_id,t.visitor_hash)=?1 and t.created_at>?2',who,c.hace(DIA))>=TOPES.denuncias)throw tope('Too many flags','dir_flag_cap');
 await c.inserta(denuncias,{id:fid,review_id:rid,reporter_id:p_actor,visitor_hash:vh,reason,message,input_hash});return {ok:true};
}
/** The votes of today on reviews of professionals: counted here when `resenas_pro` is here (the mirror is behind), and otherwise what Supabase said before deciding. */
async function dePerfiles(c:Cambio,persona:unknown,alla:number):Promise<number>{
 const [a]=await c.lee(['datos_areas'],['estado'],"select estado c0 from datos_areas where area='resenas_pro'");
 return a?.estado==='d1'||a?.estado==='volviendo'?c.cuenta(c.busca('review_helpful_votes')!,'t.voter_id=?1 and t.created_at>?2',persona,c.hace(DIA)):alla;
}
/** dir_review_helpful_vote. The sixty of a day are also of the reviews of professionals, that are in Supabase. */
async function vota(c:Cambio,{p_actor,p_slug,p_review_id,p_helpful}:Fila,antes:unknown):Promise<unknown>{
 if(p_actor===null)throw new Falla('42501','Sign in to vote',{hint:'review_vote_login'});if(p_review_id===null||p_helpful===null)throw new Falla('22023','Invalid vote');const {maneja,otros}=antes as {maneja:Set<string>;otros:number};
 const r=await c.una(tabla,{id:p_review_id}),p=r?.moderation_status==='published'?await lugar(c,'id',r.place_id):undefined;if(!p?.open||p.slug!==p_slug)throw new Falla('P0002','Not found');
 if(r!.author_id===p_actor)throw new Falla('42501','Own review',{hint:'review_vote_own'});if(maneja.has(String(p.id)))throw new Falla('42501','Own place',{hint:'review_vote_self'});
 const v=await c.una(votos,{review_id:p_review_id,voter_id:p_actor});let n=await c.cuenta(votos,'t.review_id=?1 and t.active=1',p_review_id);
 if(p_helpful&&!v){if(await c.cuenta(votos,'t.voter_id=?1 and t.created_at>?2',p_actor,c.hace(DIA))+await dePerfiles(c,p_actor,otros)>=TOPES.votos)throw tope('Too many votes','review_vote_cap');await c.inserta(votos,{review_id:p_review_id,voter_id:p_actor});n++;}
 else if(v&&v.active!==p_helpful){await c.cambia(votos,v,{active:p_helpful,updated_at:c.ahora});n+=p_helpful?1:-1;}
 return {reviewId:p_review_id,helpful:n,votedByMe:p_helpful};
}

// What is read. A business of the page is found once; only the rows that are given are read, by their index.
const R=tabla.en,donde=(x:Lectura)=>`(select p.id from ${x.en('dir_places')} p where p.slug=?1 and ${PUBLICO})`,CAMPOS='r.id,r.author_name_snapshot name,r.rating,r.comment,r.author_id is null guest,r.created_at,r.revision,r.owner_reply reply,r.owner_reply_at reply_at,r.owner_reply_status reply_status,r.owner_reply_revision reply_revision';
const EDITADA=`(select h.at from ${historia.en} h where h.review_id=r.id and h.revision=r.owner_reply_revision)`;
/** The average of what is published, as numeric does: half away from zero. In whole numbers: twice the stars. */
const resumenDe=(DONDE:string,mas='')=>`select ${DONDE} id,count(*) n,cast(total(r.rating*2) as integer) s${mas} from ${R} r where r.place_id=${DONDE} and r.moderation_status='published'`;
const resumen=(x:Fila)=>{const n=Number(x.n),s=Number(x.s);return {average:n?Math.floor((s*100+n)/(2*n))/100:null,count:n};};
const publica=(r:Fila)=>{const edited=Number(r.reply_revision??1)>1;return {id:r.id,name:r.name,rating:r.rating,comment:r.comment,guest:r.guest===1,createdAt:r.created_at,edited:Number(r.revision)>1,ownerReply:r.reply_status==='published'?{text:r.reply,at:r.reply_at,edited,editedAt:edited?r.edited_at:null}:null};};
const sinCursor=()=>new Falla('22023','Invalid cursor');
/** dir_place_reviews_public */
async function publicas(x:Lectura,{p_slug,p_after}:Fila):Promise<unknown>{
 let at:string|null=null,id:string|null=null;const malo=p_after!==null&&(()=>{const o=esObjeto(p_after)?p_after:{};id=intentaUuid(texto(o,'id'));try{at=hora(texto(o,'at'));}catch{at=null;}return !at||!id;})();
 const DONDE=donde(x),q=`select ${CAMPOS},${EDITADA} edited_at from ${R} r where r.place_id=${DONDE} and r.moderation_status='published'${p_after!==null&&!malo?' and (r.created_at,r.id)<(?2,?3)':''} order by r.created_at desc,r.id desc limit 21`;
 const [s,l]=await x.db.batch<Fila>([x.db.prepare(resumenDe(DONDE)).bind(p_slug),x.db.prepare(q).bind(...p_after!==null&&!malo?[p_slug,at,id]:[p_slug])]);if(s!.results[0]!.id===null)return null;if(malo)throw sinCursor();
 const items=l!.results.slice(0,20).map(publica),last=l!.results[19];return {summary:resumen(s!.results[0]!),items,nextCursor:l!.results.length>20?{at:last!.created_at,id:last!.id}:null};
}
/** dir_place_reviews_sorted */
async function ordenadas(x:Lectura,{p_slug,p_sort,p_after,p_actor}:Fila):Promise<unknown>{
 const sort=x.dados.has('p_sort')?p_sort:'recientes',bad=!['recientes','mejor','peor','utiles'].includes(String(sort)),sinDecir=esObjeto(p_after)&&!Object.hasOwn(p_after,'offset'),off=p_after===null||sinDecir?0:esObjeto(p_after)&&typeof p_after.offset==='number'&&Number.isInteger(p_after.offset)&&p_after.offset>=0&&p_after.offset<=10_000?p_after.offset:-1;
 const N=`(select count(*) from ${votos.en} v where v.review_id=r.id and v.active=1)`,by={mejor:'r.rating desc,',peor:'r.rating,',utiles:`${N} desc,`}[String(sort)]??'';
 const DONDE=donde(x),page=`select r.id from ${R} r where r.place_id=${DONDE} and r.moderation_status='published' order by ${by}r.created_at desc,r.id desc limit 21 offset ?2`;
 const [s,l]=await x.db.batch<Fila>([x.db.prepare(resumenDe(DONDE,`,exists(select 1 from ${x.en('dir_place_managers')} m where m.place_id=${DONDE} and m.user_id=?2 and m.status='active') maneja`)).bind(p_slug,p_actor),
  x.db.prepare(`select ${CAMPOS},${EDITADA} edited_at,${N} helpful,exists(select 1 from ${votos.en} m where m.review_id=r.id and m.voter_id=?3 and m.active=1) voted,r.author_id is ?3 and ?3 is not null mine from ${R} r where r.id in(${page}) order by ${by}r.created_at desc,r.id desc`).bind(p_slug,Math.max(off,0),p_actor)]);
 const top=s!.results[0]!;if(top.id===null)return null;if(bad)throw new Falla('22023','Invalid sort');if(off<0)throw sinCursor();
 return {summary:resumen(top),sort,canVote:p_actor!==null&&top.maneja!==1,items:l!.results.slice(0,20).map(r=>({...publica(r),helpful:r.helpful,votedByMe:r.voted===1,mine:r.mine===1})),nextCursor:l!.results.length>20?{offset:sinDecir?null:off+20}:null};
}
/** dir_review_mine */
async function mia(x:Lectura,{p_actor,p_slug}:Fila):Promise<unknown>{
 const r=(await x.db.prepare(`select r.* from ${R} r where r.author_id=?1 and r.place_id=(select p.id from ${x.en('dir_places')} p where p.slug=?2)`).bind(p_actor,p_slug).all<Fila>()).results[0];
 return r?{reviewId:r.id,revision:r.revision,rating:r.rating,comment:r.comment,name:r.author_name_snapshot,status:r.moderation_status,moderationReason:r.moderation_reason,ownerReply:r.owner_reply_status==='published'?r.owner_reply:null,updatedAt:r.updated_at}:null;
}
const cuantas=(v:unknown)=>Math.min(Math.max(Number(v??50),1),200);
/** dir_review_admin_list */
async function listaEquipo(x:Lectura,{p_status,p_limit}:Fila):Promise<unknown>{
 const {results}=await x.db.prepare(`select r.*,p.slug,p.name place from(select * from ${R} r ${p_status===null?'where ?2 is null':'where r.moderation_status=?2'} order by r.created_at desc limit ?1) r join ${x.en('dir_places')} p on p.id=r.place_id order by r.created_at desc`).bind(cuantas(p_limit),p_status).all<Fila>();
 return results.map(r=>({reviewId:r.id,placeId:r.place_id,slug:r.slug,placeName:r.place,authorId:r.author_id,guest:r.author_id===null,name:r.author_name_snapshot,rating:r.rating,comment:r.comment,status:r.moderation_status,reason:r.moderation_reason,moderatedBy:r.moderated_by,moderatedAt:r.moderated_at,ownerReply:r.owner_reply,ownerReplyStatus:r.owner_reply_status,createdAt:r.created_at}));
}
/** dir_review_reply_targets */
async function porContestar(x:Lectura,{p_actor,p_slug}:Fila):Promise<unknown>{
 const [m,l]=await x.db.batch<Fila>([x.db.prepare(`select 1 si from ${x.en('dir_places')} p where p.slug=?1 and exists(select 1 from ${x.en('dir_place_managers')} m where m.place_id=p.id and m.user_id=?2 and m.status='active')`).bind(p_slug,p_actor),
  x.db.prepare(`select r.id,r.owner_reply,r.owner_reply_status,r.owner_reply_revision,r.author_id from ${R} r where r.place_id=(select p.id from ${x.en('dir_places')} p where p.slug=?1) and r.moderation_status='published' order by r.created_at desc`).bind(p_slug)]);
 return m!.results.length?l!.results.map(r=>({reviewId:r.id,replyRevision:r.owner_reply_revision??(r.owner_reply===null?0:1),reply:r.owner_reply,replyStatus:r.owner_reply_status,own:r.author_id===null?null:r.author_id===p_actor})):null;
}
/** dir_admin_review_queue */
async function cola(x:Lectura,{p_filter,p_limit}:Fila):Promise<unknown>{
 const most=cuantas(p_limit),filter=p_filter??'flagged',F=denuncias.en,open=`(select max(f.created_at) from ${F} f where f.review_id=r.id and f.status='open')`,none=`not exists(select 1 from ${F} f where f.review_id=r.id and f.status='open')`,hid="(r.moderation_status='hidden' or r.owner_reply_status='hidden')";
 // The ones that are reported go by the moment of their report; the others by their last change, which has an index.
 const flagged=`select r.id,${open} k from ${R} r where r.id in(select f.review_id from ${F} f where f.status='open')`,rest=(w:string)=>`select * from(select r.id,r.updated_at k from ${R} r where ${w} order by r.updated_at desc limit ?1)`;
 const ids=filter==='flagged'?flagged:filter==='hidden'?`${flagged} and ${hid} union all ${rest(`${hid} and ${none}`)}`:`${flagged} union all ${rest(none)}`;
 const {results}=await x.db.prepare(`select i.k,r.*,p.slug,p.name place,${PUBLICO} open from(select * from(${ids}) order by k desc limit ?1) i join ${R} r on r.id=i.id join ${x.en('dir_places')} p on p.id=r.place_id order by i.k desc`).bind(most).all<Fila>();if(!results.length)return [];
 const flags=await x.abre(denuncias,(await x.db.prepare(`select f.* from json_each(?1) j cross join ${F} f where f.review_id=j.value and f.status='open' order by f.created_at desc`).bind(JSON.stringify(results.map(r=>r.id))).all<Fila>()).results);
 return results.map(r=>{const mine=flags.filter(f=>f.review_id===r.id);return {reviewId:r.id,slug:r.slug,placeName:r.place,placePublic:r.open===1,name:r.author_name_snapshot,guest:r.author_id===null,rating:r.rating,comment:r.comment,status:r.moderation_status,reason:r.moderation_reason,ownerReply:r.owner_reply,replyStatus:r.owner_reply_status,
  replyRevision:r.owner_reply_revision,createdAt:r.created_at,moderatedAt:r.moderated_at,openFlags:mine.length,flags:mine.map(f=>({reason:f.reason,message:f.message,at:f.created_at}))};});
}

const SITIO=['service_role'] as const,DIRECTORIO=['dir_places'] as const,ESCRITO=argumentos('p_actor:uuid p_input:json');
const equipo=async(x:Fuera,{p_actor,p_member}:Fila):Promise<Equipo>=>({maneja:await administra(x,p_actor),puede:typeof p_member==='string'&&typeof p_actor==='string'&&p_member!==p_actor?await permite(x,p_member,p_actor,'listing.publish'):true});
export const resenas:Area={
 nombre:'resenas',tablas:[tabla,denuncias,votos,historia,recibos,bitacora],
 funciones:{
  dir_review_submit:{args:ESCRITO,pueden:SITIO,copias:DIRECTORIO,escribe,antes:async(x,{p_actor,p_input}):Promise<Quien>=>{
   const cid=p_actor===null&&esObjeto(p_input)?uuidDe(p_input,'contactId'):null;return {maneja:await administra(x,p_actor),contacto:cid?(await x.lee(`dir_place_contacts?select=id,place_id,visitor_hash,created_at&id=eq.${cid}`))[0]??null:null};}},
  dir_review_moderate:{args:ESCRITO,pueden:SITIO,escribe:modera},dir_admin_review_moderate:{args:ESCRITO,pueden:SITIO,escribe:decideEquipo},
  dir_review_reply:{args:ESCRITO,pueden:SITIO,antes:(x,{p_actor})=>administra(x,p_actor),escribe:contesta},
  dir_review_reply_write:{args:argumentos('p_actor:uuid p_member:uuid p_input:json'),pueden:SITIO,antes:equipo,escribe:contestaOCambia},
  dir_review_flag_create:{args:ESCRITO,pueden:SITIO,copias:DIRECTORIO,escribe:denuncia},
  dir_review_helpful_vote:{args:argumentos('p_actor:uuid p_slug:texto p_review_id:uuid p_helpful:si'),pueden:SITIO,copias:DIRECTORIO,escribe:vota,antes:async(x,{p_actor,p_helpful})=>({maneja:await administra(x,p_actor),
   otros:p_actor!==null&&p_helpful?(await x.lee(`review_helpful_votes?${new URLSearchParams({select:'review_id',voter_id:`eq.${String(p_actor)}`,created_at:`gt.${new Date(Date.now()-DIA).toISOString()}`,limit:String(TOPES.votos)})}`)).length:0})},
  dir_place_reviews_public:{args:argumentos('p_slug:texto p_after:json?'),pueden:SITIO,copias:DIRECTORIO,lee:publicas},
  dir_place_reviews_sorted:{args:argumentos('p_slug:texto p_sort:texto? p_after:json? p_actor:uuid?'),pueden:SITIO,copias:['dir_places','dir_place_managers'],lee:ordenadas},
  dir_review_mine:{args:argumentos('p_actor:uuid p_slug:texto'),pueden:SITIO,copias:DIRECTORIO,lee:mia},
  dir_review_admin_list:{args:argumentos('p_status:texto? p_limit:entero?'),pueden:SITIO,copias:DIRECTORIO,lee:listaEquipo},
  dir_review_reply_targets:{args:argumentos('p_actor:uuid p_slug:texto'),pueden:SITIO,copias:['dir_places','dir_place_managers'],lee:porContestar},
  dir_admin_review_queue:{args:argumentos('p_filter:texto? p_limit:entero?'),pueden:SITIO,copias:DIRECTORIO,lee:cola},
 },
 // dir_claims_end_with_account and dir_account_erase_flags; its votes, as the cascade of its account.
 olvida:async(c,persona)=>{
  const rs=await c.filas(tabla,{author_id:persona}),fs=await c.filas(denuncias,{reporter_id:persona}),vs=await c.filas(votos,{voter_id:persona});
  for(const r of rs)if(r.moderation_status!=='hidden'||r.author_name_snapshot!==NADIE||r.comment!==BORRADO)await c.cambia(tabla,r,{moderation_reason:r.moderation_status==='hidden'?r.moderation_reason:NADIE,moderation_status:'hidden',author_name_snapshot:NADIE,comment:BORRADO});
  for(const f of fs)await c.cambia(denuncias,f,{reporter_id:null,visitor_hash:await sha(crypto.randomUUID()),input_hash:'0'.repeat(64),message:f.status==='open'?f.message:null});
  for(const v of vs)await c.borra(votos,v);await olvidaRecibos(c,recibos,persona);
 },
};
