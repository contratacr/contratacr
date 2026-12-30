'use client';
import {useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {Desplegable} from '@/components/ui/desplegable';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import {ProSearchField} from './search-field';
import {navigatePro} from '@/lib/pro/navigation';
import {openTeamSpace} from '@/lib/pro/team-navigation';
import {useProSimpleModeState} from '@/lib/pro/simple-mode-client';
import {findGuides,guideAreas,guideText,type GuideArea,type HelpGo} from '@/lib/pro/help-content';

/** «Guías» (help-content.ts): the steps of each task, in the order of the menu, and a button to the screen they talk about. Nothing is asked to the server. */
export function ProGuides(){
 const en=useLocale()==='en',l=en?'en':'es',t=(es:string,english:string)=>en?english:es,sencillo=useProSimpleModeState(false)===true;
 const [query,setQuery]=useState(''),[area,setArea]=useState<GuideArea|'all'>('all');
 const found=findGuides(query,l,sencillo),areas=Object.keys(guideAreas) as GuideArea[],offered=areas.filter(key=>findGuides('',l,sencillo).some(guide=>guide.area===key));
 const shown=found.filter(guide=>area==='all'||guide.area===area);
 const go=(to:HelpGo)=>to.tab==='pro_team'?openTeamSpace(en):navigatePro(to.tab,to.params);
 return <div data-guides className="min-w-0 space-y-5">
  <div className="space-y-3">
   <ProSearchField label={t('Buscar una guía','Search a guide')} placeholder={t('Ej.: cotización','E.g.: quote')} value={query} onChange={setQuery}/>
   <Desplegable data-guides-area aria-label={t('Sección','Section')} value={area} onChange={event=>setArea(event.target.value as typeof area)}><option value="all">{t('Todas las secciones','All sections')}</option>{offered.map(key=><option key={key} value={key}>{guideAreas[key][l]}</option>)}</Desplegable>
  </div>
  <p role="status" className="sr-only">{t(`${shown.length} guías`,`${shown.length} guides`)}</p>
  {!shown.length&&<p data-guides-empty className="text-[15px] text-[#52627a]">{t('No encontramos una guía con esas palabras.','We did not find a guide with those words.')}</p>}
  {areas.filter(key=>shown.some(guide=>guide.area===key)).map(key=><section key={key} data-guides-of={key} aria-labelledby={'guides-'+key} className="min-w-0 space-y-2">
   <h3 id={'guides-'+key} className="text-[17px] font-extrabold text-[#162543]">{guideAreas[key][l]}</h3>
   {shown.filter(guide=>guide.area===key).map(guide=>{const video=guide.video&&(guide.video[l]??guide.video.es);return <FilaPlegable key={guide.key} titulo={guide.title[l]} atributos={{'data-guide':guide.key,'data-pro-view':guide.module}}>
    <div className="space-y-3">
     {/* The place of its video: nothing until the guide has one. */}
     {video&&<video data-guide-video controls playsInline preload="none" src={video} aria-label={guide.title[l]} className="aspect-video w-full max-w-xl rounded-xl bg-[#0f172a]"/>}
     <ol className="list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-[#3c4a5f] marker:font-bold marker:text-[#007eae]">{guide.steps.map(step=><li key={step.es} className="break-words pl-1">{guideText(step,l,sencillo)}</li>)}</ol>
     {guide.note&&<p className="break-words text-sm text-[#52627a]">{guide.note[l]}</p>}
     <Button type="button" variant="secondary" data-guide-go onClick={()=>go(guide.go)}>{t('Ir a esta pantalla','Go to this screen')}</Button>
    </div>
   </FilaPlegable>;})}
  </section>)}
  <section data-guides-support className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-[#e5e7eb] pt-4"><p className="min-w-0 text-[15px] text-[#3c4a5f]">{t('¿No encontró su respuesta? Escríbanos.','Did not find your answer? Write to us.')}</p><Button type="button" variant="secondary" onClick={()=>navigatePro('pro_company',{empresa:'soporte'})}>{t('Ir a Soporte','Go to Support')}</Button></section>
 </div>;
}
