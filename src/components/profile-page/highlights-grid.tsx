import type {ReactNode} from 'react';

/**
 * «Destacados» icon grid of a profile page (2026-12-09, Yelp pattern): one cell per attribute the profile REALLY has
 * (verified, years of experience, emergencies, home visits, amenities…), icon over a short label that wraps (never cut).
 * Nothing is drawn without items.
 */
export type Highlight={key:string;icon:ReactNode;label:string;note?:string};
export function HighlightsGrid({items,title,id}:{items:Highlight[];title?:string;id?:string}){
 if(!items.length)return null;
 return <section aria-labelledby={id&&title?`${id}-title`:undefined} data-highlights={items.length} className="space-y-3">
  {title&&<h3 id={id?`${id}-title`:undefined} className="text-[17px] font-extrabold text-[#162543]">{title}</h3>}
  <ul className="grid grid-cols-3 gap-x-2 gap-y-4 max-sm:grid-cols-1 max-sm:gap-0 max-sm:divide-y max-sm:divide-[#eef2f6] sm:grid-cols-4">
   {items.map(h=><li key={h.key} data-highlight={h.key} className="flex flex-col items-center gap-1.5 text-center max-sm:min-h-14 max-sm:flex-row max-sm:flex-wrap max-sm:gap-x-3 max-sm:gap-y-0 max-sm:py-3.5 max-sm:text-left">
    <span aria-hidden="true" className="ccr-caja-icono grid h-12 w-12 place-items-center rounded-full max-sm:h-6 max-sm:w-6 max-sm:!bg-none max-sm:!bg-transparent max-sm:!text-[#52627a] max-sm:!shadow-none [&_svg]:stroke-[1.8] [&_svg]:h-6 [&_svg]:w-6 max-sm:[&_svg]:h-5 max-sm:[&_svg]:w-5">{h.icon}</span>
    <span className="text-[13px] font-semibold leading-snug text-[#162543] max-sm:min-w-0 max-sm:flex-1 max-sm:text-[15px] [overflow-wrap:anywhere]">{h.label}</span>
    {h.note&&<span className="text-[11.5px] leading-snug text-[#68778d] max-sm:basis-full max-sm:pl-9 max-sm:text-[12.5px]">{h.note}</span>}
   </li>)}
  </ul>
 </section>;
}
