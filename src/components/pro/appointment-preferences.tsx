'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useTranslations} from 'next-intl';
import {Button} from '@/components/ui/button';
import {FilaInterruptor} from '@/components/ui/fila-interruptor';
const api='/api/pro/appointment-preferences';
type State={enabled:boolean;revision:number};
/** `prominent`: the top of Citas (owner 2026-12-12: he could not find where to turn appointments on). While they are off,
 * one line says what turning them on does. */
export function AppointmentPreferences({prominent=false}:{prominent?:boolean}={}){
 const t=useTranslations('AppointmentAvailability');
 const [state,setState]=useState<State|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[uncertain,setUncertain]=useState(false);
 const lock=useRef(false),pending=useRef<(State&{actionId:string})|null>(null);
 const load=useCallback(async(signal?:AbortSignal)=>{try{const r=await fetch(api,{cache:'no-store',signal}),body=await r.json();if(!r.ok||typeof body.enabled!=='boolean'||!Number.isInteger(body.revision))throw Error();if(!signal?.aborted){setState(body);setError('');}}catch{if(!signal?.aborted)setError(t('loadError'));}},[t]);
 useEffect(()=>{const controller=new AbortController();const timer=setTimeout(()=>void load(controller.signal),0);return()=>{clearTimeout(timer);controller.abort();};},[load]);
 async function save(){if(lock.current||!state)return;lock.current=true;setSaving(true);setError('');setNotice('');
 try{const input=pending.current??{...state,enabled:!state.enabled,actionId:crypto.randomUUID()};pending.current=input;const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),body=await r.json();if(!r.ok){if(r.status<500){pending.current=null;setUncertain(false);}throw Error();}if(typeof body.enabled!=='boolean'||!Number.isInteger(body.revision))throw Error();pending.current=null;setUncertain(false);setState(body);setNotice(body.enabled?t('enabledNotice'):t('pausedNotice'));}
 catch{setUncertain(!!pending.current);setError(pending.current?t('uncertain'):t('saveError'));}finally{lock.current=false;setSaving(false);}}
 return <div data-appointment-preferences className={prominent?"mb-5 rounded-2xl border border-[#d7e1ea] bg-white p-4":"mb-3 border-b border-[#e5e7eb] pb-3"}>
  {prominent&&state&&!state.enabled&&<p data-appointment-preferences-off className="mb-2 text-sm text-[#52627a]">{t('offExplain')}</p>}
  <FilaInterruptor estirar className="w-full" titulo={t('label')} etiqueta={t('label')} ayuda={t('hint')} checked={state?.enabled??false} cargando={saving} disabled={!state||saving||uncertain} onChange={()=>void save()}/>
  {notice&&<p role="status" className="mt-2 text-sm">{notice}</p>}{error&&<div role="alert" className="mt-2 text-sm"><p>{error}</p><Button type="button" variant="secondary" disabled={saving} onClick={()=>{if(pending.current)void save();else void load();}}>{uncertain?t('retry'):t('refresh')}</Button></div>}
 </div>;
}
