'use client';
import {ChevronDown,ChevronRight} from 'lucide-react';
import Link from 'next/link';
import {useId,useState,type ReactNode} from 'react';
import {useJoinedBranches} from '@/lib/directory/chain-store';
import {claveDeRuta,regresoPorHistorial} from '@/lib/volver-por-historial';

// Coming back from a branch: the line is as it was left. In memory only, like the pages already loaded (infinite-more.tsx).
const opened=new Set<string>();

/**
 * «3 sucursales» on the card of a chain (chains.ts): opens the other branches right there. `loaded` counts the card itself;
 * `total` is null when nobody counted them (the line then says no number). Rows of later pages join in through chain-store.
 */
export function ChainBranches({id,list,loaded,total,atm,word,en,href,children}:{id:string;list:string|null;loaded:number;total:number|null;atm:boolean;/** Its name, as the link searches it. */word:string;en:boolean;href:string;children?:ReactNode}){
 const panel=useId(),joined=useJoinedBranches(list);
 const [open,setOpen]=useState(()=>regresoPorHistorial()&&opened.has(`${claveDeRuta()}|${id}`));
 const later=joined.rows.filter(x=>x.key===id),now=loaded+later.length;
 const count=joined.done&&now>1?now:total,missing=count==null||now<count;
 const noun=(n:number)=>atm?(en?(n===1?'ATM':'ATMs'):(n===1?'cajero':'cajeros')):en?(n===1?'branch':'branches'):(n===1?'sucursal':'sucursales');
 const toggle=()=>{const key=`${claveDeRuta()}|${id}`;if(open)opened.delete(key);else opened.add(key);setOpen(!open);};
 return <div data-chain={id} className="relative z-10 mt-1 border-t border-[#eef2f6]">
  <button type="button" onClick={toggle} aria-expanded={open} aria-controls={panel} data-chain-toggle
   className="flex min-h-11 w-full items-center gap-1 text-left text-[13px] font-semibold text-[#526277] transition-colors hover:text-[#007fae] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]">
   <span className="min-w-0 break-words">{count!=null?`${count} ${noun(count)}`:`${en?'More':'Más'} ${noun(2)}`}</span>
   <ChevronDown className={`h-4 w-4 shrink-0 ${open?'rotate-180':''}`} aria-hidden="true"/>
  </button>
  <div id={panel} hidden={!open} data-chain-panel>
   <ul className="divide-y divide-[#eef2f6] border-t border-[#eef2f6]">{children}{later.map((x,i)=><Joined key={i}>{x.row}</Joined>)}</ul>
   {missing&&<Link href={href} prefetch={false} data-chain-all className="flex min-h-11 items-center gap-1 text-[13px] font-bold text-[#007fae] hover:underline">
    <span className="min-w-0 break-words">{en?'Search':'Buscar'} &quot;{word}&quot;</span><ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true"/></Link>}
  </div>
 </div>;
}
function Joined({children}:{children:ReactNode}){return <>{children}</>;}
