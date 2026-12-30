'use client';
import {Desplegable} from '@/components/ui/desplegable';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {roleLabel} from '@/lib/pro/team-roles';
import {actionLabel,modulePermissionsResultSchema,modulePermissionsSchema,moduleLabel,normalizeDenies,PERMISSION_ACTIONS,type ModuleDenies,type ModulePermissions} from '@/lib/pro/module-permissions';
import {PanelListSkeleton} from '@/components/ui/content-loading';

/**
 * Row 17 (404): permissions by module and action. For each role (and custom role) the Administrator unticks what
 * that role must NOT do in a module: view, create/edit, delete, export/print. It never grants more than the role
 * already has; the server gate (pro_team_route_authorize) answers 403 and the interface hides the controls.
 */
const card='rounded-2xl border border-[#d7e1ea] bg-white p-4 space-y-3';
export function ModulePermissionsPanel(){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const [data,setData]=useState<ModulePermissions|null>(null),[failed,setFailed]=useState(false),[subject,setSubject]=useState('manager'),[draft,setDraft]=useState<ModuleDenies>({}),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),pending=useRef<{key:string;id:string}|null>(null);
 const load=useCallback(async()=>{try{const r=await fetch('/api/pro/team-roles/modules',{cache:'no-store'});if(!r.ok)throw Error();const v=modulePermissionsSchema.parse(await r.json());setData(v);setDraft(v.denies);setDirty(false);setFailed(false);}catch{setFailed(true);}},[setDraft,setDirty]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 if(failed)return <div className={card} role="alert"><p>{t('No se pudieron cargar los permisos por módulo.','Could not load module permissions.')}</p><Button variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></div>;
 if(!data)return <PanelListSkeleton compacto rows={3} />;
 const current=draft[subject]??{},canManage=data.canManage;
 const toggle=(m:string,a:string,deny:boolean)=>{const list=new Set<string>((current as Record<string,string[]>)[m]??[]);if(deny)list.add(a);else list.delete(a);setDraft({...draft,[subject]:{...current,[m]:[...list]}} as ModuleDenies);setDirty(true);setMessage('');};
 async function save(){
  if(busy||!data)return;const body={action:'save' as const,revision:data.revision,denies:normalizeDenies(draft)},key=JSON.stringify(body);
  if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};setBusy(true);setMessage('');
  try{const r=await fetch('/api/pro/team-roles/modules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,actionId:pending.current.id})});const res=await r.json().catch(()=>({}));
   if(!r.ok){if(r.status===409)pending.current=null;setMessage(typeof res.error==='string'?res.error:t('No se pudo guardar.','Could not save.'));await load();return;}
   modulePermissionsResultSchema.parse(res);pending.current=null;setMessage(t('Permisos guardados.','Permissions saved.'));await load();}
  catch{setMessage(t('No se pudo comprobar el cambio. Intente de nuevo.','Could not confirm the change. Try again.'));}finally{setBusy(false);}
 }
 const name=(s:ModulePermissions['subjects'][number])=>s.kind==='role'?roleLabel(s.name,en):s.name;
 return <div data-module-permissions className="space-y-3">
  <div><p className="text-sm text-[#52627a]">{t('Elija un rol y marque lo que NO debe poder hacer en cada módulo. Solo se pueden quitar permisos; el Administrador nunca se restringe. Crear y editar son un mismo permiso.','Pick a role and tick what it must NOT be able to do in each module. Permissions can only be removed; the Administrator is never restricted. Create and edit are a single permission.')}</p></div>
  {message&&<p role="status" className="rounded-xl bg-[#f7f9fc] p-2 text-sm">{message}</p>}
  <label className="block text-sm font-medium text-[#374151]">{t('Rol','Role')}<span className="mt-1 block font-normal"><Desplegable data-module-subject value={subject} disabled={busy} onChange={e=>setSubject(e.target.value)}>{data.subjects.map(s=><option key={s.key} value={s.key}>{name(s)}</option>)}</Desplegable></span></label>
  <div className="divide-y divide-[#eef2f6]">{data.modules.map(m=><fieldset key={m} className="mx-0 mt-0 min-w-0 border-0 px-0 py-2.5"><legend className="float-left w-full p-0 text-sm font-bold text-[#162543]">{moduleLabel(m,en)}</legend><div className="clear-both grid grid-cols-2 gap-x-3 sm:grid-cols-4">{PERMISSION_ACTIONS.map(a=>{const locked=m==='work'&&a==='view';const on=!!(current as Record<string,string[]>)[m]?.includes(a);return <label key={a} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 shrink-0" data-module-deny={m+':'+a} aria-label={moduleLabel(m,en)+' · '+actionLabel(a,en)} checked={on} disabled={busy||!canManage||locked} onChange={e=>toggle(m,a,e.target.checked)}/><span>{t('Quitar: ','Deny: ')}{actionLabel(a,en)}</span></label>;})}</div></fieldset>)}</div>
  {canManage&&<div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" disabled={busy||!dirty} onClick={()=>{setDraft(data.denies);setDirty(false);}}>{t('Descartar','Discard')}</Button><Button type="button" data-module-save disabled={busy||!dirty} onClick={()=>void save()}>{busy?t('Guardando…','Saving…'):t('Guardar permisos','Save permissions')}</Button></div>}
 </div>;
}
