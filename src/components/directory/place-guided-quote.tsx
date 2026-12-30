'use client';
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import {useState,type ReactNode} from 'react';
import {Modal} from '@/components/ui/modal';
import {useSiteFeatures} from '@/components/site-features';
import {GuidedQuestionsField} from '@/components/projects/guided-request-fields';
import {missingGuidedAnswers,quoteWhatsAppText,type GuidedAnswers} from '@/lib/projects/guided-questions';
import {WhatsAppLogo} from '@/components/ui/whatsapp-logo';

/**
 * «Cotizar» de la ficha de un negocio con WhatsApp (2026-11-30): antes de abrir WhatsApp pregunta lo mismo que una
 * solicitud (el conjunto genérico, porque un negocio no tiene un servicio del catálogo) y lo pone en el mensaje. El
 * enlace de siempre queda en el HTML: sin JavaScript, o si la persona cierra, funciona igual que antes. Nada se envía
 * solo: WhatsApp abre con el texto y la persona lo manda. Solo lleva lo que eligió aquí; nunca datos de la cuenta.
 */
export function PlaceGuidedQuote({slug,href,locale,className,children}:{slug:string;href:string;locale:string;className?:string;children:ReactNode}){
 const en=locale==='en';
 // REQUEST_SENTENCE_ENABLED: «¿Qué necesita?» before the questions; off, «¿Algo más?» after them.
 const sentence=Boolean(useSiteFeatures().requestSentence);
 const [open,setOpen]=useState(false);
 useCerrarConAtras(open,()=>setOpen(false));
 const [answers,setAnswers]=useState<GuidedAnswers>({});
 const [missing,setMissing]=useState<string[]>([]);
 const [extra,setExtra]=useState('');
 const parsed=(()=>{try{return new URL(href);}catch{return null;}})();
 const number=parsed?.pathname.replace(/\D/g,'')??'';
 // The name is already in the old prefilled text («… ContrataCR (Name).»): same words, no extra prop.
 const name=(parsed?.searchParams.get('text')??'').match(/\(([^()]+)\)\.?\s*$/)?.[1]??'';
 const text=quoteWhatsAppText({serviceLabel:name,categoryId:null,answers,extra,max:sentence?300:240,locale:en?'en':'es',intro:en?`Hello, I would like a quote. I found your listing on ContrataCR (${name}).`:`Hola, quisiera una cotización. Vi su ficha en ContrataCR (${name}).`});
 const finalHref=number?`https://wa.me/${number}?text=${encodeURIComponent(text)}`:href;
 const record=()=>{try{void fetch(`/api/lugar/${encodeURIComponent(slug)}/contacto`,{method:'POST',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({channel:'whatsapp'})}).catch(()=>{});}catch{/* ignore */}};
 const ready=missingGuidedAnswers(null,answers).length===0;
 return <>
  <a href={href} className={className} data-place-contact="whatsapp" data-place-guided-quote onClick={e=>{if(!number)return;e.preventDefault();setOpen(true);}}>{children}</a>
  {open&&<Modal open historial={false} onClose={()=>setOpen(false)} title={en?'Get a quote':'Cotizar'} subtitle={en?'A few questions so they can quote you on WhatsApp.':'Unas preguntas para que le coticen por WhatsApp.'} size="lg" mobilePresentation="fullscreen"
   footer={<div className="flex w-full justify-end">{ready
    ?<a href={finalHref} target="_blank" rel="noopener noreferrer" data-place-quote-whatsapp onClick={()=>{record();setOpen(false);}} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-8 text-base font-bold text-white hover:bg-[#1ebe5a] sm:w-auto"><WhatsAppLogo/>{en?'Continue on WhatsApp':'Seguir en WhatsApp'}</a>
    :<button type="button" data-place-quote-whatsapp onClick={()=>setMissing(missingGuidedAnswers(null,answers))} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-8 text-base font-bold text-white sm:w-auto"><WhatsAppLogo/>{en?'Continue on WhatsApp':'Seguir en WhatsApp'}</button>}</div>}>
   <div className="flex flex-col gap-6" data-place-quote-form>
    {sentence&&<label className="block"><span className="mb-1.5 block text-[15px] font-semibold text-[#162543]">{en?'What do you need?':'¿Qué necesita?'} <span className="font-normal text-[#68778d]">{en?'(optional)':'(opcional)'}</span></span>
     <textarea value={extra} onChange={e=>setExtra(e.target.value.slice(0,240))} maxLength={240} placeholder={en?'E.g. I am looking for someone to repair a washing machine':'Ej.: Busco quien repare una lavadora'} className="min-h-[96px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"/></label>}
    <GuidedQuestionsField categoryId="" value={answers} onChange={next=>{setAnswers(next);setMissing(m=>m.filter(id=>!next[id]));}} missing={missing}/>
    {!sentence&&<label className="block"><span className="mb-1.5 block text-[15px] font-semibold text-[#162543]">{en?'Anything else?':'¿Algo más?'} <span className="font-normal text-[#68778d]">{en?'(optional)':'(opcional)'}</span></span>
     <textarea value={extra} onChange={e=>setExtra(e.target.value.slice(0,240))} maxLength={240} className="min-h-[96px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"/></label>}
    <p className="text-[13px] leading-relaxed text-[#52627a]">{en?'WhatsApp opens with the message ready. You decide whether to send it.':'WhatsApp se abre con el mensaje listo. Usted decide si lo envía.'}</p>
   </div>
  </Modal>}
 </>;
}
