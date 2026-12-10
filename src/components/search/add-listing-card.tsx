import {Plus} from 'lucide-react';
import {Link} from '@/i18n/navigation';

/**
 * «¿Ofrece este servicio?» card — one wording everywhere (owner 2026-12-09); opens the Profesional / Negocio question.
 * Same shape and band as a result card (production's TarjetaPublicarProyecto). `kind` only tags the markup for specs.
 * Inline SVG in the brand colours, no image request. Server-safe.
 */
export function AddListingCard({kind,locale,className=''}:{kind:'business'|'professional';locale:string;className?:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 return <article data-missing-card={kind} className={`flex min-w-0 flex-col gap-3 bg-white px-4 py-3 text-[#162543] ${className}`}>
  <div className="flex min-w-0 items-start gap-2.5">
   <AddListingArt/>
   <div className="min-w-0 flex-1">
    <p className="text-[15px] font-bold leading-[1.2] text-[#111827]">{t('¿Ofrece este servicio?','Do you offer this service?')}</p>
    <p className="mt-1 text-[13px] leading-snug text-[#526277]">{t('Cree su perfil gratis y empiece a recibir clientes.','Create your free profile and start getting customers.')}</p>
   </div>
  </div>
  <Link href="/registro?paso=profesional" data-add-business={kind}
   className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-3 py-1.5 text-center text-[13px] font-bold leading-tight text-white transition-colors hover:bg-[#0089bb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
   <Plus className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden="true"/>
   <span className="min-w-0 break-words">{t('Crear mi perfil','Create my profile')}</span>
  </Link>
 </article>;
}

/** 52 px round art: a person plus a cyan «+». */
function AddListingArt(){
 return <svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true" className="shrink-0">
  <circle cx="26" cy="26" r="26" fill="#EBF5FB"/>
  <g>
   <circle cx="24" cy="19" r="6" fill="#fff" stroke="#162543" strokeWidth="2"/>
   <path d="M13 38c0-6.5 5-10.5 11-10.5S35 31.5 35 38" fill="#009FD9" stroke="#162543" strokeWidth="2" strokeLinecap="round"/>
  </g>
  <circle cx="39" cy="38" r="7.5" fill="#009FD9" stroke="#fff" strokeWidth="2"/>
  <path d="M39 34.5v7M35.5 38h7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"/>
 </svg>;
}
