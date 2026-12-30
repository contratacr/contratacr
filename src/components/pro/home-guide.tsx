'use client';
import {createContext,useCallback,useContext,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {Banknote,BadgeCheck,Building2,CalendarCheck,CalendarDays,CheckCircle2,ChevronRight,FileSignature,FolderKanban,Package,ReceiptText,UserRound,UserRoundPlus,X} from 'lucide-react';
import {useLocale} from 'next-intl';
import {Modal} from '@/components/ui/modal';
import {FilaDeRegistro} from '@/components/ui/fila-de-registro';
import {closeProStep,navigatePro} from '@/lib/pro/navigation';
import {openTeamSpace} from '@/lib/pro/team-navigation';
import {crTodayISO} from '@/lib/time-cr';
import {STEPS,STEPS_COOKIE,chooseSuggestions,closeSuggestion,emptyMemory,homeGuideSchema,memorySchema,openedSuggestion,showSuggestions,stepGo,stepsCookie,stepsLeft,stepsScope,suggestionCopy,suggestionId,MAX_SUGGESTIONS,type HomeGo,type HomeGuide,type Memory,type RuleKey,type StepKey,type StepsLeft,type Suggestion} from '@/lib/pro/home-guide';
import {useProSearchParams} from './use-pro-search-params';

/** What the server painted, until the home asks again (negocio-panel.tsx). */
export const FirstSteps=createContext<StepsLeft>(null);

/** One answer for the bar, its list and the suggestions. Asked again when the person comes back to the home after doing something. */
type Known={guide:HomeGuide|null;memory:Memory;failed:boolean};
const NOTHING:Known={guide:null,memory:emptyMemory(),failed:false};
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
   const memory=saved&&(Object.keys(saved.kinds).length||saved.finished)?saved:mine,left=stepsLeft(guide.steps),finished=memory.finished===true||mine.finished===true;
   const steps=finished?null:guide.steps===undefined?known.guide?.steps:guide.steps;
   tell({guide:{...guide,steps},memory,failed:false});readAt=Date.now();
   const [owner,person]=guide.scope.split(':');
   if(guide.steps!==undefined||finished)document.cookie=STEPS_COOKIE+'='+stepsCookie(stepsScope(owner,person!==owner),finished?null:left)+';path=/;max-age=31536000;samesite=lax'+(window.location.protocol==='https:'?';secure':'');
   if(steps&&!left)keep({...memory,finished:true});
  }catch{tell({...known,failed:true});readAt=Date.now();}
 })().finally(()=>{reading=null;});
}
function go(to:HomeGo,en:boolean){if(to.tab==='pro_team')openTeamSpace(en);else navigatePro(to.tab,to.params);}
/** The home is on screen (its list of steps open or not). */
function useAtHome(){const params=useProSearchParams();return (params.get('tab')??'pro_tools')==='pro_tools'&&!params.get('grupo');}

const STEP_ICON:Record<StepKey,typeof X>={business:Building2,product:Package,customer:UserRound,quote:FileSignature,appointment:CalendarDays,project:FolderKanban};
const RULE_ICON:Record<RuleKey,typeof X>={invoice_overdue:ReceiptText,appointment_tomorrow:CalendarCheck,quote_accepted:BadgeCheck,quote_waiting:FileSignature,project_without_invoice:Banknote,customer_without_contact:UserRound,product_without_price:Package,expense_without_receipt:ReceiptText,team_invite:UserRoundPlus};

/** One height for the bar whatever its text is (two lines on a phone), and for the notice that takes its place. */
const BAR='min-h-[100px] sm:min-h-[80px]';
/** «Le faltan N pasos», as the strip of Mi panel's card: painted with the page, gone for good once all are done. */
export function HomeStepsBar(){
 const en=useLocale()==='en',painted=useContext(FirstSteps),{guide}=useKnown(),home=useAtHome();
 const left=guide&&guide.steps!==undefined?stepsLeft(guide.steps):painted;
 // The last one was done in this visit: said once in the same place, and gone when the person leaves the home.
 const [said,setSaid]=useState(false),finished=!left&&!!painted&&!!guide?.steps;
 useEffect(()=>{if(finished&&!home){const timer=setTimeout(()=>setSaid(true),0);return()=>clearTimeout(timer);}},[finished,home]);
 if(finished&&!said)return <p role="status" data-pro-steps="done" className={'flex '+BAR+' items-center gap-3 rounded-2xl border border-[#d8edf6] bg-[#f7fcff] px-4 py-3 text-[15px] font-extrabold text-[#162543]'}><CheckCircle2 aria-hidden className="h-6 w-6 shrink-0 text-[#18794e]"/>{en?'You completed the first steps':'Completó los primeros pasos'}</p>;
 if(!left)return null;
 const count=left.missing.length,done=left.total-count;
 return <button type="button" data-pro-steps={count} onClick={()=>navigatePro('pro_tools',{pasos:'1'})} className={'ccr-toque flex '+BAR+' w-full items-center gap-3 rounded-2xl border border-[#d8edf6] bg-[#f7fcff] px-4 py-3 text-left transition-colors hover:border-[#bfe6f4] hover:bg-[#effaff]'}>
  <span className="min-w-0 flex-1">
   <span className="block text-xs font-bold text-[#526277]">{en?`${count} ${count===1?'step':'steps'} left`:count===1?'Le falta 1 paso':`Le faltan ${count} pasos`}</span>
   <span data-pro-steps-next className="mt-0.5 block break-words text-[15px] font-extrabold leading-snug text-[#162543]">{STEPS[left.missing[0]].text[en?'en':'es']}</span>
   <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#dfeef5]"><span className="block h-full rounded-full bg-[#009FD9]" style={{width:Math.max(4,Math.round(done/left.total*100))+'%'}}/></span>
  </span>
  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#8aa0b4]"/>
 </button>;
}

