'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {proMoney} from '@/lib/pro/money';
import {proCount} from '@/lib/pro/plural';
import {formatMinutes} from '@/lib/pro/time-tracking';
import {paymentToday} from '@/lib/pro/invoice-payments';
import {openProSection} from '@/lib/pro/navigation';
import {timeReportSchema,type TimeReport} from '@/lib/pro/round9';
import {WeeklyTimesheets} from './time-clock';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';
import {Clock} from 'lucide-react';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {Desplegable} from '@/components/ui/desplegable';
import {FechaDeFiltro} from './fecha-de-filtro';
import {ProRecordCard} from './record-card';
import {resolveReportRange,type SavedReport} from '@/lib/pro/saved-reports';

/**
 * Round 9: hours of every job in one place (Horas). Filters by period, job, person and billable;
 * totals, by person, by job and the rows; CSV export of exactly the filtered rows. Read only: the
 * hours are recorded in each job (Horas / cronómetro) or in Costos y pagos.
 */
type Filters={from:string;to:string;workId:string;person:string;billable:'all'|'billable'|'nonbillable'};
const monthStart=(today:string)=>today.slice(0,8)+'01';
export function TimeReportView(){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es,today=paymentToday();
 const [filters,setFilters]=useState<Filters>({from:monthStart(today),to:today,workId:'',person:'',billable:'all'});
 const [view,setView]=useState<'week'|'report'>('week'),[range,setRange]=useState<SavedReport['range']>('this_month');
 const [report,setReport]=useState<TimeReport|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),sequence=useRef(0);
 const query=useCallback((extra:Record<string,string>={})=>new URLSearchParams({from:filters.from,to:filters.to,...(filters.workId?{workId:filters.workId}:{}),...(filters.person?{person:filters.person}:{}),...(filters.billable!=='all'?{billable:filters.billable}:{}),...extra}),[filters]);
 const load=useCallback(async()=>{
  const request=++sequence.current;setLoading(true);setError('');
  try{const r=await fetch('/api/pro/time-report?'+query(),{cache:'no-store'});const body=await r.json();if(!r.ok)throw Error(body.error);if(request===sequence.current)setReport(timeReportSchema.parse(body));}
  catch{if(request===sequence.current)setError(t('No se pudieron cargar las horas.','Hours could not be loaded.'));}
  finally{if(request===sequence.current)setLoading(false);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[query]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 const valid=/^\d{4}-\d{2}-\d{2}$/.test(filters.from)&&/^\d{4}-\d{2}-\d{2}$/.test(filters.to)&&filters.from<=filters.to;
 const set=(change:Partial<Filters>)=>setFilters(old=>({...old,...change}));
 const date=(value:string)=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
 const money=(cents:number|null)=>cents===null?'—':proMoney(cents/100,en);
 const etiqueta='mb-1.5 block text-sm font-medium text-[#374151]';
 const totals=report?.totals;
 return <section data-time-report className="min-w-0 space-y-5">
  <div data-pro-hours-views className="space-y-4"><StatusFilterTabs tabs={[{id:'week'},{id:'report'}]} value={view} onChange={value=>setView(value as typeof view)} labelFor={id=>id==='week'?t('Por semana','By week'):t('Todas las horas','All hours')} limpiable={false}/></div>
  {view==='week'?<WeeklyTimesheets/>:<>
  <form data-time-report-filters className="grid min-w-0 gap-3 sm:grid-cols-2" onSubmit={event=>event.preventDefault()}>
   <div className="min-w-0"><span className={etiqueta}>{t('Período','Period')}</span><Desplegable data-time-report-period aria-label={t('Período','Period')} value={range} onChange={event=>{const next=event.target.value as typeof range;setRange(next);if(next!=='fixed')set(resolveReportRange(next,today,null,null));}}>{([['this_month',t('Este mes','This month')],['last_month',t('Mes pasado','Last month')],['last_30',t('Últimos 30 días','Last 30 days')],['last_90',t('Últimos 90 días','Last 90 days')],['fixed',t('Elegir fechas','Choose dates')]] as const).map(([value,label])=><option key={value} value={value}>{label}</option>)}</Desplegable></div>
   <div className="min-w-0"><span className={etiqueta}>{t('Proyecto','Project')}</span><Desplegable aria-label={t('Proyecto','Project')} value={filters.workId} onChange={e=>set({workId:e.target.value})}><option value="">{t('Todos los proyectos','All projects')}</option>{report?.jobs.map(job=><option key={job.workId} value={job.workId}>{job.title}</option>)}</Desplegable></div>
   {range==='fixed'&&<><FechaDeFiltro label={t('Desde','From')} value={filters.from} onChange={value=>{if(value)set({from:value});}}/><FechaDeFiltro label={t('Hasta','To')} value={filters.to} onChange={value=>{if(value)set({to:value});}}/></>}
   {(report?.people.length??0)>1&&<div className="min-w-0"><span className={etiqueta}>{t('Persona','Person')}</span><Desplegable aria-label={t('Persona','Person')} value={filters.person} onChange={e=>set({person:e.target.value})}><option value="">{t('Todas las personas','Everyone')}</option>{report?.people.map(person=><option key={person.key} value={person.key}>{person.key==='owner'?t('Propietario','Owner'):person.name}</option>)}</Desplegable></div>}
   <div className="min-w-0"><span className={etiqueta}>{t('Se cobran','Charged')}</span><Desplegable aria-label={t('Se cobra al cliente','Billable')} value={filters.billable} onChange={e=>set({billable:e.target.value as Filters['billable']})}><option value="all">{t('Todas las horas','All hours')}</option><option value="billable">{t('Solo las que se cobran','Only charged hours')}</option><option value="nonbillable">{t('Solo las que no se cobran','Only hours not charged')}</option></Desplegable></div>
  </form>
  {!valid&&<p role="alert" className="text-sm text-red-700">{t('Revise el período: la fecha inicial debe ser anterior a la final (hasta 366 días).','Check the period: the start must be before the end (up to 366 days).')}</p>}
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error} <Button type="button" variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></p>}
  {loading&&!report&&<PanelListSkeleton compacto rows={3} />}
  {report&&totals&&<>
   <dl data-time-report-totals aria-busy={loading} className="grid min-w-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
    {([[t('Horas trabajadas','Hours worked'),formatMinutes(totals.minutes),'minutes'],[t('Horas que se cobran','Charged hours'),formatMinutes(totals.billableMinutes),'billable'],[t('Monto por cobrar','Amount to charge'),money(totals.billableCents),'amount'],[t('Costo','Cost'),money(totals.costCents??0),'cost']] as const).filter(([,,key])=>key!=='cost'||totals.costCents!==null).map(([name,value,key])=><div key={key} data-time-report-total={key} className="min-w-0 rounded-2xl border border-[#e5e7eb] bg-white p-4"><dt className="text-[13px] text-[#52627a]">{name}</dt><dd className="mt-0.5 break-words text-lg font-extrabold tabular-nums text-[#162543]">{value}</dd></div>)}
   </dl>
   <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="text-sm text-[#52627a]">{proCount(totals.entries,en,['registro','registros'],['entry','entries'])} · {date(report.period.from)} – {date(report.period.to)}{totals.uncostedMinutes>0?` · ${t('Horas sin costo asignado','Hours without a cost')}: ${formatMinutes(totals.uncostedMinutes)}`:''}</p>
    <a data-time-report-csv href={'/api/pro/time-report?'+query({format:'csv',lang:en?'en':'es'})} download className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-5 text-sm font-semibold text-[#162543] hover:bg-[#f3f8fb] sm:w-auto" aria-disabled={!valid||!totals.entries} onClick={event=>{if(!valid||!totals.entries)event.preventDefault();}}>{t('Descargar para Excel','Download for Excel')}</a>
   </div>
   {report.truncated&&<p role="status" className="text-sm text-[#52627a]">{t('Se muestran los 1000 registros más recientes; los totales incluyen todos. Acorte el período para verlos todos.','Showing the latest 1000 entries; totals include all of them. Shorten the period to see every entry.')}</p>}
   {totals.entries===0?<div data-time-report-empty><PanelEmptyState icon={Clock} tamano="compacto" title={t('No hay horas en este período.','No hours in this period.')} description={t('Las horas se anotan dentro de cada proyecto, con el cronómetro o a mano.','Hours are recorded inside each project, with the timer or by hand.')}/></div>:<>
   <div className="grid min-w-0 gap-4 lg:grid-cols-2">
    {([['person',t('Por persona','By person'),report.byPerson.map(row=>({key:row.key,name:row.key==='owner'?t('Propietario','Owner'):row.name,minutes:row.minutes,cents:row.billableCents}))],['work',t('Por proyecto','By project'),report.byWork.map(row=>({key:row.workId,name:row.title,minutes:row.minutes,cents:row.billableCents}))]] as const).map(([kind,title,rows])=><section key={kind} data-time-report-group={kind} className="min-w-0 rounded-2xl border border-[#e5e7eb] bg-white p-4"><h3 className="font-bold">{title}</h3><ul className="mt-2 divide-y divide-[#eef2f6]">{rows.map(row=><li key={row.key} className="flex min-w-0 items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words">{row.name}</span><span className="shrink-0 text-right font-semibold">{formatMinutes(row.minutes)}<span className="block text-xs font-normal text-[#68778d]">{money(row.cents)}</span></span></li>)}</ul></section>)}
   </div>
   <ul data-time-report-rows className="min-w-0 space-y-2">
    {report.rows.map(row=><li key={row.source+row.id} data-time-report-row><ProRecordCard icon={Clock} title={row.workTitle} subtitle={[row.personKey==='owner'?t('Propietario','Owner'):row.personName,row.activity,row.source==='ledger'?t('Anotado en Costos','Recorded in Costs'):null,row.note||null].filter(Boolean).join(' · ')} meta={`${date(row.date)} · ${row.billable?t('Se cobra','Charged')+(row.billableCents?' '+money(row.billableCents):''):t('No se cobra','Not charged')}`} amount={formatMinutes(row.minutes)} onOpen={()=>openProSection('pro_agenda',{cita:row.workId,vistaTrabajo:'time'},en)} openLabel={t('Ver horas del proyecto','View project hours')}/></li>)}
   </ul></>}
  </>}
  </>}
 </section>;
}
