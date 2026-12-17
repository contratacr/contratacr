import {Plus,UserPlus} from 'lucide-react';
import {IconBadge} from '@/lib/visuals/section-icon';
import {Link} from '@/i18n/navigation';

/**
 * «¿Ofrece este servicio?» card — one wording everywhere (owner 2026-12-09); opens «Ofrezco servicios» (the professional
 * form; in business sections with its business-name field focused, owner 2026-12-16).
 * Same shape and band as a result card (production's TarjetaPublicarProyecto). `kind` only tags the markup for specs.
 * Its icon is the app's own icon circle (owner 2026-12-10). Server-safe.
 */
export function AddListingCard({kind,locale,className=''}:{kind:'business'|'professional';locale:string;className?:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 // Computers (parity audit 2026-12-11): the same card in the results list, shaped like a result card — text left, button
 // right — instead of the phone's full-width button. Phones unchanged.
 return <article data-missing-card={kind} className={`flex min-w-0 flex-col gap-3 bg-white px-4 py-3 text-[#162543] lg:grid lg:grid-cols-[minmax(0,1fr)_216px] lg:items-center lg:gap-4 lg:rounded-2xl lg:border lg:border-[#e5e7eb] lg:p-4 xl:grid-cols-[minmax(0,1fr)_292px] xl:gap-5 ${className}`}>
  <div className="flex min-w-0 items-start gap-2.5 lg:items-center">
   <IconBadge icon={UserPlus} className="!h-[52px] !w-[52px]" glyphClassName="!h-6 !w-6"/>
   <div className="min-w-0 flex-1">
    <p className="text-[15px] font-bold leading-[1.2] text-[#111827]">{t('¿Ofrece este servicio?','Do you offer this service?')}</p>
    <p className="mt-1 text-[13px] leading-snug text-[#526277]">{t('Cree su perfil gratis y empiece a recibir clientes.','Create your free profile and start getting customers.')}</p>
   </div>
  </div>
  {/* Same column and same button as a result card (owner 2026-12-11): right column of the card, full width, 44 px. */}
  <div className="lg:flex lg:h-full lg:items-center lg:border-l lg:border-[#e5e7eb] lg:pl-4">
  <Link href={kind==='business'?'/registro/profesional?negocio=1':'/registro/profesional'} data-add-business={kind}
   className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-3 py-1.5 text-center text-[13px] font-bold leading-tight text-white transition-colors hover:bg-[#0089bb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
   <Plus className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden="true"/>
   <span className="min-w-0 break-words">{t('Crear mi perfil','Create my profile')}</span>
  </Link>
  </div>
 </article>;
}

