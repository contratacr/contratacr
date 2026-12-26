'use client';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import { alTocarEnlaceDeVentana, useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import {Bookmark,Check,X} from 'lucide-react';
import {featureReasonText,type SavedList} from '@/lib/directory/place-features';
import {PANEL_MIS_LISTAS} from '@/lib/directory/panel-links';
import {BEEN_NAME,WANT_NAME,announceListsChanged,fetchLists,isSystemList,postListChange,rememberBeenHereCount,setSystemList,type MutateResult} from '@/components/saved/lists-client';
import {rememberViewedPlace} from '@/components/saved/recently-viewed';
import {Skeleton} from '@/components/ui/content-loading';
import {IconBadge} from '@/lib/visuals/icon-badge';

/**
 * «Guardar» on a place page or card. Opens the sheet «Guardar en» with three kinds of destination: "He estado", "Quiero ir"
 * (two reserved lists created on first use) and the person's own lists (plus «Nueva lista»). Lists are private; sharing is
 * managed in /listas. Each change is CAS by list revision (another tab → 409 → the sheet reloads) and idempotent.
 * Mounting it on a place page also remembers the place in «Vistos recientemente» (this browser only).
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const noSubscribe=()=>()=>{};
const button=`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold ${ring}`;
const secondary=`${button} !min-h-0 h-11 !px-5 !text-[13px] !font-bold border border-[#d7e1ea] text-[#162543] hover:border-[#b9c8d6]`;
/** `chipClass`: the pill look is replaced by the caller's chip (place page chip row).
 *  `openOn` + `hideButton` (2026-11-27, the place page's «…» sheet on phones, MenuFicha like the professional profile):
 *  no button of its own; the window event opens the sheet. Every load announces `ccr:place-saved` ({saved}) so the menu
 *  shows «Guardado» with a filled bookmark. */
export const PLACE_SAVED_EVENT='ccr:place-saved';
export function SaveToList({slug,locale,signedIn,loginHref,name,area,image,variant='pill',chipClass,openOn,hideButton=false}:{slug:string;locale:string;signedIn:boolean;loginHref:string|null;
 name?:string;area?:string;image?:string;variant?:'pill'|'icon';chipClass?:string;openOn?:string;hideButton?:boolean}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'';
 const [open,setOpen]=useState(false),[lists,setLists]=useState<SavedList[]|null>(null),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null),[busy,setBusy]=useState(false);
 // What the person just ticked, shown at once while it is being saved (2026-12-22, it took about 3 s): list name → in it or
 // not. Saves go one after another (CAS); the last one reads the lists again and drops these.
 const [ticked,setTicked]=useState<Record<string,boolean>>({}),queue=useRef<Promise<void>>(Promise.resolve()),saving=useRef(0);
 const nameRef=useRef<HTMLInputElement>(null),closeRef=useRef<HTMLButtonElement>(null);
 const ready=useSyncExternalStore(noSubscribe,()=>true,()=>false);
 useEffect(()=>{
  if(variant!=='pill')return;
  const label=name??document.querySelector('h1')?.textContent?.trim();
  if(label)rememberViewedPlace({slug,name:label,area,image});
 },[slug,name,area,image,variant]);
 // Back closes the picker instead of leaving the page with it open.
 useCerrarConAtras(open,()=>setOpen(false));
 useEffect(()=>{if(!open)return;closeRef.current?.focus();const k=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};window.addEventListener('keydown',k);return()=>window.removeEventListener('keydown',k);},[open]);
 // The button shows «Guardado» as soon as the person is known to have the place somewhere: load once on mount.
 useEffect(()=>{if(signedIn&&variant==='pill')void load();},[signedIn,variant]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(!openOn||!signedIn)return;const on=()=>{setOpen(true);if(lists===null)void load();};
  window.addEventListener(openOn,on);return()=>window.removeEventListener(openOn,on);},[openOn,signedIn,lists]);// eslint-disable-line react-hooks/exhaustive-deps
 if(!signedIn)return loginHref?<a data-save-login className={variant==='icon'?chipClass??`grid h-10 w-10 place-items-center rounded-full border border-[#d7e1ea] bg-white text-[#162543] ${ring}`:chipClass??`${secondary} bg-white`} href={loginHref} aria-label={t('Guardar','Save')}><Bookmark aria-hidden="true" className="h-4 w-4"/>{variant==='icon'?null:t('Guardar','Save')}</a>:null;
 async function load(){const l=await fetchLists(slug);setLists(before=>l??before??[]);if(!l)return false;rememberBeenHereCount(l);
  window.dispatchEvent(new CustomEvent(PLACE_SAVED_EVENT,{detail:{slug,saved:l.some(x=>x.hasPlace)}}));return true;}
 const fail=(reason?:string)=>setMsg({ok:false,text:featureReasonText(reason,en)});
 const tick=(list:string,on:boolean,save:()=>Promise<MutateResult>)=>{
  setMsg(null);setTicked(v=>({...v,[list]:on}));saving.current++;
  queue.current=queue.current.then(async()=>{
   const r=await save();
   // Failed: the box goes back to what the server has, with the notice.
   if(!r.ok){fail(r.reason);setTicked(v=>{const rest={...v};delete rest[list];return rest;});}
   if(--saving.current===0){const read=await load();if(read&&saving.current===0)setTicked({});}
  });
 };
 const toggleSystem=(sysName:typeof BEEN_NAME|typeof WANT_NAME,on:boolean)=>tick(sysName,on,()=>setSystemList(sysName,slug,on));
 const toggleCustom=(l:SavedList,on:boolean)=>tick(l.listId,on,async()=>{
  // The revision is read now: an earlier tick of the same list, still being saved, has changed it.
  const now=(await fetchLists(slug))?.find(x=>x.listId===l.listId);if(!now)return {ok:false,reason:'unavailable'};
  if(!!now.hasPlace===on)return {ok:true};
  const r=await postListChange({action:on?'add':'remove',listId:now.listId,revision:now.revision,slug});if(r.ok)announceListsChanged();return r;
 });
 const create=async()=>{
  const nm=nameRef.current?.value.trim()??'';if(!nm||isSystemList(nm))return;
  setBusy(true);setMsg(null);await queue.current;const listId=crypto.randomUUID(),made=await postListChange({action:'create',listId,name:nm});
  if(!made.ok){fail(made.reason);setBusy(false);return;}
  const fresh=await fetchLists(slug),mine=fresh?.find(x=>x.listId===listId);
  if(mine){const a=await postListChange({action:'add',listId,revision:mine.revision,slug});if(!a.ok)fail(a.reason);}
  if(nameRef.current)nameRef.current.value='';announceListsChanged();await load();setBusy(false);
 };
 const byName=(n:string)=>(lists??[]).find(l=>l.name===n);
 const custom=(lists??[]).filter(l=>!isSystemList(l.name));
 const inList=(key:string,l:SavedList|undefined)=>ticked[key]??!!l?.hasPlace;
 const saved=(lists??[]).some(l=>inList(isSystemList(l.name)?l.name:l.listId,l))||Object.values(ticked).some(Boolean);
 const sysRows:{n:typeof BEEN_NAME|typeof WANT_NAME;label:string;icon:typeof Check}[]=[{n:BEEN_NAME,label:t('He estado','Been here'),icon:Check},{n:WANT_NAME,label:t('Quiero ir','Want to go'),icon:Bookmark}];
 return <div className="relative" data-save-to-list data-ready={ready||undefined}>
  {!hideButton&&<button type="button" aria-haspopup="dialog" aria-expanded={open} data-save-open aria-label={variant==='icon'?(saved?t('Guardado','Saved'):t('Guardar','Save')):undefined}
   className={variant==='icon'?chipClass?`${chipClass} ${saved?'!text-[#7fd6f5]':''}`:`grid h-10 w-10 place-items-center rounded-full border border-[#d7e1ea] ${saved?'bg-[#eaf6fb] text-[#0089bb]':'bg-white text-[#162543]'} ${ring}`:chipClass?`${chipClass} ${saved?'!bg-[#d9f0fb]':''}`:`${secondary} ${saved?'bg-[#eaf6fb]':'bg-white'}`}
   onClick={async()=>{setOpen(true);if(lists===null)await load();}}><Bookmark aria-hidden="true" className={`h-4 w-4 ${saved?'fill-current':''}`}/>{variant==='icon'?null:saved?t('Guardado','Saved'):t('Guardar','Save')}</button>}
  {open&&<AlCuerpo><div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 sm:items-center" onClick={e=>{if(e.target===e.currentTarget)setOpen(false);}}>
   <div id="save-panel" role="dialog" aria-modal="true" aria-label={t('Guardar en','Save to')} className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[#162543] shadow-2xl sm:rounded-3xl sm:pb-5">
    <div className="flex items-center justify-between"><h2 className="text-lg font-extrabold">{t('Guardar en','Save to')}</h2>
     <button ref={closeRef} type="button" aria-label={t('Cerrar','Close')} onClick={()=>setOpen(false)} className={`grid h-10 w-10 place-items-center rounded-full hover:bg-slate-100 ${ring}`}><X aria-hidden="true" className="h-5 w-5"/></button></div>
    {lists===null?<div role="status" aria-busy="true" className="space-y-3"><span className="sr-only">{t('Cargando','Loading')}</span>
     <div className="space-y-1">{sysRows.map(({n})=><div key={n} className="flex min-h-12 items-center gap-3 px-2"><Skeleton className="h-9 w-9 shrink-0 rounded-full"/><Skeleton className="h-4 w-28 rounded-full"/><Skeleton className="ml-auto h-5 w-5 rounded"/></div>)}</div>
     <Skeleton className="h-11 w-full rounded-xl"/></div>:<>
     <ul className="space-y-1">
      {sysRows.map(({n,label,icon:Icon})=>{const l=byName(n);return <li key={n}><label className="flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-slate-50">
       <IconBadge icon={Icon} className="!shadow-none"/>
       <span className="flex-1 font-semibold">{label}</span>
       <input type="checkbox" className="h-5 w-5 accent-[#009FD9]" data-save-list={n} checked={inList(n,l)} disabled={busy} onChange={()=>toggleSystem(n,!inList(n,l))}/></label></li>;})}
      {custom.map(l=><li key={l.listId}><label className="flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-slate-50">
       <IconBadge icon={Bookmark} className="!shadow-none"/>
       <span className="flex-1">{l.name} <span className="text-xs text-slate-700">({l.count})</span></span>
       <input type="checkbox" className="h-5 w-5 accent-[#009FD9]" data-save-list={l.name} checked={inList(l.listId,l)} disabled={busy} onChange={()=>toggleCustom(l,!inList(l.listId,l))}/></label></li>)}
     </ul>
     <form className="flex gap-2" onSubmit={e=>{e.preventDefault();void create();}}>
      <label className="sr-only" htmlFor="save-new">{t('Nombre de la nueva lista','New list name')}</label>
      <input id="save-new" ref={nameRef} data-save-new-name maxLength={80} placeholder={t('Nueva lista','New list')} className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 text-base"/>
      <button type="submit" disabled={busy} data-save-create className={`${button} bg-[#162543] px-4 text-white disabled:opacity-60`}>{t('Crear','Create')}</button></form>
     {msg&&<p role="alert" className="text-sm font-semibold text-red-800">{msg.text}</p>}
     <a className={`inline-block text-sm underline underline-offset-2 ${ring}`} href={`${prefix}${PANEL_MIS_LISTAS}`} onClick={alTocarEnlaceDeVentana(()=>setOpen(false),ir=>window.location.assign(ir))}>{t('Ver mis listas','See my lists')}</a>
    </>}
   </div></div></AlCuerpo>}
 </div>;
}
