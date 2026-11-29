'use client';
import {useState,type FormEvent} from 'react';
import Link from 'next/link';
import {CheckCircle2} from 'lucide-react';
import {SafetyNotice,focusRing,primaryButton,secondaryButton,tr} from './listing-detail-parts';
import {LISTING_REQUEST_SLOTS,listingRequestBodySchema,listingRequestErrorText,listingRequestSlotLabel,type ListingRequestKind} from '@/lib/directory/listing-requests';

/**
 * Multivertical V5 (2026-11-28): request form of a listing — "Me interesa", "Agendar prueba de manejo" (vehicles) or
 * "Agendar visita" (properties). The page already required a session; the e-mail of the account is added by the route.
 * The requestId is fixed per form, so pressing "Enviar" again after a network error never duplicates the request.
 */
const field=`mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[#d7e1ea] bg-white px-3 py-2 text-base text-[#162543] ${focusRing}`;
function crToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function plusDays(iso:string,days:number){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}

export function ListingRequestForm({code,kind,title,backHref,locale,defaultName,email,vehicle,rent,reserved}:{code:string;kind:ListingRequestKind;title:string;backHref:string;locale:string;defaultName:string;email:string;vehicle:boolean;rent?:boolean;reserved?:boolean}){
 const t=tr(locale),[requestId]=useState(()=>crypto.randomUUID());
 const [name,setName]=useState(defaultName),[phone,setPhone]=useState(''),[message,setMessage]=useState(''),[date,setDate]=useState(''),[slot,setSlot]=useState('');
 const [sending,setSending]=useState(false),[error,setError]=useState(''),[done,setDone]=useState<null|{duplicate:boolean}>(null);
 const scheduled=kind!=='interest',today=crToday();
 const heading=kind==='interest'?t('Me interesa este anuncio','I am interested in this listing'):kind==='test_drive'?t('Agendar prueba de manejo','Book a test drive'):t('Agendar visita','Book a visit');

 async function submit(e:FormEvent){
  e.preventDefault();if(sending)return;setError('');
  const body=listingRequestBodySchema.safeParse({requestId,kind,name,phone,message,...scheduled?{preferredDate:date,preferredSlot:slot}:{}});
  if(!body.success){
   const path=body.error.issues[0]?.path[0];
   setError(body.error.issues.some(i=>i.message==='links')?listingRequestErrorText('links',locale)
    :path==='name'?t('Escriba su nombre (2 a 80 caracteres).','Enter your name (2 to 80 characters).')
    :path==='phone'?t('Revise el teléfono (por ejemplo 8888 8888).','Check the phone number (for example 8888 8888).')
    :listingRequestErrorText('invalid',locale));return;
  }
  setSending(true);
  try{
   const r=await fetch(`/api/anuncios/${encodeURIComponent(code)}/solicitud`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body.data)});
   const j=await r.json().catch(()=>({})) as {reason?:string;duplicate?:boolean};
   if(!r.ok){setError(listingRequestErrorText(j.reason,locale));return;}
   setDone({duplicate:j.duplicate===true});
  }catch{setError(t('No se pudo confirmar el envío. Pulse "Enviar" otra vez: no se duplicará.','Sending could not be confirmed. Press "Send" again: it will not be duplicated.'));}
  finally{setSending(false);}
 }

 if(reserved)return <div className="space-y-4 text-[#162543]" data-listing-request-reserved>
  <h1 className="text-2xl font-extrabold">{t('Anuncio reservado','Listing reserved')}</h1>
  <SafetyNotice><p>{t('El vendedor marcó este anuncio como reservado y por ahora no recibe solicitudes.','The seller marked this listing as reserved and it is not taking requests for now.')}</p></SafetyNotice>
  <Link href={backHref} className={secondaryButton}>{t('Volver al anuncio','Back to the listing')}</Link>
 </div>;
 if(done)return <section className="space-y-4 rounded-2xl border border-[#d7e1ea] p-5 text-[#162543]" data-listing-request-done={done.duplicate?'duplicate':'sent'}>
  <p className="flex items-start gap-2 text-lg font-bold"><CheckCircle2 aria-hidden className="mt-1 size-5 shrink-0 text-emerald-700"/>
   {done.duplicate?t('Ya tenía una solicitud abierta en este anuncio.','You already had an open request on this listing.'):t('Solicitud enviada.','Request sent.')}</p>
  <p className="text-sm">{t(`El vendedor la ve en su panel y le responderá a ${email}${phone?' o a su teléfono':''}.`,`The seller sees it in their panel and will reply to ${email}${phone?' or to your phone':''}.`)}</p>
  <Link href={backHref} className={secondaryButton}>{t('Volver al anuncio','Back to the listing')}</Link>
 </section>;

 return <form onSubmit={submit} noValidate className="space-y-4 text-[#162543]" data-listing-request-form={kind}>
  <header className="space-y-1"><h1 className="text-2xl font-extrabold">{heading}</h1><p className="break-words text-sm text-slate-700">{title}</p></header>
  <label className="block text-sm font-medium">{t('Nombre','Name')}<input className={field} value={name} maxLength={80} autoComplete="name" onChange={e=>setName(e.target.value)} required/></label>
  <label className="block text-sm font-medium">{t('Teléfono (opcional)','Phone (optional)')}<input className={field} value={phone} maxLength={24} inputMode="tel" autoComplete="tel" onChange={e=>setPhone(e.target.value)}/></label>
  <p className="text-sm text-slate-700">{t(`El vendedor también verá su correo: ${email}.`,`The seller will also see your e-mail: ${email}.`)}</p>
  {scheduled&&<div className="grid gap-3 sm:grid-cols-2">
   <label className="block text-sm font-medium">{t('Fecha preferida (opcional)','Preferred date (optional)')}<input type="date" className={field} value={date} min={today} max={plusDays(today,60)} onChange={e=>setDate(e.target.value)} data-listing-request-date/></label>
   <label className="block text-sm font-medium">{t('Horario preferido (opcional)','Preferred time (optional)')}<select className={field} value={slot} onChange={e=>setSlot(e.target.value)} data-listing-request-slot>
    <option value="">{t('Cualquiera','Any')}</option>{LISTING_REQUEST_SLOTS.map(s=><option key={s} value={s}>{listingRequestSlotLabel(s,locale)}</option>)}</select></label>
  </div>}
  <label className="block text-sm font-medium">{t('Mensaje (opcional, sin enlaces)','Message (optional, no links)')}<textarea className={field} rows={4} maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)}/></label>
  <SafetyNotice tone={rent?'warning':'info'}>
   <p>{vehicle?t('Nunca pague ni deposite antes de ver el vehículo en persona y revisar sus documentos.','Never pay or make a deposit before seeing the vehicle in person and checking its documents.')
    :t('Nunca pague ni deposite antes de ver el inmueble en persona y comprobar que quien lo ofrece es el dueño o su agente.','Never pay or make a deposit before seeing the property in person and checking that the person offering it is the owner or their agent.')}</p>
   <p>{t('ContrataCR no cobra por estas solicitudes ni pide pagos en nombre del vendedor.','ContrataCR does not charge for these requests or ask for payments on behalf of the seller.')}</p>
  </SafetyNotice>
  {error&&<p role="alert" className="text-sm text-red-700" data-listing-request-error>{error}</p>}
  <div className="grid gap-2 min-[420px]:grid-cols-2">
   <Link href={backHref} className={secondaryButton}>{t('Cancelar','Cancel')}</Link>
   <button type="submit" className={primaryButton} disabled={sending} data-listing-request-send>{sending?t('Enviando…','Sending…'):t('Enviar','Send')}</button>
  </div>
 </form>;
}
