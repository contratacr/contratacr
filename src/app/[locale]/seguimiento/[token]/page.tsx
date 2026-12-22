import type {Metadata} from 'next';
import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {enforceRateLimitKey} from '@/lib/rate-limit';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {TRACKING_TOKEN_PATTERN,crcAmount,whatsappUrl} from '@/lib/pro/field-flow';
import './seguimiento.css';

// Seguimiento del trabajo (2026-12-16): the private public link a business shares with its client. No login, no
// index, no client JavaScript. The token (32 random bytes) is the key; the page shows only what the business allows
// and the client's first name.
export const dynamic='force-dynamic';
type Props={params:Promise<{locale:string;token:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {locale}=await params;
 const t=await getTranslations({locale,namespace:'workTracking'});
 return {title:`${t('title')} · ContrataCR`,robots:{index:false,follow:false},referrer:'no-referrer'};
}
type Tracking={business:string;logo:string|null;whatsapp:string|null;clientFirstName:string;service:string;status:string;description:string;receivedAt:string;promisedOn:string|null;balanceCents:number|null;events:{status:string;note:string;at:string}[]};

const DATE_TAG:Record<string,string>={es:'es-CR',en:'en-US'};
const dateTime=(value:string,tag:string)=>new Date(value).toLocaleString(tag,{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'});
const dateOnly=(value:string,tag:string)=>new Date(value+'T12:00:00-06:00').toLocaleDateString(tag,{dateStyle:'long',timeZone:'America/Costa_Rica'});

export default async function TrackingPage({params}:Props){
 if(!PRO_ENABLED)notFound();
 const {locale,token}=await params,tag=DATE_TAG[locale]??'es-CR',t=await getTranslations({locale,namespace:'workTracking'});
 if(!TRACKING_TOKEN_PATTERN.test(token))notFound();
 const h=await headers(),ip=h.get('cf-connecting-ip')||h.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown';
 if(await enforceRateLimitKey('tracking-page:'+ip,60,60000))return <main className="mx-auto max-w-xl px-4 py-10 text-[#162543]"><p role="alert">{t('busy')}</p></main>;
 const result=await createAdminClient().rpc('pro_work_tracking_public',{p_token:token});
 const data=result.data as Tracking|null;
 if(result.error||!data)notFound();
 // B6: el avance más reciente es el paso actual (la función los entrega del más nuevo al más viejo; se calcula igual).
 const actual=data.events.reduce((mejor,event,index)=>event.at>(data.events[mejor]?.at??'')?index:mejor,0);
 const wa=whatsappUrl(data.whatsapp,t('message',{name:data.clientFirstName||t('client'),service:data.service}));
 return <main data-tracking-page className="mx-auto max-w-xl space-y-5 px-4 py-8 text-[#162543]">
  <header className="flex items-center gap-3">
   {data.logo&&<img src={data.logo} alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-full object-cover"/>}
   <div className="min-w-0"><p className="break-words text-lg font-bold">{data.business}</p><p className="text-sm text-[#52627a]">{t('title')}</p></div>
  </header>
  <section className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
   {data.clientFirstName&&<p>{t('hello',{name:data.clientFirstName})}</p>}
   <h1 className="break-words text-xl font-bold">{data.service}</h1>
   <p data-tracking-status className="ccr-seg-pop inline-block rounded-full bg-[#e6f6fb] px-3 py-1 text-sm font-bold text-[#007aa0]">{data.status}</p>
   <dl className="grid gap-2 text-sm">
    <div><dt className="text-xs font-semibold text-[#68778d]">{t('received')}</dt><dd>{dateTime(data.receivedAt,tag)}</dd></div>
    {data.promisedOn&&<div><dt className="text-xs font-semibold text-[#68778d]">{t('promised')}</dt><dd>{dateOnly(data.promisedOn,tag)}</dd></div>}
    {data.balanceCents!==null&&data.balanceCents!==undefined&&<div><dt className="text-xs font-semibold text-[#68778d]">{t('balance')}</dt><dd className="font-bold">{crcAmount(data.balanceCents)}</dd></div>}
   </dl>
   {data.description&&<div><p className="text-xs font-semibold text-[#68778d]">{t('details')}</p><p className="whitespace-pre-wrap break-words">{data.description}</p></div>}
  </section>
  <section aria-labelledby="avances" className="space-y-3">
   <h2 id="avances" className="font-bold">{t('updates')}</h2>
   <ol className="space-y-2">{data.events.map((event,index)=>{const esActual=index===actual;return <li key={index} data-tracking-step={esActual?'actual':'anterior'} aria-current={esActual?'step':undefined} className={'flex gap-3 rounded-2xl border p-3 '+(esActual?'border-[#9fd3ea] bg-white':'border-[#e5e7eb] bg-white')}>
    <span aria-hidden className={'mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 '+(esActual?'border-[#007aa0]':'border-[#8494a8]')}>{esActual&&<span className="ccr-seg-punto-lleno h-2 w-2 rounded-full bg-[#007aa0]"/>}</span>
    <div className="min-w-0 flex-1"><p className={'break-words font-semibold '+(esActual?'text-[#162543]':'text-[#52627a]')}>{event.status}</p><p className="text-xs text-[#68778d]">{dateTime(event.at,tag)}</p>{event.note&&<p className={'mt-1 whitespace-pre-wrap break-words text-sm '+(esActual?'':'text-[#52627a]')}>{event.note}</p>}</div>
   </li>;})}</ol>
  </section>
  {wa&&<a href={wa} target="_blank" rel="noopener noreferrer" data-tracking-whatsapp className="flex min-h-12 items-center justify-center rounded-full bg-[#1f8f4e] px-4 text-center font-bold text-white">{t('write')}</a>}
 </main>;
}
