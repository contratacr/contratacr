import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {BusinessNav} from '@/components/directory/business-nav';
import {BusinessPlaceSwitch} from '@/components/directory/business-place-switch';
import {ClaimPlaceNextStep} from '@/components/pro/place-next-step';
import {PLACE_ACTIVITY_LABELS,PLACE_ACTIVITY_METRICS,type PlaceActivityMetric} from '@/lib/directory/place-activity';
import {placeStatsFrom} from '@/lib/counters/server';
import {areaWasFirst} from '@/lib/data-d1';

// Yelp parity Y30 (migration 580): «Mi negocio › Estadísticas». Visits to the public page and the contact actions used on
// it (calls, WhatsApp, website, directions, menu, «Pedir», «Reservar»), plus new messages and quote requests, for the
// last 7, 30 or 90 days against the previous period of the same length, the daily rows and the reviews. One count per
// device, place, action and day; the business's own visits are not counted. Server-rendered (dir_owner_place_stats).
// These numbers are private to the business and never change the order of any list.
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
type Stats={placeId:string;slug:string;name:string;days:number;from:string;to:string;totals:Record<PlaceActivityMetric,number>;previous:Record<PlaceActivityMetric,number>;
 daily:{day:string;metrics:Partial<Record<PlaceActivityMetric,number>>}[];reviews:{inPeriod:number;total:number;average:number|null;unanswered:number}};
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export default async function BusinessStatsRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{lugar?:string;dias?:string}>}){
 const {locale}=await params,{lugar,dias}=await searchParams;
 const {user,db,places,sections,prefix,en}=await businessPage(locale,'/estadisticas');
 const t=(es:string,english:string)=>en?english:es,base=prefix+'/dashboard/negocio/estadisticas';
 const place=places.find(p=>p.slug===lugar)??places[0];
 const days=dias==='7'?7:dias==='90'?90:30;
 const r=place?await db.rpc('dir_owner_place_stats',{p_actor:user.id,p_member:null,p_place:place.id,p_days:days}):null;
 // The database authorised the person above; with the counters in Durable Objects, the counts come from there.
 const s=r&&!r.error?await placeStatsFrom(r.data as Stats,place!.id):null;
 // Without those just answered in D1 (docs/infra/lo-del-dueno-primero-d1.md, section 7).
 if(s&&areaWasFirst('respuestas'))s.reviews={...s.reviews,unanswered:await (await import('@/lib/directory/reply-write')).unansweredNow(db,place!.id,s.reviews.unanswered)};
 const fmtDay=(d:string)=>new Date(d+'T12:00:00Z').toLocaleDateString(en?'en-US':'es-CR',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
 const change=(m:PlaceActivityMetric)=>{if(!s)return null;const a=s.totals[m],b=s.previous[m];if(!b)return a?t('nuevo en este período','new in this period'):null;
  const pct=Math.round((a-b)/b*100);return pct===0?t('igual que el período anterior','same as the previous period'):pct>0?t(`${pct} % más que el período anterior`,`${pct}% more than the previous period`):t(`${-pct} % menos que el período anterior`,`${-pct}% less than the previous period`);};
 const shown=PLACE_ACTIVITY_METRICS.filter(m=>m==='view'||(s&&(s.totals[m]>0||s.previous[m]>0)));
 return <main id="contenido" data-business-stats-page={place?.slug} className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="stats" sections={sections}/>
  <div className="space-y-2">
   <h1 className="text-2xl font-bold">{t('Estadísticas','Statistics')}</h1>
   <p className="text-slate-700">{t('Cuántas personas vieron su ficha y cuántas lo contactaron desde ContrataCR. Se cuenta una vez por dispositivo y día; sus propias visitas no cuentan. Estos números son solo para usted y no cambian el orden de los resultados.','How many people saw your page and how many contacted you from ContrataCR. Each device counts once a day; your own visits do not count. These numbers are only for you and do not change the order of results.')}</p>
  </div>
  {!place?<div data-business-no-place><ClaimPlaceNextStep locale={locale} intro={{es:'Primero reclame su negocio. Luego verá aquí sus estadísticas.',en:'First claim your business. Then you will see its statistics here.'}}/></div>:<>
   <BusinessPlaceSwitch locale={locale} places={places} current={place.slug} base={base} extra={`&dias=${days}`}/>
   <nav aria-label={t('Período','Period')}><ul className="flex flex-wrap gap-2">{[7,30,90].map(d=><li key={d}><a href={`${base}?lugar=${encodeURIComponent(place.slug)}&dias=${d}`} data-business-stats-days={d} aria-current={d===days?'page':undefined}
    className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${ring} ${d===days?'bg-[#162543] text-white':'border border-slate-300 bg-white text-[#162543] hover:border-[#009FD9]'}`}>{t(`Últimos ${d} días`,`Last ${d} days`)}</a></li>)}</ul></nav>
   {!s?<p role="alert" className="text-sm font-semibold text-red-700">{t('No se pudieron cargar las estadísticas. Recargue la página.','Could not load the statistics. Please reload.')}</p>:<>
    <h2 className="text-lg font-bold">{s.name}</h2>
    <ul className="grid gap-3 sm:grid-cols-2" data-business-stats-totals>
     {shown.map(m=><li key={m} data-business-stat={m} data-value={s.totals[m]} className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-[#52627a]">{en?PLACE_ACTIVITY_LABELS[m].en:PLACE_ACTIVITY_LABELS[m].es}</p>
      <p className="text-3xl font-extrabold tabular-nums">{s.totals[m].toLocaleString(en?'en-US':'es-CR')}</p>
      {change(m)&&<p className="text-xs text-[#68778d]">{change(m)}</p>}</li>)}
     <li data-business-stat="reviews" data-value={s.reviews.inPeriod} className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-[#52627a]">{t('Reseñas nuevas','New reviews')}</p>
      <p className="text-3xl font-extrabold tabular-nums">{s.reviews.inPeriod}</p>
      <p className="text-xs text-[#68778d]">{s.reviews.total?t(`${s.reviews.total} en total, promedio ${s.reviews.average} de 5`,`${s.reviews.total} in total, average ${s.reviews.average} out of 5`):t('Todavía no tiene reseñas.','No reviews yet.')}
       {s.reviews.unanswered>0&&<>{' · '}<a className={`font-semibold text-[#0083b0] underline ${ring}`} href={`${prefix}/dashboard/negocio/resenas?lugar=${encodeURIComponent(place.slug)}&filtro=sin-responder`}>{t(`${s.reviews.unanswered} sin responder`,`${s.reviews.unanswered} unanswered`)}</a></>}</p></li>
    </ul>
    <section aria-labelledby="business-stats-daily" className="space-y-2">
     <h2 id="business-stats-daily" className="text-lg font-bold">{t('Día por día','Day by day')}</h2>
     {s.daily.length===0?<p data-business-stats-empty className="text-sm text-[#52627a]">{t('Todavía no hay actividad en este período. Comparta el enlace de su ficha para que más personas la vean.','No activity in this period yet. Share the link to your page so more people see it.')}</p>
     :<ul className="space-y-2" data-business-stats-daily={s.daily.length}>{s.daily.map(d=><li key={d.day} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <p className="font-semibold">{fmtDay(d.day)}</p>
      <p className="text-sm text-[#334155]">{PLACE_ACTIVITY_METRICS.filter(m=>d.metrics[m]).map(m=>`${en?PLACE_ACTIVITY_LABELS[m].en:PLACE_ACTIVITY_LABELS[m].es}: ${d.metrics[m]}`).join(' · ')}</p></li>)}</ul>}
    </section>
   </>}
  </>}
 </main>;
}