/** The list the bar opens (?tab=pro_tools&pasos=1): what is missing first, each to its screen; what is done, below. */
export function HomeStepsList(){
 const en=useLocale()==='en',l=en?'en':'es',painted=useContext(FirstSteps),{guide}=useKnown(),title=en?'First steps':'Primeros pasos';
 const missing=(guide&&guide.steps!==undefined?stepsLeft(guide.steps):painted)?.missing??[],done=(guide?.steps??[]).filter(step=>step.done);
 return <Modal title={title} ariaLabel={title} backLabel={en?'Back':'Volver'} onClose={()=>closeProStep('pasos')} mobilePresentation="fullscreen">
  <div data-pro-steps-list className="space-y-2">
   {!missing.length&&<p className="text-sm text-[#52627a]">{en?'There are no steps left.':'No le falta ningún paso.'}</p>}
   {missing.map(key=><FilaDeRegistro key={key} icono={STEP_ICON[key]} titulo={STEPS[key].text[l]} atributos={{'data-pro-step':key,'data-done':'false'}} onClick={()=>go(stepGo(key,guide?.steps?.find(step=>step.key===key)?.missing),en)}/>)}
   {!!done.length&&<ul aria-label={en?'Done':'Listos'} className="space-y-1 pt-2">{done.map(({key})=><li key={key} data-pro-step={key} data-done="true" className="flex min-h-11 items-center gap-3 px-4 text-sm font-semibold text-[#52627a]"><CheckCircle2 aria-hidden className="h-5 w-5 shrink-0 text-[#18794e]"/><span className="min-w-0 break-words">{STEPS[key].text[l]}<span className="sr-only">{en?' (done)':' (listo)'}</span></span></li>)}</ul>}
  </div>
 </Modal>;
}

/** «Sugerencias»: at most three, from the records of the business (home-guide.ts). The last of the home, so it pushes nothing. */
export function HomeSuggestions({onEstado}:{/** Tells the home what there is to show, so everything appears at once. */onEstado?:(estado:'algo'|'nada')=>void}={}){
 const en=useLocale()==='en',{guide,memory,failed}=useKnown(),home=useAtHome(),today=crTodayISO();
 useEffect(()=>{if(home)ask();},[home]);
 // The ones on screen stay where they are when one is closed; the next one comes in after them.
 const [shown,setShown]=useState<{guide:HomeGuide|null;ids:string[]}>({guide:null,ids:[]});
 const rows=useMemo(()=>{
  const all=guide?.suggestions??[],chosen=chooseSuggestions(all,memory,today);if(shown.guide!==guide)return chosen;
  const kept=shown.ids.flatMap(id=>all.find(row=>suggestionId(row)===id&&!((memory.hidden[id]??'')>today))??[]);
  return [...kept,...chosen.filter(row=>!kept.includes(row))].slice(0,MAX_SUGGESTIONS);
 },[guide,memory,today,shown]);
 useEffect(()=>{if(!home||!guide||!rows.length)return;const timer=setTimeout(()=>keep(showSuggestions(known.memory,rows,today)),0);return()=>clearTimeout(timer);},[home,guide,rows,today]);
 const close=useCallback((row:Suggestion)=>{setShown({guide,ids:rows.filter(other=>other!==row).map(suggestionId)});keep(closeSuggestion(known.memory,row,today));},[guide,rows,today]);
 const hay=rows.length>0,sabido=!!guide||failed;
 useEffect(()=>{if(sabido)onEstado?.(hay?'algo':'nada');},[sabido,hay,onEstado]);
 if(!rows.length)return null;
 return <section data-pro-suggestions aria-labelledby="pro-suggestions-title" className="space-y-3">
  <h2 id="pro-suggestions-title" className="text-[17px] font-extrabold text-[#162543]">{en?'Suggestions':'Sugerencias'}</h2>
  <div className="space-y-2">{rows.map(row=>{const copy=suggestionCopy(row,en);return <FilaDeRegistro key={suggestionId(row)} icono={RULE_ICON[row.kind]} titulo={copy.title} detalle={copy.why} etiqueta={<span className="text-[13px] font-bold text-[#007eae]">{copy.action}</span>} atributos={{'data-pro-suggestion':row.kind}}
   onClick={()=>{keep(openedSuggestion(known.memory,row));go(copy.go,en);}}
   menu={<button type="button" data-pro-suggestion-close aria-label={(en?'Remove suggestion: ':'Quitar sugerencia: ')+copy.title} onClick={()=>close(row)} className="grid h-11 w-11 place-items-center rounded-full text-[#68778d] transition-colors hover:bg-[#eef4f8]"><X aria-hidden className="h-4 w-4"/></button>}/>;})}</div>
 </section>;
}
