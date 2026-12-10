import {Tag} from 'lucide-react';
// Yelp parity Y39 (migration 603): active offers of a place (today, Costa Rica date), written by the business. Server
// component. Offers never change the order of any list. Texts wrap; nothing is cut.
export type PublicOffer={id:string;title:string;terms:string;startsOn:string;endsOn:string;onCheckin:boolean};
export function PlaceOffers({offers,locale}:{offers:PublicOffer[];locale:string}){
 if(!offers.length)return null;
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const fmt=(d:string)=>new Date(d+'T12:00:00Z').toLocaleDateString(en?'en-US':'es-CR',{day:'numeric',month:'long',timeZone:'UTC'});
 return <section id="ofertas" aria-labelledby="place-offers-title" data-place-offers={offers.length} className="scroll-mt-32 space-y-3">
  <h2 id="place-offers-title" className="text-xl font-extrabold text-[#162543]">{t('Promociones','Promotions')}</h2>
  <ul className="space-y-2 max-lg:space-y-0 max-lg:divide-y max-lg:divide-[#eef2f6]">{offers.map(o=><li key={o.id} data-place-offer={o.id} className="flex gap-3 rounded-2xl border border-[#e5e9ee] bg-white px-4 py-3 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-0">
   <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center text-[#0083b0]"><Tag className="h-5 w-5"/></span>
   <span className="min-w-0 space-y-0.5">
    <span className="block text-[15px] font-semibold text-[#162543] [overflow-wrap:anywhere]">{o.title}</span>
    <span className="block whitespace-pre-line text-sm text-[#334155] [overflow-wrap:anywhere]">{o.terms}</span>
    <span className="block text-xs text-[#68778d]">{o.onCheckin?t('Al hacer check-in · ','When you check in · '):''}{t(`Hasta el ${fmt(o.endsOn)}`,`Until ${fmt(o.endsOn)}`)} · {t('Publicada por el negocio','Posted by the business')}</span>
   </span></li>)}</ul>
 </section>;
}
