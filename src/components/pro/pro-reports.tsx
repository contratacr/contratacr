'use client';

import {BarChart3} from 'lucide-react';
import {TablaDeReporte} from '@/components/ui/tabla-de-reporte';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {Button} from '@/components/ui/button';
import {proMoney} from '@/lib/pro/money';
import {proCount} from '@/lib/pro/plural';
import {proCsv,csvAmount,proReportSchema,type ProReport,type ProReportJob} from '@/lib/pro/reports';
import {useHasRoute} from './use-has-route';
import {FinanceReportTabs} from './round11-finance';
import {ExtraReportTabs} from './pro-reports-extra';
import {LedgerReportTabs} from './payables-cashflow';
import {SavedReports} from './saved-reports';
import {EsqueletoDeSeccion} from './esqueleto-de-seccion';
import {PanelEmptyState} from '@/components/ui/content-loading';
import {Desplegable} from '@/components/ui/desplegable';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import {FechaDeFiltro} from './fecha-de-filtro';
import {reportKeys,resolveReportRange,type SavedReport} from '@/lib/pro/saved-reports';
import {crTodayISO} from '@/lib/time-cr';

/** Round 7B (Houzz parity: Reports): financial and jobs reports with CSV export. Read-only. */
const stages:Record<string,{es:string;en:string}>={new:{es:'Nuevo',en:'New'},quoting:{es:'Cotizando',en:'Quoting'},scheduled:{es:'Programado',en:'Scheduled'},completed:{es:'Finalizado',en:'Completed'}};
/** The reports that have a route of their own. */
const REPORT_ROUTES:Partial<Record<SavedReport['report'],string>>={payables:'payables',cashflow:'cash-flow',income:'income-statement',selections:'selections-global'};
export function ProReports(){const {user}=useAuth();if(!user)return null;return <ReportsSession key={user.id} actor={user.id}/>;}
function ReportsSession({actor}:{actor:string}){
 const has=useHasRoute(),en=useLocale()==='en',t=(es:string,english:string)=>en?english:es,money=(cents:number|null)=>cents===null?'—':proMoney(cents/100,en);
 const [range,setRange]=useState<SavedReport['range']>('all'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[data,setData]=useState<ProReport|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[denied,setDenied]=useState(false),[tab,setTab]=useState<SavedReport['report']>('financial');
 /* Round 11: the result next to «Costs and committed» subtracts both (falls back to the cost-only result for older answers). */
 const result=(job:ProReportJob)=>job.resultWithCommittedCents!==undefined?job.resultWithCommittedCents:job.resultCents;
 const sequence=useRef(0);
 const load=useCallback(async()=>{
  const id=++sequence.current;setLoading(true);setError(false);
  try{const query=new URLSearchParams();if(from)query.set('from',from);if(to)query.set('to',to);
   const response=await fetch('/api/pro/reports'+(query.size?'?'+query:''),{cache:'no-store',headers:{'X-Pro-Expected-Actor':actor}});if(response.status===403){if(id===sequence.current)setDenied(true);return;}if(!response.ok)throw Error();
   const body=proReportSchema.parse(await response.json());if(id===sequence.current)setData(body);}
  catch{if(id===sequence.current)setError(true);}
  finally{if(id===sequence.current)setLoading(false);}
 },[actor,from,to]);
 useEffect(()=>{const counter=sequence;const timer=setTimeout(()=>void load(),0);return()=>{clearTimeout(timer);counter.current++;};},[load]);
 const day=(value:string|null)=>value?new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')):'—';
 const period=data?(data.from||data.to?`${day(data.from)} – ${day(data.to)}`:t('Todo el período','All time')):'';
 function download(name:string,rows:(string|number|null)[][]){
  const url=URL.createObjectURL(new Blob([proCsv(rows)],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function exportFinancial(){if(!data)return;download(`reporte-financiero-${data.today}.csv`,[
  [t('Concepto','Item'),t('Monto (CRC)','Amount (CRC)')],
  [t('En cobros','Invoiced'),csvAmount(data.invoicedCents)],[t('Cobrado','Collected'),csvAmount(data.collectedCents)],[t('Pendiente de cobro','Outstanding'),csvAmount(data.outstandingCents)],
  [t('Pendiente 0-30 días','Outstanding 0-30 days'),csvAmount(data.aging.d0_30)],[t('Pendiente 31-60 días','Outstanding 31-60 days'),csvAmount(data.aging.d31_60)],[t('Pendiente 61-90 días','Outstanding 61-90 days'),csvAmount(data.aging.d61_90)],[t('Pendiente más de 90 días','Outstanding over 90 days'),csvAmount(data.aging.d90_plus)],
  [],[t('Proyecto','Project'),t('Cliente','Customer'),t('Acordado sin IVA','Agreed before tax'),t('Costos','Costs'),t('Comprometido','Committed'),t('Resultado','Result')],
  ...data.jobs.map(job=>[job.service,job.client,csvAmount(job.agreedNetCents),csvAmount(job.costCents),csvAmount(job.committedCents),csvAmount(result(job))]),
 ]);}
 function exportJobs(){if(!data)return;download(`reporte-trabajos-${data.today}.csv`,[
  [t('Proyecto','Project'),t('Cliente','Customer'),t('Etapa','Stage'),t('Cancelado','Cancelled'),t('Inicio','Start'),t('Fin','End'),t('Acordado','Agreed'),t('En cobros','Invoiced'),t('Cobrado','Paid'),t('Saldo','Balance'),t('Costos','Costs'),t('Resultado','Result')],
  ...data.jobs.map(job=>[job.service,job.client,stages[job.stage]?.[en?'en':'es']??job.stage,job.cancelled?t('Sí','Yes'):t('No','No'),job.start,job.end,csvAmount(job.agreedCents),csvAmount(job.invoicedCents),csvAmount(job.paidCents),csvAmount(job.balanceCents),csvAmount(job.costCents),csvAmount(result(job))]),
 ]);}
 const tile='min-w-0 rounded-2xl border border-[#e5e7eb] bg-white p-4',etiqueta='mb-1.5 block text-sm font-medium text-[#374151]',today=crTodayISO();
 const names:Record<typeof tab,string>={financial:t('Resumen del dinero','Money summary'),customers:t('Por cliente','By customer'),payments:t('Pagos recibidos','Payments received'),vat:t('IVA','VAT'),payables:t('Cuentas por pagar','Payables'),cashflow:t('Entradas y salidas de dinero','Money in and out'),income:t('Ganancias y pérdidas','Profit and loss'),jobs:t('Proyectos','Projects'),timeMember:t('Horas por persona','Time by person'),timeProject:t('Horas por proyecto','Time by project'),selections:t('Selecciones de los clientes','Customer selections')};
 // One project per row on phones: a wide table made people scroll sideways to find the result.
 const jobRow=(job:ProReportJob,rows:[string,string][],last:[string,string,boolean])=><li key={job.workId} className="py-3"><p className="break-words text-[15px] font-extrabold text-[#162543]">{job.service||t('Proyecto','Project')}</p><p className="break-words text-[13px] text-[#52627a]">{job.client}</p><dl className="mt-1.5 space-y-1 text-sm">{rows.map(([label,value])=><div key={label} className="flex justify-between gap-3"><dt className="text-[#52627a]">{label}</dt><dd className="tabular-nums">{value}</dd></div>)}<div className="flex justify-between gap-3 font-extrabold text-[#162543]"><dt>{last[0]}</dt><dd className={'tabular-nums '+(last[2]?'text-[#8a2a1b]':'')}>{last[1]}</dd></div></dl></li>;
 return <section data-pro-reports className="min-w-0 space-y-4">
  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
   <div className="min-w-0"><span className={etiqueta}>{t('Reporte','Report')}</span><Desplegable data-pro-report-select aria-label={t('Tipo de reporte','Report type')} value={tab} onChange={event=>setTab(event.target.value as typeof tab)}>{reportKeys.filter(value=>has(REPORT_ROUTES[value]??'reports')).map(value=><option key={value} value={value}>{names[value]}</option>)}</Desplegable></div>
   <div className="min-w-0"><span className={etiqueta}>{t('Período','Period')}</span><Desplegable data-pro-report-period aria-label={t('Período del reporte','Report period')} value={range} onChange={event=>{const next=event.target.value as typeof range;setRange(next);if(next!=='fixed'){const dates=resolveReportRange(next,today,null,null);setFrom(dates.from);setTo(dates.to);}}}>{([['all',t('Todo el tiempo','All time')],['this_month',t('Este mes','This month')],['last_month',t('Mes pasado','Last month')],['last_30',t('Últimos 30 días','Last 30 days')],['last_90',t('Últimos 90 días','Last 90 days')],['this_year',t('Este año','This year')],['fixed',t('Elegir fechas','Choose dates')]] as const).map(([value,label])=><option key={value} value={value}>{label}</option>)}</Desplegable></div>
   {range==='fixed'&&<div data-pro-report-dates className="contents"><FechaDeFiltro label={t('Desde','From')} value={from} onChange={v=>{if(!v||!to||v<=to)setFrom(v);}}/><FechaDeFiltro label={t('Hasta','To')} yearsAhead={2} value={to} onChange={v=>{if(!v||!from||v>=from)setTo(v);}}/></div>}
  </div>
  {denied?<p role="status" data-pro-report-denied className="text-sm text-[#52627a]">{t('Su rol en este negocio no permite ver reportes financieros. Pídale acceso a un Administrador.','Your role in this company does not allow financial reports. Ask an Administrator for access.')}</p>
  :error?<div role="alert" className="space-y-2 text-sm"><p>{t('No se pudo cargar el reporte.','Could not load the report.')}</p><Button type="button" variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></div>
  :!data?<EsqueletoDeSeccion partes={['cifras','tarjetas']}/>
  :<>
   {tab!=='cashflow'&&tab!=='income'&&(range!=='all'||data.truncated)&&<p className="text-[13px] text-[#52627a]">{period}{data.truncated?' · '+t('Se muestran los 200 proyectos más recientes.','Showing the 200 most recent projects.'):''}</p>}
   {tab==='timeMember'||tab==='timeProject'||tab==='selections'?<ExtraReportTabs actor={actor} tab={tab} from={from} to={to} en={en}/>:tab==='payables'||tab==='cashflow'||tab==='income'?<LedgerReportTabs actor={actor} tab={tab} from={from} to={to}/>:tab==='customers'||tab==='payments'||tab==='vat'?<FinanceReportTabs actor={actor} tab={tab} from={from} to={to}/>:tab==='financial'?<div className="space-y-4">
    <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3">
     <div className={tile} data-pro-report-invoiced><p className="text-[13px] text-[#52627a]">{t('En cobros','Invoiced')}</p><p className="mt-0.5 break-words text-base font-extrabold min-[360px]:text-lg tabular-nums text-[#162543] sm:text-xl">{money(data.invoicedCents)}</p></div>
     <div className={tile} data-pro-report-collected><p className="text-[13px] text-[#52627a]">{t('Cobrado','Collected')}</p><p className="mt-0.5 break-words text-base font-extrabold min-[360px]:text-lg tabular-nums text-[#162543] sm:text-xl">{money(data.collectedCents)}</p>{range==='all'&&data.collectedCents>data.invoicedCents-data.outstandingCents&&<p className="mt-1 text-[13px] text-[#52627a]">{t('Incluye pagos que aún no están en un cobro.','Includes payments not yet on an invoice.')}</p>}</div>
     <div className={tile+' col-span-2 sm:col-span-1'} data-pro-report-outstanding><p className="text-[13px] text-[#52627a]">{t('Falta por cobrar','Left to collect')}</p><p className="mt-0.5 break-words text-2xl font-extrabold tabular-nums text-[#162543] sm:text-xl">{money(data.outstandingCents)}</p><p data-pro-report-outstanding-basis className="mt-1 text-[13px] text-[#52627a]">{data.aging.openInvoices?proCount(data.aging.openInvoices,en,['cobro con saldo','cobros con saldo'],['invoice with a balance','invoices with a balance'])+'. ':''}{t('Cuenta solo lo que ya puso en un cobro.','Counts only what you have invoiced.')}</p></div>
    </div>
    <div className={tile}><h3 className="font-semibold">{t('Desde cuándo le deben','How long it has been owed')}</h3><dl data-pro-report-aging className="mt-1 divide-y divide-[#eef2f6] text-sm">{([['0–30',data.aging.d0_30],['31–60',data.aging.d31_60],['61–90',data.aging.d61_90],[t('Más de 90','Over 90'),data.aging.d90_plus]] as const).map(([label,value])=><div key={label} className="flex justify-between gap-3 py-2"><dt className="text-[#52627a]">{label} {t('días','days')}</dt><dd className="font-semibold tabular-nums">{money(value)}</dd></div>)}</dl></div>
    <div className={tile}><h3 className="font-semibold">{t('Ganancia de cada proyecto','Profit of each project')}</h3>{data.jobs.length===0?<PanelEmptyState plano tamano="compacto" icon={BarChart3} title={t('Todavía no hay proyectos.','No projects yet.')}/>:<div data-pro-report-profitability><ul className="mt-1 divide-y divide-[#eef2f6] sm:hidden">{data.jobs.map(job=>jobRow(job,[...(job.agreedNetCents===null?[]:[[t('Acordado sin IVA','Agreed before tax'),money(job.agreedNetCents)]] as [string,string][]),[t('Costos','Costs'),money(job.costCents+job.committedCents)]],[t('Ganancia','Profit'),job.agreedNetCents===null?t('Falta el monto acordado','Agreed amount missing'):money(result(job)),(result(job)??0)<0]))}</ul><div className="hidden overflow-x-auto sm:block"><TablaDeReporte ancho="sm:min-w-[36rem]" className="mt-2"><thead><tr className="text-[#52627a]"><th className="py-2 pr-3 font-semibold">{t('Proyecto','Project')}</th><th className="py-2 pr-3 text-right font-semibold">{t('Acordado sin IVA','Agreed before tax')}</th><th className="py-2 pr-3 text-right font-semibold">{t('Costos y comprometido','Costs and committed')}</th><th className="py-2 text-right font-semibold">{t('Resultado','Result')}</th></tr></thead><tbody>{data.jobs.map(job=><tr key={job.workId} className="border-t border-[#eef2f6]"><td className="py-2 pr-3"><span className="font-semibold">{job.service||t('Proyecto','Project')}</span><span className="block text-xs text-[#52627a]">{job.client}</span></td><td className="py-2 pr-3 text-right">{money(job.agreedNetCents)}</td><td className="py-2 pr-3 text-right">{money(job.costCents+job.committedCents)}</td><td className={'py-2 text-right font-semibold '+((result(job)??0)<0?'text-[#8a2a1b]':'')}>{money(result(job))}{job.resultBasis==='as_agreed'&&result(job)!==null&&<span className="block text-xs font-normal text-[#52627a]">{t('IVA no desglosado','VAT not itemized')}</span>}</td></tr>)}</tbody></TablaDeReporte></div></div>}</div>
   </div>
   :<div className={tile}>{data.jobs.length===0?<PanelEmptyState plano tamano="compacto" icon={BarChart3} title={t('Todavía no hay proyectos.','No projects yet.')}/>:<div data-pro-report-jobs><ul className="divide-y divide-[#eef2f6] sm:hidden">{data.jobs.map(job=>jobRow(job,[[t('Etapa','Stage'),job.cancelled?t('Cancelado','Cancelled'):stages[job.stage]?.[en?'en':'es']??job.stage],[t('Acordado','Agreed'),money(job.agreedCents)],[t('En cobros','Invoiced'),money(job.invoicedCents)],[t('Cobrado','Paid'),money(job.paidCents)]],[t('Saldo','Balance'),money(job.balanceCents),false]))}</ul><div className="hidden overflow-x-auto sm:block"><TablaDeReporte ancho="sm:min-w-[44rem]"><thead><tr className="text-[#52627a]"><th className="py-2 pr-3 font-semibold">{t('Proyecto','Project')}</th><th className="py-2 pr-3 font-semibold">{t('Etapa','Stage')}</th><th className="py-2 pr-3 font-semibold">{t('Fechas','Dates')}</th><th className="py-2 pr-3 text-right font-semibold">{t('Acordado','Agreed')}</th><th className="py-2 pr-3 text-right font-semibold">{t('En cobros','Invoiced')}</th><th className="py-2 pr-3 text-right font-semibold">{t('Cobrado','Paid')}</th><th className="py-2 text-right font-semibold">{t('Saldo','Balance')}</th></tr></thead><tbody>{data.jobs.map(job=><tr key={job.workId} className="border-t border-[#eef2f6]"><td className="py-2 pr-3"><span className="font-semibold">{job.service||t('Proyecto','Project')}</span><span className="block text-xs text-[#52627a]">{job.client}</span></td><td className="py-2 pr-3">{job.cancelled?t('Cancelado','Cancelled'):stages[job.stage]?.[en?'en':'es']??job.stage}</td><td className="py-2 pr-3 text-xs">{job.start||job.end?`${day(job.start)} – ${day(job.end)}`:t('Sin fechas','No dates')}</td><td className="py-2 pr-3 text-right">{money(job.agreedCents)}</td><td className="py-2 pr-3 text-right">{money(job.invoicedCents)}</td><td className="py-2 pr-3 text-right">{money(job.paidCents)}</td><td className="py-2 text-right font-semibold">{money(job.balanceCents)}</td></tr>)}</tbody></TablaDeReporte></div></div>}</div>}
  </>}
  {!denied&&(tab==='financial'||tab==='jobs')&&<Button type="button" variant="secondary" className="w-full sm:w-auto" data-pro-report-export disabled={!data||loading} onClick={tab==='financial'?exportFinancial:exportJobs}>{t('Descargar para Excel','Download for Excel')}</Button>}
  {!denied&&has('saved-reports')&&<FilaPlegable titulo={t('Reportes guardados','Saved reports')} atributos={{'data-pro-report-saved':''}}><SavedReports actor={actor} en={en} tab={tab} from={from} to={to} today={today} labels={names} onApply={(nextTab,nextFrom,nextTo,nextRange)=>{setTab(nextTab);setRange(nextRange);setFrom(nextFrom);setTo(nextTo);}}/></FilaPlegable>}
 </section>;
}
