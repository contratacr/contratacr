'use client';
import {useEffect,useRef,useState} from 'react';
import {ScrollRail} from '@/components/ui/scroll-rail';
import {cn} from '@/lib/utils';
import {usePildoraDeslizante} from '@/lib/ui/pildora-deslizante';
import {contenedorQueSeDesplaza,usePegadoAlRas} from '@/lib/ui/pegado-al-ras';
import './movimiento-perfil.css';

/**
 * Sticky section bar of a one-page profile (2026-12-09, Yelp pattern: Contactar · Destacados · Información · Reseñas).
 * Every section is rendered by the server, one under the other; the bar only scrolls to them and follows the scroll
 * (scroll-spy): the active tab is the last section whose top has passed under the app bar + this bar. The first tab is
 * active on first paint (the page opens at the top), so nothing changes before the person scrolls.
 * `phoneOnly` tabs (and their sections) exist below lg only, e.g. «Contactar» while computers keep the side card.
 */
/** Always the full label, never cut with an ellipsis: the bar slides sideways instead (owner 2026-12-24). */
export type SpyTab={id:string;label:string;phoneOnly?:boolean};
const OFFSET=64+48+8;
/** The sections' `scroll-mt-36` (144 px) against that offset. */
const MARGEN_DE_ENLACE=144-OFFSET+1;
/** Where a section counts as reached: under the app bar and this bar (its real height is read; without the bar measured,
 *  the classic 48 px). */
/** Where the bar sticks, from the top of the screen. In the app `main` scrolls, not the window: the bar sticks to its edge. */
function topeDe(nav:HTMLElement){
 const caja=contenedorQueSeDesplaza(nav),top=parseFloat(getComputedStyle(nav).top);
 if(!caja)return Number.isFinite(top)?top:64;
 return caja.getBoundingClientRect().top+(parseFloat(getComputedStyle(caja).paddingTop)||0)+(Number.isFinite(top)?top:0);
}
function offsetOf(nav:HTMLElement|null){if(!nav)return OFFSET;
 // The name strip (C25) hangs under the bar while shown: a section reached must clear it too.
 const strip=nav.hasAttribute('data-spy-compacta')?nav.querySelector<HTMLElement>('[data-spy-nombre]')?.offsetHeight??0:0;
 return topeDe(nav)+nav.offsetHeight+strip+8;}
/**
 * `nombre` (movimiento 2026-12-16, C25, professional profile only): once the profile's name has scrolled under the bar,
 * the header «compacts into» it: a white strip with the name hangs from the bar's bottom edge (absolute, so the bar
 * keeps its height and nothing below moves), sliding 6 px and fading in. The app bar's own label never changes (owner
 * rule in profile-client.tsx). The business page does not pass it: it has sticky section titles instead (B5).
 */
