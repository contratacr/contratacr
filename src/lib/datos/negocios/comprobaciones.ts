import type {Cambio} from '../decidir';
import {intentaUuid} from '../valores';
import {corta,derivado,entre,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import type {Fila} from '../tipos';
import {enLugar,retrato} from './encargados';
import {otroPaso} from './lugar';
import {sms,tapa} from './reclamos';
import {bitacora,chequeos,encargados,horas,lugares,permisosSalud,reclamos,recibos} from './tablas';

// The code to the phone of a business that its owner just added (750) and the health permit of a pharmacy (277).
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const HEX=/^[a-f0-9]{64}$/,DIA_MS=86_400_000;

/** What both functions of the code ask of their request. */
function delCodigo({p_actor,p_input}:Fila,que:string){
 const i=objeto(p_input)?p_input:{},pid=intentaUuid(texto(i,'placeId')),huella=texto(i,'codeHash')??'';
 if(typeof p_actor!=='string'||!pid||!HEX.test(huella)||Object.keys(i).some(k=>!['placeId','codeHash'].includes(k)))throw new Falla('22023',que);
 return {actor:p_actor,pid,huella};
}
/** dir_owner_created_claim: the claim of the one who added it and still owns it. */
async function suAlta(c:Cambio,actor:string,pid:string):Promise<string>{
 const suyas=await c.filas(encargados,{place_id:pid,user_id:actor,role:'owner',status:'active'});
 for(const r of await c.filas(reclamos,{place_id:pid,claimant_id:actor,method:'owner_created',status:'approved'}))if(suyas.some(m=>m.claim_id===r.id))return String(r.id);
 throw new Falla('P0002','Place not found');
}
const pendiente=()=>new Falla('22023','Place already published or closed',{hint:'dir_owner_phone_not_pending'});

/** dir_owner_phone_send_code */
export async function mandaAlTelefono(c:Cambio,args:Fila):Promise<unknown>{
 const {actor,pid,huella}=delCodigo(args,'Invalid code request');
 await suAlta(c,actor,pid);
 const p=(await c.una(lugares,{id:pid}))!;
 if(p.status!=='draft')throw pendiente();
 if(!await sms(c.fuera))throw new Falla('22023','Codes by SMS are off',{hint:'dir_claim_sms_disabled'});
 const destino=p.phone??texto(p.attributes as Fila,'whatsapp');
 if(destino===null)throw new Falla('22023','No phone on this place',{hint:'dir_claim_phone_unavailable'});
 const k=await c.una(chequeos,{place_id:pid});
 if(k&&k.user_id!==actor)throw new Falla('P0002','Place not found');
 if(k&&k.verified_at!==null)throw new Falla('22023','Already verified',{hint:'dir_owner_phone_not_pending'});
 const nueva=!k||Date.parse(String(k.window_started_at))<=c.ms-DIA_MS,van=nueva?0:Number(k.sends);
 if(van>=3)throw new Falla('54000','No more codes today',{hint:'dir_claim_send_cap'});
 if(k&&k.last_sent_at!==null&&Date.parse(String(k.last_sent_at))>c.ms-60_000)throw new Falla('54000','Wait before asking for another code',{hint:'dir_claim_code_cooldown'});
 const vence=c.hace(-600_000),mas={otp_hash:huella,otp_expires_at:vence,otp_attempts:0,sends:van+1,last_sent_at:c.ahora,...nueva?{window_started_at:c.ahora}:{}};
 if(k)await c.cambia(chequeos,k,mas);else await c.inserta(chequeos,{place_id:pid,user_id:actor,...mas});
 return {placeId:pid,status:'code_sent',channel:'sms',destination:destino,destinationMasked:tapa(destino),codeExpiresAt:vence,sendsLeft:2-van};
}
/** dir_owner_phone_verify: the right code publishes the business. */
export async function compruebaTelefono(c:Cambio,args:Fila):Promise<unknown>{
 const {actor,pid,huella}=delCodigo(args,'Invalid code'),cid=await suAlta(c,actor,pid);
 const k=await c.una(chequeos,{place_id:pid});
 if(!k||k.user_id!==actor||k.otp_hash===null)throw new Falla('22023','Ask for a code first',{hint:'dir_claim_no_code_sent'});
 const p=(await c.una(lugares,{id:pid}))!;
 if(p.status!=='draft'||k.verified_at!==null)throw pendiente();
 if(Date.parse(String(k.otp_expires_at))<=c.ms)return {placeId:pid,verified:false,reason:'code_expired',attemptsLeft:0};
 const van=Number(k.otp_attempts)+1;
 if(k.otp_hash!==huella){
  await c.cambia(chequeos,k,van>=5?{otp_attempts:5,otp_hash:null,otp_expires_at:null}:{otp_attempts:van});
  return {placeId:pid,verified:false,reason:'wrong_code',attemptsLeft:Math.max(5-van,0)};
 }
 const h=await c.filas(horas,{place_id:pid});
 await c.cambia(chequeos,k,{otp_attempts:van,otp_hash:null,otp_expires_at:null,verified_at:c.ahora});
 const e=await otroPaso(c,actor,{action:'status',actionId:derivado(pid,'owner-phone-publish'),placeId:pid,revision:p.revision,status:'published',source:{id:'owner'}},{p,h});
 await enLugar(c,e.p,e.h,{actor,accion:derivado(pid,'owner-phone-level'),estado:'claimed',nivel:'claimed',reclamo:cid});
 return {placeId:pid,slug:p.slug,verified:true,status:e.p.status};
}

/** dir_admin_pharmacy_verify */
export async function permisoDeFarmacia(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid permit');
 if(typeof p_actor!=='string'||!objeto(p_input)||typeof p_input.revision!=='number'||!objeto(p_input.evidence))throw mal();
 const i=p_input,ev=i.evidence as Fila,aid=uuidDe(i,'actionId'),pid=uuidDe(i,'placeId'),rev=i.revision as number;
 const num=corta(texto(i,'permitNumber')??''),autoridad=corta(texto(i,'authority')??'')||'Ministerio de Salud',referencia=corta(texto(ev,'reference')??''),nota=texto(ev,'note');
 if(Object.keys(i).some(k=>!['actionId','placeId','revision','permitNumber','authority','evidence'].includes(k))||Object.keys(ev).some(k=>!['kind','reference','note'].includes(k))
  ||!Number.isInteger(rev)||!aid||!pid||!/^[A-Za-z0-9][A-Za-z0-9 ./-]{2,39}$/.test(num)||!entre(autoridad,2,120)||!['document','official_registry','inspection'].includes(texto(ev,'kind')??'')
  ||!entre(referencia,3,300)||[...(nota??'')].length>500)throw mal();
 const previo=await recibo(c,recibos,p_actor,aid,i);if(previo)return previo;
 let p=await c.una(lugares,{id:pid});
 if(!p)throw new Falla('P0002','Place not found');
 if(p.vertical_id!=='pharmacy')throw new Falla('22023','Permits are for pharmacies',{hint:'dir_permit_vertical'});
 if(p.status==='removed')throw new Falla('P0002','Place removed');
 if(p.revision!==rev)throw new Falla('PT409','Place changed');
 const h=await c.filas(horas,{place_id:pid}),antes=retrato(p,h),borrador=p.status==='draft',nivel=p.verification_level;
 let e=await otroPaso(c,p_actor,{action:'update',actionId:derivado(aid,'permit-number'),placeId:pid,revision:rev,place:{attributes:{...p.attributes as Fila,licenseNumber:num}},source:{id:'contratacr',ref:`permit:${[...num].slice(0,100).join('')}`}},{p,h});
 if(nivel!=='license_verified')e=await otroPaso(c,p_actor,{action:'verify',actionId:derivado(aid,'permit-verify'),placeId:pid,revision:e.p.revision,verificationLevel:'license_verified'},e);
 if(borrador)e=await otroPaso(c,p_actor,{action:'status',actionId:derivado(aid,'permit-publish'),placeId:pid,revision:e.p.revision,status:'published'},e);
 p=e.p;
 await c.inserta(permisosSalud,{id:derivado(aid,'permit'),place_id:pid,permit_number:num,authority:autoridad,evidence:{kind:texto(ev,'kind'),reference:referencia,...corta(nota??'')?{note:corta(nota!)}:{}},verified_by:p_actor,action_id:aid});
 const v=(await c.fuera.lee(`dir_verticals?select=active,requires_license&id=eq.pharmacy`))[0];
 const result={placeId:pid,slug:p.slug,revision:p.revision,status:p.status,verificationLevel:p.verification_level,
  public:['published','closed_permanently'].includes(String(p.status))&&v?.active===true&&(v.requires_license!==true||p.verification_level==='license_verified')};
 await c.inserta(bitacora,{actor_id:p_actor,action_id:aid,kind:'permit',target_id:pid,place_id:pid,decision:'verify_permit',reason:num,before:antes,after:{...retrato(p,e.h),authority:autoridad,evidenceKind:texto(ev,'kind')}});
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result});return result;
}
