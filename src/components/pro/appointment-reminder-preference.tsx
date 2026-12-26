'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {Button} from '@/components/ui/button';
import {FilaInterruptor} from '@/components/ui/fila-interruptor';
import {PanelListSkeleton} from '@/components/ui/content-loading';
const api='/api/pro/appointment-reminders';
type State={enabled:boolean;revision:number;available:boolean};
type Attempt={enabled:boolean;expectedRevision:number;actionId:string};
function stateOf(value:unknown):State{
 const s=value as State;
 if(!s||typeof s.enabled!=='boolean'||typeof s.available!=='boolean'||!Number.isSafeInteger(s.revision)||s.revision<0)throw Error();
 return {enabled:s.enabled,revision:s.revision,available:s.available};
}
function attemptOf(value:unknown):Attempt{
 const a=value as Attempt;
 if(!a||typeof a.enabled!=='boolean'||!Number.isSafeInteger(a.expectedRevision)||a.expectedRevision<0||typeof a.actionId!=='string'||! /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(a.actionId))throw Error();
 return {enabled:a.enabled,expectedRevision:a.expectedRevision,actionId:a.actionId};
}
/** `plana`: in «Mi negocio» › Citas the preference is a plain block under «Configuración de citas» (the visual contract has
 * no native folds). Mi panel's own «Mis citas» keeps the fold. */
