// Yelp parity (2026-11-28): which claimed place a «Mi negocio» page shows when the account manages several (?lugar=).
// Server component, plain links that keep the other query values. One place: nothing is drawn.
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export function BusinessPlaceSwitch({locale,places,current,base,extra=''}:{locale:string;places:{slug:string;name:string}[];current:string;base:string;extra?:string}){
 if(places.length<2)return null;
 const en=locale==='en';
 return <nav aria-label={en?'Choose the business':'Elegir el negocio'} data-business-place-switch>
  <ul className="flex flex-wrap gap-2">{places.map(p=><li key={p.slug}><a href={`${base}?lugar=${encodeURIComponent(p.slug)}${extra}`} aria-current={p.slug===current?'page':undefined}
   className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${ring} ${p.slug===current?'bg-[#009FD9] text-white':'border border-slate-300 bg-white text-[#162543] hover:border-[#009FD9]'}`}>{p.name}</a></li>)}</ul>
 </nav>;
}
