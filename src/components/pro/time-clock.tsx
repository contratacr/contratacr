'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {formatMinutes} from '@/lib/pro/time-tracking';
import {paymentToday} from '@/lib/pro/invoice-payments';
import {PRO_TIMER_CHANGED} from '@/lib/pro/round8';
import {timesheetCsv,timesheetDecisionResultSchema,timesheetSchema,weekStartOf,type Timesheet} from '@/lib/pro/operations';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';
import {ChevronLeft,ChevronRight,Clock} from 'lucide-react';
import {proCount} from '@/lib/pro/plural';

/**
 * Ronda F2-C (row 22): weekly timesheets of the team over the existing hours (timers, manual entries and the
 * Costs ledger) and the people clocked in now. The owner, Administrator and Manager approve or reopen a week;
 * an approval is tied to the week's rows, so a later change shows "Changed after approval". Export CSV.
 * Location at clock-in is optional and off until an Administrator turns it on. No internal cost is shown.
 */
const addDays=(iso:string,n:number)=>{const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
export function WeeklyTimesheets(){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es,today=paymentToday();
 const [week,setWeek]=useState(()=>weekStartOf(today)),[sheet,setSheet]=useState<Timesheet|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [busy,setBusy]=useState(''),[open,setOpen]=useState<string|null>(null),sequence=useRef(0),pending=useRef<{key:string;id:string}|null>(null);
 const load=useCallback(async()=>{const request=++sequence.current;setLoading(true);setError('');
  try{const r=await fetch('/api/pro/time-clock?'+new URLSearchParams({week}),{cache:'no-store'});const body=await r.json();if(!r.ok)throw Error(body.error);if(request===sequence.current)setSheet(timesheetSchema.parse(body));}
  catch{if(request===sequence.current)setError(t('No se pudo cargar la hoja de horas.','The timesheet could not be loaded.'));}
  finally{if(request===sequence.current)setLoading(false);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[week]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);const changed=()=>void load();window.addEventListener(PRO_TIMER_CHANGED,changed);return()=>{clearTimeout(timer);window.removeEventListener(PRO_TIMER_CHANGED,changed);};},[load]);
 const day=(iso:string)=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));
 const weekday=(iso:string,style:'narrow'|'short')=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{weekday:style,timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));
 const hours=(minutes:number)=>new Intl.NumberFormat(en?'en-US':'es-CR',{maximumFractionDigits:1}).format(minutes/60);
 const time=(iso:string)=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{timeStyle:'short',timeZone:'America/Costa_Rica'}).format(new Date(iso));
 async function post(body:Record<string,unknown>,done:string){
  const key=JSON.stringify(body);if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
  setBusy(key);setError('');setNotice('');
  try{const r=await fetch('/api/pro/time-clock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body.action==='settings'?body:{...body,actionId:pending.current.id})});const data=await r.json().catch(()=>({}));
   if(!r.ok){if(r.status===409)pending.current=null;setError(typeof data.error==='string'?data.error:t('No se pudo guardar.','Could not save.'));if(r.status===409)await load();return;}
   if(body.action!=='settings')timesheetDecisionResultSchema.parse(data);pending.current=null;setNotice(done);await load();}
  catch{setError(t('No se pudo comprobar el cambio. Intente de nuevo.','Could not confirm the change. Try again.'));}
  finally{setBusy('');}
 }
 async function exportCsv(){if(!sheet)return;const {saveFile}=await import('@/lib/file-download');await saveFile(new Blob([timesheetCsv(sheet,en)],{type:'text/csv;charset=utf-8'}),(en?'timesheet-':'hoja-de-horas-')+sheet.weekStart+'.csv');}
 const flecha='grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#d7e1ea] bg-white text-[#162543] disabled:opacity-35';
 const people=sheet?.people.filter(person=>person.entries.length||person.decision)??[],idle=(sheet?.people.length??0)-people.length;
 const days=Array.from({length:7},(_,i)=>addDays(week,i));
 return <section data-time-clock className="min-w-0 space-y-4">
  <div className="flex min-w-0 items-center gap-2" role="group" aria-label={t('Semana','Week')}>
   <button type="button" data-time-clock-prev aria-label={t('Semana anterior','Previous week')} className={flecha} onClick={()=>setWeek(addDays(week,-7))}><ChevronLeft aria-hidden className="h-5 w-5"/></button>
   <p className="min-w-0 flex-1 text-center"><span className="block text-[15px] font-extrabold text-[#162543]">{week===weekStartOf(today)?t('Esta semana','This week'):week===addDays(weekStartOf(today),-7)?t('Semana pasada','Last week'):t('Semana','Week')}</span><span data-time-clock-week className="block text-[13px] text-[#52627a]">{day(week)} – {day(addDays(week,6))}</span></p>
   <button type="button" data-time-clock-next aria-label={t('Semana siguiente','Next week')} disabled={week>=weekStartOf(today)} className={flecha} onClick={()=>setWeek(addDays(week,7))}><ChevronRight aria-hidden className="h-5 w-5"/></button>
  </div>
  {error&&<div role="alert" className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"><p>{error}</p><Button type="button" variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></div>}
  {notice&&<p role="status" className="text-sm text-[#0f7a3d]">{notice}</p>}
  {loading&&!sheet&&<PanelListSkeleton compacto rows={3} />}
  {sheet&&<>
   {!!sheet.open.length&&<div data-time-clock-open className="space-y-2 rounded-xl bg-[#eaf7fb] p-3 text-sm"><p className="font-semibold text-[#162543]">{t('Trabajando ahora','Working now')}</p>
    <ul className="space-y-1">{sheet.open.map(o=><li key={o.personKey+o.startedAt} className="break-words text-[#3d5068]"><span className="font-semibold text-[#162543]">{o.personName}</span> · {o.workTitle??''}{o.taskTitle?' · '+o.taskTitle:''} · {o.status==='running'?t('desde las ','since ')+time(o.startedAt):t('por revisar','to review')}{o.location?' · '+t('con ubicación','with location'):''}</li>)}</ul></div>}
   {!people.length&&!sheet.open.length&&<div data-time-clock-empty><PanelEmptyState icon={Clock} tamano="compacto" title={t('No hay horas anotadas esta semana.','No hours recorded this week.')} description={t('Abra un proyecto y use el cronómetro, o anote las horas a mano.','Open a project and use the timer, or record the hours by hand.')}/></div>}
   <div className="min-w-0 space-y-2.5">{people.map(p=>{const state=p.decision?.decision==='approved'?(p.decision.stale?'stale':'approved'):'pending';const key=JSON.stringify({p:p.personKey,w:sheet.weekStart});return <article key={p.personKey} data-timesheet-person={p.personName} data-timesheet-state={state} className="min-w-0 rounded-2xl border border-[#e5e7eb] bg-white p-4">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
     <div className="min-w-0"><h3 className="break-words font-bold text-[#162543]">{p.personName}</h3><p className="text-sm text-[#52627a]"><span data-timesheet-total>{formatMinutes(p.totalMinutes)}</span> · {t('se cobran ','charged ')}{formatMinutes(p.billableMinutes)}</p></div>
     <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${state==='approved'?'bg-[#eef8f4] text-[#18573a]':state==='stale'?'bg-[#fff4e5] text-[#8a4b00]':'bg-[#eef2f6] text-[#52627a]'}`}>{state==='approved'?t('Aprobada','Approved'):state==='stale'?t('Cambió después de aprobarse','Changed after approval'):t('Pendiente de aprobar','Pending approval')}</span>
    </div>
    <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">{days.map((d,i)=><div key={d} className="min-w-0 rounded-lg bg-[#f6f8fa] px-0.5 py-1"><p className="break-words text-[#68778d]"><span className="sm:hidden">{weekday(d,'narrow')}</span><span className="hidden sm:inline">{weekday(d,'short')}</span> {d.slice(8)}</p><p data-timesheet-day={d} className={`font-semibold tabular-nums ${p.days[i]?'text-[#162543]':'text-[#a0abba]'}`}>{hours(p.days[i])}</p></div>)}</div>
    {p.decision&&<p className="mt-2 text-xs text-[#52627a]">{p.decision.decision==='approved'?t('Aprobó ','Approved by '):t('Reabrió ','Reopened by ')}{p.decision.by} · {new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'}).format(new Date(p.decision.at))}{p.decision.note?' · '+p.decision.note:''}</p>}
    <div className="mt-2 flex flex-wrap gap-2">
     {!!p.entries.length&&<Button type="button" variant="ghost" className="min-h-11" aria-expanded={open===p.personKey} onClick={()=>setOpen(open===p.personKey?null:p.personKey)}>{open===p.personKey?t('Ocultar registros','Hide entries'):t('Ver registros','Show entries')} ({p.entries.length})</Button>}
     {sheet.canApprove&&state!=='approved'&&!!p.entries.length&&<Button type="button" data-timesheet-approve={p.personName} className="min-h-11" disabled={!!busy} onClick={()=>void post({action:'approve',personKey:p.personKey,weekStart:sheet.weekStart,digest:p.digest,note:''},t('Semana aprobada.','Week approved.'))}>{busy===JSON.stringify({action:'approve',personKey:p.personKey,weekStart:sheet.weekStart,digest:p.digest,note:''})?t('Aprobando…','Approving…'):t('Aprobar semana','Approve week')}</Button>}
     {sheet.canApprove&&p.decision?.decision==='approved'&&<Button type="button" variant="secondary" data-timesheet-reopen={p.personName} className="min-h-11" disabled={!!busy} onClick={()=>void post({action:'reopen',personKey:p.personKey,weekStart:sheet.weekStart,digest:p.digest,note:''},t('Semana reabierta.','Week reopened.'))}>{t('Reabrir','Reopen')}</Button>}
    </div>
    {open===p.personKey&&<ul data-timesheet-entries={key} className="mt-2 divide-y divide-[#eef2f6] text-sm">{p.entries.map(e=><li key={e.id} className="flex min-w-0 flex-wrap justify-between gap-x-3 py-2"><span className="min-w-0 break-words"><span className="font-semibold">{day(e.date)}</span> · {e.workTitle??''}{e.taskTitle?' · '+e.taskTitle:''}{e.activityName?' · '+e.activityName:''}{e.note?' · '+e.note:''}</span><span className="tabular-nums text-[#3d5068]">{formatMinutes(e.minutes)}{e.billable?'':' · '+t('no se cobra','not charged')}</span></li>)}</ul>}
   </article>;})}</div>
   {idle>0&&!!people.length&&<p data-time-clock-idle className="text-sm text-[#52627a]">{proCount(idle,en,['persona del equipo no anotó horas','personas del equipo no anotaron horas'],['team member recorded no hours','team members recorded no hours'])}.</p>}
   {!!people.length&&<Button type="button" variant="outline" className="w-full sm:w-auto" data-time-clock-export disabled={!sheet.people.some(p=>p.entries.length)} onClick={()=>void exportCsv()}>{t('Descargar para Excel','Download for Excel')}</Button>}
   {sheet.canConfigure&&<label className="flex min-h-11 items-start gap-2 rounded-xl border border-[#e5e7eb] p-3 text-sm"><input type="checkbox" data-time-clock-gps className="mt-0.5 h-5 w-5" checked={sheet.gpsEnabled} disabled={!!busy} onChange={e=>void post({action:'settings',gpsEnabled:e.target.checked,revision:sheet.settingsRevision},e.target.checked?t('Ubicación activada.','Location at clock-in turned on.'):t('Ubicación desactivada.','Location at clock-in turned off.'))}/><span><span className="block font-semibold">{t('Guardar la ubicación al empezar','Save the location when starting')}</span><span className="block text-[#52627a]">{t('Cada persona decide si la comparte. Solo se guarda un lugar aproximado en ese momento.','Each person decides whether to share it. Only an approximate place at that moment is stored.')}</span></span></label>}
  </>}
 </section>;
}
