import {DIA,esPedido,texto,uuidDe} from '../directorio';
import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {retirados} from '../fuera';
import {argumentos,type Area,type Fila,type Fuera,type Lectura} from '../tipos';
import {restringido,retirado} from '../moderacion';
import {ficha,fotos,resenas,votos} from './tablas';

// The functions of the reviews of professionals: the «Útil» votes (604) and the photos (940), and what leaves with an account.
// (the team decides over a review through moderacion, and over a photo with review_photo_decide) (docs/infra/puerta-de-datos.md).

const TOPE_VOTOS=60,TOPE_FOTOS=20;
const noEsta=()=>new Falla('P0002','Not found');

/** The votes of today on reviews of businesses: counted here when `resenas` is here (the mirror is behind), asked of Supabase while it is not. */
async function deNegocios(c:Cambio,persona:unknown):Promise<number>{
 const [a]=await c.lee(['datos_areas'],['estado'],"select estado c0 from datos_areas where area='resenas'");
 if(a?.estado==='d1'||a?.estado==='volviendo')return c.cuenta(c.busca('dir_review_helpful_votes')!,'t.voter_id=?1 and t.created_at>?2',persona,c.hace(DIA));
 return (await c.fuera.lee(`dir_review_helpful_votes?${new URLSearchParams({select:'review_id',voter_id:`eq.${String(persona)}`,created_at:`gt.${c.hace(DIA)}`,limit:String(TOPE_VOTOS)})}`)).length;
}

/** review_helpful_vote. The sixty of a day are also of the reviews of businesses, that are in another area. */
async function vota(c:Cambio,{p_actor,p_review_id,p_helpful}:Fila):Promise<unknown>{
 if(p_actor===null)throw new Falla('42501','Sign in to vote',{hint:'review_vote_login'});if(p_review_id===null||p_helpful===null)throw new Falla('22023','Invalid vote');
 const r=await c.una(resenas,{id:p_review_id});if(r?.moderation_status!=='published'||await retirado(c,'review',String(r.id)))throw noEsta();
 if(r.client_id===p_actor)throw new Falla('42501','Own review',{hint:'review_vote_own'});
 if((await ficha(c,r.professional_id))?.profile_id===p_actor)throw new Falla('42501','Own profile',{hint:'review_vote_self'});
 const v=await c.una(votos,{review_id:p_review_id,voter_id:p_actor});let n=await c.cuenta(votos,'t.review_id=?1 and t.active=1',p_review_id);
 if(p_helpful&&!v){
  const otros=await deNegocios(c,p_actor);
  if(await c.cuenta(votos,'t.voter_id=?1 and t.created_at>?2',p_actor,c.hace(DIA))+otros>=TOPE_VOTOS)throw new Falla('54000','Too many votes',{hint:'review_vote_cap'});
  await c.inserta(votos,{review_id:p_review_id,voter_id:p_actor});n++;
 }else if(v&&v.active!==p_helpful){await c.cambia(votos,v,{active:p_helpful,updated_at:c.ahora});n+=p_helpful?1:-1;}
 return {reviewId:p_review_id,helpful:n,votedByMe:p_helpful};
}

/** review_helpful_state: never who voted. */
async function estado(x:Lectura,{p_professional_id,p_actor}:Fila):Promise<unknown>{
 const p=await ficha(x,p_professional_id);if(!p)return null;
 const R=x.en('reviews'),V=x.en('review_helpful_votes'),fuera=JSON.stringify(await retirados(x.fuera,'review')),self=p_actor!==null&&p.profile_id===p_actor;
 const [n,v,o]=await x.db.batch<Fila>([
  x.db.prepare(`select r.id,count(*) n from ${R} r join ${V} v on v.review_id=r.id and v.active=1 where r.professional_id=?1 and r.moderation_status='published' and r.id not in(select value from json_each(?2)) group by r.id`).bind(p_professional_id,fuera),
  x.db.prepare(`select v.review_id id from ${V} v join ${R} r on r.id=v.review_id where v.voter_id=?2 and v.active=1 and r.professional_id=?1 and r.moderation_status='published'`).bind(p_professional_id,p_actor),
  x.db.prepare(`select r.id from ${R} r where r.professional_id=?1 and r.client_id=?2`).bind(p_professional_id,p_actor)]);
 return {counts:Object.fromEntries(n!.results.map(r=>[r.id,r.n])),voted:v!.results.map(r=>r.id),own:o!.results.map(r=>r.id),self,canVote:p_actor!==null&&!self};
}

