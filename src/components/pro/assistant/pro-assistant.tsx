'use client';
import {useEffect,useId,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {useAuth} from '@/hooks/use-auth';
import {ComingSoonGate} from '@/components/pro/coming-soon-gate';
import type {AppliedResult,ProposedAction} from '@/lib/pro/assistant/core';

/**
 * Asistente de Pro (v1). The professional writes (or dictates with the phone keyboard) an update; the server
 * proposes changes; every change is shown as an editable card and NOTHING is saved until «Confirmar».
 * Nothing is ever sent to clients. The short history lives on this device only (last 10 confirmations).
 */
type Proposal={actions:ProposedAction[];questions:string[];mode:'mock'|'sandbox'|'production';model:string};
type HistoryEntry={at:string;text:string;results:AppliedResult[]};
const api='/api/pro/assistant';
const field='mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[#d7e1ea] bg-white px-3 py-2 text-base font-normal text-[#162543]';
const historyKey=(account:string)=>'ccr:pro:assistant-history:v1:'+account;
const EXAMPLES={
 es:['Terminé la instalación eléctrica donde Juan Pérez, cobrar ₡50.000, la próxima visita es el jueves a las 9','Agregue a María Rojas como cliente, 8888-8888'],
 en:['Terminé la instalación eléctrica donde Juan Pérez, cobrar ₡50.000, la próxima visita es el jueves a las 9','Agregue a María Rojas como cliente, 8888-8888'],
};

export function ProAssistant({presets}:{presets?:string[]}={}){
 const en=useLocale()==='en';
 return <ComingSoonGate feature="pro-assistant" title={{es:'Asistente',en:'Assistant'}} text={{es:'Muy pronto podrá escribir o dictar sus avances y el asistente le propondrá los cambios en su panel. Mientras tanto, anote en cada proyecto como siempre.',en:'Soon you will be able to write or dictate your updates and the assistant will propose the changes in your panel. Meanwhile, add notes to each project as usual.'}}>
  <AssistantTool en={en} presets={presets}/>
 </ComingSoonGate>;
}

function AssistantTool({en,presets}:{en:boolean;presets?:string[]}){
 const t=(es:string,english:string)=>en?english:es;
 const {user}=useAuth(),account=user?.id??null,inputId=useId();
 const [text,setText]=useState(''),[busy,setBusy]=useState<'propose'|'apply'|null>(null),[error,setError]=useState<{text:string;consent?:boolean}|null>(null);
 const [proposal,setProposal]=useState<Proposal|null>(null),[results,setResults]=useState<AppliedResult[]|null>(null),[history,setHistory]=useState<HistoryEntry[]>([]);
 useEffect(()=>{
  if(!account)return;
  const timer=setTimeout(()=>{try{const raw=localStorage.getItem(historyKey(account));setHistory(raw?(JSON.parse(raw) as HistoryEntry[]).slice(0,10):[]);}catch{setHistory([]);}},0);
  return()=>clearTimeout(timer);
 },[account]);

 async function post(body:Record<string,unknown>){
  const response=await fetch(api+(en?'?locale=en':''),{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const json=await response.json().catch(()=>({})) as Record<string,unknown>;
  return {ok:response.ok,status:response.status,json};
 }
 async function propose(){
  setBusy('propose');setError(null);setResults(null);setProposal(null);
  try{
   const r=await post({action:'propose',text});
   if(!r.ok){setError({text:typeof r.json.error==='string'?r.json.error:r.status===429?t('Demasiadas solicitudes seguidas. Espere un minuto.','Too many requests. Wait a minute.'):t('El asistente no está disponible en este momento.','The assistant is not available right now.'),consent:r.json.reason==='consent_required'||r.json.reason==='consent_outdated'});return;}
   setProposal(r.json as unknown as Proposal);
  }catch{setError({text:t('Sin conexión. Revise su internet y reintente.','No connection. Check your internet and retry.')});}
  finally{setBusy(null);}
 }
 async function confirm(){
  if(!proposal)return;
  setBusy('apply');setError(null);
  try{
   const r=await post({action:'apply',actions:proposal.actions});
   if(!r.ok){setError({text:typeof r.json.error==='string'?r.json.error:t('No se pudo guardar. No se hizo ningún cambio; reintente.','Could not save. Nothing changed; retry.')});return;}
   const done=(r.json.results??[]) as AppliedResult[];
   setResults(done);
   const failed=new Set(done.filter(x=>!x.ok).map(x=>x.actionId));
   // Saved changes leave the list; failed ones stay so they can be fixed and confirmed again (same actionId = no duplicates).
   setProposal(failed.size?{...proposal,actions:proposal.actions.filter(a=>failed.has(a.actionId)),questions:[]}:null);
   if(!failed.size)setText('');
   if(account&&done.some(x=>x.ok)){
    const next=[{at:new Date().toISOString(),text:text.slice(0,300),results:done.filter(x=>x.ok)},...history].slice(0,10);
    setHistory(next);try{localStorage.setItem(historyKey(account),JSON.stringify(next));}catch{/* private mode: history is optional */}
   }
  }catch{setError({text:t('Sin conexión. Si ya tocó «Confirmar», revise el historial antes de repetir.','No connection. If you already confirmed, check the history before retrying.')});}
  finally{setBusy(null);}
 }
 const update=(actionId:string,patch:Partial<ProposedAction>)=>setProposal(p=>p&&{...p,actions:p.actions.map(a=>a.actionId===actionId?{...a,...patch} as ProposedAction:a)});
 const remove=(actionId:string)=>setProposal(p=>p&&{...p,actions:p.actions.filter(a=>a.actionId!==actionId)});
 const missing=proposal?.actions.some(a=>a.kind!=='create_client'&&!a.workId)??false;

 return <div data-pro-assistant className="min-w-0 space-y-5 text-[#162543]">
  <section className="min-w-0 space-y-3">
   <label htmlFor={inputId} className="block break-words text-[15px] font-bold">{t('¿Qué pasó hoy? Escríbalo o díctelo con el micrófono del teclado.','What happened today? Type it or dictate it with your keyboard microphone.')}</label>
   <textarea id={inputId} data-assistant-input value={text} onChange={e=>setText(e.target.value.slice(0,2000))} rows={4} enterKeyHint="send" autoCapitalize="sentences"
    placeholder={t('Por ejemplo: Terminé el cielo raso donde Ana Solís, la próxima visita es el lunes a las 8','For example: Finished the ceiling at Ana Solís, next visit Monday at 8')} className={field+' resize-y leading-6'}/>
   <div className="flex flex-wrap gap-2" aria-label={t('Ejemplos','Examples')}>
    {(presets?.length?presets:en?EXAMPLES.en:EXAMPLES.es).map(example=><button key={example} type="button" data-assistant-example onClick={()=>setText(example)} className="min-h-11 max-w-full whitespace-normal break-words rounded-2xl border border-[#d7e1ea] bg-[#f7f9fc] px-3 py-2 text-left text-sm text-[#38485f]">{example}</button>)}
   </div>
   <Button type="button" data-assistant-propose disabled={busy!==null||text.trim().length<3} onClick={()=>void propose()} className="min-h-11 w-full sm:w-auto">{busy==='propose'?t('Preparando…','Preparing…'):t('Preparar cambios','Prepare changes')}</Button>
   <p className="break-words text-sm text-[#52627a]">{t('Nada se guarda ni se envía a sus clientes hasta que usted toque «Confirmar».','Nothing is saved or sent to your customers until you tap «Confirm».')}</p>
  </section>

  {error&&<div role="alert" data-assistant-error className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><p className="break-words">{error.text}</p>
   {error.consent&&<a className="inline-flex min-h-11 items-center font-semibold text-[#008bb5] underline" href={(en?'/en':'')+'/dashboard/pro?tab=pro_company&empresa=integraciones'}>{t('Ir a Integraciones','Go to Integrations')}</a>}</div>}

  {proposal&&<section data-assistant-proposal aria-live="polite" className="min-w-0 space-y-3">
   <h2 className="break-words text-lg font-extrabold">{proposal.actions.length?t('Esto es lo que voy a hacer…','This is what I will do…'):t('No encontré cambios para hacer.','I found no changes to make.')}</h2>
   {proposal.mode==='mock'&&<p data-assistant-mock className="break-words rounded-xl bg-[#fff7e6] p-2 text-sm text-[#7a5200]">{t('Modo simulado: sin IA real, el asistente solo entiende frases sencillas. Revise cada cambio.','Simulated mode: without real AI the assistant only understands simple sentences. Check each change.')}</p>}
   {proposal.questions.map(q=><p key={q} data-assistant-question className="break-words rounded-xl bg-[#eef7fb] p-3 text-[15px]">{q}</p>)}
   <ul className="space-y-3">{proposal.actions.map(action=><li key={action.actionId}><ActionCard action={action} en={en} onChange={patch=>update(action.actionId,patch)} onRemove={()=>remove(action.actionId)} disabled={busy!==null}/></li>)}</ul>
   {proposal.actions.length>0&&<div className="flex flex-wrap gap-2">
    <Button type="button" data-assistant-confirm disabled={busy!==null||missing} onClick={()=>void confirm()} className="min-h-11 flex-1 sm:flex-none">{busy==='apply'?t('Guardando…','Saving…'):t('Confirmar','Confirm')}</Button>
    <Button type="button" variant="secondary" disabled={busy!==null} onClick={()=>setProposal(null)} className="min-h-11 flex-1 sm:flex-none">{t('Cancelar','Cancel')}</Button>
   </div>}
   {missing&&<p className="break-words text-sm text-[#7a5200]">{t('Elija el proyecto en cada cambio marcado antes de confirmar, o quítelo.','Choose the project on each marked change before confirming, or remove it.')}</p>}
  </section>}

  {results&&<section data-assistant-results aria-live="polite" className="min-w-0 space-y-2">
   <h2 className="text-lg font-extrabold">{t('Listo','Done')}</h2>
   <ResultList results={results} en={en}/>
  </section>}

  {history.length>0&&<section data-assistant-history className="min-w-0 space-y-2 border-t border-[#e5e7eb] pt-4">
   <h2 className="text-base font-extrabold">{t('Historial en este dispositivo','History on this device')}</h2>
   <ul className="space-y-3">{history.map(entry=><li key={entry.at} className="min-w-0 space-y-1 rounded-2xl border border-[#e5e7eb] p-3">
    <p className="text-xs text-[#52627a]">{new Date(entry.at).toLocaleString(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',dateStyle:'medium',timeStyle:'short'})}</p>
    <p className="whitespace-pre-wrap break-words text-sm">«{entry.text}»</p>
    <ResultList results={entry.results} en={en}/>
   </li>)}</ul>
  </section>}
 </div>;
}

const KIND_LABEL={create_client:{es:'Crear cliente',en:'Create customer'},add_note:{es:'Anotar en el proyecto (nota privada)',en:'Add a private project note'},create_task:{es:'Crear tarea',en:'Create task'}};
function ResultList({results,en}:{results:AppliedResult[];en:boolean}){
 const t=(es:string,english:string)=>en?english:es;
 return <ul className="space-y-1">{results.map(r=><li key={r.actionId} data-assistant-result={r.ok?'ok':'error'} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
  <span aria-hidden="true" className={r.ok?'text-[#0f7a3d]':'text-red-700'}>{r.ok?'✓':'✕'}</span>
  <span className="min-w-0 flex-1 break-words"><b>{en?KIND_LABEL[r.kind].en:KIND_LABEL[r.kind].es}:</b> {r.label}{r.error?' · '+r.error:''}</span>
  {r.href&&<a href={r.href} className="inline-flex min-h-11 items-center font-semibold text-[#008bb5] underline">{t('Ver','View')}</a>}
 </li>)}</ul>;
}

function ActionCard({action,en,onChange,onRemove,disabled}:{action:ProposedAction;en:boolean;onChange:(patch:Partial<ProposedAction>)=>void;onRemove:()=>void;disabled:boolean}){
 const t=(es:string,english:string)=>en?english:es,id=useId();
 const needsProject=action.kind!=='create_client'&&!action.workId;
 return <article data-assistant-card={action.kind} data-assistant-needs-project={needsProject?'1':undefined} className={'min-w-0 space-y-2 rounded-2xl border p-3 '+(needsProject?'border-[#f0b400] bg-[#fffbeb]':'border-[#d7e1ea] bg-white')}>
  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
   <h3 className="min-w-0 break-words text-[15px] font-extrabold">{en?KIND_LABEL[action.kind].en:KIND_LABEL[action.kind].es}</h3>
   <button type="button" data-assistant-remove disabled={disabled} onClick={onRemove} className="min-h-11 rounded-xl px-3 text-sm font-semibold text-[#b42318] underline">{t('Quitar','Remove')}</button>
  </div>
  {action.kind==='create_client'?<>
   {action.duplicateOf&&<p className="break-words text-sm text-[#7a5200]">{t(`Ya tiene un cliente llamado «${action.duplicateOf}». Quite este cambio si es la misma persona.`,`You already have a customer named «${action.duplicateOf}». Remove this change if it is the same person.`)}</p>}
   <label className="block text-sm font-semibold" htmlFor={id+'n'}>{t('Nombre','Name')}<input id={id+'n'} className={field} value={action.name} maxLength={160} onChange={e=>onChange({name:e.target.value})}/></label>
   <label className="block text-sm font-semibold" htmlFor={id+'p'}>{t('Teléfono','Phone')}<input id={id+'p'} className={field} inputMode="tel" value={action.phone} maxLength={30} onChange={e=>onChange({phone:e.target.value})}/></label>
   <label className="block text-sm font-semibold" htmlFor={id+'e'}>{t('Correo (opcional)','Email (optional)')}<input id={id+'e'} className={field} inputMode="email" value={action.email} maxLength={254} onChange={e=>onChange({email:e.target.value.trim()})}/></label>
  </>:<>
   {needsProject&&<p data-assistant-ask className="break-words text-[15px] font-semibold">{action.candidates.length?t(`¿En cuál proyecto? Encontré estas opciones para «${action.reference}»:`,`Which project? I found these options for «${action.reference}»:`):t(`No encontré «${action.reference}» entre sus proyectos. Quite este cambio o cree el proyecto primero.`,`I did not find «${action.reference}» in your projects. Remove this change or create the project first.`)}</p>}
   {action.candidates.length>0||action.workId?<fieldset className="min-w-0 space-y-1"><legend className="text-sm font-semibold">{t('Proyecto','Project')}</legend>
    {(action.candidates.length?action.candidates:[{workId:action.workId!,label:action.workLabel}]).map(option=><label key={option.workId} className="flex min-h-11 min-w-0 items-center gap-3 text-[15px]">
     <input type="radio" name={id+'w'} className="h-5 w-5 shrink-0 accent-[#0089bb]" checked={action.workId===option.workId} onChange={()=>onChange({workId:option.workId,workLabel:option.label})}/>
     <span className="min-w-0 break-words">{option.label}</span></label>)}
   </fieldset>:null}
   {action.kind==='add_note'?<label className="block text-sm font-semibold" htmlFor={id+'b'}>{t('Nota','Note')}<textarea id={id+'b'} rows={3} className={field+' resize-y leading-6'} value={action.body} maxLength={4000} onChange={e=>onChange({body:e.target.value})}/></label>:<>
    <label className="block text-sm font-semibold" htmlFor={id+'t'}>{t('Tarea','Task')}<input id={id+'t'} className={field} value={action.title} maxLength={160} onChange={e=>onChange({title:e.target.value})}/></label>
    <label className="block text-sm font-semibold" htmlFor={id+'d'}>{t('Fecha (opcional)','Date (optional)')}<input id={id+'d'} type="date" className={field} value={action.dueDate??''} onChange={e=>onChange({dueDate:e.target.value||null})}/></label>
   </>}
  </>}
 </article>;
}
