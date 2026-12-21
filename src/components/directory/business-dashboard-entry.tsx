'use client';
import {useMyBusinesses} from '@/hooks/use-manages-business';
import {ReclamoPendienteAviso} from './reclamo-pendiente-aviso';

/**
 * Launch without Pro (2026-11-18): entry to «Mi negocio» from the account panel (/dashboard/profesional). Shows only
 * when the account manages a claimed place (GET /api/negocio); renders nothing otherwise (also while the directory is
 * off: the API answers 404). Plain anchor with the locale prefix. The answer is session data (useMyBusinesses): asked
 * once per session, so returning to Mi panel paints the card at once instead of pushing the panel down a second later.
 */
export function BusinessDashboardEntry({locale}:{locale:string}){
 const en=locale==='en',hub=useMyBusinesses(true);
 // A claim opened in this browser and not sent (owner test 2026-12-21): the reminder says it grants nothing yet.
 if(!hub)return null;
 if(!hub.places.length)return <ReclamoPendienteAviso locale={locale}/>;
 const first=hub.places[0]!.name,more=hub.places.length-1;
 return <div data-business-entry className="flex w-full flex-col gap-3 rounded-2xl border border-[#d7e1ea] bg-[#F7FAFC] p-4 text-[#162543] sm:flex-row sm:items-center sm:justify-between">
  <div className="min-w-0">
   <p className="font-bold">{en?'My business in the directory':'Mi negocio en el directorio'}</p>
   <p className="break-words text-sm text-[#52627a]">{first}{more>0?(en?` and ${more} more`:` y ${more} más`):''} · {en?'contact, hours, menu, reservations and events, free':'contacto, horario, menú, reservas y eventos, gratis'}</p>
  </div>
  <a href={(en?'/en':'')+'/dashboard/negocio'} data-business-entry-link className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">{en?'Open My business':'Abrir Mi negocio'}</a>
 </div>;
}
