'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {Skeleton} from '@/components/ui/content-loading';
import {useAuth} from '@/hooks/use-auth';
import {useDatoDeSesion} from '@/lib/use-dato-de-sesion';
import {expireDashboardCache,SESSION_KEY_PREFIX} from '@/lib/dashboard-prefetch-cache';
import {clientProjectPath,type ClientProjectLink,type ProjectLinkConsent} from '@/lib/pro/work-client-invitations';

const api='/api/pro/project-invitation';
/**
 * Round 1: after accepting an estimate shared by code, the customer may join the job that the
 * professional prepares from it. Explicit opt-in (checkbox + button); never automatic.
 */
export function ProjectLinkConsentPanel({publicationId}:{publicationId:string}){
 const en=useLocale()==='en',locale=en?'en':'es',{user}=useAuth();
 const [state,setState]=useState<ProjectLinkConsent|null>(null),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');const action=useRef<string|null>(null);
 const load=useCallback(async()=>{if(!user)return;try{const response=await fetch(api+'?'+new URLSearchParams({publicationId}),{cache:'no-store',headers:{'X-Pro-Expected-Actor':user.id}});if(response.ok)setState(await response.json() as ProjectLinkConsent);}catch{/* optional panel */}},[publicationId,user]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 if(!user||!state||!state.eligible)return null;
 async function join(){if(!user||busy||!checked)return;action.current??=crypto.randomUUID();setBusy(true);setError('');
  try{const response=await fetch(api,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Pro-Expected-Actor':user.id},body:JSON.stringify({action:'consent',actionId:action.current,publicationId})});
   if(response.status>=500||response.status===429){setError(en?'Could not confirm. Retry.':'No se pudo confirmar. Reintente.');return;}
   action.current=null;if(!response.ok){setError(en?'Could not join the project.':'No se pudo unir al proyecto.');return;}forgetClientProjectLinks(user.id);await load();
  }catch{setError(en?'Could not confirm. Retry.':'No se pudo confirmar. Reintente.');}finally{setBusy(false);}}
 return <section data-project-link-consent className="space-y-2 rounded-xl bg-[#f3f8fb] p-3">
  <h4 className="font-semibold">{en?'Follow the project':'Seguir el proyecto'}</h4>
  {state.requestId?<><p role="status" className="text-sm">{en?'You joined this project. Open it from your account.':'Ya se unió a este proyecto. Ábralo desde su cuenta.'}</p><Button type="button" onClick={()=>window.location.assign(clientProjectPath(locale,state.requestId!))}>{en?'Open the project':'Abrir el proyecto'}</Button></>
  :state.consented?<p role="status" className="text-sm">{en?`You agreed to join. When ${state.professionalName} creates the project from this quote, it will appear in My projects.`:`Usted aceptó unirse. Cuando ${state.professionalName} cree el proyecto a partir de esta cotización, aparecerá en Mis proyectos.`}</p>
  :<><p className="text-sm text-[#52627a]">{en?`Join the project of this quote to see what ${state.professionalName} shares with you: updates, contracts, files and idea boards. ${state.professionalName} will see your account name.`:`Únase al trabajo de esta cotización para ver lo que ${state.professionalName} le comparta: avances, contratos, archivos y tableros. ${state.professionalName} verá el nombre de su cuenta.`}</p>
   <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" data-project-link-consent-check className="h-5 w-5" checked={checked} onChange={event=>setChecked(event.target.checked)}/>{en?'I want to join this project with this account':'Quiero unirme a este proyecto con esta cuenta'}</label>
   <Button type="button" data-project-link-consent-join disabled={busy||!checked} onClick={()=>void join()}>{en?'Join the project':'Unirme al proyecto'}</Button></>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 </section>;
}
/** After joining a job, «Proyectos con profesionales» (session data, fresh for 2 min) is due again: the next visit
 * asks the server instead of showing the list from before the join (2026-12-17). */
export function forgetClientProjectLinks(userId:string){expireDashboardCache(`${SESSION_KEY_PREFIX}proyectos-con-profesionales:${userId}`);}
/** Customer panel ("Mis proyectos"): jobs this account follows with a professional. */
export function ClientProjectLinks({onCount}:{onCount?:(count:number)=>void}={}){
 const en=useLocale()==='en',locale=en?'en':'es',{user}=useAuth();
 // Session data (docs/diseno/reglas.md §12.1): Mi panel remounts this list on every visit, and asking again each time
 // showed its skeleton on every return. `items: null` = the request failed (nothing shown, as before).
 const userId=user?.id??null;
 const cargar=useCallback(async():Promise<{items:ClientProjectLink[]|null}>=>{if(!userId)return {items:[]};try{const r=await fetch(api,{cache:'no-store',headers:{'X-Pro-Expected-Actor':userId}});const body=r.ok?await r.json() as {items?:ClientProjectLink[]}:null;return {items:Array.isArray(body?.items)?body.items:null};}catch{return {items:null};}},[userId]);
 const dato=useDatoDeSesion(userId?`proyectos-con-profesionales:${userId}`:null,cargar,{frescoMs:2*60_000}).valor;
 const items=dato?.items??null,failed=dato!==undefined&&dato.items===null;
 useEffect(()=>{if(dato)onCount?.(dato.items?.length??0);},[dato,onCount]);
 return <section data-client-project-links className="mb-4 space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[15px] font-bold text-[#162543]">{en?'Projects with professionals':'Proyectos con profesionales'}</h3><Button type="button" variant="outline" data-client-project-join onClick={()=>window.location.assign((en?'/en':'')+'/dashboard/unirse-proyecto')}>{en?'I have an invitation code':'Tengo un código de invitación'}</Button></div>
  <p data-client-project-join-help className="text-sm text-[#52627a]">{en?'If a professional sent you an invitation link or code by WhatsApp or email, use it here to follow that project. If you have no code, simply wait for the invitation.':'Si un profesional le envió un enlace o código de invitación por WhatsApp o correo, úselo aquí para seguir ese proyecto. Si no tiene un código, solo espere la invitación.'}</p>
  {items===null&&!failed&&<div data-client-project-links-loading role="status" aria-busy="true"><span className="sr-only">{en?'Loading':'Cargando'}</span><Skeleton className="h-[68px] w-full rounded-xl"/></div>}
  {items&&items.length===0&&<p className="text-sm text-[#68778d]">{en?'When a professional invites you to a project, it will appear here.':'Cuando un profesional lo invite a un proyecto, aparecerá aquí.'}</p>}
  {items?.map(item=><button key={item.requestId} type="button" data-client-project-link={item.requestId} onClick={()=>window.location.assign(clientProjectPath(locale,item.requestId))} className="block min-h-11 w-full rounded-xl border border-[#e5e7eb] px-4 py-3 text-left"><span className="block font-semibold text-[#162543] [overflow-wrap:anywhere]">{item.service}</span><span className="block text-[13px] text-[#68778d]">{item.professionalName}{item.cancelled?(en?' · Cancelled':' · Cancelado'):item.stage==='completed'?(en?' · Completed':' · Finalizado'):''}</span></button>)}
 </section>;
}