export function SpyTabs({tabs,label,className,nombre,nombreDe}:{tabs:SpyTab[];label:string;className?:string;nombre?:string;/** The element whose bottom edge passing under the bar shows the name. */nombreDe?:string}){
 const [active,setActive]=useState(tabs[0]?.id??'');
 const rail=useRef<HTMLDivElement>(null);
 const nav=useRef<HTMLElement>(null);
 const lock=useRef(false);
 // The section the person asked for (a tap, or a link such as ?tab=resenas#resenas). If the page ends before it reaches the bar,
 // it is still the active one until the person scrolls: the last tab was underlined instead (2026-12-24).
 const pedida=useRef<string|null>(null);
 useEffect(()=>{
  const quiere=[new URLSearchParams(window.location.search).get('tab'),decodeURIComponent(window.location.hash.slice(1))];
  pedida.current=tabs.find(t=>quiere.some(q=>q&&(t.id===q||t.id===`perfil-${q}`)))?.id??null;
  const soltar=()=>{pedida.current=null;};
  const tecla=(e:KeyboardEvent)=>{if(/^(Arrow(Up|Down)|Page(Up|Down)|Home|End| )$/.test(e.key))soltar();};
  window.addEventListener('wheel',soltar,{passive:true});window.addEventListener('touchmove',soltar,{passive:true});window.addEventListener('keydown',tecla);
  return()=>{window.removeEventListener('wheel',soltar);window.removeEventListener('touchmove',soltar);window.removeEventListener('keydown',tecla);};
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the address the page opened with
 },[]);
 // Flush under the app bar also when the app scrolls `main` instead of the window (lib/ui/pegado-al-ras.ts).
 usePegadoAlRas(nav);
 // Movimiento fase 2: el subrayado de la pestaña activa se desliza a la nueva.
 usePildoraDeslizante(rail,active,'[data-spy-tab-line]');
 useEffect(()=>{
  let raf=0;
  const read=()=>{
   raf=0;if(lock.current)return;
   let current=tabs[0]?.id??'';
   const offset=offsetOf(nav.current);
   for(const tab of tabs){const el=document.getElementById(tab.id);if(!el||el.offsetParent===null)continue;
    // A link leaves the section it asks for under its own scroll margin, a little lower than a tap does: it is that one.
    if(el.getBoundingClientRect().top-offset<=(tab.id===pedida.current?MARGEN_DE_ENLACE:1))current=tab.id;}
   // At the very bottom the last section may be too short to reach the bar: it counts as reached.
   const caja=contenedorQueSeDesplaza(nav.current);
   if(caja?caja.scrollTop>0&&caja.clientHeight+caja.scrollTop>=caja.scrollHeight-2:window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-2){const last=[...tabs].reverse().find(t=>{const el=document.getElementById(t.id);return el&&el.offsetParent!==null;});const objetivo=pedida.current?document.getElementById(pedida.current):null;if(objetivo&&objetivo.offsetParent!==null&&objetivo.getBoundingClientRect().top<window.innerHeight)current=pedida.current!;else if(last)current=last.id;}
   setActive(prev=>prev===current?prev:current);
  };
  const onScroll=()=>{if(!raf)raf=requestAnimationFrame(read);};
  // `capture`: a scroll inside `main` (the app) does not bubble to the window; without it the tab stayed on the first one
  // (owner 2026-12-23).
  window.addEventListener('scroll',onScroll,{passive:true,capture:true});window.addEventListener('resize',onScroll);
  return()=>{window.removeEventListener('scroll',onScroll,{capture:true});window.removeEventListener('resize',onScroll);if(raf)cancelAnimationFrame(raf);};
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
 useEffect(()=>{
  const el=nav.current;if(!el)return;
  const root=document.documentElement;
  let raf=0;
  const check=()=>{raf=0;const box=el.getBoundingClientRect(),top=box.top,stick=topeDe(el),caja=contenedorQueSeDesplaza(el);
   const pegada=Math.abs(top-stick)<1.5;
   if(pegada&&(caja?caja.scrollTop:window.scrollY)>0)root.setAttribute('data-ccr-tabs-pegadas','');else root.removeAttribute('data-ccr-tabs-pegadas');
   // C25: the visible copy of the name (phone or computer header) has gone under the bar. Only once the bar is stuck
   // and the h1 has scrolled past its top edge (owner 2026-12-21): with the page at the top the name is still on
   // screen above the bar, and the strip hung over the first section's title.
   if(nombre&&nombreDe){const name=Array.from(document.querySelectorAll<HTMLElement>(nombreDe)).find(n=>n.offsetParent!==null);
    el.toggleAttribute('data-spy-compacta',pegada&&!!name&&name.getBoundingClientRect().bottom<=top+1);}};
  // Sticky section titles under this bar (B5, business page) stop at its bottom edge: published as a CSS variable,
  // measured again when the bar's height changes.
  const publish=()=>{const stick=parseFloat(getComputedStyle(el).top);root.style.setProperty('--ccr-tope-titulos',`${(Number.isFinite(stick)?stick:64)+el.offsetHeight}px`);};
  const ro=typeof ResizeObserver==='undefined'?null:new ResizeObserver(publish);ro?.observe(el);
  const on=()=>{if(!raf)raf=requestAnimationFrame(check);};
  check();publish();window.addEventListener('scroll',on,{passive:true,capture:true});window.addEventListener('resize',on);
  return()=>{window.removeEventListener('scroll',on,{capture:true});window.removeEventListener('resize',on);if(raf)cancelAnimationFrame(raf);ro?.disconnect();root.removeAttribute('data-ccr-tabs-pegadas');root.style.removeProperty('--ccr-tope-titulos');};
 },[nombre,nombreDe]);
 const go=(id:string)=>{
  const el=document.getElementById(id);if(!el)return;
  setActive(id);pedida.current=id;lock.current=true;window.setTimeout(()=>{lock.current=false;},700);
  const caja=contenedorQueSeDesplaza(nav.current),mover=el.getBoundingClientRect().top-offsetOf(nav.current)+8;
  (caja??window).scrollTo({top:mover+(caja?caja.scrollTop:window.scrollY),behavior:'smooth'});
 };
 if(tabs.length<2)return null;
 // Look (owner 2026-12-10, «mejorar la estética»): quieter labels, the active one navy with a short rounded underline
 // under the word only, more air between tabs; the rail fades at the right edge when more tabs are hidden.
 return <nav ref={nav} aria-label={label} data-spy-tabs className={cn('sticky top-16 z-20 -mx-4 border-b border-[#e5e9ee] bg-white sm:-mx-6 lg:mx-0 [.ccr-native-app_&]:top-[calc(var(--ccr-native-header-height,64px)_-_1px)]',className)}>
  {/* Solid white (movimiento 2026-12-16: no backdrop-filter on phones). One line that slides sideways (owner 2026-12-24;
      it wrapped into two): the last visible tab is cut with a soft fade, see ScrollRail. */}
  <ScrollRail carrilRef={rail} conSenal className="flex px-1 sm:gap-x-1 sm:px-4 lg:px-0">
   {tabs.map(tab=><button key={tab.id} type="button" data-spy-tab={tab.id} aria-current={active===tab.id?'true':undefined} onClick={()=>go(tab.id)}
    className={cn('ccr-pestana relative h-12 shrink-0 whitespace-nowrap px-3 text-[14.5px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#009FD9]',
     active===tab.id?'font-extrabold text-[#162543]':'font-semibold text-[#68778d] hover:text-[#162543]',tab.phoneOnly&&'lg:hidden')}>
    {/* The bold copy reserves the active width: the tabs never shift while the page scrolls (owner 2026-12-22). */}
    <span className="grid"><span aria-hidden="true" className="invisible col-start-1 row-start-1 font-extrabold">{tab.label}</span><span className="col-start-1 row-start-1">{tab.label}</span></span><span aria-hidden="true" data-spy-tab-line="" className={cn('absolute inset-x-3 bottom-0 h-[2.5px] rounded-full bg-[#162543] transition-opacity',active===tab.id?'opacity-100':'opacity-0')}/>
   </button>)}
  </ScrollRail>
  {nombre&&<p aria-hidden="true" data-spy-nombre="" className="ccr-spy-nombre pointer-events-none absolute max-sm:hidden inset-x-0 top-full border-b border-[#e5e9ee] bg-white px-4 py-2 text-[15px] font-extrabold leading-snug text-[#162543] [overflow-wrap:anywhere] sm:px-6 lg:px-3">{nombre}</p>}
 </nav>;
}
