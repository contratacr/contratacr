import type {Cambio} from '../decidir';
import {corta,DIA,derivado,entre,esPedido,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import type {Fila,Fuera,Lectura,Tabla} from '../tipos';
import {saca} from '../valores';
import {dejaSinEncargado,enLugar,nivelSin} from './encargados';
import {bitacora,documentos,encargados,horas,historial,lugares,origen,reclamos,recibos,sucesos} from './tablas';

// The claims of a place (272, 277, 680 and 817 of Supabase). The claims, the places, their history and who manages them are read from the tables of the area; where a phone, an e-mail or a website came from and
// whether claims by SMS are on are still asked of Supabase. A decision reads everything it needs before it writes anything.
const CODIGO=['phone_listed','email_listed','email_domain'],REVISADOS=['document_review','hacienda_juridica'],ABIERTOS=['open','code_sent'];
const CORREOS_LIBRES=['gmail.com','hotmail.com','hotmail.es','outlook.com','outlook.es','live.com','msn.com','yahoo.com','yahoo.es','icloud.com','me.com','aol.com','proton.me','protonmail.com','gmx.com','mail.com','facebook.com','instagram.com','wa.me','linktr.ee'];
const nivelDe=(m:unknown)=>CODIGO.includes(String(m))?'claimed':REVISADOS.includes(String(m))?'verified':null;
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const HEX=/^[a-f0-9]{64}$/,CORREO=/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
/** dir_website_host */
const anfitrion=(url:unknown)=>{const m=/^https?:\/\/([^/:?#]+)/.exec(url==null?'':String(url));return m?m[1]!.toLowerCase().replace(/^www\./,'')||null:null;};
/** dir_mask_destination */
export const tapa=(v:unknown):string|null=>{if(v==null)return null;const s=String(v),at=s.indexOf('@');return at>=0?`${s.slice(0,s.split('@')[0]!.length>=4?2:1)}***@${s.split('@')[1]}`:`*** ${s.replace(/[^0-9]/g,'').slice(-4)}`;};

/** What says where the data of a place came from, and who has owned it: from the tables of the area in a decision or in a reading. */
type Mira={fuera:Fuera;/** Where a datum of a place came from, the newest first. */dichos:(lugar:unknown,campo:string)=>Promise<Fila[]>;historia:(lugar:unknown,accion:string)=>Promise<Fila[]>;duennos:(lugar:unknown)=>Promise<Fila[]>};
const enDecision=(c:Cambio):Mira=>({fuera:c.fuera,dichos:(lugar,campo)=>c.filas(origen,{place_id:lugar,field:campo},{orden:'t.id desc',tope:1000}),historia:(lugar,accion)=>c.filas(historial,{place_id:lugar,action_id:accion}),duennos:lugar=>c.filas(encargados,{place_id:lugar,role:'owner'})});
const enLectura=(x:Lectura):Mira=>({fuera:x.fuera,
 dichos:async(lugar,campo)=>(await x.db.prepare(`select t.id,t.source_id,t.action_id,t.recorded_at,t.observed_at from ${origen.en} t where t.place_id=?1 and t.field=?2 order by t.id desc limit 1000`).bind(lugar,campo).all<Fila>()).results,
 historia:async(lugar,accion)=>(await x.db.prepare(`select h.actor_id from ${historial.en} h where h.place_id=?1 and h.action_id=?2`).bind(lugar,accion).all<Fila>()).results,
 duennos:async lugar=>(await x.db.prepare(`select m.user_id,m.claim_id,m.granted_at from ${encargados.en} m where m.place_id=?1 and m.role='owner'`).bind(lugar).all<Fila>()).results});
/** dir_field_independent */
const independiente=async(m:Mira,lugar:unknown,campo:string)=>{const f=(await m.dichos(lugar,campo))[0];return !!f&&f.source_id!=='owner';};
const AJENOS=['osm','official','partner'];
/** dir_listed_email_eligible and dir_email_change_trusted. */
async function correoElegible(m:Mira,p:Fila,ahora:number):Promise<boolean>{
 if(p.email==null)return false;const filas=await m.dichos(p.id,'email');if(!filas.length)return false;
 const clase=new Map((await m.fuera.lee('dir_data_sources?select=id,kind&limit=1000')).map(s=>[s.id,String(s.kind)])),f=filas.filter(x=>clase.has(x.source_id));
 const confiable=async(x:Fila):Promise<boolean>=>{
  const k=clase.get(x.source_id);if(k==='staff')return true;if(k!=='owner')return false;
  const h=await m.historia(p.id,String(x.action_id));if(!h.length)return false;
  return (await m.duennos(p.id)).some(d=>d.claim_id!=null&&h.some(y=>y.actor_id===d.user_id)&&Date.parse(String(d.granted_at))<=Date.parse(String(x.recorded_at)));
 };
 const reciente=(v:unknown)=>v!=null&&Date.parse(String(v))>ahora-30*DIA,ultimo=f[0];
 if(!ultimo||!([...AJENOS,'staff'].includes(clase.get(ultimo.source_id)!)||await confiable(ultimo)))return false;
 for(const x of f){const k=clase.get(x.source_id)!;if(AJENOS.includes(k)?reciente(x.observed_at):k!=='staff'&&reciente(x.recorded_at)&&!await confiable(x))return false;}
 return true;
}
export const sms=async(x:Fuera)=>(await x.lee('dir_claim_settings?select=sms_enabled&limit=1'))[0]?.sms_enabled===true;

/** dir_claim_evidence_ok (680), with what SQL does when a part is missing: it does not say "false", and only a "false" is refused. So a review of documents without any, and a look up of Hacienda without its
 * score, pass here as in Postgres; the routes of the site ask for them before. */
function pruebaBien(metodo:string,reclamo:string,e:unknown):boolean{
 if(!objeto(e))return false;
 if(CODIGO.includes(metodo)||metodo==='owner_created')return !Object.keys(e).length;
 if(metodo==='document_review'){
  if(!Object.keys(e).every(k=>k==='documents'))return false;
  const d=e.documents;if(d===undefined)return true;
  if(!Array.isArray(d)||d.length<1||d.length>5)return false;
  return d.every(x=>objeto(x)&&Object.keys(x).every(k=>k==='path'||k==='kind')&&['municipal_license','legal_personhood','health_permit','utility_bill','other'].includes(texto(x,'kind')??'')
   &&(texto(x,'path')??'').slice(0,48)===`dir-claims/${reclamo}/`&&/^dir-claims\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,100}$/.test(texto(x,'path')??''));
 }
 if(metodo!=='hacienda_juridica')return false;
 const h=e.hacienda;if(!Object.keys(e).every(k=>k==='hacienda')||!objeto(h))return false;
 return Object.keys(h).every(k=>['cedula','officialName','score','matched','provider','checkedAt'].includes(k))&&/^3[0-9]{9}$/.test(texto(h,'cedula')??'')&&entre(texto(h,'officialName')??'',2,300)
  &&(h.score===undefined||(typeof h.score==='number'&&h.score>=0.6&&h.score<=1))&&(h.matched===undefined||h.matched===true)&&(texto(h,'provider')??'hacienda_api')==='hacienda_api';
}

/** As 842 left it: the conflict of a claim that is already closed. */
const cerrado=()=>new Falla('PT409','Claim already closed',{hint:'dir_claim_closed'});
/** What closing a claim needs, read before anything is written. */
export type Cierre={p:Fila;h:Fila[];activos:Fila[];nivel:string};
export async function leeCierre(c:Cambio,lugar:unknown):Promise<Cierre>{
 const p=(await c.una(lugares,{id:lugar}))!;
 return {p,h:await c.filas(horas,{place_id:lugar}),activos:await c.filas(encargados,{place_id:lugar,status:'active'}),nivel:await nivelSin(c,p)};
}
type Fin={estado:'approved'|'rejected'|'expired'|'withdrawn';actor:unknown;accion:string;motivo?:string|null;revisor?:unknown;/** Other changes of the claim in the same step. */mas?:Fila};
/** dir_claim_finish (817): the claim is closed and the place follows. It reads nothing. */
export async function cierra(c:Cambio,r:Fila,k:Cierre,{estado,actor,accion,motivo=null,revisor=null,mas={}}:Fin):Promise<{dio:Fila;r:Fila;p:Fila}>{
 if(!ABIERTOS.includes(String(r.status)))throw cerrado();
 const nuevo=await c.cambia(reclamos,r,{...mas,status:estado,otp_hash:null,otp_expires_at:null,decision_reason:motivo??r.decision_reason,reviewed_by:revisor,reviewed_at:revisor===null?null:c.ahora,resolved_at:c.ahora});
 const paso=derivado(accion,'claim-place'),lugar={actor,accion:paso,reclamo:r.id};let p:Fila;
 if(estado==='approved'){
  if(r.is_dispute)for(const m of k.activos)await c.cambia(encargados,m,{status:'revoked',revoked_by:actor,revoked_at:c.ahora,revoke_reason:'dispute'});
  await c.inserta(encargados,{id:derivado(String(r.id),'owner'),place_id:r.place_id,user_id:r.claimant_id,role:'owner',claim_id:r.id,granted_by:actor});
  p=await enLugar(c,k.p,k.h,{...lugar,estado:'claimed',nivel:nivelDe(r.method)});
 }else if(r.is_dispute&&!k.activos.length)p=await dejaSinEncargado(c,k,String(actor),paso);
 else p=await enLugar(c,k.p,k.h,{...lugar,estado:r.is_dispute?'claimed':'unclaimed',nivel:null});
 await c.inserta(sucesos,{claim_id:r.id,actor_id:actor,event:estado,from_status:r.status,to_status:estado});
 return {dio:{claimId:r.id,status:estado,verificationLevel:p.verification_level},r:nuevo,p};
}

/** dir_claim_open and, before it, dir_claim_insert. */
async function abre(c:Cambio,actor:string,i:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid claim'),aid=uuidDe(i,'actionId'),cid=uuidDe(i,'claimId'),m=texto(i,'method');
 if(!aid||!cid||m===null||![...CODIGO,...REVISADOS].includes(m)||Object.keys(i).some(k=>!['actionId','claimId','slug','method','email','dispute','note','evidence'].includes(k))
  ||('dispute' in i&&typeof i.dispute!=='boolean')||('note' in i&&typeof i.note!=='string')||[...(texto(i,'note')??'')].length>1000||('email' in i)!==(m==='email_domain'))throw mal();
 const antes=await recibo(c,recibos,actor,aid,i);if(antes)return antes;
 const disputa=i.dispute===true,p=await c.una(lugares,{slug:texto(i,'slug'),status:'published'});
 if(!p)throw new Falla('P0002','Place unavailable');
 if((await c.filas(encargados,{place_id:p.id,user_id:actor,status:'active'})).length)throw new Falla('22023','Already a manager of this place',{hint:'dir_claim_already_manager'});
 if(await c.cuenta(reclamos,"t.place_id=?1 and t.status in('open','code_sent')",p.id))throw new Falla('23505','Another claim is in progress',{hint:'dir_claim_pending'});
 if(p.claim_status==='claimed'&&!disputa)throw new Falla('23505','Place already claimed',{hint:'dir_place_already_claimed'});
 if(p.claim_status!=='claimed'&&disputa)throw new Falla('22023','Nothing to dispute',{hint:'dir_claim_no_dispute'});
 if(disputa&&!REVISADOS.includes(m))throw new Falla('22023','Disputes need staff review',{hint:'dir_claim_dispute_method'});
 const mira=enDecision(c);
 if(m==='phone_listed'){
  if(!await sms(c.fuera))throw new Falla('22023','Claims by SMS are off',{hint:'dir_claim_sms_disabled'});
  if(p.phone===null||!await independiente(mira,p.id,'phone'))throw new Falla('22023','No independent phone on this place',{hint:'dir_claim_phone_unavailable'});
 }
 if(m==='email_listed'&&!await correoElegible(mira,p,c.ms))throw new Falla('22023','No eligible e-mail on this place',{hint:'dir_claim_email_unavailable'});
 let correo:string|null=null;
 if(m==='email_domain'){
  correo=texto(i,'email')===null?null:corta(texto(i,'email')!).toLowerCase();const host=anfitrion(p.website);
  if(host===null||!await independiente(mira,p.id,'website')||(correo!==null&&(!CORREO.test(correo)||correo.length>254||correo.split('@')[1]!==host||CORREOS_LIBRES.includes(host))))
   throw new Falla('22023','The e-mail domain must match the listed website',{hint:'dir_claim_domain_mismatch'});
 }
 const {result}=await mete(c,{actor,aid,cid,p,metodo:m,correo,disputa,propio:false,nota:texto(i,'note'),prueba:i.evidence===undefined?{}:i.evidence,h:()=>c.filas(horas,{place_id:p.id})});
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}
/** dir_claim_insert. `h`: the hours of the place, asked after every check. It leaves the claim, the place and what it says. */
export async function mete(c:Cambio,{actor,aid,cid,p,metodo:m,correo,disputa,propio,nota,prueba,h}:{actor:string;aid:string;cid:string;p:Fila;metodo:string;correo:string|null;disputa:boolean;propio:boolean;nota:string|null;prueba:unknown;h:()=>Promise<Fila[]>}):Promise<{r:Fila;p:Fila;h:Fila[];result:Fila}>{
 if(await c.una(reclamos,{id:cid}))throw new Falla('22023','Claim id reused');
 if(!pruebaBien(m,cid,prueba))throw new Falla('22023','Invalid claim evidence',{hint:'dir_claim_evidence'});
 if(await c.cuenta(reclamos,'t.claimant_id=?1 and t.created_at>?2',actor,c.hace(DIA))>=5||await c.cuenta(reclamos,'t.place_id=?1 and t.claimant_id=?2 and t.created_at>?3',p.id,actor,c.hace(30*DIA))>=3)
  throw new Falla('54000','Too many claims',{hint:'dir_claim_cap'});
 const horario=await h(),vence=c.hace(-(CODIGO.includes(m)?7:30)*DIA);
 const r=await c.inserta(reclamos,{id:cid,place_id:p.id,claimant_id:actor,method:m,is_dispute:disputa,self_signup:propio,contact_email:correo,evidence:prueba,note:corta(nota??'')||null,expires_at:vence});
 const n=await enLugar(c,p,horario,{actor,accion:derivado(aid,'claim-place'),estado:disputa?'disputed':'claim_pending',nivel:null,reclamo:cid});
 await c.inserta(sucesos,{claim_id:cid,actor_id:actor,event:'opened',from_status:null,to_status:'open'});
 return {r,p:n,h:horario,result:{claimId:cid,status:'open',method:m,isDispute:disputa,expiresAt:vence}};
}
/** dir_claim_open */
export async function abreReclamo(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 if(typeof p_actor!=='string'||!objeto(p_input))throw new Falla('22023','Invalid claim');
 return abre(c,p_actor,p_input);
}
/** dir_claim_open_reviewed: every document is an upload of this person for this claim. */
export async function abreRevisado(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid claim');
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const m=texto(p_input,'method'),cid=uuidDe(p_input,'claimId');
 if(m===null||!REVISADOS.includes(m)||!cid)throw mal();
 const docs=objeto(p_input.evidence)?p_input.evidence.documents:undefined;
 if(m==='document_review'&&docs!==undefined){
  let bien=Array.isArray(docs);
  for(const d of bien?docs as unknown[]:[]){const u=objeto(d)&&texto(d,'path')!==null?await c.una(documentos,{path:texto(d,'path')}):null;bien&&=!!u&&u.claim_id===cid&&u.uploader_id===p_actor&&u.kind===texto(d as Fila,'kind');}
  if(!bien)throw new Falla('22023','Unknown document',{hint:'dir_claim_evidence'});
 }
 return abre(c,p_actor,p_input);
}

/** What dir_claim_send_code and dir_claim_verify_code ask of their request, and the claim, only of who opened it. */
async function delCodigo(c:Cambio,{p_actor,p_input}:Fila,que:string){
 const mal=()=>new Falla('22023',que);
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const aid=uuidDe(p_input,'actionId'),cid=uuidDe(p_input,'claimId'),huella=texto(p_input,'codeHash')??'';
 if(!aid||!cid||!HEX.test(huella)||!esPedido(p_input,'actionId','claimId','codeHash'))throw mal();
 return {actor:p_actor,i:p_input,aid,cid,huella,antes:await recibo(c,recibos,p_actor,aid,p_input)};
}
async function suyo(c:Cambio,cid:string,actor:string):Promise<Fila>{
 const r=await c.una(reclamos,{id:cid});if(!r||r.claimant_id!==actor)throw new Falla('P0002','Claim not found');return r;
}
/** dir_claim_send_code */
export async function mandaCodigo(c:Cambio,args:Fila):Promise<unknown>{
 const {actor,i,aid,cid,huella,antes}=await delCodigo(c,args,'Invalid code request');if(antes)return antes;
 const r=await suyo(c,cid,actor),m=String(r.method);
 if(!CODIGO.includes(m))throw new Falla('22023','This method has no code',{hint:'dir_claim_no_code'});
 if(!ABIERTOS.includes(String(r.status)))throw cerrado();
 let result:Fila;
 if(Date.parse(String(r.expires_at))<=c.ms)result=(await cierra(c,r,await leeCierre(c,r.place_id),{estado:'expired',actor,accion:aid})).dio;
 else{
  if(Number(r.otp_sends)>=3)throw new Falla('54000','No more codes for this claim',{hint:'dir_claim_send_cap'});
  if(r.otp_last_sent_at!==null&&Date.parse(String(r.otp_last_sent_at))>c.ms-60_000)throw new Falla('54000','Wait before asking for another code',{hint:'dir_claim_code_cooldown'});
  const p=(await c.una(lugares,{id:r.place_id}))!,mira=enDecision(c);let destino:unknown;
  if(m==='phone_listed'){
   if(!await sms(c.fuera))throw new Falla('22023','Claims by SMS are off',{hint:'dir_claim_sms_disabled'});
   if(p.phone===null||!await independiente(mira,p.id,'phone'))throw new Falla('22023','No independent phone on this place',{hint:'dir_claim_phone_unavailable'});
   destino=p.phone;
  }else if(m==='email_listed'){
   if(!await correoElegible(mira,p,c.ms))throw new Falla('22023','No eligible e-mail on this place',{hint:'dir_claim_email_unavailable'});
   destino=p.email;
  }else{
   if(anfitrion(p.website)!==(String(r.contact_email??'').split('@')[1]??null)||!await independiente(mira,p.id,'website'))throw new Falla('22023','The e-mail domain must match the listed website',{hint:'dir_claim_domain_mismatch'});
   destino=r.contact_email;
  }
  const vence=c.hace(-600_000);
  await c.cambia(reclamos,r,{status:'code_sent',otp_hash:huella,otp_expires_at:vence,otp_sends:Number(r.otp_sends)+1,otp_last_sent_at:c.ahora});
  await c.inserta(sucesos,{claim_id:cid,actor_id:actor,event:'code_sent',from_status:r.status,to_status:'code_sent'});
  result={claimId:cid,status:'code_sent',channel:m==='phone_listed'?'sms':'email',destination:destino,destinationMasked:tapa(destino),codeExpiresAt:vence,sendsLeft:3-(Number(r.otp_sends)+1)};
 }
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}
/** dir_claim_verify_code: a wrong code is kept; five reject the claim. */
export async function revisaCodigo(c:Cambio,args:Fila):Promise<unknown>{
 const {actor,i,aid,cid,huella,antes}=await delCodigo(c,args,'Invalid code');if(antes)return antes;
 const r=await suyo(c,cid,actor);
 if(r.status==='open'&&CODIGO.includes(String(r.method)))throw new Falla('22023','Ask for a code first',{hint:'dir_claim_no_code_sent'});
 if(r.status!=='code_sent')throw cerrado();
 let result:Fila;const fin=async(estado:Fin['estado'],motivo:string|null,mas:Fila)=>(await cierra(c,r,await leeCierre(c,r.place_id),{estado,actor,accion:aid,motivo,mas})).dio;
 if(Date.parse(String(r.expires_at))<=c.ms)result={...await fin('expired',null,{}),verified:false};
 else if(Date.parse(String(r.otp_expires_at))<=c.ms)result={claimId:cid,status:'code_sent',verified:false,reason:'code_expired',attemptsLeft:5-Number(r.otp_attempts)};
 else{
  const van=Number(r.otp_attempts)+1;
  if(r.otp_hash===huella)result={...await fin('approved',null,{otp_attempts:van}),verified:true};
  else if(van>=5)result={...await fin('rejected','attempts_exhausted',{otp_attempts:van}),verified:false,attemptsLeft:0};
  else{
   await c.cambia(reclamos,r,{otp_attempts:van});
   await c.inserta(sucesos,{claim_id:cid,actor_id:actor,event:'code_failed',from_status:'code_sent',to_status:'code_sent'});
   result={claimId:cid,status:'code_sent',verified:false,reason:'wrong_code',attemptsLeft:5-van};
  }
 }
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}
/** dir_claim_withdraw */
export async function retira(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid withdrawal');
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const aid=uuidDe(p_input,'actionId'),cid=uuidDe(p_input,'claimId');
 if(!aid||!cid||!esPedido(p_input,'actionId','claimId'))throw mal();
 const antes=await recibo(c,recibos,p_actor,aid,p_input);if(antes)return antes;
 const r=await suyo(c,cid,p_actor),result=(await cierra(c,r,await leeCierre(c,r.place_id),{estado:'withdrawn',actor:p_actor,accion:aid})).dio;
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:p_input,result});return result;
}
const motivoDe=(i:Fila)=>corta(texto(i,'reason')??'')||null;
/** dir_claim_review: somebody of the team, never who claimed nor who manages the place. */
export async function revisa(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid review');
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const i=p_input,aid=uuidDe(i,'actionId'),cid=uuidDe(i,'claimId'),dec=texto(i,'decision'),por=motivoDe(i);
 if(!aid||!cid||(dec!=='approve'&&dec!=='reject')||[...(por??'')].length>1000||(dec==='reject'&&[...(por??'')].length<3)||!esPedido(i,'actionId','claimId','decision','reason'))throw mal();
 const antes=await recibo(c,recibos,p_actor,aid,i);if(antes)return antes;
 const r=await c.una(reclamos,{id:cid});if(!r)throw new Falla('P0002','Claim not found');
 if(r.claimant_id===p_actor)throw new Falla('42501','A claimant cannot review their own claim',{hint:'dir_claim_self_review'});
 if((await c.filas(encargados,{place_id:r.place_id,user_id:p_actor,status:'active'})).length)throw new Falla('42501','A manager of the place cannot review this claim',{hint:'dir_claim_conflict'});
 if(!ABIERTOS.includes(String(r.status)))throw cerrado();
 if(dec==='approve'&&!REVISADOS.includes(String(r.method)))throw new Falla('22023','This claim is approved by its code',{hint:'dir_claim_requires_code'});
 const k=await leeCierre(c,r.place_id),vencido=Date.parse(String(r.expires_at))<=c.ms;
 const result=(await cierra(c,r,k,vencido?{estado:'expired',actor:p_actor,accion:aid}:{estado:dec==='approve'?'approved':'rejected',actor:p_actor,accion:aid,motivo:por,revisor:p_actor})).dio;
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result});return result;
}
/** dir_admin_claim_decide: the same, from the panel of the team, which writes it in its log. */
export async function decideEquipo(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid decision');
 if(typeof p_actor!=='string'||!objeto(p_input)||!esPedido(p_input,'actionId','claimId','decision','reason'))throw mal();
 const i=p_input,aid=uuidDe(i,'actionId'),cid=uuidDe(i,'claimId'),dec=texto(i,'decision'),por=motivoDe(i);
 if(!aid||!cid||(dec!=='approve'&&dec!=='reject')||(por===null?dec!=='approve':!entre(por,3,1000)))throw mal();
 const antes=await recibo(c,recibos,p_actor,aid,i);if(antes)return antes;
 const r=await c.una(reclamos,{id:cid});if(!r)throw new Falla('P0002','Claim not found');
 const res=await revisa(c,{p_actor,p_input:{actionId:derivado(aid,'claim-review'),claimId:cid,decision:dec,...por===null?{}:{reason:por}}}) as Fila;
 await c.inserta(bitacora,{actor_id:p_actor,action_id:aid,kind:'claim',target_id:cid,place_id:r.place_id,decision:dec,reason:por,before:{status:r.status,method:r.method,isDispute:r.is_dispute},after:res});
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result:res});return res;
}
/** dir_claim_expire_due. Fewer at a time than in Postgres (500): all of them go in one step of D1; what is left is for the next call. */
export async function vence(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const aid=objeto(p_input)?uuidDe(p_input,'actionId'):null;
 if(typeof p_actor!=='string'||!objeto(p_input)||!aid||!esPedido(p_input,'actionId'))throw new Falla('22023','Invalid sweep');
 const antes=await recibo(c,recibos,p_actor,aid,p_input);if(antes)return antes;
 const due=await c.filas(reclamos,{sql:"t.status in('open','code_sent') and t.expires_at<=?1",valores:[c.ahora]},{orden:'t.expires_at',tope:100}),todos:[Fila,Cierre][]=[];
 // One open claim for each place: no two of them touch the same one.
 for(const r of due)todos.push([r,await leeCierre(c,r.place_id)]);
 for(const [r,k] of todos)await cierra(c,r,k,{estado:'expired',actor:p_actor,accion:derivado(aid,String(r.id))});
 const result={expired:due.length};
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:p_input,result});return result;
}

