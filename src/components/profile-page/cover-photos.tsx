'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';

/** Same rhythm as the home photos (home-hero-slides.tsx): 4 s each, 700 ms fade, slow zoom (ccr-hero-viva). */
const SLIDE_MS=4000,FADE_MS=700,MAX_PHOTOS=6;
/** Back and forth, so two photos that only take turns never stop at the end of the zoom. */
const ZOOM={animationIterationCount:'infinite',animationDirection:'alternate'} as const;

/**
 * The cover of a profile passes its own photos by itself, like the home page (owner 2026-12-22): the same time each, a slow
 * zoom, and the photo moves a little faster than its box while the page scrolls. `children` is the first photo, in the first
 * HTML as before; the others load one at a time, only on the size that shows the cover (`media`), and one that fails is skipped.
 * It stops off-screen, with the tab hidden and with reduced motion. The photo on screen is noted on the cover
 * (data-cover-index), so tapping it opens that one (CoverPhotoViewer).
 */
export function CoverPhotos({photos,media,children}:{photos:string[];media:string;children:ReactNode}){
 const layer=useRef<HTMLDivElement>(null);
 const [state,setState]=useState<{on:number;before:number|null}>({on:0,before:null});
 const [live,setLive]=useState(false);
 const list=photos.slice(0,MAX_PHOTOS),count=list.length,key=list.join('\n');
 useEffect(()=>{
  const el=layer.current,box=el?.parentElement;
  if(!el||!box)return;
  const size=window.matchMedia(media),calm=window.matchMedia('(prefers-reduced-motion: reduce)');
  let seen=true,frame=0;
  const sync=()=>setLive(size.matches&&!calm.matches&&seen&&!document.hidden);
  const move=()=>{
   frame=0;
   if(!size.matches||calm.matches){el.style.transform='';return;}
   const r=box.getBoundingClientRect(),gone=Math.min(1,Math.max(0,-(r.top-72)/Math.max(1,r.height)));
   el.style.transform=gone?`translate3d(0,${(-gone*(el.offsetHeight-r.height)).toFixed(1)}px,0)`:'';
  };
  const onScroll=()=>{frame||=window.requestAnimationFrame(move);};
  const io=new IntersectionObserver(([e])=>{seen=!!e?.isIntersecting;sync();},{threshold:0.25});
  sync();io.observe(box);
  size.addEventListener('change',sync);calm.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);
  window.addEventListener('scroll',onScroll,{passive:true,capture:true});
  return()=>{io.disconnect();size.removeEventListener('change',sync);calm.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);
   window.removeEventListener('scroll',onScroll,{capture:true});window.cancelAnimationFrame(frame);};
 },[media]);
 useEffect(()=>{
  if(!live||count<2)return;
  const urls=key.split('\n');
  let gone=false;
  const wait=new Promise<void>(done=>{window.setTimeout(done,SLIDE_MS);});
  // The next photo is decoded before its turn, so a change never fades into an empty box.
  const load=async()=>{for(let step=1;step<count;step++){const i=(state.on+step)%count;if(i===0)return 0;const img=new Image();img.src=urls[i]!;try{await img.decode();return i;}catch{/* broken photo: the next one */}if(gone)return null;}return null;};
  void Promise.all([load(),wait]).then(([i])=>{if(!gone&&i!=null&&i!==state.on)setState(s=>({on:i,before:s.on}));});
  return()=>{gone=true;};
 },[live,count,key,state.on]);
 useEffect(()=>{layer.current?.parentElement?.setAttribute('data-cover-index',String(state.on));},[state.on]);
 const zoom=(i:number)=>count>1&&live&&(i===state.on||i===state.before)?'ccr-hero-viva':'';
 const fade=(i:number)=>({opacity:i===state.on||i===state.before?1:0,zIndex:i===state.on?2:i===state.before?1:0,...(i===state.on&&state.before!=null?{animation:`ccr-cover-in ${FADE_MS}ms ease both`}:{})});
 return <div ref={layer} data-cover-photos-layer className="absolute inset-x-0 top-0 isolate h-[112%]">
  <div className="absolute inset-0 overflow-hidden" style={fade(0)}><div className={`absolute inset-0 ${zoom(0)}`} style={ZOOM}>{children}</div></div>
  {list.map((url,i)=>i>0&&(i===state.on||i===state.before)?<div key={url} className="absolute inset-0 overflow-hidden" style={fade(i)}>
   {/* eslint-disable-next-line @next/next/no-img-element -- already decoded, the profile's own media */}
   <img src={url} alt="" aria-hidden="true" className={`absolute inset-0 h-full w-full object-cover ${zoom(i)}`} style={ZOOM}/></div>:null)}
 </div>;
}
