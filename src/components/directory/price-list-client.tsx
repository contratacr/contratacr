'use client';
import {useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import {Check,ChevronRight,ListChecks,Minus,Plus,Trash2} from 'lucide-react';
import {parseList,serializeList,type ListEntry} from '@/lib/directory/price-list';

/**
 * «Mi lista» of /precios (2026-12-12): the only client island of the price comparison. No login: the list lives in this
 * device (localStorage, «slug*cantidad» like the ?lista= address). The totals per store are server-rendered from
 * /precios?lista=… (fresh prices, no empty flash); these pieces only add, remove and change quantities.
 */
const KEY='ccr-mi-lista-precios',EVT='ccr-mi-lista-precios';
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
function read():string{try{return localStorage.getItem(KEY)??'';}catch{return '';}}
function write(list:ListEntry[]){try{localStorage.setItem(KEY,serializeList(list));}catch{/* private mode: the page still works */}window.dispatchEvent(new Event(EVT));}
function subscribe(cb:()=>void){window.addEventListener(EVT,cb);window.addEventListener('storage',cb);return ()=>{window.removeEventListener(EVT,cb);window.removeEventListener('storage',cb);};}
/** The stored list; null on the server and in the first paint (the buttons keep their «Agregar» size meanwhile). */
function useList():ListEntry[]|null{
 const raw=useSyncExternalStore(subscribe,read,()=>null);
 return raw==null?null:parseList(raw);
}
const listHref=(base:string,list:ListEntry[])=>`${base}?lista=${serializeList(list)}`;

/** «Agregar a mi lista» on a product card or a product page; once added it reads «En su lista» and removes on tap. */
export function AddToListButton({slug,en,size='md'}:{slug:string;en:boolean;size?:'md'|'lg'}){
 const list=useList(),inList=!!list?.some(e=>e.slug===slug);
 const toggle=()=>{const cur=parseList(read());write(inList?cur.filter(e=>e.slug!==slug):[...cur,{slug,qty:1}]);};
 const h=size==='lg'?'h-11 px-5 text-sm':'h-9 px-3.5 text-[13px]';
 return <button type="button" onClick={toggle} aria-pressed={inList} data-price-list-add={slug} data-price-list-in={inList?'':undefined}
  className={`relative z-10 inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-bold transition-colors ${h} ${inList?'border border-[#009FD9] bg-[#EBF5FB] text-[#007fae]':'border border-[#d7e1ea] bg-white text-[#162543] hover:border-[#009FD9]'} ${ring}`}>
  {inList?<Check className="h-4 w-4" aria-hidden/>:<Plus className="h-4 w-4" aria-hidden/>}
  {inList?(en?'In your list':'En su lista'):(en?'Add to my list':'Agregar a mi lista')}
 </button>;
}

/** «Mi lista (3)» link next to the search. */
export function ListLink({base,en}:{base:string;en:boolean}){
 const list=useList(),n=list?.reduce((s,e)=>s+e.qty,0)??0;
 return <a href={listHref(base,list??[])} data-price-list-link className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-bold text-[#162543] hover:border-[#009FD9] ${ring}`}>
  <ListChecks className="h-[18px] w-[18px] text-[#009FD9]" aria-hidden/>{en?'My list':'Mi lista'}
  <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[12px] ${n>0?'bg-[#009FD9] text-white':'bg-[#eef2f6] text-[#526277]'}`} data-price-list-count={n}>{n}</span>
 </a>;
}

/** Floating pill above the phone bar (bottom right on computers) while the list has products. Fixed: nothing moves. */
export function ListFloatingBar({base,en}:{base:string;en:boolean}){
 const list=useList(),n=list?.reduce((s,e)=>s+e.qty,0)??0;
 if(!list||n===0)return null;
 return <div className="pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-4 lg:inset-x-auto lg:right-8 lg:justify-end"
  style={{bottom:'calc(max(var(--ccr-native-live-bottom-nav-height, 0px), max(env(safe-area-inset-bottom), 1rem)) + 12px)'}}>
  <a href={listHref(base,list)} data-price-list-bar className={`pointer-events-auto inline-flex min-h-12 max-w-full items-center gap-3 rounded-full bg-[#162543] py-1.5 pl-2 pr-4 text-white shadow-[0_14px_30px_-12px_rgba(22,37,67,0.7)] hover:bg-[#1f3259] ${ring}`}>
   <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#009FD9]"><ListChecks className="h-5 w-5" aria-hidden/></span>
   <span className="min-w-0 text-[14px] font-bold leading-tight">{en?`My list · ${n} ${n===1?'product':'products'}`:`Mi lista · ${n} ${n===1?'producto':'productos'}`}
    <span className="block text-[12px] font-semibold text-[#9fdcf3]">{en?'See where to buy it':'Ver dónde le sale más barata'}</span></span>
   <ChevronRight className="h-5 w-5 shrink-0" aria-hidden/>
  </a>
 </div>;
}

/** Quantity and remove of one product on the list page: updates the device list and reloads the totals. */
export function ListQty({slug,qty,base,en}:{slug:string;qty:number;base:string;en:boolean}){
 const router=useRouter();
 const set=(q:number)=>{
  const cur=parseList(read());const has=cur.some(e=>e.slug===slug);
  const next=q<=0?cur.filter(e=>e.slug!==slug):has?cur.map(e=>e.slug===slug?{...e,qty:Math.min(99,q)}:e):[...cur,{slug,qty:q}];
  write(next);router.replace(listHref(base,next),{scroll:false});
 };
 const btn=`grid h-9 w-9 place-items-center rounded-full text-[#162543] hover:bg-[#EBF5FB] disabled:opacity-40 ${ring}`;
 return <div className="flex items-center gap-2" data-price-list-qty={slug}>
  <div className="flex items-center rounded-full border border-[#d7e1ea] bg-white">
   <button type="button" className={btn} onClick={()=>set(qty-1)} disabled={qty<=1} aria-label={en?'One less':'Uno menos'}><Minus className="h-4 w-4" aria-hidden/></button>
   <span className="min-w-7 text-center text-[14px] font-bold" aria-live="polite">{qty}</span>
   <button type="button" className={btn} onClick={()=>set(qty+1)} disabled={qty>=99} aria-label={en?'One more':'Uno más'}><Plus className="h-4 w-4" aria-hidden/></button>
  </div>
  <button type="button" className={`${btn} text-[#6b7280] hover:text-red-600`} onClick={()=>set(0)} aria-label={en?'Remove from the list':'Quitar de la lista'} data-price-list-remove={slug}><Trash2 className="h-4 w-4" aria-hidden/></button>
 </div>;
}

/** Empty the list (list page). */
export function ClearList({base,en}:{base:string;en:boolean}){
 const router=useRouter();
 return <button type="button" onClick={()=>{write([]);router.replace(`${base}?lista=`,{scroll:false});}} data-price-list-clear
  className={`inline-flex min-h-9 items-center text-[13px] font-semibold text-[#526277] hover:text-red-600 hover:underline ${ring}`}>{en?'Empty the list':'Vaciar la lista'}</button>;
}
