'use client';
import {OpenOrdersCard} from './field-flow';
import {HoyEnMiNegocio,type AvisaEstado} from './home-today';
import {FilaVerTodas} from './fila-ver-todas';
import {useProPlaceHub} from '@/lib/pro/place-hub-client';
import {ProHubNav} from './management-shell';
import {ProGroupSections} from './pro-panel-nav';
import {proMenuGroupScreen} from '@/lib/pro/pro-menu';
import {useProSimpleModeState} from '@/lib/pro/simple-mode-client';
import {SimpleModeSwitch} from './simple-mode-switch';
import {LeadFollowupSummary} from './lead-followup-summary';
import {Modal} from '@/components/ui/modal';
import {useProSearchParams} from './use-pro-search-params';
import {useCallback,useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {Button} from '@/components/ui/button';
import {VisitPreparationSettings} from './visit-preparation';
import {HomeStepsBar,HomeStepsList,HomeSuggestions} from './home-guide';
import {ProWelcome} from './pro-welcome';
import {navigatePro,currentProPath,closeProStep,PRO_BEFORE_PATH_CHANGE} from '@/lib/pro/navigation';
import {crTodayISO} from '@/lib/time-cr';
import type {AppointmentRequest} from '@/lib/pro/appointment-requests';
import {businessSchema,type Business} from '@/lib/pro/business';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {FilaDeRegistro} from '@/components/ui/fila-de-registro';
import {CalendarDays} from 'lucide-react';

export function ProTools({taskCenter=false}:{taskCenter?:boolean}={}){
 const en=useLocale()==='en',params=useProSearchParams();
 const preparation=en?'Visit preparation':'Preparar visitas';
 // Pending fixes round: «Mi negocio en el directorio» (menu, table reservations, place tools) when the workspace has them.
 const placeHub=useProPlaceHub(taskCenter);
 // Ask the embedded editor's navigation guard before leaving the step. In the independent
 // /dashboard/pro route the history traversal used by closeProStep can commit before the
 // popstate guard restores the entry, which discarded unsaved visit settings.
 const closePreparation=()=>{const params=new URLSearchParams(window.location.search);params.delete('prepararVisita');if(!window.dispatchEvent(new CustomEvent(PRO_BEFORE_PATH_CHANGE,{cancelable:true,detail:{path:window.location.pathname+'?'+params}})))return;closeProStep('prepararVisita');};
 // «Modo sencillo» (audit 2026-12-25): the menu of the mode. Not known yet (first visit of this browser): the shape of the
 // list waits once, so a new business never sees the whole menu shrink.
 const simple=useProSimpleModeState();
 const group=taskCenter?proMenuGroupScreen(en,placeHub,params.get('grupo'),simple===true):undefined;
 // Each group screen carries the summary that belongs to it (owner 2026-12-11: Inicio shows only the big groups):
 // today's work in Trabajo (in «Modo sencillo» both are on the home, under the rows), the follow-ups in Clientes y ventas.
 const top=group?.key==='work'?<><OpenOrdersCard/><ProDay/></>:group?.key==='sales'?<LeadFollowupSummary/>:undefined;
 return <section data-pro-tools className="flex flex-col gap-6">
  {!taskCenter?<div><ProHubNav label={en?'Tools':'Herramientas'} activeTab="" taskCenter={false} placeHub={placeHub} variant="list" home={false}/></div>
   :simple===null&&params.get('grupo')?<PanelListSkeleton rows={8}/>
   :group?<ProGroupSections group={group} top={top} before={group.key==='settings'||group.key==='more'?<SimpleModeSwitch/>:undefined}/>
   // The home (owner 2026-12-29): what to do today. The list of sections is only in the menu.
   :<><HomeStepsBar/><HoyEnMiNegocio dia={avisar=><ProDay onEstado={avisar} conSolicitudes={false}/>} solicitudes={avisar=><SolicitudesSinResponder onEstado={avisar}/>} despues={avisar=><HomeSuggestions onEstado={avisar}/>}/></>}
  {taskCenter&&params.get('pasos')==='1'&&<HomeStepsList/>}
  {taskCenter&&!group&&params.get('prepararVisita')!=='1'&&<ProWelcome/>}
  {params.get('prepararVisita')==='1'&&<Modal title={preparation} ariaLabel={preparation} backLabel={en?'Back':'Volver'} onClose={closePreparation} mobilePresentation="fullscreen"><VisitPreparationSettings embedded/></Modal>}
 </section>;
}
/** The requests without an answer, as their own part of the home. */
function SolicitudesSinResponder({onEstado}:{onEstado:AvisaEstado}){
 const avisar=useCallback((pendiente:boolean|"error"|null)=>{if(pendiente!==null)onEstado(pendiente===false?'nada':'algo');},[onEstado]);
 return <ProRequestsPending onState={avisar}/>;
}
/** `conSolicitudes`: the group screen shows them above today's work; the home draws them after the next appointments. */
export function ProDay({onEstado,conSolicitudes=true}:{onEstado?:(estado:'algo'|'nada')=>void;conSolicitudes?:boolean}={}){
 const t=useTranslations('ProSimple'),locale=useLocale();
 const [rows,setRows]=useState<Business['work']|null>(null),[more,setMore]=useState(false),[error,setError]=useState(false),[attempt,setAttempt]=useState(0);
 const [pending,setPending]=useState<boolean|"error"|null>(conSolicitudes?null:false);
 const day=crTodayISO();
 useEffect(()=>{const controller=new AbortController();let active=true;
  fetch('/api/pro/agenda?'+new URLSearchParams({day,month:day.slice(0,7),mode:'day'}),{cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error();const body=await response.json(),work=businessSchema.shape.work.parse(body.work);if(active){setRows(work);setMore(!!body.nextCursor);setError(false);}}).catch(()=>{if(active)setError(true);});
  return()=>{active=false;controller.abort();};
 },[day,attempt]);
 useEffect(()=>{if((rows||error)&&pending!==null)onEstado?.(error||!!rows?.length||pending!==false?'algo':'nada');},[rows,error,pending,onEstado]);
 const time=(value:string)=>new Intl.DateTimeFormat(locale,{timeZone:'America/Costa_Rica',hour:'numeric',minute:'2-digit'}).format(new Date(value));
 return <section data-pro-day hidden={!error&&!rows?.length&&pending!==true&&pending!=="error"} className="space-y-4">
  {conSolicitudes&&<ProRequestsPending onState={setPending}/>}
  {!!rows?.length&&<h2 className="text-[17px] font-extrabold text-[#162543]">{t('today')}</h2>}
  {error?<div role="alert"><p>{t('failed')}</p><Button type="button" variant="secondary" onClick={()=>setAttempt(value=>value+1)}>{t('retry')}</Button></div>:rows===null?<PanelListSkeleton compacto rows={2} />:rows.length===0?null:<div data-pro-day-rows className="space-y-2">{rows.slice(0,5).map(row=><FilaDeRegistro key={row.id} icono={CalendarDays} titulo={row.service} detalle={<>{row.client} · {t(row.cancelled?'cancelled':row.stage==='completed'?'completed':'scheduled')}</>} subdato={time(row.start)} onClick={()=>navigatePro('pro_agenda',{dia:day,cita:row.id,volverDia:currentProPath()})}/>)}</div>}
  {(more||(rows?.length??0)>5)&&<p className="text-sm">{t('more')}</p>}
  {!!rows?.length&&<FilaVerTodas onClick={()=>navigatePro('pro_agenda',{dia:day})}>{t('allWork')}</FilaVerTodas>}
 </section>;
}

function ProRequestsPending({onState}:{onState:(pending:boolean|"error"|null)=>void}){
 const t=useTranslations('ProSimple');
 const [rows,setRows]=useState<AppointmentRequest[]|null>(null),[error,setError]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;const controller=new AbortController();
  fetch('/api/pro/appointment-requests?'+new URLSearchParams({view:'provider',status:'requested'}),{cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error();const body=await response.json();if(!Array.isArray(body.items)||!body.items.every((row:AppointmentRequest)=>row.status==='requested'&&row.side==='provider'&&typeof row.service==='string'&&typeof row.id==='string'))throw Error();if(active){setRows(body.items.slice(0,3));setError(false);onState(body.items.length>0);}}).catch(()=>{if(active){setError(true);onState("error");}});
  return()=>{active=false;controller.abort();};
 },[attempt,onState]);
 if(!error&&!rows?.length)return null;
 return <section data-pro-day-requests aria-label={t('pendingRequests')} className="space-y-2 border-b border-[#e5e9ee] pb-5">
  <h2 className="text-[17px] font-extrabold text-[#162543]">{t('pendingRequests')}</h2>
  {error?<div role="alert"><p className="text-sm">{t('pendingError')}</p><Button type="button" variant="secondary" onClick={()=>setAttempt(value=>value+1)}>{t('retry')}</Button></div>:rows===null?<PanelListSkeleton compacto rows={3} />:rows.length===0?<p className="text-sm text-[#52627a]">{t('noPending')}</p>:<><p className="text-sm text-[#52627a]">{t('pendingHint')}</p><ul className="divide-y divide-[#eef2f6] text-sm">{rows.map(row=><li key={row.id} className="break-words py-3">{row.service} · {row.clientName}</li>)}</ul></>}
  <FilaVerTodas onClick={()=>navigatePro('pro_agenda',{estadoCitaSolicitud:'requested'})}>{t('reviewRequests')}</FilaVerTodas>
 </section>;
}
