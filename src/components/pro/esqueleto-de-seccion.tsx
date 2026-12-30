'use client';
import {useTranslations} from 'next-intl';
import {PanelListSkeleton,Skeleton} from '@/components/ui/content-loading';
import {useEsqueletoInmediato} from '@/components/ui/skeleton-continuity';

/** One piece of a section, in the place and with the height it has once loaded. A number is a text or a box of that height. */
export type Parte='boton'|'botones'|'pestanas'|'buscar'|'buscar-y-filtrar'|'campos'|'cifras'|'filas'|'tarjetas'|number;

const CAJA='rounded-2xl border border-[#e5e7eb] bg-white p-4';
export function EsqueletoDeSeccion({partes}:{partes:Parte[]}){
 const t=useTranslations('loading'),ya=useEsqueletoInmediato();
 const hueso=(clase:string,key?:number)=><Skeleton key={key} immediate={ya} className={clase}/>;
 const dibujar=(parte:Parte,key:number)=>{
  if(typeof parte==='number')return parte>100?<span key={key} aria-hidden className={CAJA+' block space-y-3'} style={{height:parte}}>{hueso('h-4 w-1/2 rounded-full')}{hueso('h-3 w-full rounded-full')}{hueso('h-3 w-5/6 rounded-full')}</span>:<span key={key} aria-hidden className="flex flex-col justify-center gap-2" style={{height:parte}}>{hueso('h-3 w-full rounded-full')}{parte>30&&hueso('h-3 w-2/3 rounded-full')}</span>;
  switch(parte){
   case 'boton':return hueso('h-11 w-full rounded-full',key);
   case 'botones':return <div key={key} className="grid grid-cols-2 gap-2">{[0,1,2].map(n=>hueso('h-10 rounded-full',n))}</div>;
   case 'pestanas':return <div key={key} className="flex w-full gap-1 rounded-xl bg-[#e6edf4] p-1">{[0,1,2].map(n=>hueso('h-9 flex-1 rounded-lg',n))}</div>;
   case 'buscar':return hueso('h-[46px] w-full rounded-2xl',key);
   case 'buscar-y-filtrar':return <div key={key} className="flex gap-2">{hueso('h-[46px] flex-1 rounded-2xl')}{hueso('h-[46px] w-[46px] rounded-2xl')}</div>;
   case 'campos':return <div key={key} className="grid gap-3 sm:grid-cols-2">{[0,1].map(n=><div key={n} className="space-y-2">{hueso('h-4 w-20 rounded-full')}{hueso('h-[46px] w-full rounded-2xl')}</div>)}</div>;
   case 'cifras':return <div key={key} className="grid grid-cols-2 gap-3">{[0,1].map(n=><div key={n} className={CAJA+' h-[84px] space-y-3'}>{hueso('h-3 w-1/2 rounded-full')}{hueso('h-5 w-1/3 rounded-full')}</div>)}</div>;
   case 'tarjetas':return <div key={key} className="space-y-4">{[0,1].map(n=><div key={n} className={CAJA+' h-[180px] space-y-3'}>{hueso('h-4 w-1/2 rounded-full')}{hueso('h-3 w-full rounded-full')}{hueso('h-3 w-5/6 rounded-full')}{hueso('h-11 w-40 rounded-full')}</div>)}</div>;
   case 'filas':return <PanelListSkeleton key={key} compacto rows={3} inmediato={ya}/>;
  }
 };
 return <div data-panel-loading="" data-pro-section-loading="" className={'space-y-4'+(ya?'':' ccr-delayed-loading')} aria-busy="true" role="status"><span className="sr-only">{t('generic')}</span>{partes.map(dibujar)}</div>;
}

/** The home while what there is for today arrives: a title and its rows (fila-de-registro.tsx), the shape of each part. */
export function EsqueletoDeHoy({filas=3}:{filas?:number}){
 const t=useTranslations('loading');
 return <div data-panel-loading="" data-pro-hoy-esqueleto="" className="space-y-3" aria-busy="true" role="status"><span className="sr-only">{t('generic')}</span>
  <Skeleton immediate className="h-[25px] w-40 rounded-full"/>
  <div className="space-y-2">{Array.from({length:filas},(_,n)=><div key={n} className="flex min-h-[72px] items-center gap-3.5 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3.5"><Skeleton immediate className="h-10 w-10 shrink-0 rounded-full"/><div className="min-w-0 flex-1 space-y-2"><Skeleton immediate className="h-4 w-1/2 rounded-full"/><Skeleton immediate className="h-3 w-2/3 rounded-full"/></div></div>)}</div>
 </div>;
}
