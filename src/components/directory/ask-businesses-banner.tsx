import {MessageSquare,ChevronRight} from 'lucide-react';
import {ASK_RUBROS,type AskRubro} from '@/lib/directory/ask-businesses';
import {PROVINCES} from '@/lib/data/cr-geography';

/** The entry from the list of a kind of business. Only where the whole list, or its filter, is of that kind. */
export function askBanner(rubro:AskRubro,locale:string,params:Record<string,string|string[]|undefined>){
 const one=(v:string|string[]|undefined)=>(Array.isArray(v)?v.join(','):v)??'';
 const kinds=one(params.kind).split(',').filter(Boolean),own=ASK_RUBROS[rubro].kinds as readonly string[];
 // The whole list of workshops mixes kinds: there it shows only with the car parts filter.
 if(kinds.length?!kinds.every(k=>own.includes(k)):rubro!=='ferreterias')return undefined;
 const en=locale==='en',name=one(params.canton);
 const canton=name?PROVINCES.flatMap(p=>p.cantons).find(c=>c.name===name):undefined;
 return <a data-ask-businesses href={`${en?'/en':''}/preguntar-a-negocios?rubro=${rubro}${canton?`&canton=${canton.id}`:''}`}
  className="flex min-h-11 items-center gap-3 rounded-2xl text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9] lg:border lg:border-[#e5e9ee] lg:px-4 lg:py-3">
  <MessageSquare aria-hidden className="h-5 w-5 shrink-0 text-[#52627a]"/>
  <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold leading-snug">{en?'Ask the businesses':'Preguntar a los negocios'}</span>
   <span className="block text-[13px] text-[#526277]">{en?'Ask who has what you are looking for today.':'Consulte quién tiene hoy lo que busca.'}</span></span>
  <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-[#52627a]"/>
 </a>;
}