/** review_photos_visible, without the state of the review: the professional is not banned and moderation did not take the review down. */
const visible=async(x:Fuera,r:Fila|null,quitada=async(id:string)=>(await retirados(x,'review')).includes(id))=>{
 if(r?.moderation_status!=='published')return false;const p=await ficha({fuera:x},r.professional_id);
 return !!p&&p.is_banned!==true&&!await quitada(String(r.id));
};
const respuesta=(f:Fila)=>({id:f.id,status:f.status});

/** review_photo_add: to the review that the actor wrote about that professional, and nobody else's. */
async function agrega(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid photo');if(p_actor===null||!esPedido(p_input,'id','professionalId','sha256','width','height','path1600','path800','path320','store'))throw mal();
 const pid=uuidDe(p_input,'id'),pro=uuidDe(p_input,'professionalId');if(!pid||!pro)throw mal();
 const cuenta=(await c.fuera.lee(`profiles?select=is_disabled&id=eq.${String(p_actor)}`))[0];
 if(!cuenta||cuenta.is_disabled===true||await restringido(c,String(p_actor))||(await ficha(c,pro))?.profile_id===p_actor)throw new Falla('42501','Not allowed');
 const r=await c.una(resenas,{client_id:p_actor,professional_id:pro});if(!await visible(c.fuera,r,id=>retirado(c,'review',id)))throw new Falla('P0002','Review first',{hint:'dir_photo_review_missing'});
 const repetida=()=>new Falla('23505','Photo id reused',{hint:'dir_photo_duplicate'}),ya=await c.una(fotos,{id:pid});
 if(ya){if(ya.uploader_id!==p_actor||ya.review_id!==r!.id)throw repetida();return respuesta(ya);}
 const puestas=(await c.filas(fotos,{review_id:r!.id})).filter(f=>f.slot!==null),sha=texto(p_input,'sha256');
 if(puestas.some(f=>f.sha256===sha))throw new Falla('23505','Same photo already in this review',{hint:'dir_photo_duplicate'});
 const slot=[1,2,3,4,5].find(n=>!puestas.some(f=>f.slot===n));if(!slot)throw new Falla('54000','Too many photos in this review',{hint:'dir_photo_review_cap'});
 if(await c.cuenta(fotos,'t.uploader_id=?1 and t.created_at>?2',p_actor,c.hace(DIA))>=TOPE_FOTOS)throw new Falla('54000','Too many photos today',{hint:'dir_photo_cap'});
 return respuesta(await c.inserta(fotos,{id:pid,review_id:r!.id,uploader_id:p_actor,slot,sha256:sha,width:p_input.width,height:p_input.height,path_1600:p_input.path1600,path_800:p_input.path800,path_320:p_input.path320,photo_store:p_input.store??'supabase'}));
}
/** review_photo_remove: only whoever uploaded it. Asked twice, the same. */
async function quita(c:Cambio,{p_actor,p_id}:Fila):Promise<unknown>{
 const f=await c.una(fotos,{id:p_id});if(!f)throw new Falla('P0002','Photo not found');
 if(p_actor===null||f.uploader_id!==p_actor)throw new Falla('42501','Not your photo',{hint:'dir_photo_not_owner'});
 const r=await c.una(resenas,{id:f.review_id});if(f.status!=='removed')await c.cambia(fotos,f,{status:'removed',slot:null,updated_at:c.ahora});
 return {store:f.photo_store,paths:[f.path_1600,f.path_800,f.path_320],professionalId:r?.professional_id??null};
}
/** review_photos_public: {review: [photo, …]}, only the approved ones. */
async function publicas(x:Lectura,{p_professional}:Fila):Promise<unknown>{
 const p=await ficha(x,p_professional);if(!p||p.is_banned===true)return {};
 const {results}=await x.db.prepare(`select f.review_id,f.id from ${x.en('reviews')} r join ${x.en('review_photos')} f on f.review_id=r.id and f.status='approved' where r.professional_id=?1 and r.moderation_status='published' and r.id not in(select value from json_each(?2)) order by f.review_id,f.slot`)
  .bind(p_professional,JSON.stringify(await retirados(x.fuera,'review'))).all<Fila>();
 const out:Record<string,unknown[]>={};for(const f of results)(out[String(f.review_id)]??=[]).push(f.id);return out;
}
/** review_photos_own */
async function propias(x:Lectura,{p_actor,p_professional}:Fila):Promise<unknown>{
 return (await x.db.prepare(`select f.id,f.status from ${x.en('reviews')} r join ${x.en('review_photos')} f on f.review_id=r.id where r.client_id=?1 and r.professional_id=?2 and f.uploader_id=?1 and f.slot is not null order by f.slot`).bind(p_actor,p_professional).all<Fila>()).results;
}
/** review_photo_object: where a photo is, only for whoever may see it. */
async function objeto(x:Lectura,{p_id,p_viewer,p_staff}:Fila):Promise<unknown>{
 const f=(await x.db.prepare(`select f.* from ${x.en('review_photos')} f where f.id=?1 and f.status<>'removed'`).bind(p_id).all<Fila>()).results[0];if(!f)return null;
 const ve=await visible(x.fuera,(await x.db.prepare(`select r.id,r.professional_id,r.moderation_status from ${x.en('reviews')} r where r.id=?1`).bind(f.review_id).all<Fila>()).results[0]??null),ok=f.status==='approved'&&ve;
 return ok||p_staff===true||(f.uploader_id===p_viewer&&f.slot!==null&&ve)?{path1600:f.path_1600,path800:f.path_800,path320:f.path_320,store:f.photo_store,public:ok}:null;
}

