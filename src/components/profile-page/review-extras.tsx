'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Frown,HandHeart,Heart,Search} from 'lucide-react';
import {cn} from '@/lib/utils';
import {REVIEW_REACTIONS,type ReviewReaction,type ReviewReactionCounts,type ReviewReactionKind,type ReviewReactionResult} from '@/lib/directory/review-reactions';

/**
 * Review extras of the profile pages (place and professional, directory on; 2026-12-09, Yelp pattern):
 * - HiredPrompt: «¿Contrató a este profesional/negocio? Sí / No / Aún no». «Sí» leads to the review form (#escribir-resena);
 *   the other answers only thank the person. Nothing is stored or counted.
 * - ReviewFinder + filterReviews: search inside the loaded reviews and a stars filter (client side, no request).
 * - ReviewReactions: «Gracias», «Me encanta», «Uy» next to «Útil» (migration 720). counts null = reactions not available
 *   (migration not applied, or the read failed): nothing is drawn.
 */
export function HiredPrompt({en,subject,name,onYes}:{en:boolean;subject:'pro'|'place';name?:string;onYes?:()=>void}){
 const [answer,setAnswer]=useState<null|'no'|'later'>(null);
 const t=(es:string,english:string)=>en?english:es;
 // One question for every kind of place and professional (owner 2026-12-10): «cliente» covers visiting and hiring.
 const question=name?t(`¿Ha sido cliente de ${name}?`,`Have you been a customer of ${name}?`):subject==='pro'?t('¿Ha sido cliente de este profesional?','Have you been a customer of this professional?'):t('¿Ha sido cliente de este negocio?','Have you been a customer of this business?');
 const btn='inline-flex h-10 min-w-[4.5rem] items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-[14px] font-bold text-[#162543] transition-colors hover:border-[#b9c8d6] hover:bg-[#f6f9fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
 const yes=()=>{
  if(onYes){onYes();return;}
  if(window.location.hash!=='#escribir-resena')window.location.replace('#escribir-resena');
  const box=document.querySelector('[data-place-review-form],[data-review-form-anchor]')??document.getElementById('escribir-resena');
  box?.scrollIntoView({block:'center',behavior:'smooth'});
 };
 return <div data-hired-prompt className="flex flex-col gap-3 rounded-2xl border border-[#e5e9ee] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
  {answer?<p role="status" className="text-[14.5px] font-semibold text-[#162543]">{answer==='no'?t('Gracias por contarnos.','Thanks for letting us know.'):t('Gracias. Cuando lo haga, puede dejar aquí su reseña.','Thank you. When you do, you can leave your review here.')}</p>
  :<><p className="text-[15px] font-extrabold leading-snug text-[#162543]">{question}</p>
   <div className="flex flex-wrap gap-2" role="group" aria-label={question}>
    <button type="button" className={btn} onClick={yes} data-hired-answer="yes">{t('Sí','Yes')}</button>
    <button type="button" className={btn} onClick={()=>setAnswer('no')} data-hired-answer="no">{t('No','No')}</button>
    <button type="button" className={btn} onClick={()=>setAnswer('later')} data-hired-answer="later">{t('Aún no','Not yet')}</button>
   </div></>}
 </div>;
}

export type StarFilter=0|1|2|3|4|5;
export function filterReviews<T extends {rating:number;comment?:string|null;name?:string|null}>(items:T[],query:string,stars:StarFilter):T[]{
 const q=query.trim().toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu,'');
 return items.filter(r=>(!stars||Math.round(r.rating)===stars)&&(!q||`${r.comment??''} ${r.name??''}`.toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu,'').includes(q)));
}
export function ReviewFinder({en,query,onQuery,stars,onStars,shown,total}:{en:boolean;query:string;onQuery:(v:string)=>void;stars:StarFilter;onStars:(v:StarFilter)=>void;shown:number;total:number}){
 const t=(es:string,english:string)=>en?english:es;
 const filtered=!!query.trim()||stars>0;
 return <div className="mb-4 space-y-2" data-review-finder>
  <div className="flex flex-wrap items-center gap-2">
   <label className="relative min-w-0 flex-1 basis-56">
    <span className="sr-only">{t('Buscar en las reseñas','Search reviews')}</span>
    <input type="search" value={query} onChange={e=>onQuery(e.target.value)} placeholder={t('Buscar en las reseñas','Search reviews')} data-review-search
     className="h-11 w-full rounded-full border border-[#d7e0e8] bg-[#f7fafc] pl-4 pr-11 text-[15px] text-[#162543] placeholder:text-[#7b8a9c] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]"/>
    <Search aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#52627a]"/>
   </label>
   <label className="flex items-center gap-2 text-sm font-semibold text-[#334155]">
    <span>{t('Filtrar','Filter')}</span>
    <select value={stars} onChange={e=>onStars(Number(e.target.value) as StarFilter)} data-review-stars
     className="min-h-11 rounded-xl border border-[#d7e0e8] bg-white px-3 text-sm font-medium text-[#162543] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]">
     <option value={0}>{t('Todas las estrellas','All ratings')}</option>
     {[5,4,3,2,1].map(s=><option key={s} value={s}>{en?`${s} star${s===1?'':'s'}`:`${s} estrella${s===1?'':'s'}`}</option>)}
    </select>
   </label>
  </div>
  {filtered&&<p role="status" className="text-[13px] text-[#526277]" data-review-filter-count={shown}>{shown===0?t('Ninguna reseña coincide.','No review matches.'):t(`${shown} de ${total} reseñas`,`${shown} of ${total} reviews`)}</p>}
 </div>;
}

