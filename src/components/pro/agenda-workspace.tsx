'use client';
import {AppointmentReminderPreference} from './appointment-reminder-preference';
import { useCallback,useContext,useEffect,useRef,useState } from 'react';
import {PRO_JOB_SECTION,ProSectionTabContext,useProSearchParams} from './use-pro-search-params';
import {jobSeed,rememberJobs} from '@/lib/pro/job-open';
import {replaceProParams} from '@/lib/pro/navigation';
import {useTranslations} from 'next-intl';
import { BusinessPanel } from './business-panel';
import {Button} from '@/components/ui/button';
import {AppointmentInbox} from './appointment-inbox';
import {AgendaCalendar} from './agenda-calendar';
import {AppointmentPreferences} from './appointment-preferences';
import {useLocale} from 'next-intl';
import { businessSchema,emptyBusiness,type Business,type Client } from '@/lib/pro/business';
import {agendaDay} from '@/lib/pro/agenda-time';
import { crTodayISO } from '@/lib/time-cr';
import type { ProQuoteRow } from '@/lib/pro/panel-queries';
import {CalendarClock} from 'lucide-react';
import {ExpandToggle} from '@/components/dashboard/expand-toggle';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {rowIconTono} from '@/lib/visuals/row-icon';
export type AgendaControls={mode:'day'|'upcoming';search:string;setMode:(mode:'day'|'upcoming')=>void;setSearch:(value:string)=>void;day:string;month:string;marks:string[];ids:string[];detail:(id:string)=>Promise<Business['work'][number]|false>;loading:boolean;hasMore:boolean;setDay:(day:string)=>void;setMonth:(month:string)=>void;more:()=>void;clients:(rows:Client[])=>void;quote:(row:ProQuoteRow|undefined)=>void;exportRows:()=>Promise<Business>};
const validDay=(value:string|null)=>value&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:crTodayISO();
export function AgendaWorkspace(){
 const en=useLocale()==='en';
 const copy=useTranslations("ProControlsUX"),params=useProSearchParams();
 // A project open on its own needs its record only, once: neither the appointments of a day nor their list.
 const job=useContext(ProSectionTabContext)===PRO_JOB_SECTION?params.get('cita'):null;
 const [data,setData]=useState<Business>(emptyBusiness),[marks,setMarks]=useState<string[]>([]);
 const day=validDay(params.get('dia')),month=/^\d{4}-\d{2}$/.test(params.get('mes')||'')?params.get('mes')!:day.slice(0,7);
 const mode=params.get('vista')==='upcoming'?'upcoming':'day',search=params.get('q')||'';
 const [accountId,setAccountId]=useState(''),[ready,setReady]=useState(false),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[cursor,setCursor]=useState<string|null>(null);
 const [ids,setIds]=useState<string[]>([]);const contextWork=useRef<Business['work']>([]);
 const [availabilityOpen,setAvailabilityOpen]=useState(false);
 const contextVersion=useRef<{id:string;revision:number}|null>(null),detailSequence=useRef(0);
 // A late answer of Citas would move the address to its day; the one of an open project moves nothing.
 useEffect(()=>()=>{if(!job)detailSequence.current++;},[job]);
 const revision=useRef(0),sequence=useRef(0),busy=useRef(false),lock=useRef(false);
 const invalidate=useCallback(()=>{sequence.current++;busy.current=false;},[]);
 const query=useCallback((after='')=>'/api/pro/agenda?'+new URLSearchParams({day,month,after,mode,q:mode==='upcoming'?search:''}),[day,month,mode,search]);
 const load=useCallback(async(after='')=>{
 if(after&&busy.current)return;const request=++sequence.current;busy.current=true;setLoading(true);setError('');
 try{
 const r=await fetch(query(after),{cache:'no-store'}),b=await r.json();if(!r.ok)throw Error(b.error);if(request!==sequence.current)return;
 if(after&&revision.current!==b.revision)throw Error(copy('changed'));
 const work=businessSchema.shape.work.parse(b.work),availability=businessSchema.shape.availability.parse(b.availability);
 if(!after)revision.current=b.revision;
 if(contextVersion.current){const fresh=work.find(row=>row.id===contextVersion.current!.id);if(fresh){contextWork.current=[fresh];contextVersion.current={id:fresh.id,revision:b.revision};}else if(contextVersion.current.revision!==b.revision)contextWork.current=[];}
 setIds(old=>after?[...new Set([...old,...work.map(w=>w.id)])]:work.map(w=>w.id));
      setData(old=>({...old,work:after?[...old.work.filter(w=>!work.some(n=>n.id===w.id)),...work]:[...work,...contextWork.current.filter(w=>!work.some(n=>n.id===w.id))],availability}));setMarks(b.marks);setCursor(b.nextCursor);setAccountId(b.userId);setReady(true);
 }catch(e){if(request===sequence.current)setError((e as Error).message);}finally{if(request===sequence.current){busy.current=false;setLoading(false);}}
 },[query,copy]);
 useEffect(()=>{if(job)return;invalidate();const timer=setTimeout(()=>void load(),mode==='upcoming'?250:0);return()=>{clearTimeout(timer);invalidate();};},[load,invalidate,mode,job]);
 const again=useRef(()=>{});
 useEffect(()=>{const refresh=()=>{if(!lock.current)again.current();};window.addEventListener('contratacr:appointments-changed',refresh);return()=>window.removeEventListener('contratacr:appointments-changed',refresh);},[]);
 // The first load of an open project is asked once, however many times its address is read meanwhile.
 const opening=useRef<{id:string;answer:Promise<Business['work'][number]|false>}|null>(null);
 function detail(id:string):Promise<Business['work'][number]|false>{
  if(!job||ready)return readDetail(id);
  if(opening.current?.id===id)return opening.current.answer;
  const answer=readDetail(id).finally(()=>{if(opening.current?.answer===answer)opening.current=null;});opening.current={id,answer};return answer;
 }
 async function readDetail(id:string,retried=false):Promise<Business['work'][number]|false>{const request=++detailSequence.current;try{const r=await fetch('/api/pro/agenda?'+new URLSearchParams({id}),{cache:'no-store'}),b=await r.json();if(!r.ok)throw Error(b.error);if(request!==detailSequence.current)return false;if(b.revision<revision.current){if(!retried)return readDetail(id,true);throw Error(copy('changed'));}const work=businessSchema.shape.work.element.parse(b.work);rememberJobs([{id:work.id,name:work.service,client:work.client,start:work.start,end:work.end}]);if(job){revision.current=b.revision;setAccountId(b.userId);setReady(true);setError('');}contextWork.current=[work];contextVersion.current={id,revision:b.revision};setData(old=>({...old,work:[...old.work.filter(w=>w.id!==id),work]}));const date=agendaDay(work.start);if(!job&&date&&date!==day&&mode==='day'){invalidate();replaceProParams({dia:date,mes:date.slice(0,7)});}return work;}catch(e){if(request===detailSequence.current)setError((e as Error).message);if(job&&!jobSeed(job))rememberJobs([{id:job,name:en?'Project':'Proyecto',client:''}]);return false;}}
 async function commit(next:Business){
 if(lock.current||loading||!ready)return false;lock.current=true;setSaving(true);setError('');
 try{
 const work=next.work.filter(w=>JSON.stringify(w)!==JSON.stringify(data.work.find(p=>p.id===w.id)));
 const add=next.availability.filter(s=>!data.availability.some(p=>p.start===s.start));const remove=data.availability.filter(s=>!next.availability.some(n=>n.start===s.start));
 if(!work.length&&!add.length&&!remove.length)return true;
 if(contextVersion.current&&work.some(row=>row.id===contextVersion.current!.id)&&contextVersion.current.revision!==revision.current)throw Error(copy('changed'));
 if(work.length+add.length+remove.length!==1)throw Error('Guarde un cambio a la vez.');
 const r=await fetch('/api/pro/agenda',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:revision.current,work:work[0],add:add[0],remove:remove[0]?.start})}),b=await r.json();if(!r.ok)throw Error(b.code==='converted_work_identity'?(en?'This project stays linked to its original customer.':'Este proyecto conserva su cliente original.'):b.error);
 revision.current=b.revision;
 if(contextVersion.current&&work[0]?.id===contextVersion.current.id){contextWork.current=[work[0]];contextVersion.current={id:work[0].id,revision:b.revision};}
 if(job){await detail(job);window.dispatchEvent(new Event('contratacr:appointments-changed'));return true;}
 window.dispatchEvent(new Event('contratacr:appointments-changed'));
 const target=(work[0]?agendaDay(work[0].start)||day:day);
 if(target!==day){invalidate();replaceProParams({dia:target,mes:target.slice(0,7)});}else await load();
 return true;
 }catch(e){setError((e as Error).message);return false;}finally{lock.current=false;setSaving(false);}
 }
 useEffect(()=>{again.current=()=>{if(job){if(ready)void detail(job);return;}invalidate();void load();};});
 async function exportRows(){const result=emptyBusiness();let after='',expected:number|undefined;do{const r=await fetch(query(after),{cache:'no-store'}),b=await r.json();if(!r.ok)throw Error(b.error);if(expected!==undefined&&expected!==b.revision)throw Error('Los datos cambiaron.');expected=b.revision;result.work.push(...businessSchema.shape.work.parse(b.work));after=b.nextCursor||'';}while(after);return result;}
 return <div data-pro-workspace="" className="space-y-6">{!job&&<div hidden={!!params.get("cita")||!!params.get("nueva")||!!params.get("editar")} inert={!!params.get("cita")||!!params.get("nueva")||!!params.get("editar")}>{/* A failed first load says so and offers the retry; the list would otherwise wait on its skeleton for good. */}{error&&!ready?<div role="alert" data-agenda-load-error className="space-y-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"><p className="break-words">{error}</p><Button variant="secondary" disabled={loading} onClick={()=>void load()}>{en?'Retry':'Reintentar'}</Button></div>:<AppointmentInbox ready={ready}/>}
  {/* The list comes first (contrato visual, section 3). What is set once lives below it, under its own title: receiving
      requests, the public availability (a row that unfolds, not a native fold) and the reminders. */}
  <section data-appointment-settings aria-label={en?"Appointment settings":"Configuración de citas"} className="mt-8 space-y-2">
   <h3 className="text-[17px] font-extrabold text-[#162543]">{en?"Appointment settings":"Configuración de citas"}</h3>
   <AppointmentPreferences prominent/>
   <div data-availability-secondary data-open={availabilityOpen?"":undefined} className="space-y-3">
    <button type="button" data-availability-toggle aria-expanded={availabilityOpen} onClick={()=>setAvailabilityOpen(open=>!open)} className={TOOLS_ROW+" group"}><span aria-hidden className={rowIconTono("hielo")}><CalendarClock/></span><span className="min-w-0 flex-1 break-words">{en?"Public availability":"Disponibilidad pública"}</span><ExpandToggle open={availabilityOpen} className="mt-0"/></button>
    {availabilityOpen&&<div className="rounded-2xl border border-[#e5e7eb] bg-white p-4"><AgendaCalendar preferences={false} data={data} commit={commit} saving={saving} loading={loading} day={day} onDay={value=>replaceProParams({dia:value,mes:value.slice(0,7)})}/></div>}
   </div>
   <AppointmentReminderPreference/>
  </section></div>}<BusinessPanel dialogsOnly section="Agenda" accountId={accountId} data={data} ready={ready} error={error} saving={saving||loading} commit={commit} reload={()=>{if(!lock.current)again.current();}} agenda={{mode,search,setMode:value=>{if(value===mode)return;invalidate();replaceProParams({vista:value==='day'?null:value});setIds([]);setCursor(null);setLoading(true);},setSearch:value=>{if(value===search)return;invalidate();replaceProParams({q:value});setIds([]);setCursor(null);setLoading(true);},day,month,marks,ids,detail,loading,hasMore:!!cursor,setDay:value=>{if(!value||value===day)return;invalidate();replaceProParams({dia:value,mes:value.slice(0,7)});setCursor(null);setLoading(true);},setMonth:value=>{if(value===month)return;invalidate();replaceProParams({mes:value});},more:()=>{if(cursor)void load(cursor);},clients:rows=>setData(old=>({...old,clients:[...old.clients.filter(c=>!rows.some(r=>r.id===c.id)),...rows]})),quote:row=>{if(row)setData(old=>({...old,quoteLinks:row.legacy?old.quoteLinks:[...old.quoteLinks.filter(l=>l.quoteId!==row.id),{quoteId:row.id,clientId:row.clientId!}]}));},exportRows}}/></div>;
}