/** review_photo_moderate: the decision of the team, that the site asks only after it looked at who decides (moderationAccess) and at admin_can_moderate. Supabase keeps its line of history
 * (review_photo_note, 993). The same one asked again, by whoever took it, answers the same: so the line can be written if it was left out. */
async function decide(c:Cambio,{p_actor,p_id,p_decision,p_expected,p_reason}:Fila):Promise<unknown>{
 const why=String(p_reason??'').trim()||null,que=String(p_decision),queda=({approve:'approved',restore:'approved',reject:'rejected',hide:'hidden'} as Record<string,string>)[que];
 if(p_actor===null||!queda||(que!=='approve'&&!why)||(why!==null&&(why.length<5||why.length>1000)))throw new Falla('22023','Invalid decision');
 const f=await c.una(fotos,{id:p_id});if(!f)throw new Falla('P0002','no data found');
 if(f.uploader_id===p_actor)throw new Falla('42501','Staff cannot moderate their own photo');
 const r=await c.una(resenas,{id:f.review_id}),dice=(at:unknown)=>({status:queda,before:p_expected,at,reviewId:f.review_id,professionalId:r?.professional_id??null});
 if(f.status===queda&&f.moderated_by===p_actor&&(f.moderation_reason??null)===why)return dice(f.moderated_at);
 const de:Record<string,readonly string[]>={approve:['pending'],reject:['pending'],hide:['approved'],restore:['hidden','rejected']};
 if(f.status!==p_expected||!de[que]!.includes(String(f.status)))throw new Falla('PT409','The photo changed');
 let slot=f.slot;
 if(queda==='approved'&&slot===null){
  const puestas=await c.filas(fotos,{review_id:f.review_id});slot=[1,2,3,4,5].find(n=>!puestas.some(x=>x.slot===n))??null;
  if(slot===null)throw new Falla('54000','Too many photos in this review',{hint:'dir_photo_review_cap'});
 }
 await c.cambia(fotos,f,{status:queda,slot:queda==='approved'?slot:null,moderated_by:p_actor,moderated_at:c.ahora,moderation_reason:why,updated_at:c.ahora});
 return dice(c.ahora);
}

/** The professional profiles of an account, as Supabase has them. */
const fichasDe=async(x:Fuera,persona:string)=>(await x.lee(`professionals?select=id&profile_id=eq.${persona}`)).map(r=>String(r.id));

/** account_deletion_review_photos (940), from here: a photo that the mirror has not taken yet has its files too. */
async function archivos(x:Lectura,{p_request_id}:Fila):Promise<unknown>{
 const q=(await x.fuera.lee(`account_deletion_requests?select=user_id,status&id=eq.${String(p_request_id)}`))[0];if(!q?.user_id||q.status==='completed')return [];
 const fichas=JSON.stringify(await fichasDe(x.fuera,String(q.user_id))),f=x.en('review_photos'),r=x.en('reviews');
 const {results}=await x.db.prepare(`select f.path_1600,f.path_800,f.path_320,f.photo_store from ${f} f where f.uploader_id=?1 union select f.path_1600,f.path_800,f.path_320,f.photo_store from ${r} r join ${f} f on f.review_id=r.id where r.professional_id in(select value from json_each(?2))`).bind(q.user_id,fichas).all<Fila>();
 return results.flatMap(p=>[p.path_1600,p.path_800,p.path_320].map(path=>({path,store:p.photo_store})));
}

