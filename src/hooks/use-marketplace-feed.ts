"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { InitialAvailability } from "@/hooks/use-profesional-con-app";
import { feedKey, type FeedFilters, type FeedPage, type FeedSection } from "@/lib/marketplace/feed";

function contactSnapshots(page:FeedPage<unknown>|undefined):Record<string,InitialAvailability>{const snapshot=page?.contactAvailability;return snapshot?Object.fromEntries(Object.keys(snapshot.values).map(id=>[id,snapshot])):{};}
type State<T>={contacts?:Record<string,InitialAvailability>;key:string;page:FeedPage<T>|undefined;loading:boolean;feedback:boolean;error:boolean;replacing:boolean};
/** The last answers of this visit. Coming back to a filtered list («←» from a job) the router gives the page as it was BEFORE the
 *  filter: the unfiltered rows showed for a second and then changed (2026-12-23). With the answer kept, the list opens as it was left.
 *  Only while it is newer than the page the server sent, and for five minutes. Empty on a full load, so the first paint is the server's. */
const ANSWERS=new Map<string,{page:FeedPage<unknown>;contacts?:Record<string,InitialAvailability>;at:number}>();
const answerKey=(section:string,locale:string,key:string)=>`${section}|${locale}|${key}`;
function keepAnswer(id:string,page:FeedPage<unknown>,contacts:Record<string,InitialAvailability>|undefined){ANSWERS.delete(id);ANSWERS.set(id,{page,contacts,at:Date.now()});if(ANSWERS.size>8)ANSWERS.delete(ANSWERS.keys().next().value!);}
const selectedId=(page:FeedPage<unknown>)=>(page.selected as {id?:string}|null|undefined)?.id??"";
const newerThan=(page:FeedPage<unknown>|undefined,initial:FeedPage<unknown>)=>!!page&&Date.parse(page.asOf)>=Date.parse(initial.asOf)&&selectedId(page)===selectedId(initial);
function keptAnswer(id:string,initial:FeedPage<unknown>|undefined){const kept=typeof window==="undefined"||!initial?undefined:ANSWERS.get(id);return kept&&Date.now()-kept.at<300_000&&newerThan(kept.page,initial!)?kept:undefined;}
export function useMarketplaceFeed<T extends {id:string}>(section:FeedSection,initial:FeedPage<T>|undefined,filters:FeedFilters,locale:string){
  const key=feedKey(filters);const initialKey=initial?feedKey(initial.filters):"";
  const [state,setState]=useState<State<T>>(()=>{
    const kept=initial&&key!==initialKey?keptAnswer(answerKey(section,locale,key),initial):undefined;
    return {contacts:kept?kept.contacts:contactSnapshots(initial),key:kept?key:initialKey,page:kept?kept.page as FeedPage<T>:initial,loading:false,feedback:false,error:false,replacing:false};
  });
  const stateRef=useRef(state);
  const sentinel=useRef<HTMLDivElement|null>(null);
  const generation=useRef(0);const busy=useRef(false);const controller=useRef<AbortController|null>(null);
  const mounted=useRef(true);const feedbackTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const registerSentinel=useCallback((node:HTMLDivElement|null)=>{sentinel.current=node;},[]);
  const filtersRef=useRef(filters);
  const currentKey=useRef(key);
  const initialRef=useRef(initial);
  useLayoutEffect(()=>{stateRef.current=state;filtersRef.current=filters;currentKey.current=key;initialRef.current=initial;});
  useEffect(()=>()=>{mounted.current=false;controller.current?.abort();if(feedbackTimer.current)clearTimeout(feedbackTimer.current);},[]);
  const request=useCallback(async(replacing=false)=>{
    if(!initialRef.current||busy.current)return;
    const previous=stateRef.current;
    if(!replacing&&!previous.page?.nextCursor)return;
    const requestKey=currentKey.current;
    const token=++generation.current;
    busy.current=true;controller.current?.abort();const abort=new AbortController();controller.current=abort;
    const params=new URLSearchParams({section,locale,...Object.fromEntries(Object.entries(filtersRef.current).filter(([,v])=>!!v))});
    if(!replacing&&previous.page){params.set("asOf",previous.page.asOf);params.set("cursor",previous.page.nextCursor!);}
    const selected=initialRef.current.selected?.id;if(selected)params.set("selected",selected);
    setState(s=>({...s,key:requestKey,loading:true,feedback:false,error:false,replacing}));
    if(feedbackTimer.current)clearTimeout(feedbackTimer.current);
    feedbackTimer.current=setTimeout(()=>{if(mounted.current&&generation.current===token)setState(s=>({...s,feedback:true}));},500);
    try{
      const response=await fetch(`/api/marketplace/results?${params}`,{cache:"no-store",signal:abort.signal});
      if(!response.ok)throw new Error(`marketplace-${response.status}`);
      const next=await response.json() as FeedPage<T>;
      if(!Array.isArray(next.items)||next.items.length>20||typeof next.total!=="number")throw new Error("invalid-marketplace-page");
      if(abort.signal.aborted||!mounted.current||generation.current!==token||currentKey.current!==requestKey)return;
      const existing=replacing?[]:previous.page?.items??[];const seen=new Set(existing.map(i=>i.id));
      const fresh=next.items.filter(i=>!seen.has(i.id));
      const page={...next,items:[...existing,...fresh],nextCursor:!replacing&&fresh.length===0?null:next.nextCursor};
      const contacts={...(!replacing?previous.contacts:{}),...contactSnapshots(next)};
      keepAnswer(answerKey(section,locale,requestKey),page,contacts);
      setState({contacts,key:requestKey,page,loading:false,feedback:false,error:false,replacing:false});
    }catch(error){
      if(!abort.signal.aborted&&mounted.current&&generation.current===token&&currentKey.current===requestKey){console.error("[marketplace] load failed",error);setState(s=>({...s,page:replacing?undefined:s.page,loading:false,feedback:false,error:true,replacing}));}
    }finally{if(generation.current===token){busy.current=false;if(feedbackTimer.current)clearTimeout(feedbackTimer.current);}}
  },[locale,section]);
  const load=useRef(request);useLayoutEffect(()=>{load.current=request;},[request]);
  // Filter edits start a fresh server search; late responses cannot append to it.
  useEffect(()=>{
    if(!initial)return;
    mounted.current=true;
    generation.current++;controller.current?.abort();busy.current=false;
    if(feedbackTimer.current)clearTimeout(feedbackTimer.current);
    const epoch=generation.current;
    // Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the boards seed q/location (and the job filters) from the URL,
    // so on the first render key===initialKey and nothing refetches. This microtask still re-set an identical state
    // (an extra render of the whole list); it now leaves the state alone when it already holds the server page.
    const s0=stateRef.current;
    if(key===initialKey&&s0.key===key&&s0.page===initial&&!s0.loading&&!s0.error&&!s0.replacing)return;
    // Opened with the kept answer of this same filter: nothing to ask again.
    if(key!==initialKey&&s0.key===key&&!s0.loading&&!s0.error&&!s0.replacing&&newerThan(s0.page,initial))return;
    // The rows on screen stay, dimmed, until the answer replaces them (owner 2026-12-22): never rows, blank, skeleton, rows.
    queueMicrotask(()=>{if(mounted.current&&generation.current===epoch)setState(s=>key===initialKey?{contacts:contactSnapshots(initial),key,page:initial,loading:false,feedback:false,error:false,replacing:false}:{...s,key,loading:true,feedback:false,error:false,replacing:true});});
    if(key===initialKey)return;
    const scroll=sentinel.current?.closest<HTMLElement>(".ccr-lista-tablero");if(scroll)scroll.scrollTop=0;
    const timer=setTimeout(()=>void load.current(true),180);
    return()=>clearTimeout(timer);
  },[key,initialKey,initial]);
  const replacing=!!initial&&(state.key!==key||state.replacing);
  const page=state.page;
  const updating=replacing&&!state.error&&!!page?.items.length;
  const hasMore=!!page?.nextCursor&&!replacing;
  useEffect(()=>{
    const node=sentinel.current;if(!initial||!node||!hasMore||state.loading||state.error||replacing)return;
    let root:HTMLElement|null=node.parentElement;
    while(root&&!(getComputedStyle(root).overflowY.match(/auto|scroll/)&&root.scrollHeight>root.clientHeight+1))root=root.parentElement;
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void load.current();},{root,rootMargin:"500px 0px"});observer.observe(node);
    const nearEnd=()=>{
      const viewport=root?root.getBoundingClientRect():{top:0,bottom:window.innerHeight};const rect=node.getBoundingClientRect();
      if(rect.top<viewport.bottom+500&&rect.bottom>viewport.top-500)void load.current();
    };
    root?.addEventListener("scroll",nearEnd,{passive:true});window.addEventListener("scroll",nearEnd,{passive:true});
    return()=>{observer.disconnect();root?.removeEventListener("scroll",nearEnd);window.removeEventListener("scroll",nearEnd);};
  },[initial,hasMore,state.loading,state.error,replacing,page?.items.length]);
  return {enabled:!!initial,items:page?.items,total:page?.total??0,catalogTotal:page?.catalogTotal??initial?.catalogTotal??0,
    contactFor:(id:string)=>state.contacts?.[id],
    selected:page?.selected,suggestions:page?.suggestions??initial?.suggestions??[],locations:page?.locations??initial?.locations??[],facets:page?.facets??initial?.facets,
    updating,replacing,loading:!!initial&&(state.loading||state.key!==key),showSkeleton:!!initial&&state.feedback&&!updating,error:!!initial&&state.error,hasMore,sentinel:registerSentinel,
    retry:()=>void load.current(replacing||!page),};
}