/** Rows read by hand, as the table gives them. */
const comoFilas=(t:Tabla,rows:Fila[])=>rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,t.selladas?.includes(k)||!t.columnas[k]?v:saca(t.columnas[k]!.tipo,v)])));
const R=reclamos.en,L=lugares.en;
/** dir_claim_read: only who opened it; never the mark of the code, the whole destination nor who reviewed. */
export async function ver(x:Lectura,{p_actor,p_claim}:Fila):Promise<unknown>{
 const {results}=await x.db.prepare(`select t.*,p.slug p_slug,p.name p_name from ${R} t join ${L} p on p.id=t.place_id where t.id=?1 and t.claimant_id=?2`).bind(p_claim,p_actor).all<Fila>();
 if(!results.length)return null;
 const [r]=await x.abre(reclamos,comoFilas(reclamos,results)),m=String(r!.method),codigo=CODIGO.includes(m);
 const [l]=await x.abre(lugares,(await x.db.prepare(`select p.id,p.phone,p.email from ${L} p where p.id=?1`).bind(r!.place_id).all<Fila>()).results);
 return {claimId:r!.id,slug:r!.p_slug,placeName:r!.p_name,method:m,status:r!.status,isDispute:r!.is_dispute,selfSignup:r!.self_signup,destinationMasked:m==='phone_listed'?tapa(l!.phone):m==='email_listed'?tapa(l!.email):m==='email_domain'?tapa(r!.contact_email):null,
  attemptsLeft:5-Number(r!.otp_attempts),sendsLeft:codigo?3-Number(r!.otp_sends):0,codeExpiresAt:r!.otp_expires_at,expiresAt:r!.expires_at,decisionReason:r!.decision_reason,createdAt:r!.created_at,resolvedAt:r!.resolved_at};
}
/** dir_claim_options */
export async function opciones(x:Lectura,{p_slug}:Fila):Promise<unknown>{
 const [p]=await x.abre(lugares,(await x.db.prepare(`select p.id,p.email,p.phone,p.website from ${L} p where p.slug=?1 and p.status='published'`).bind(p_slug).all<Fila>()).results);
 if(!p)return null;
 const mira=enLectura(x),host=anfitrion(p.website);
 return {emailListed:await correoElegible(mira,p,Date.parse(x.ahora))?tapa(p.email):null,websiteHost:host!==null&&!CORREOS_LIBRES.includes(host)&&await independiente(mira,p.id,'website')?host:null,
  phoneListed:p.phone!==null&&await independiente(mira,p.id,'phone'),smsEnabled:await sms(x.fuera)};
}
/** dir_claim_queue */
export async function fila(x:Lectura,{p_limit}:Fila):Promise<unknown>{
 const most=Math.min(Math.max(Number(p_limit??50),1),200);
 const {results}=await x.db.prepare(`select t.*,p.slug p_slug,p.name p_name,p.status p_status,p.claim_status p_claim from ${R} t join ${L} p on p.id=t.place_id where t.status in('open','code_sent') and t.status='open' and t.method in('document_review','hacienda_juridica') order by t.created_at limit ?1`).bind(most).all<Fila>();
 return (await x.abre(reclamos,comoFilas(reclamos,results))).map(r=>({claimId:r.id,placeId:r.place_id,slug:r.p_slug,placeName:r.p_name,placeStatus:r.p_status,claimStatus:r.p_claim,claimantId:r.claimant_id,method:r.method,isDispute:r.is_dispute,selfSignup:r.self_signup,
  evidence:r.evidence,note:r.note,createdAt:r.created_at,expiresAt:r.expires_at}));
}