/** What the foreign keys of Supabase do with an account that goes, here and before: there the tables are closed and they would find nothing left to do. Its reviews and those of its professional profiles
 * leave with their photos and votes; its photos and votes on others too; a review of somebody else stays and lets go of its booking and of who decided about it (170). The mark of a review that
 * moderation took down stays, as its hold in Supabase, which nothing deletes. review_photos.moderated_by has no key: it stays. */
async function olvida(c:Cambio,persona:string,antes:unknown):Promise<void>{
 const {fichas,citas}=antes as {fichas:string[];citas:string[]},en='in(select value from json_each(?1))';
 const por=async(t:typeof resenas,columna:string,valores:readonly string[])=>valores.length?c.filas(t,{sql:`t.${columna} ${en}`,valores:[JSON.stringify(valores)]}):[];
 // Everything is read first: a table is not read again once it was written.
 const van=new Map([...await c.filas(resenas,{client_id:persona}),...await por(resenas,'professional_id',fichas)].map(r=>[r.id,r])),ids=[...van.keys()].map(String);
 const quedan=new Map([...await por(resenas,'booking_id',citas),...await c.filas(resenas,{moderated_by:persona})].filter(r=>!van.has(r.id)).map(r=>[r.id,r]));
 const susFotos=new Map([...await c.filas(fotos,{uploader_id:persona}),...await por(fotos,'review_id',ids)].map(f=>[f.id,f]));
 const susVotos=new Map([...await c.filas(votos,{voter_id:persona}),...await por(votos,'review_id',ids)].map(v=>[`${String(v.review_id)} ${String(v.voter_id)}`,v]));
 for(const f of susFotos.values())await c.borra(fotos,f);for(const v of susVotos.values())await c.borra(votos,v);
 // Their photos and votes are already gone: without the relations, that would be read again.
 const sola={...resenas,relaciones:[]},deCita=new Set(citas);
 for(const r of van.values())await c.borra(sola,r);
 for(const r of quedan.values())await c.cambia(resenas,r,{...deCita.has(String(r.booking_id))?{booking_id:null}:{},...r.moderated_by===persona?{moderated_by:null}:{}});
}

const SITIO=['service_role'] as const;
export const resenasPro:Area={
 nombre:'resenas_pro',tablas:[resenas,fotos,votos],
 funciones:{
  review_helpful_vote:{args:argumentos('p_actor:uuid p_review_id:uuid p_helpful:si'),pueden:SITIO,escribe:vota},
  review_helpful_state:{args:argumentos('p_professional_id:uuid p_actor:uuid?'),pueden:SITIO,lee:estado},
  review_photo_add:{args:argumentos('p_actor:uuid p_input:json'),pueden:SITIO,escribe:agrega},
  review_photo_remove:{args:argumentos('p_actor:uuid p_id:uuid'),pueden:SITIO,escribe:quita},
  review_photos_public:{args:argumentos('p_professional:uuid'),pueden:SITIO,lee:publicas},
  review_photos_own:{args:argumentos('p_actor:uuid p_professional:uuid'),pueden:SITIO,lee:propias},
  review_photo_decide:{args:argumentos('p_actor:uuid p_id:uuid p_decision:texto p_expected:texto p_reason:texto?'),pueden:SITIO,escribe:decide},
  review_photo_object:{args:argumentos('p_id:uuid p_viewer:uuid? p_staff:si?'),pueden:SITIO,lee:objeto},
  account_deletion_review_photos:{args:argumentos('p_request_id:uuid'),pueden:SITIO,lee:archivos},
 },
 // Bookings and professional profiles stay in Supabase, that deletes them after this.
 antesDeOlvidar:async(x,persona)=>{
  const fichas=await fichasDe(x,persona),citas=async(de:string)=>(await x.lee(`bookings?select=id&${de}`)).map(r=>String(r.id));
  return {fichas,citas:[...await citas(`client_id=eq.${persona}`),...fichas.length?await citas(`professional_id=in.(${fichas.join(',')})`):[]]};
 },
 olvida,
};
