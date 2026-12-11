'use client';
import {useEffect,useRef,useState} from 'react';
import {cn} from '@/lib/utils';

/**
 * Sticky section bar of a one-page profile (2026-12-09, Yelp pattern: Contactar · Destacados · Información · Reseñas).
 * Every section is rendered by the server, one under the other; the bar only scrolls to them and follows the scroll
 * (scroll-spy): the active tab is the last section whose top has passed under the app bar + this bar. The first tab is
 * active on first paint (the page opens at the top), so nothing changes before the person scrolls.
 * `phoneOnly` tabs (and their sections) exist below lg only, e.g. «Contactar» while computers keep the side card.
 */
export type SpyTab={id:string;label:string;phoneOnly?:boolean};
const OFFSET=64+48+8;
export function SpyTabs({tabs,label,className}:{tabs:SpyTab[];label:string;className?:string}){
 const [active,setActive]=useState(tabs[0]?.id??'');
 const rail=useRef<HTMLDivElement>(null);
 const lock=useRef(false);
 useEffect(()=>{
  let raf=0;
  const read=()=>{
   raf=0;if(lock.current)return;
   let current=tabs[0]?.id??'';
   for(const tab of tabs){const el=document.getElementById(tab.id);if(!el||el.offsetParent===null)continue;
    if(el.getBoundingClientRect().top-OFFSET<=1)current=tab.id;}
   // At the very bottom the last section may be too short to reach the bar: it counts as reached.
   if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-2){const last=[...tabs].reverse().find(t=>{const el=document.getElementById(t.id);return el&&el.offsetParent!==null;});if(last)current=last.id;}
   setActive(prev=>prev===current?prev:current);
  };
  const onScroll=()=>{if(!raf)raf=requestAnimationFrame(read);};
  window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onScroll);
  return()=>{window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onScroll);if(raf)cancelAnimationFrame(raf);};
 },[tabs]);
 // Links to an anchor of this page («Ver horario», «Ver las N fotos», «Más info») REPLACE the history entry instead of
 // pushing one: pushed #anchors kept the browser back (and the iOS swipe) on the same page (owner 2026-11-27).
 useEffect(()=>{
  const onClick=(e:MouseEvent)=>{
   const a=(e.target as HTMLElement|null)?.closest?.('a[href^="#"]') as HTMLAnchorElement|null;if(!a)return;
   const id=decodeURIComponent((a.getAttribute('href')??'').slice(1)),el=id?document.getElementById(id):null;
   if(!el||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
   e.preventDefault();
   if(window.location.hash!=='#'+id)window.location.replace('#'+id);else el.scrollIntoView({block:'start'});
  };
  document.addEventListener('click',onClick);return()=>document.removeEventListener('click',onClick);
 },[]);
 // Pinned under the app bar (owner 2026-12-10): the bar and the header read as ONE block, so the header's bottom line and
 // shadow are dropped while this bar is stuck (html[data-ccr-tabs-pegadas], globals.css).
 const nav=useRef<HTMLElement>(null);
 useEffect(()=>{
  const el=nav.current;if(!el)return;
  const root=document.documentElement;
  let raf=0;
  const check=()=>{raf=0;const top=el.getBoundingClientRect().top,stick=parseFloat(getComputedStyle(el).top)||0;
   if(Math.abs(top-stick)<1.5&&window.scrollY>0)root.setAttribute('data-ccr-tabs-pegadas','');else root.removeAttribute('data-ccr-tabs-pegadas');};
  const on=()=>{if(!raf)raf=requestAnimationFrame(check);};
  check();window.addEventListener('scroll',on,{passive:true});window.addEventListener('resize',on);
  return()=>{window.removeEventListener('scroll',on);window.removeEventListener('resize',on);if(raf)cancelAnimationFrame(raf);root.removeAttribute('data-ccr-tabs-pegadas');};
 },[]);
 // Keep the active tab in view inside the horizontal rail.
 useEffect(()=>{
  const btn=rail.current?.querySelector<HTMLElement>(`[data-spy-tab="${CSS.escape(active)}"]`);
  const box=rail.current;if(!btn||!box)return;
  const left=btn.offsetLeft-16,right=btn.offsetLeft+btn.offsetWidth+16;
  if(left<box.scrollLeft)box.scrollTo({left,behavior:'smooth'});else if(right>box.scrollLeft+box.clientWidth)box.scrollTo({left:right-box.clientWidth,behavior:'smooth'});
 },[active]);
 const go=(id:string)=>{
  const el=document.getElementById(id);if(!el)return;
  setActive(id);lock.current=true;window.setTimeout(()=>{lock.current=false;},700);
  window.scrollTo({top:el.getBoundingClientRect().top+window.scrollY-OFFSET+8,behavior:'smooth'});
 };
 if(tabs.length<2)return null;
 // Look (owner 2026-12-10, «mejorar la estética»): quieter labels, the active one light blue (owner 2026-12-10) with a short rounded underline
 // under the word only, more air between tabs; the rail fades at the right edge when more tabs are hidden.
 return <nav ref={nav} aria-label={label} data-spy-tabs className={cn('sticky top-16 z-20 -mx-4 border-b border-[#e5e9ee] bg-white sm:-mx-6 lg:mx-0 [.ccr-native-app_&]:top-0',className)}>
  <div ref={rail} className="scrollbar-none flex gap-1 overflow-x-auto px-3 [mask-image:linear-gradient(to_right,#000_88%,transparent)] sm:px-4 lg:px-0 lg:[mask-image:none]">
   {tabs.map(tab=><button key={tab.id} type="button" data-spy-tab={tab.id} aria-current={active===tab.id?'true':undefined} onClick={()=>go(tab.id)}
    className={cn('relative h-12 shrink-0 whitespace-nowrap px-3 text-[14.5px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#009FD9]',
     active===tab.id?'font-extrabold text-[#007fae]':'font-semibold text-[#68778d] hover:text-[#162543]',tab.phoneOnly&&'lg:hidden')}>
    {tab.label}<span aria-hidden="true" className={cn('absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-[#009FD9] transition-opacity',active===tab.id?'opacity-100':'opacity-0')}/>
   </button>)}
  </div>
 </nav>;
}
