import {Plus,UserPlus} from 'lucide-react';
import {IconBadge} from '@/lib/visuals/section-icon';
import {Link} from '@/i18n/navigation';

/**
 * «¿Ofrece este servicio?» card — one wording everywhere (owner 2026-12-09); opens the Profesional / Negocio question.
 * Same shape and band as a result card (production's TarjetaPublicarProyecto). `kind` only tags the markup for specs.
 * Its icon is the app's own icon circle (owner 2026-12-10). Server-safe.
 */
export function AddListingCard({kind,locale,className=''}:{kind:'business'|'professional';locale:string;className?:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 // Computers (parity audit 2026-12-11): the same card in the results list, shaped like a result card — text left, button
 // right — instead of the phone's full-width button. Phones unchanged.
 return <article data-missing-card={kind} className={`flex min-w-0 flex-col gap-3 bg-white px-4 py-3 text-[#162543] lg:flex-row lg:items-center lg:gap-5 lg:rounded-[20px] lg:border lg:border-[#e5e7eb] lg:px-5 lg:py-4 ${className}`}>
  <div className="flex min-w-0 items-start gap-2.5 lg:flex-1 lg:items-center">
   <IconBadge icon={UserPlus} className="!h-[52px] !w-[52px]" glyphClassName="!h-6 !w-6"/>
   <div className="min-w-0 flex-1">
    <p className="text-[15px] font-bold leading-[1.2] text-[#111827]">{t('¿Ofrece este servicio?','Do you offer this service?')}</p>
    <p className="mt-1 text-[13px] leading-snug text-[#526277]">{t('Cree su perfil gratis y empiece a recibir clientes.','Create your free profile and start getting customers.')}</p>
   </div>
  </div>
  <Link href="/registro?paso=profesional" data-add-business={kind}
   className="inline-flex min-h-11 w-full items-center lg:w-auto lg:shrink-0 lg:px-6 justify-center gap-1.5 rounded-full bg-[#009FD9] px-3 py-1.5 text-center text-[13px] font-bold leading-tight text-white transition-colors hover:bg-[#0089bb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
   <Plus className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden="true"/>
   <span className="min-w-0 break-words">{t('Crear mi perfil','Create my profile')}</span>
  </Link>
 </article>;
}

