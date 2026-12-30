'use client';
import {useState} from 'react';
import {useLocale} from 'next-intl';
import {FilaInterruptor} from '@/components/ui/fila-interruptor';
import {Skeleton} from '@/components/ui/content-loading';
import {AvisoDeError} from '@/components/ui/etiqueta-campo';
import {saveProSimpleMode,useProSimpleModeState} from '@/lib/pro/simple-mode-client';

/**
 * «Mostrar módulos avanzados»: the visible switch of «Modo sencillo» (audit 2026-12-25, section 5). It is the first thing
 * in Configuración and in «Modo sencillo y módulos»; it used to be a checkbox inside Plantillas. Off = «Modo sencillo»:
 * the menu keeps the daily flow. Nothing is deleted either way, only what the menu and an open job show.
 */
export function SimpleModeSwitch(){
 const en=useLocale()==='en',simple=useProSimpleModeState();
 const [saving,setSaving]=useState(false),[failed,setFailed]=useState(false);
 const t=(es:string,english:string)=>en?english:es;
 // Same height as the row, so nothing jumps when the first answer arrives (once per browser).
 if(simple===null)return <div data-simple-mode-switch="loading" aria-hidden className="rounded-2xl border border-[#e5e7eb] bg-white p-4"><Skeleton className="h-11 w-full rounded-xl"/></div>;
 async function change(advanced:boolean){
  setSaving(true);setFailed(false);
  const saved=await saveProSimpleMode(!advanced);
  setSaving(false);setFailed(!saved);
 }
 return <div data-simple-mode-switch={simple?'simple':'advanced'} className="space-y-2 rounded-2xl border border-[#e5e7eb] bg-white p-4">
  <FilaInterruptor testId="pro-advanced-modules" className="max-w-none" titulo={t('Mostrar módulos avanzados','Show advanced modules')} etiqueta={t('Mostrar módulos avanzados','Show advanced modules')}
   ayuda={t('Equipo, horas, archivos, proveedores, marketing, plantillas, reuniones, contratos y las herramientas de construcción de cada trabajo. Apagado, el menú muestra solo lo de todos los días. No se borra nada.','Team, timesheets, files, suppliers, marketing, templates, meetings, contracts and the construction tools of each project. Off, the menu shows only the daily work. Nothing is deleted.')}
   checked={!simple} cargando={saving} disabled={saving} onChange={value=>void change(value)}/>
  {failed&&<AvisoDeError>{t('No se pudo guardar. Reintente.','Could not save. Try again.')}</AvisoDeError>}
 </div>;
}
