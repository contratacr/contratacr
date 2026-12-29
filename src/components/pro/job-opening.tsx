'use client';
import {useLayoutEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {Skeleton} from '@/components/ui/content-loading';
import {jobDateSpan,jobSeed,onJobSeeds} from '@/lib/pro/job-open';
import {jobSectionLabel} from '@/lib/pro/job-sections';
import {openJobOf,useProSearchParams} from './use-pro-search-params';

/** What the panel already knows of a project (the row that was touched). */
export function useJobSeed(id:string|null){return useSyncExternalStore(onJobSeeds,()=>jobSeed(id),()=>null);}
const Bone=({className}:{className:string})=><Skeleton immediate className={className}/>;
const Row=()=><div className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-2.5"><Bone className="h-9 w-9 shrink-0 rounded-full"/><Bone className="h-4 w-36 rounded-full"/></div>;

/**
 * A project while its data arrives: the line with the customer and the dates (known from the row) and, in the places of the
 * real blocks, one skeleton. Every wait of the screen (session, code, data) draws this same one, so it looks like one.
 */
export function JobOpening(){
 const en=useLocale()==='en',params=useProSearchParams(),seed=useJobSeed(openJobOf(params)),section=jobSectionLabel(params.get('vistaTrabajo'),en);
 return <div data-job-opening aria-busy="true" role="status" aria-label={en?'Loading project':'Cargando proyecto'} className="mx-auto w-full max-w-5xl space-y-4">
  <div data-job-opening-line className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#52627a]">
   {seed?.client?<>{section&&<span data-job-name className="min-w-0 break-words font-semibold text-[#162543]">{seed.name} ·</span>}<span data-job-client className="min-w-0 break-words font-semibold text-[#162543]">{seed.client}</span></>:<Bone className="h-5 w-40 rounded-full"/>}
   {seed&&(seed.start||seed.end)?<span data-job-opening-period>{jobDateSpan(seed.start,seed.end,en)}</span>:<Bone className="h-5 w-28 rounded-full"/>}
   <Bone className="h-5 w-20 rounded-full"/>
  </div>
  {section?<div className="space-y-3"><Bone className="h-4 w-2/3 rounded-full"/><Row/><Row/><Row/></div>:<div className="space-y-5">
   <div className="rounded-xl bg-[#f3f8fb] p-4"><Bone className="mb-3 h-5 w-full max-w-md rounded-full"/><Bone className="h-5 w-32 rounded-full"/><Bone className="mt-2 h-4 w-full max-w-lg rounded-full"/><Bone className="mt-3 h-11 w-40 rounded-full"/><Bone className="mt-3 h-4 w-full max-w-md rounded-full"/></div>
   <div className="flex min-h-11 items-center rounded-2xl border border-[#e5e7eb] bg-white px-4"><Bone className="h-4 w-56 rounded-full"/></div>
   <div className="space-y-2"><Row/><Row/></div>
   <div className="space-y-2"><Bone className="h-5 w-28 rounded-full"/><Row/><Row/><Row/></div>
  </div>}
 </div>;
}

/** After the project itself arrived, the longest its blocks may hold the screen: a slow one then shows its own wait. */
const LONGEST_HOLD_MS=5000;
/**
 * Draws the project once, complete: its blocks load underneath, out of sight, and take the place of the skeleton together.
 * They used to arrive one by one (state, accepted quote, WhatsApp) and each one moved the rest.
 */
export function JobGate({children}:{children:ReactNode}){
 const [open,setOpen]=useState(false),body=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  if(open)return;
  let arrived=0,timer=0;
  const look=()=>{
   const root=body.current;if(!root)return;
   if(root.querySelector('[data-job-page],[data-job-unavailable]')){
    arrived||=performance.now();
    const waiting=[...root.querySelectorAll('.ccr-skeleton-shimmer,[data-job-pending]')].some(node=>node.getClientRects().length>0);
    if(!waiting||performance.now()-arrived>LONGEST_HOLD_MS){setOpen(true);return;}
   }
   timer=window.setTimeout(look,30);
  };
  look();return()=>clearTimeout(timer);
 },[open]);
 return <div className="relative min-w-0">
  {!open&&<JobOpening/>}
  {/* Laid out but not seen (not display:none), so what still loads can be told from what is folded. */}
  <div ref={body} data-job-gate={open?'open':'waiting'} inert={!open} className={open?'min-w-0':'invisible absolute inset-x-0 top-0 h-0 overflow-hidden'}>{children}</div>
 </div>;
}
