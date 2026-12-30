'use client';
import {Input} from '@/components/ui/input';
import {Desplegable} from '@/components/ui/desplegable';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import {Fragment,useCallback,useEffect,useState,type FormEvent} from 'react';
import {WhatsAppShare} from './coming-soon-gate';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {useAppDialog} from '@/hooks/use-app-dialog';
import {CustomRolesPanel} from './custom-roles';
import {ModulePermissionsPanel} from './module-permissions';
import {parseTransactionalEmailView,transactionalEmailNotice,type TransactionalEmailView} from '@/lib/pro/transactional-email-copy';
import {capabilities,capabilityLabel,companyRoles,companyTeamSchema,newCompanyInviteCode,roleLabel,type CompanyRole,type CompanyTeam,type CompanyTeamMutation} from '@/lib/pro/team-roles';
import {Check,Minus,User,UserPlus} from 'lucide-react';
import {BarraDeLista} from '@/components/ui/barra-de-lista';
import {CardActionsMenu} from '@/components/dashboard/card-actions-menu';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {ROW_ICON} from '@/lib/visuals/row-icon';
import {FILA_DE_REGISTRO} from '@/components/ui/fila-de-registro';
import {PanelListSkeleton} from '@/components/ui/content-loading';

const card='rounded-2xl border border-[#d7e1ea] bg-white p-4 space-y-3';
const stamp=(value:string,en:boolean)=>{const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'}).format(d):value;};

/** Shared reader of the company team / current workspace (one request per mount). */
export function useCompanyTeam(){
 const [state,setState]=useState<{team:CompanyTeam|null;loading:boolean;error:boolean}>({team:null,loading:true,error:false});
 const load=useCallback(async()=>{setState(old=>({...old,loading:true,error:false}));try{const response=await fetch('/api/pro/team-roles?view=me',{cache:'no-store'});if(!response.ok)throw Error();setState({team:companyTeamSchema.parse(await response.json()),loading:false,error:false});}catch{setState(old=>({...old,loading:false,error:true}));}},[]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 return {...state,load};
}
async function post(input:CompanyTeamMutation){const response=await fetch('/api/pro/team-roles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const body=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(Error(typeof body.error==='string'?body.error:'error'),{status:response.status});return body;}

/**
 * Round 7C: «Roles del negocio» in Equipo. Owner (Administrator implicitly) or an Administrator
 * member: members with role, invitations by email (a draft that is never sent + a code), the
 * permission matrix and what members changed. Any account: companies it belongs to (enter / leave)
 * and «Unirse a un negocio» with a code.
 */
/** `proShell`: inside the Pro space an owner sees «Integrantes» and «Invitar por correo» first and «Unirse a un negocio» last, collapsed. */
export function CompanyTeamPanel({proShell=false}:{proShell?:boolean}={}){
 const en=useLocale()==='en',{team,loading,error,load}=useCompanyTeam(),{confirm,showMessage,dialogNode}=useAppDialog();
 const [busy,setBusy]=useState(false),[email,setEmail]=useState(''),[role,setRole]=useState<CompanyRole>('member'),[code,setCode]=useState(''),[issued,setIssued]=useState<{code:string;email:string;subject:string;body:string;mail:TransactionalEmailView|null}|null>(null),[message,setMessage]=useState(''),[inviting,setInviting]=useState(false),[matrixRole,setMatrixRole]=useState<CompanyRole>('manager');
 async function run(input:CompanyTeamMutation,done?:(body:Record<string,unknown>)=>void){if(busy)return;setBusy(true);setMessage('');try{const body=await post(input);done?.(body);await load();}catch(caught){const status=(caught as {status?:number}).status;setMessage(status===409?(en?'The team changed. It was refreshed; try again.':'El equipo cambió. Se actualizó; vuelva a intentarlo.'):status===403?(en?'Your role or account does not allow this.':'Su rol o su cuenta no permiten este cambio.'):status===404?(en?'That invitation or person is no longer available.':'Esa invitación o persona ya no está disponible.'):(en?'Could not save. Check the details and retry.':'No se pudo guardar. Revise los datos y reintente.'));if(status===409)await load();}finally{setBusy(false);}}
 function invite(event:FormEvent){event.preventDefault();const value=newCompanyInviteCode(),target=email.trim().toLowerCase();void run({action:'invite',actionId:crypto.randomUUID(),email:target,role,code:value,locale:en?'en':'es'},body=>{const draft=(body.invite as {draft:{subject:string;body:string}}).draft;setIssued({code:value,email:target,subject:draft.subject,body:draft.body,mail:parseTransactionalEmailView(body.email)});setEmail('');setInviting(false);});}
 async function enter(ownerId:string){await run({action:'enter',ownerId},()=>window.location.assign((en?'/en':'')+'/dashboard/pro'));}
 async function copy(text:string){try{await navigator.clipboard.writeText(text);setMessage(en?'Copied.':'Copiado.');}catch{setMessage(en?'Could not copy; select the text instead.':'No se pudo copiar; seleccione el texto.');}}
  // Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): plain «Cargando roles del negocio…» text → panel list skeleton.
 if(loading&&!team)return <PanelListSkeleton compacto rows={3}/>;
 if(error||!team)return <p role="alert">{en?'Could not load company roles.':'No se pudieron cargar los roles del negocio.'} <Button variant="secondary" onClick={()=>void load()}>{en?'Retry':'Reintentar'}</Button></p>;
 async function removeMember(m:CompanyTeam['members'][number]){const answer=await confirm({title:en?'Remove from the business?':'¿Quitar del negocio?',description:en?'They lose access to every project of the business.':'Pierde el acceso a todos los proyectos del negocio.',confirmLabel:en?'Remove':'Quitar',cancelLabel:en?'Cancel':'Cancelar',tone:'danger'});if(answer.confirmed)await run({action:'remove',actionId:crypto.randomUUID(),memberId:m.id,revision:m.revision});}
 const manages=team.isOwner&&(!team.workspace||team.workspace.role==='admin');
 const joinForm=<form data-company-join className={card} onSubmit={event=>{event.preventDefault();void run({action:'accept',actionId:crypto.randomUUID(),code},()=>{setCode('');void showMessage({title:en?'You joined the business':'Se unió al negocio',description:en?'Choose "Work in this business" to open it.':'Elija "Trabajar en este negocio" para abrirlo.',tone:'success'});});}}><h3 className="font-semibold">{en?'Join a company':'Unirse a un negocio'}</h3><p className="text-sm text-[#52627a]">{en?'Use this code only if a company invited you to its whole team. For access to a single project, use "Use code" in Team.':'Use este código solo si un negocio le invitó a todo su equipo. Para el acceso a un solo trabajo, use "Usar código" en Equipo.'}</p><label className="block text-sm font-medium text-[#374151]">{en?'Invitation code':'Código de invitación'}<span className="mt-1 block font-normal"><Input aria-label={en?'Company invitation code':'Código de invitación del negocio'} value={code} maxLength={24} onChange={event=>setCode(event.target.value)} autoComplete="off"/></span></label><Button disabled={busy||code.trim().length<16}>{en?'Join':'Unirme'}</Button></form>;
 // An accepted invitation is already a person in «Integrantes»: only the others are listed.
 const openInvites=team?.invites.filter(invite=>invite.status!=='accepted')??[];
 const statusName={pending:en?'Pending':'Pendiente',accepted:en?'Accepted':'Aceptada',cancelled:en?'Cancelled':'Cancelada',expired:en?'Expired':'Vencida'};
 return <section data-company-team className="min-w-0 space-y-4">{dialogNode}
  <h2 className={proShell?'sr-only':'text-lg font-semibold'}>{en?'Company roles':'Roles del negocio'}</h2>
  {message&&<p role="status" className="rounded-xl border border-[#d7e1ea] bg-[#f7f9fc] p-3 text-sm">{message}</p>}
  {team.workspace&&<div data-company-workspace className={card+' border-[#008fb8]'}><p><strong>{en?'You are working in ':'Está trabajando en '}{team.workspace.ownerName}</strong>{' · '+roleLabel(team.workspace.role,en)}</p><Button variant="secondary" disabled={busy} onClick={()=>void run({action:'exit'},()=>window.location.reload())}>{en?'Back to my account':'Volver a mi cuenta'}</Button></div>}
  {team.memberships.length>0&&<div data-company-memberships className={card}><h3 className="font-semibold">{en?'Businesses you belong to':'Negocios donde participa'}</h3>{team.memberships.map(m=><div key={m.memberId} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2f6] pt-2"><p className="min-w-0 break-words">{m.ownerName}<span className="ml-2 rounded-lg bg-[#eaf7fb] px-2 py-0.5 text-xs font-semibold text-[#00739a]">{roleLabel(m.role,en)}</span></p><div className="flex flex-wrap gap-2"><Button disabled={busy||team.workspace?.ownerId===m.ownerId} onClick={()=>void enter(m.ownerId)}>{en?'Work in this business':'Trabajar en este negocio'}</Button><Button variant="ghost" disabled={busy} onClick={async()=>{const answer=await confirm({title:en?'Leave this business?':'¿Salir de este negocio?',description:en?'You will lose access until you are invited again.':'Perderá el acceso hasta que lo inviten de nuevo.',confirmLabel:en?'Leave':'Salir',cancelLabel:en?'Cancel':'Cancelar',tone:'danger'});if(answer.confirmed)await run({action:'leave',actionId:crypto.randomUUID(),ownerId:m.ownerId,memberId:m.memberId,revision:m.revision});}}>{en?'Leave':'Salir'}</Button></div></div>)}</div>}
  {!(proShell&&manages)&&joinForm}
  {manages&&<>
   <BarraDeLista accion={inviting?null:{etiqueta:en?'Invite someone':'Invitar persona',icono:UserPlus,disabled:busy,onClick:()=>setInviting(true),atributos:{'data-company-invite-open':'','data-pro-write':'team.manage'}}}/>
   {inviting&&<form data-company-invite data-pro-write="team.manage" className={card} onSubmit={invite}><h3 className="font-semibold">{en?'Invite by email':'Invitar por correo'}</h3><p className="text-sm text-[#52627a]">{en?'ContrataCR e-mails the invitation (without the code) when e-mail sending is configured; otherwise copy it and send it yourself. You always give the code separately.':'ContrataCR envía la invitación por correo (sin el código) cuando el envío de correos está configurado; si no, cópiela y envíela usted. El código siempre lo da usted por separado.'}</p><div className="grid min-w-0 gap-3 sm:grid-cols-2"><label className="block min-w-0 text-sm font-medium text-[#374151]">{en?'Email':'Correo'}<span className="mt-1 block font-normal"><Input aria-label={en?'Member email':'Correo de la persona'} type="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)}/></span></label><label className="block min-w-0 text-sm font-medium text-[#374151]">{en?'Role':'Rol'}<span className="mt-1 block font-normal"><Desplegable aria-label={en?'Invitation role':'Rol de la invitación'} value={role} onChange={event=>setRole(event.target.value as CompanyRole)}>{companyRoles.map(r=><option key={r} value={r}>{roleLabel(r,en)}</option>)}</Desplegable></span></label></div><div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" disabled={busy} onClick={()=>{setInviting(false);setEmail('');}}>{en?'Cancel':'Cancelar'}</Button><Button disabled={busy||!email.trim()}>{en?'Create invitation':'Crear invitación'}</Button></div></form>}
   {issued&&<div data-company-invite-draft className={card+' border-amber-300 bg-amber-50'}><p className="font-semibold">{issued.mail?.status==='queued'?(en?'Invitation e-mail sent':'Correo de invitación enviado'):(en?'Draft email: not sent':'Borrador de correo: no se envió')}</p>{issued.mail&&<p role="status" data-transactional-email={issued.mail.mode+':'+issued.mail.status} className="text-sm font-semibold">{transactionalEmailNotice(issued.mail,en,'member')}</p>}<p className="text-sm">{en?'To: ':'Para: '}{issued.email}</p><p className="text-sm font-semibold">{issued.subject}</p><pre className="whitespace-pre-wrap break-words font-sans text-sm">{issued.body}</pre><label className="block text-sm font-medium text-[#374151]">{en?'Code (shown only now)':'Código (solo se muestra ahora)'}<span className="mt-1 block font-normal"><Input readOnly aria-label={en?'Issued invitation code':'Código de invitación emitido'} value={issued.code}/></span></label><div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" onClick={()=>void copy(issued.subject+'\n\n'+issued.body)}>{en?'Copy email':'Copiar correo'}</Button><Button type="button" variant="secondary" onClick={()=>void copy(issued.code)}>{en?'Copy code':'Copiar código'}</Button><Button type="button" variant="secondary" data-company-invite-copy-link onClick={()=>void copy(window.location.origin+(en?'/en':'')+'/dashboard/pro/equipo')}>{en?'Copy link':'Copiar enlace'}</Button><WhatsAppShare text={issued.subject+'\n\n'+issued.body+'\n\n'+(en?'Code: ':'Código: ')+issued.code}/><Button type="button" variant="ghost" onClick={()=>setIssued(null)}>{en?'Done':'Listo'}</Button></div></div>}
   <div data-company-members className="space-y-2.5"><h3 className="text-[15px] font-extrabold text-[#162543]">{en?'Members':'Integrantes'}</h3><p className="text-sm text-[#52627a]">{en?'You (owner) are Administrator.':'Usted (dueño) es Administrador.'}{team.members.length===0?' '+(en?'Invite the people who work with you.':'Invite a las personas que trabajan con usted.'):''}</p>{team.members.map(m=><div key={m.id} data-company-member={m.email} className={FILA_DE_REGISTRO+' flex-wrap gap-3'}><span className={ROW_ICON}><User aria-hidden/></span><div className="min-w-0 flex-1"><p className="break-words text-[15px] font-extrabold text-[#162543]">{m.name||<Correo valor={m.email}/>}</p><p className="break-words text-[13px] text-[#52627a]">{m.name&&<Correo valor={m.email}/>}{m.active?'':(m.name?' · ':'')+(en?'Removed':'Quitado')}</p></div>{m.active&&<><div className="order-last w-full sm:order-none sm:w-52"><Desplegable aria-label={(en?'Role of ':'Rol de ')+(m.name||m.email)} value={m.role} disabled={busy} onChange={event=>void run({action:'set_role',actionId:crypto.randomUUID(),memberId:m.id,revision:m.revision,role:event.target.value as CompanyRole})}>{companyRoles.map(r=><option key={r} value={r}>{roleLabel(r,en)}</option>)}</Desplegable></div><CardActionsMenu keyboardNavigation label={(en?'Options for ':'Opciones de ')+(m.name||m.email)} triggerClassName="border-0 hover:border-transparent" actions={busy?[]:[{label:en?'Remove from the business':'Quitar del negocio',destructive:true,onClick:()=>void removeMember(m)}]}/></>}</div>)}</div>
   {openInvites.length>0&&<div data-company-invites className="space-y-2.5"><h3 className="text-[15px] font-extrabold text-[#162543]">{en?'Invitations':'Invitaciones'}</h3>{openInvites.map(i=><div key={i.id} className={FILA_DE_REGISTRO+' gap-3'}><span className={ROW_ICON}><UserPlus aria-hidden/></span><div className="min-w-0 flex-1"><p className="break-words text-[15px] font-extrabold text-[#162543]"><Correo valor={i.email}/></p><p className="break-words text-[13px] text-[#52627a]">{roleLabel(i.role,en)} · {statusName[i.status]}</p></div>{i.status==='pending'&&<CardActionsMenu keyboardNavigation label={(en?'Options for ':'Opciones de ')+i.email} triggerClassName="border-0 hover:border-transparent" actions={busy?[]:[{label:en?'Cancel invitation':'Cancelar invitación',destructive:true,onClick:()=>void run({action:'cancel_invite',actionId:crypto.randomUUID(),inviteId:i.id,revision:i.revision})}]}/>}</div>)}</div>}
   <FilaPlegable titulo={en?'What each role can do':'Qué puede hacer cada rol'} atributos={{'data-company-matrix':''}}><div className="space-y-3"><StatusFilterTabs tabs={companyRoles.map(id=>({id}))} value={matrixRole} onChange={value=>setMatrixRole(value as CompanyRole)} labelFor={value=>roleLabel(value as CompanyRole,en)} variant="chips" limpiable={false}/><ul className="divide-y divide-[#eef2f6]">{capabilities.map(c=>{const allowed=(team.matrix[matrixRole]??[]).includes(c);return <li key={c} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words">{capabilityLabel(c,en)}</span><span className={'inline-flex shrink-0 items-center gap-1.5 font-semibold '+(allowed?'text-[#0f7a3d]':'text-[#68778d]')}>{allowed?<Check aria-hidden className="h-4 w-4"/>:<Minus aria-hidden className="h-4 w-4"/>}{allowed?(en?'Yes':'Sí'):'No'}</span></li>;})}</ul></div></FilaPlegable>
   <FilaPlegable titulo={en?'Custom roles':'Roles personalizados'} atributos={{'data-company-custom-roles':''}}><CustomRolesPanel/></FilaPlegable>
   <FilaPlegable titulo={en?'Permissions by module':'Permisos por módulo'} atributos={{'data-company-module-permissions':''}}><ModulePermissionsPanel/></FilaPlegable>
   {team.activity.length>0&&<FilaPlegable montada titulo={en?'Changes made by members':'Cambios hechos por integrantes'} atributos={{'data-company-activity':''}}>{team.activity.map((a,n)=><p key={n} className="border-t border-[#eef2f6] pt-2 text-sm">{stamp(a.at,en)} · {a.memberName} ({roleLabel(a.role,en)}) · {capabilityLabel(a.capability,en)}</p>)}</FilaPlegable>}
  </>}
  {proShell&&manages&&<FilaPlegable montada titulo={en?'Join another company':'Unirse a otro negocio'} atributos={{'data-company-join-more':''}}>{joinForm}</FilaPlegable>}
 </section>;
}

/** Banner of the Pro space while a member works in another company; exposes the role to the page. */
export function ProWorkspaceBanner(){
 const en=useLocale()==='en',{team}=useCompanyTeam(),[busy,setBusy]=useState(false);
 useEffect(()=>{const role=team?.workspace?.role;if(role)document.documentElement.dataset.proRole=role;else delete document.documentElement.dataset.proRole;return()=>{delete document.documentElement.dataset.proRole;};},[team?.workspace?.role]);
 useEffect(()=>{const denied=team?.workspace?.denied,tokens=denied?Object.entries(denied).flatMap(([m,acts])=>acts.map(a=>m+':'+a)).join(' '):'';if(tokens)document.documentElement.dataset.proDenied=tokens;else delete document.documentElement.dataset.proDenied;return()=>{delete document.documentElement.dataset.proDenied;};},[team?.workspace?.denied]);
 if(!team?.workspace)return null;
 return <div data-pro-workspace-banner role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#008fb8] bg-[#eaf7fb] p-3 text-sm text-[#0b3a53]"><p className="min-w-0 break-words">{en?'Working in ':'Trabajando en '}<strong>{team.workspace.ownerName}</strong>{en?' as ':' como '}<strong>{roleLabel(team.workspace.role,en)}</strong>{team.workspace.role==='read_only'?(en?'. You can view, not change.':'. Puede ver, no modificar.'):''}</p><Button variant="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{await post({action:'exit'});window.location.reload();}finally{setBusy(false);}}}>{en?'Back to my account':'Volver a mi cuenta'}</Button></div>;
}

let shared:Promise<CompanyTeam|null>|null=null;
const teamMe=()=>shared??=fetch('/api/pro/team-roles?view=me',{cache:'no-store'}).then(async r=>r.ok?companyTeamSchema.parse(await r.json()):null).catch(()=>null);
/** Closing round (security review M2): internal costs, margins and purchase orders are for the owner,
 * Administrator and Manager. The server answers 403 / null for the others; the UI shows why instead of an error. */
export function useProInternalFinance(){
 const [state,setState]=useState<{ready:boolean;allowed:boolean}>({ready:false,allowed:true});
 useEffect(()=>{let alive=true;void teamMe().then(value=>{if(alive)setState({ready:true,allowed:!value?.workspace||value.workspace.role==='admin'||value.workspace.role==='manager'});});return()=>{alive=false;};},[]);
 return state;
}
export function ProRoleCostNotice(){
 const en=useLocale()==='en';
 return <p role="status" data-pro-cost-denied className="rounded-xl border border-[#d7e1ea] bg-[#f7f9fc] p-3 text-sm text-[#52627a]">{en?'Your role in this company does not allow viewing internal costs, margins or purchase orders. Ask an Administrator for access.':'Su rol en este negocio no permite ver costos internos, márgenes ni órdenes de compra. Pídale acceso a un Administrador.'}</p>;
}
/** Capability check for hiding/disabling writes in the UI (the server enforces it anyway). One request per page load. */
export function useProCapability(capability:string){
 const [team,setTeam]=useState<CompanyTeam|null>(null);
 useEffect(()=>{let alive=true;void teamMe().then(value=>{if(alive)setTeam(value);});return()=>{alive=false;};},[]);
 return !team?.workspace||team.workspace.capabilities.includes(capability as never);
}
/** An e-mail that does not fit breaks before the «@» or after a dot, not in the middle of a word. */
function Correo({valor}:{valor:string}){return <>{valor.split(/(?=@)|(?<=\.)/).map((parte,index)=><Fragment key={index}>{index>0&&<wbr/>}{parte}</Fragment>)}</>;}