const REACTION_META:Record<ReviewReaction,{es:string;en:string;Icon:typeof Heart}>={
 gracias:{es:'Gracias',en:'Thanks',Icon:HandHeart},me_encanta:{es:'Me encanta',en:'Love this',Icon:Heart},uy:{es:'Uy',en:'Oh no',Icon:Frown},
};
export function ReviewReactions({kind,reviewId,counts,signedIn,blocked=false,en,onChange}:{kind:ReviewReactionKind;reviewId:string;counts:ReviewReactionCounts|null;
 signedIn:boolean;blocked?:boolean;en:boolean;onChange:(next:ReviewReactionCounts)=>void}){
 const router=useRouter();
 const [busy,setBusy]=useState<ReviewReaction|null>(null),[error,setError]=useState<string|null>(null);
 if(!counts)return null;
 const t=(es:string,english:string)=>en?english:es;
 const login=()=>{const back=`${window.location.pathname}${window.location.search}#resenas`;router.push(`${en?'/en':''}/login?redirect=${encodeURIComponent(back)}`);};
 const toggle=async(reaction:ReviewReaction)=>{
  if(!signedIn){login();return;}
  const on=!counts.mine.includes(reaction);
  setBusy(reaction);setError(null);
  try{
   const r=await fetch('/api/review-reactions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind,reviewId,reaction,on})});
   if(r.status===401){login();return;}
   const data=await r.json().catch(()=>null) as ReviewReactionResult|null;
   if(!r.ok||!data){setError(r.status===429?t('Alcanzó el límite de reacciones por ahora.','You reached the reaction limit for now.'):t('No se pudo guardar. Intente de nuevo.','Could not save. Please try again.'));return;}
   onChange({...counts,[reaction]:data.count,mine:data.mine?[...counts.mine.filter(x=>x!==reaction),reaction]:counts.mine.filter(x=>x!==reaction)});
  }catch{setError(t('No se pudo guardar. Intente de nuevo.','Could not save. Please try again.'));}
  finally{setBusy(null);}
 };
 return <>
  {REVIEW_REACTIONS.map(reaction=>{const {Icon}=REACTION_META[reaction],mine=counts.mine.includes(reaction),n=counts[reaction],label=en?REACTION_META[reaction].en:REACTION_META[reaction].es;
   return <button key={reaction} type="button" data-review-reaction={reaction} data-reaction-count={n} aria-pressed={signedIn&&!blocked?mine:undefined}
    aria-label={`${label}: ${n}`} disabled={blocked||busy!==null} onClick={()=>void toggle(reaction)}
    className={cn('inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] disabled:cursor-default',
     mine?'border-[#009FD9] bg-[#e6f6fc] text-[#0b5f86]':'border-[#d7e0e8] bg-white text-[#334155] hover:bg-[#f3f9fc]',blocked&&'opacity-70')}>
    <Icon aria-hidden="true" className={cn('h-4 w-4 shrink-0',mine&&reaction==='me_encanta'&&'fill-[#009FD9]')}/><span>{label}</span><span className="tabular-nums">{n}</span>
   </button>;})}
  {error&&<p role="alert" className="basis-full text-xs font-semibold text-red-800">{error}</p>}
 </>;
}