export function AppointmentReminderPreference({plana=false}:{plana?:boolean}={}){
 const {user}=useAuth();
 return user?<PersonalReminder key={user.id} accountId={user.id} plana={plana}/>:null;
}
function PersonalReminder({accountId,plana}:{accountId:string;plana:boolean}){
 const en=useLocale()==='en',t=useCallback((es:string,english:string)=>en?english:es,[en]);
 const [state,setState]=useState<State|null>(null),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[storageBlocked,setStorageBlocked]=useState(false);
 const pending=useRef<Attempt|null>(null),lock=useRef(false),alive=useRef(true),loadSequence=useRef(0);
 const key='contratacr:appointment-reminder:'+accountId;
 const load=useCallback(async()=>{
  if(lock.current)return;const sequence=++loadSequence.current;setBusy(true);setError('');setState(null);setStorageBlocked(false);
  try{
   pending.current=null;setUncertain(false);
   let raw:string|null;
   try{raw=sessionStorage.getItem(key);}catch{setStorageBlocked(true);throw Error('storage');}
   try{pending.current=raw?attemptOf(JSON.parse(raw)):null;}catch{throw Error('receipt');}
   setUncertain(!!pending.current);
   const response=await fetch(api,{cache:'no-store'});
   if(response.status===404){if(alive.current&&sequence===loadSequence.current)setState({enabled:false,revision:0,available:false});return;}if(!response.ok)throw Error();
   const next=stateOf(await response.json());if(alive.current&&sequence===loadSequence.current)setState(next);
  }catch(error){if(alive.current&&sequence===loadSequence.current)setError(error instanceof Error&&error.message==='storage'?t('No se puede conservar un intento seguro en este navegador. No se enviaron cambios.','This browser cannot keep a safe retry record. No changes were sent.'):error instanceof Error&&error.message==='receipt'?t('No se pudo leer el cambio pendiente. No se enviaron cambios.','The pending change could not be read. No changes were sent.'):t('No se pudieron cargar los recordatorios. Intente nuevamente.','Could not load reminders. Please retry.'));}
  finally{if(alive.current&&sequence===loadSequence.current)setBusy(false);}
 },[key,t]);
 const invalidateLoad=useCallback(()=>{loadSequence.current++;},[]);
 useEffect(()=>{alive.current=true;const timer=setTimeout(()=>void load(),0);return()=>{alive.current=false;invalidateLoad();clearTimeout(timer);};},[load,invalidateLoad]);
 async function save(){
  if(lock.current||storageBlocked||!pending.current&&(!state||!state.available&&!state.enabled))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  const recovering=!!pending.current;
  let attempt=pending.current;
  try{
   if(!attempt){
    attempt={enabled:!state!.enabled,expectedRevision:state!.revision,actionId:crypto.randomUUID()};
    // Persist before sending so closing or reloading cannot turn a lost reply into a second toggle.
    try{sessionStorage.setItem(key,JSON.stringify(attempt));}catch{setStorageBlocked(true);throw Error('storage');}
    pending.current=attempt;
   }
   setUncertain(true);
   const response=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(attempt)});
   if(!response.ok){
    if(!recovering&&(response.status===400||response.status===409)){sessionStorage.removeItem(key);pending.current=null;if(alive.current){setUncertain(false);setState(null);}}
    throw Error();
   }
   const next=stateOf(await response.json());
   sessionStorage.removeItem(key);pending.current=null;
   if(alive.current){setState(next);setUncertain(false);setNotice(next.enabled?t('Recordatorios activados.','Reminders enabled.'):t('Recordatorios desactivados.','Reminders disabled.'));}
  }catch(error){if(alive.current)setError(error instanceof Error&&error.message==='storage'?t('No se puede conservar un intento seguro en este navegador. No se enviaron cambios.','This browser cannot keep a safe retry record. No changes were sent.'):pending.current?t('No se pudo comprobar el guardado. Reintente para verificarlo.','Could not confirm the save. Retry to check it.'):t('No se guardó el cambio. Actualice los datos e intente nuevamente.','The change was not saved. Refresh the details and try again.'));}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const contenido=<>
  {!state&&!error&&<PanelListSkeleton compacto rows={3} />}
  {state&&!state.available&&!state.enabled?<p className="text-sm text-[#52627a]">{t('Los recordatorios de citas estarán disponibles pronto.','Appointment reminders will be available soon.')}</p>:state&&<>
   <FilaInterruptor titulo={t('Recordarme mis citas','Remind me about my appointments')} etiqueta={t('Recordarme mis citas','Remind me about my appointments')} ayuda={state.available?t('Aviso en ContrataCR y en su teléfono el día anterior, entre 8 a. m. y 5 p. m.','Reminder in ContrataCR and on your phone the day before, between 8 a.m. and 5 p.m.'):t('Los recordatorios no están disponibles ahora. Puede desactivar su preferencia.','Reminders are currently unavailable. You can turn off your preference.')} checked={state.enabled} disabled={busy||uncertain||storageBlocked} onChange={()=>void save()}/>
  </>}
  {notice&&<p role="status" className="mt-2 text-sm">{notice}</p>}
  {(error||uncertain)&&<div role="alert" className="mt-2 text-sm"><p>{error||t('Hay un cambio pendiente de comprobar.','A pending change needs to be checked.')}</p><Button type="button" variant="secondary" disabled={busy} onClick={()=>void (pending.current?save():load())}>{uncertain?t('Comprobar guardado','Check saved result'):t('Actualizar','Refresh')}</Button></div>}
 </>;
 // In «Mi negocio» what does not exist yet is not shown: no «Próximamente» card while reminders are unavailable and off.
 if(plana&&state&&!state.available&&!state.enabled&&!error&&!uncertain)return null;
 if(plana&&!state&&!error)return null;
 if(plana)return <div data-appointment-reminder-preference className="space-y-2 rounded-2xl border border-[#e5e7eb] bg-white p-4"><p className="text-[15px] font-semibold text-[#162543]">{t('Recordatorios','Reminders')}{state&&!state.available&&!state.enabled?t(' · Próximamente',' · Coming soon'):''}</p>{contenido}</div>;
 return <details data-appointment-reminder-preference className="mt-5 rounded-2xl border border-[#d7e1ea] p-4">
  <summary className="min-h-11 cursor-pointer font-semibold">{t('Recordatorios','Reminders')}{state&&!state.available&&!state.enabled?t(' · Próximamente',' · Coming soon'):''}</summary>
  {contenido}
 </details>;
}
