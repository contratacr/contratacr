'use client';
import {createContext,useCallback,useContext,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {Building2,CheckCircle2,ChevronRight,FileSignature,Package,X} from 'lucide-react';
import {useLocale} from 'next-intl';
import {Modal} from '@/components/ui/modal';
import {FilaDeRegistro} from '@/components/ui/fila-de-registro';
import {closeProStep,navigatePro} from '@/lib/pro/navigation';
import {openTeamSpace} from '@/lib/pro/team-navigation';
import {crTodayISO} from '@/lib/time-cr';
import {STEPS_COOKIE,chooseSuggestions,closeSuggestion,emptyMemory,homeGuideSchema,memorySchema,openedSuggestion,showSuggestions,stepGo,stepText,stepsCookie,stepsLeft,stepsScope,suggestionCopy,suggestionId,MAX_SUGGESTIONS,type HomeGo,type HomeGuide,type Memory,type StepKey,type StepsLeft,type Suggestion} from '@/lib/pro/home-guide';
import {useProSearchParams} from './use-pro-search-params';

/** What the server painted, until the home asks again (negocio-panel.tsx). */
export const FirstSteps=createContext<StepsLeft>(null);

/** One answer for the bar, its list and the suggestions. Asked again when the person comes back to the home after doing something. */
/** `hidden`: the person pressed «Ocultar» in this visit, maybe before the answer arrived. */
type Known={guide:HomeGuide|null;memory:Memory;failed:boolean;hidden:boolean};
const NOTHING:Known={guide:null,memory:emptyMemory(),failed:false,hidden:false};
let known=NOTHING,reading:Promise<void>|null=null,readAt=0,saves=true;
const listeners=new Set<()=>void>();
const tell=(next:Known)=>{known=next;for(const listener of listeners)listener();};
const useKnown=()=>useSyncExternalStore(listener=>{listeners.add(listener);return()=>listeners.delete(listener);},()=>known,()=>NOTHING);
const memoryKey=(scope:string)=>'ccr:pro:home-guide:v1:'+scope;
function localMemory(scope:string):Memory{try{return memorySchema.safeParse(JSON.parse(localStorage.getItem(memoryKey(scope))??'null')).data??emptyMemory();}catch{return emptyMemory();}}
function keep(memory:Memory){
 const scope=known.guide?.scope;if(!scope||memory===known.memory)return;
 tell({...known,memory});
 try{localStorage.setItem(memoryKey(scope),JSON.stringify(memory));}catch{/* Without storage it lasts this visit. */}
 // Without its table (migration 954) the browser is the only one that keeps it.
 if(saves)void fetch('/api/pro/home-guide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(memory),keepalive:true}).then(async answer=>{if(answer.ok&&(await answer.json()).saved===false)saves=false;}).catch(()=>{});
}
function ask(){
 if(reading||Date.now()-readAt<5000)return;
 reading=(async()=>{
  try{
   const answer=await fetch('/api/pro/home-guide',{cache:'no-store'});if(!answer.ok)throw Error();
   const guide=homeGuideSchema.parse(await answer.json()),mine=localMemory(guide.scope),saved=guide.memory;
   if(!saved)saves=false;
   const chosen=saved&&(Object.keys(saved.kinds).length||saved.finished)?saved:mine,left=stepsLeft(guide.steps),finished=known.hidden||chosen.finished===true||mine.finished===true;
   const memory=finished?{...chosen,finished:true}:chosen;
   const steps=finished?null:guide.steps===undefined?known.guide?.steps:guide.steps;
   tell({guide:{...guide,steps},memory,failed:false,hidden:known.hidden});readAt=Date.now();
   if(guide.steps!==undefined||finished)paintNext(guide.scope,finished?null:left);
   if(known.hidden||steps&&!left)keep({...memory,finished:true});
  }catch{tell({...known,failed:true});readAt=Date.now();}
 })().finally(()=>{reading=null;});
}
/** What the server paints the next time, without asking. */
function paintNext(scope:string,left:StepsLeft){
 const [owner,person]=scope.split(':');
 document.cookie=STEPS_COOKIE+'='+stepsCookie(stepsScope(owner,person!==owner),left)+';path=/;max-age=31536000;samesite=lax'+(window.location.protocol==='https:'?';secure':'');
}
/** «Ocultar»: the first steps do not come back, on this device or another. */
function hideSteps(){
 const guide=known.guide;
 tell({...known,hidden:true,guide:guide&&{...guide,steps:null}});
 if(!guide){readAt=0;ask();return;}
 paintNext(guide.scope,null);keep({...known.memory,finished:true});
}
function go(to:HomeGo,en:boolean){if(to.tab==='pro_team')openTeamSpace(en);else navigatePro(to.tab,to.params);}
/** The home is on screen (its list of steps open or not). */
function useAtHome(){const params=useProSearchParams();return (params.get('tab')??'pro_tools')==='pro_tools'&&!params.get('grupo');}

const STEP_ICON:Record<StepKey,typeof X>={business:Building2,product:Package,quote:FileSignature};
const progress=(left:NonNullable<StepsLeft>,en:boolean)=>en?`${left.total-left.missing.length} of ${left.total} done`:`${left.total-left.missing.length} de ${left.total} listos`;
const Advance=({left}:{left:NonNullable<StepsLeft>})=><span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#dfeef5]"><span className="block h-full rounded-full bg-[#009FD9]" style={{width:Math.max(4,Math.round((left.total-left.missing.length)/left.total*100))+'%'}}/></span>;

/** One height for the bar whatever its text is (two lines on a phone), and for the notice that takes its place. */
const BAR='min-h-[100px] sm:min-h-[80px]';
/** «Primeros pasos · 1 de 3 listos», as the strip of «Complete su perfil»: painted with the page, gone once all are done or hidden. */
export function HomeStepsBar(){
 const en=useLocale()==='en',painted=useContext(FirstSteps),{guide,hidden}=useKnown(),home=useAtHome();
 const left=hidden?null:guide&&guide.steps!==undefined?stepsLeft(guide.steps):painted;
 // The last one was done in this visit: said once in the same place, and gone when the person leaves the home.
 const [said,setSaid]=useState(false),finished=!left&&!hidden&&!!painted&&!!guide?.steps;
 useEffect(()=>{if(finished&&!home){const timer=setTimeout(()=>setSaid(true),0);return()=>clearTimeout(timer);}},[finished,home]);
 if(finished&&!said)return <p role="status" data-pro-steps="done" className={'flex '+BAR+' items-center gap-3 rounded-2xl border border-[#d8edf6] bg-[#f7fcff] px-4 py-3 text-[15px] font-extrabold text-[#162543]'}><CheckCircle2 aria-hidden className="h-6 w-6 shrink-0 text-[#18794e]"/>{en?'You completed the first steps':'Completó los primeros pasos'}</p>;
 if(!left)return null;
 return <div data-pro-steps={left.missing.length} className={'flex '+BAR+' w-full items-stretch rounded-2xl border border-[#d8edf6] bg-[#f7fcff]'}>
  <button type="button" data-pro-steps-open onClick={()=>navigatePro('pro_tools',{pasos:'1'})} className="ccr-toque flex min-w-0 flex-1 items-center gap-3 rounded-l-2xl py-3 pl-4 pr-2 text-left transition-colors hover:bg-[#effaff]">
   <span className="min-w-0 flex-1">
    <span className="block text-xs font-bold text-[#526277]">{en?'First steps':'Primeros pasos'} · {progress(left,en)}</span>
    <span data-pro-steps-next className="mt-0.5 block break-words text-[15px] font-extrabold leading-snug text-[#162543]">{stepText(left.missing[0],left.business)[en?'en':'es']}</span>
    <Advance left={left}/>
   </span>
   <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#8aa0b4]"/>
  </button>
  <button type="button" data-pro-steps-hide onClick={hideSteps} className="ccr-toque min-h-11 shrink-0 self-center rounded-xl px-3 text-sm font-bold text-[#526277] hover:text-[#162543]">{en?'Hide':'Ocultar'}</button>
 </div>;
}

/** The list the bar opens (?tab=pro_tools&pasos=1): only what is missing, each to its screen, under how far the business is. */
export function HomeStepsList(){
 const en=useLocale()==='en',l=en?'en':'es',painted=useContext(FirstSteps),{guide,hidden}=useKnown(),title=en?'First steps':'Primeros pasos';
 const left=hidden?null:guide&&guide.steps!==undefined?stepsLeft(guide.steps):painted;
 return <Modal title={title} ariaLabel={title} backLabel={en?'Back':'Volver'} onClose={()=>closeProStep('pasos')} mobilePresentation="fullscreen">
  <div data-pro-steps-list className="space-y-2">
   {!left&&<p className="text-sm text-[#52627a]">{en?'There are no steps left.':'No le falta ningún paso.'}</p>}
   {left&&<div className="pb-2"><p data-pro-steps-progress className="text-[17px] font-extrabold text-[#162543]">{progress(left,en)}</p><Advance left={left}/></div>}
   {left?.missing.map(key=><FilaDeRegistro key={key} icono={STEP_ICON[key]} titulo={stepText(key,guide?.steps?.find(step=>step.key===key)?.missing)[l]} atributos={{'data-pro-step':key,'data-done':'false'}} onClick={()=>go(stepGo(key,guide?.steps?.find(step=>step.key===key)?.missing),en)}/>)}
  </div>
 </Modal>;
}

/** «Sugerencias»: at most three, from the records of the business (home-guide.ts). The home draws them as rows of «Para hoy». */
export function useHomeSuggestions(){
 const en=useLocale()==='en',{guide,memory,failed}=useKnown(),home=useAtHome(),today=crTodayISO();
 useEffect(()=>{if(home)ask();},[home]);
 // The ones on screen stay where they are when one is closed; the next one comes in after them.
 const [shown,setShown]=useState<{guide:HomeGuide|null;ids:string[]}>({guide:null,ids:[]});
 const filas=useMemo(()=>{
  const all=guide?.suggestions??[],chosen=chooseSuggestions(all,memory,today);if(shown.guide!==guide)return chosen;
  const kept=shown.ids.flatMap(id=>all.find(row=>suggestionId(row)===id&&!((memory.hidden[id]??'')>today))??[]);
  return [...kept,...chosen.filter(row=>!kept.includes(row))].slice(0,MAX_SUGGESTIONS);
 },[guide,memory,today,shown]);
 const cerrar=useCallback((row:Suggestion)=>{setShown({guide,ids:filas.filter(other=>other!==row).map(suggestionId)});keep(closeSuggestion(known.memory,row,today));},[guide,filas,today]);
 const abrir=useCallback((row:Suggestion)=>{keep(openedSuggestion(known.memory,row));go(suggestionCopy(row,en).go,en);},[en]);
 const mostradas=useCallback((rows:Suggestion[])=>keep(showSuggestions(known.memory,rows,today)),[today]);
 return {filas,sabido:!!guide||failed,abrir,cerrar,mostradas};
}
