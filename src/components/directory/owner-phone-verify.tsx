'use client';
import {useRef,useState} from 'react';

/**
 * «Crear mi negocio», Paso 2 de 3 «Verifique el teléfono» (owner 2026-12-09): the same code step as the claim flow
 * (place-claim.tsx «Escriba el código»), for the phone the owner typed. POST /api/negocio/crear/codigo sends the code,
 * /verificar checks it; a correct code publishes the business at once. Used in the creation flow (business-signup.tsx)
 * and in the «Pendiente de verificación» banner of «Mi negocio». When the phone channel is off (DIR_CLAIM_SMS_ENABLED),
 * it says so and the business waits for the team.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const button=`inline-flex min-h-11 items-center justify-center rounded-full bg-[#009FD9] px-5 text-[14px] font-bold text-white hover:bg-[#0089bb] disabled:opacity-60 ${ring}`;
const secondary=`inline-flex min-h-11 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-5 text-[14px] font-bold text-[#162543] hover:border-[#b9c8d6] disabled:opacity-60 ${ring}`;
const field='min-h-12 w-full rounded-xl border border-[#d7e1ea] bg-white px-3.5 text-base text-[#162543] focus:border-[#009FD9] focus:outline-none';
const REASONS:Record<string,[string,string]>={
 claim_sms_disabled:['La verificación por teléfono todavía no está disponible. El equipo de ContrataCR revisará su negocio y lo publicará.','Phone verification is not available yet. The ContrataCR team will review your business and publish it.'],
 claim_phone_unavailable:['Su negocio no tiene teléfono. Agréguelo en "Contacto, horario y descripción".','Your business has no phone. Add it in "Contact, hours and description".'],
 claim_send_cap:['Ya se enviaron todos los códigos permitidos por hoy. Intente mañana.','All allowed codes for today were already sent. Please try tomorrow.'],
 claim_code_cooldown:['Espere un minuto antes de pedir otro código.','Please wait a minute before asking for another code.'],
 claim_no_code_sent:['Pida un código primero.','Ask for a code first.'],
 owner_phone_not_pending:['Este negocio ya no está pendiente de verificación.','This business is no longer pending verification.'],
 code_format:['Escriba los 6 dígitos del código.','Please type the 6 digits of the code.'],
 code_expired:['El código venció. Pida otro código.','The code expired. Ask for another code.'],
 wrong_code:['El código no coincide.','The code does not match.'],
 migration_missing:['La verificación no está disponible en este momento. El equipo de ContrataCR revisará su negocio.','Verification is not available right now. The ContrataCR team will review your business.'],
 unavailable:['No disponible en este momento. Intente de nuevo.','Not available right now. Please try again.'],
};
type Sent={masked:string;devCode?:string};
export function OwnerPhoneVerify({placeId,locale,smsEnabled,onVerified,onSkip,skipLabel}:{placeId:string;locale:string;smsEnabled:boolean;onVerified:()=>void;onSkip?:()=>void;skipLabel?:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,msg=(r:string)=>(REASONS[r]??REASONS.unavailable)![en?1:0];
 const [sent,setSent]=useState<Sent|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const codeRef=useRef<HTMLInputElement>(null);
 const post=async(url:string,body:unknown)=>{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json','accept-language':en?'en':'es'},body:JSON.stringify(body)});return {status:r.status,data:await r.json().catch(()=>({})) as Record<string,unknown>};};
 const send=async()=>{
  setBusy(true);setError(null);
  try{const s=await post('/api/negocio/crear/codigo',{placeId});
   if(s.status!==200){setError(msg(String(s.data.reason??'unavailable')));return;}
   setSent({masked:String(s.data.destinationMasked??''),devCode:s.data.devCode as string|undefined});
  }catch{setError(msg('unavailable'));}finally{setBusy(false);}
 };
 const verify=async()=>{
  setBusy(true);setError(null);
  try{const v=await post('/api/negocio/crear/verificar',{placeId,code:(codeRef.current?.value??'').trim()});
   if(v.status!==200){setError(msg(String(v.data.reason??'unavailable')));return;}
   if(v.data.verified===true){onVerified();return;}
   const reason=String(v.data.reason??'wrong_code');
   setError(reason==='wrong_code'?`${msg('wrong_code')} ${t('Intentos restantes: ','Attempts left: ')}${String(v.data.attemptsLeft??0)}`:msg(reason));
  }catch{setError(msg('unavailable'));}finally{setBusy(false);}
 };
 const skip=onSkip&&<button type="button" disabled={busy} onClick={onSkip} data-owner-phone-skip className={secondary}>{skipLabel??t('Verificar después','Verify later')}</button>;
 if(!smsEnabled)return <div className="space-y-3" data-owner-phone-verify="off">
  <p className="text-[15px] leading-relaxed text-[#334155]">{msg('claim_sms_disabled')}</p>
  {skip&&<div className="flex flex-wrap gap-2">{skip}</div>}
 </div>;
 return <div className="space-y-3" data-owner-phone-verify={sent?'code':'idle'}>
  {!sent
   ?<><p className="text-[15px] leading-relaxed text-[#334155]">{t('Le enviaremos un código por mensaje de texto al teléfono de su negocio. Al confirmarlo, su negocio se publica de inmediato.','We will text a code to your business phone. Once you confirm it, your business is published right away.')}</p>
    <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>void send()} data-owner-phone-send className={button}>{t('Enviar código','Send code')}</button>{skip}</div></>
   :<form className="space-y-3" onSubmit={e=>{e.preventDefault();void verify();}}>
     <p data-owner-phone-sent-to={sent.masked}>{t('Enviamos un código al teléfono ','We sent a code to the phone ')}<span className="font-semibold">{sent.masked}</span>. {t('El código vence en 10 minutos.','The code expires in 10 minutes.')}</p>
     {sent.devCode&&<p className="rounded-xl border border-dashed border-slate-400 p-2 text-sm" data-claim-dev-code={sent.devCode}>{t('Prueba local (sin envío real): el código es ','Local test (nothing is sent): the code is ')}<span className="font-mono">{sent.devCode}</span></p>}
     <label className="flex flex-col gap-1.5 text-sm font-semibold">{t('Código de 6 dígitos','6-digit code')}
      <input ref={codeRef} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={field}/></label>
     <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy} data-owner-phone-confirm className={button}>{t('Confirmar código','Confirm code')}</button>
      <button type="button" disabled={busy} onClick={()=>void send()} className={secondary}>{t('Enviar otro código','Send another code')}</button>{skip}</div>
    </form>}
  {error&&<p role="alert" data-owner-phone-error className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
 </div>;
}

/** «Mi negocio»: banner of a business created with «Crear mi negocio» that is still «Pendiente de verificación». */
export function PendingVerificationBanner({placeId,locale,smsEnabled}:{placeId:string;locale:string;smsEnabled:boolean}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [open,setOpen]=useState(false),[done,setDone]=useState(false);
 if(done)return <p role="status" data-owner-pending-done className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{t('Teléfono verificado: su negocio ya está publicado.','Phone verified: your business is now published.')}</p>;
 return <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950" data-owner-pending={placeId}>
  <p className="text-sm font-bold">{t('Pendiente de verificación','Pending verification')}</p>
  <p className="text-sm leading-relaxed">{smsEnabled?t('Solo usted ve este negocio. Verifique el teléfono para publicarlo de inmediato; también lo puede revisar el equipo de ContrataCR.','Only you can see this business. Verify the phone to publish it right away; the ContrataCR team can also review it.')
   :t('Solo usted ve este negocio. El equipo de ContrataCR lo revisará y lo publicará. Mientras tanto, puede completar su ficha.','Only you can see this business. The ContrataCR team will review and publish it. Meanwhile, you can complete your page.')}</p>
  {smsEnabled&&(!open
   ?<button type="button" onClick={()=>setOpen(true)} data-owner-pending-verify className={button}>{t('Verificar el teléfono','Verify the phone')}</button>
   :<OwnerPhoneVerify placeId={placeId} locale={locale} smsEnabled onVerified={()=>{setDone(true);window.location.reload();}}/>)}
 </div>;
}
