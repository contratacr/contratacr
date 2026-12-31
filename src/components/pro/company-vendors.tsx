'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {proPhone} from '@/lib/pro/phone';
import {useLocale} from 'next-intl';
import {HardHat,Truck} from 'lucide-react';
import {useAuth} from '@/hooks/use-auth';
import {useAppDialog} from '@/hooks/use-app-dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Desplegable} from '@/components/ui/desplegable';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import {BarraDeLista} from '@/components/ui/barra-de-lista';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {ProModal} from './modal';
import {ProPhoneFilters} from './pro-phone-filters';
import {ProRecordCard} from './record-card';
import {ProSearchField} from './search-field';
import {useProChildGuard} from './use-pro-child-guard';
import {proMoney} from '@/lib/pro/money';
import {companyVendorDetailSchema,companyVendorMutationSchema,companyVendorPageSchema,companyVendorResultSchema,vendorTradeSuggestions,type CompanyVendor,type CompanyVendorDetail,type CompanyVendorKind,type CompanyVendorMutation,type CompanyVendorPage} from '@/lib/pro/company-vendors';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';

const api='/api/pro/company-vendors';
const etiqueta='mb-1.5 block text-sm font-medium text-[#374151]';
type Draft={name:string;kind:CompanyVendorKind;trade:string;contactName:string;email:string;phone:string;identification:string;notes:string;address:string};
const blank=():Draft=>({name:'',kind:'supplier',trade:'',contactName:'',email:'',phone:'',identification:'',notes:'',address:''});
const fromVendor=(v:CompanyVendor):Draft=>({name:v.name,kind:v.kind,trade:v.trade??'',contactName:v.contactName??'',email:v.email,phone:v.phone,identification:v.identification,notes:v.notes??'',address:v.address??''});
type Editor={mode:'create';id:string}|{mode:'edit';id:string;revision:number;detail:CompanyVendorDetail|null};
const money=(cents:number)=>proMoney(cents/100);
/** Tags live in the trade field as a comma separated list (up to 80 characters in all). */
const tagsOf=(trade:string|null)=>[...new Set((trade??'').split(',').map(x=>x.trim()).filter(Boolean))];
const tagChips=(trade:string|null)=>tagsOf(trade).length?<span data-vendor-tags className="mt-1 flex flex-wrap gap-1">{tagsOf(trade).map(tag=><span key={tag} data-vendor-tag={tag} className="inline-block break-all rounded-full bg-[#eaf7fb] px-2 py-0.5 text-[11px] font-semibold text-[#006f93]">{tag}</span>)}</span>:null;

export function CompanyVendors(){const {user}=useAuth();return user?<VendorSession key={user.id} actor={user.id}/>:null;}

function VendorSession({actor}:{actor:string}){
 const en=useLocale()==='en',t=useCallback((es:string,english:string)=>en?english:es,[en]),{confirm,dialogNode}=useAppDialog();
 const [status,setStatus]=useState<'active'|'archived'>('active'),[tag,setTag]=useState(''),[kind,setKind]=useState<'all'|CompanyVendorKind>('all'),[search,setSearch]=useState('');
 const [page,setPage]=useState<CompanyVendorPage|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [editor,setEditor]=useState<Editor|null>(null),[draft,setDraft]=useState<Draft>(blank),[baseline,setBaseline]=useState(''),[formError,setFormError]=useState(''),[conflict,setConflict]=useState(false),[uncertain,setUncertain]=useState(false),[saving,setSaving]=useState(false),[detailLoading,setDetailLoading]=useState(false);
 const sequence=useRef(0),lock=useRef(false),pending=useRef<{signature:string;body:CompanyVendorMutation}|null>(null);
 const kindLabel=(value:CompanyVendorKind)=>value==='subcontractor'?t('Subcontratista','Subcontractor'):t('Proveedor','Supplier');
 const dirty=!!editor&&JSON.stringify(draft)!==baseline;
 useProChildGuard(dirty||saving||uncertain,useCallback(()=>setFormError(t('Guarde o cancele los cambios del proveedor antes de salir.','Save or cancel the supplier changes before leaving.')),[t]));
 const headers={'X-Pro-Expected-Actor':actor};
 const invalidate=useCallback(()=>{sequence.current++;},[]);
 const load=useCallback(async(after?:string)=>{
  const n=++sequence.current;setLoading(true);setError('');
  try{
   const response=await fetch(api+'?'+new URLSearchParams({view:'list',status,kind,q:search.trim(),...after?{after}:{}}),{cache:'no-store',headers:{'X-Pro-Expected-Actor':actor}});
   if(!response.ok)throw Error();const body=companyVendorPageSchema.parse(await response.json());
   if(n!==sequence.current)return;
   setPage(old=>after&&old?{...body,items:[...old.items,...body.items.filter(row=>!old.items.some(prior=>prior.id===row.id))]}:body);
  }catch{if(n===sequence.current)setError(t('No se pudieron cargar los proveedores.','Suppliers could not be loaded.'));}
  finally{if(n===sequence.current)setLoading(false);}
 },[status,kind,search,actor,t]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),search?250:0);return()=>{clearTimeout(timer);invalidate();};},[load,search,invalidate]);

 function openCreate(){setEditor({mode:'create',id:crypto.randomUUID()});const d=blank();setDraft(d);setBaseline(JSON.stringify(d));setFormError('');setConflict(false);setUncertain(false);pending.current=null;}
 async function openEdit(vendor:CompanyVendor){
  setEditor({mode:'edit',id:vendor.id,revision:vendor.revision,detail:null});const d=fromVendor(vendor);setDraft(d);setBaseline(JSON.stringify(d));setFormError('');setConflict(false);setUncertain(false);pending.current=null;
  await refreshDetail(vendor.id,true);
 }
 async function refreshDetail(id:string,replaceDraft:boolean){
  setDetailLoading(true);
  try{const response=await fetch(api+'?'+new URLSearchParams({view:'detail',id}),{cache:'no-store',headers});if(!response.ok)throw Error();const detail=companyVendorDetailSchema.parse(await response.json());
   setEditor(old=>old&&old.mode==='edit'&&old.id===id?{...old,revision:detail.vendor.revision,detail}:old);
   if(replaceDraft){const d=fromVendor(detail.vendor);setDraft(d);setBaseline(JSON.stringify(d));}
   return detail;
  }catch{setFormError(t('No se pudo cargar el historial del proveedor. Puede reintentar.','The supplier history could not be loaded. You can retry.'));return null;}
  finally{setDetailLoading(false);}
 }
 async function close(){
  if(saving)return;
  if((dirty||uncertain)&&!(await confirm({tone:'discard',title:t('¿Descartar cambios?','Discard changes?'),description:t('Los datos del proveedor que no guardó se perderán.','Supplier details you have not saved will be lost.'),confirmLabel:t('Descartar cambios','Discard changes')})).confirmed)return;
  setEditor(null);pending.current=null;
 }
 async function post(body:CompanyVendorMutation){
  const response=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  return {status:response.status,body:await response.json().catch(()=>null)};
 }
 async function save(event:FormEvent){
  event.preventDefault();if(!editor||lock.current)return;setFormError('');
  if(editor.mode==='edit'&&!uncertain&&JSON.stringify(draft)===baseline){setFormError(t('No hay cambios que guardar.','There are no changes to save.'));return;}
  const signature=JSON.stringify({editor:editor.id,draft,revision:editor.mode==='edit'?editor.revision:0});
  const reuse=pending.current?.signature===signature?pending.current.body:null;
  const raw=reuse??(editor.mode==='create'?{action:'create',actionId:crypto.randomUUID(),id:editor.id,...draft}:{action:'update',actionId:crypto.randomUUID(),id:editor.id,revision:editor.revision,...draft});
  const parsed=companyVendorMutationSchema.safeParse(raw);
  if(!parsed.success){const path=String(parsed.error.issues[0]?.path[0]??'');setFormError(path==='name'?t('Escriba el nombre del proveedor (hasta 160 caracteres).','Enter the supplier name (up to 160 characters).'):path==='email'?t('Revise el correo electrónico.','Check the email address.'):t('Revise los datos del proveedor.','Check the supplier details.'));return;}
  pending.current={signature,body:parsed.data};lock.current=true;setSaving(true);
  try{
   const result=await post(parsed.data);
   if(result.status===200){const saved=companyVendorResultSchema.parse(result.body).vendor;pending.current=null;setUncertain(false);setEditor(null);setNotice(editor.mode==='create'?t(`Se agregó "${saved.name}".`,`"${saved.name}" was added.`):t(`Se guardaron los cambios de "${saved.name}".`,`Changes to "${saved.name}" were saved.`));void load();return;}
   pending.current=null;setUncertain(false);
   if(result.status===409){setConflict(true);setFormError(t('Otra persona o pestaña cambió este proveedor. Recargue para ver la versión actual; sus cambios siguen en el formulario.','This supplier was changed elsewhere. Reload to see the current version; your changes are still in the form.'));}
   else setFormError(t('No se guardó. Revise los datos del proveedor.','Not saved. Check the supplier details.'));
  }catch{setUncertain(true);setFormError(t('No se pudo confirmar el guardado. Intente de nuevo.','The save could not be confirmed. Try again.'));}
  finally{lock.current=false;setSaving(false);}
 }
 async function reloadConflict(){if(!editor||editor.mode!=='edit')return;const detail=await refreshDetail(editor.id,false);if(detail){setConflict(false);setBaseline(JSON.stringify(fromVendor(detail.vendor)));setFormError(t('Se cargó la versión actual. Revise sus cambios y guarde de nuevo.','The current version was loaded. Review your changes and save again.'));}}
 async function toggleArchive(vendor:CompanyVendor){
  if(busy)return;
  if(!vendor.archived&&!(await confirm({title:t('¿Archivar proveedor?','Archive supplier?'),description:t('Dejará de aparecer al crear gastos y órdenes de compra.','It will no longer be offered for new expenses and purchase orders.'),confirmLabel:t('Archivar','Archive')})).confirmed)return;
  setBusy(true);setError('');setNotice('');
  try{const result=await post({action:vendor.archived?'restore':'archive',actionId:crypto.randomUUID(),id:vendor.id,revision:vendor.revision});
   if(result.status===200){setNotice(vendor.archived?t(`Se restauró "${vendor.name}".`,`"${vendor.name}" was restored.`):t(`Se archivó "${vendor.name}".`,`"${vendor.name}" was archived.`));}
   else setError(result.status===409?t('Este proveedor cambió. La lista se actualizó; intente de nuevo.','This supplier changed. The list was refreshed; try again.'):t('No se pudo cambiar el estado del proveedor.','The supplier status could not be changed.'));
  }catch{setError(t('No se pudo confirmar el cambio. Actualice la lista para comprobarlo.','The change could not be confirmed. Refresh the list to check it.'));}
  finally{setBusy(false);void load();}
 }
 const set=(patch:Partial<Draft>)=>{setDraft(old=>({...old,...patch}));if(!uncertain)setFormError('');};
 const counts=page?.counts,allItems=page?.items??[],tagOptions=[...new Set(allItems.flatMap(v=>tagsOf(v.trade)))].sort((a,b)=>a.localeCompare(b,'es')),items=tag?allItems.filter(v=>tagsOf(v.trade).includes(tag)):allItems;
 const filtered=!!search.trim()||kind!=='all'||!!tag;
 const history=editor?.mode==='edit'?editor.detail?.history??[]:[];
 const actionLabel={create:t('Creado','Created'),update:t('Editado','Edited'),archive:t('Archivado','Archived'),restore:t('Restaurado','Restored')};
 return <section data-company-vendors className="min-w-0 space-y-4">{dialogNode}
  <BarraDeLista accion={{etiqueta:t('Agregar proveedor','Add supplier'),onClick:openCreate}} filtro={<StatusFilterTabs tabs={[{id:'active'},{id:'archived'}]} value={status} onChange={value=>{setStatus(value as typeof status);setPage(null);setTag('');}} labelFor={value=>(value==='active'?t('Activos','Active'):t('Archivados','Archived'))+(counts?` (${counts[value as typeof status]})`:'')} limpiable={false}/>}/>
  <ProPhoneFilters onClear={()=>{setKind('all');setTag('');}} active={(kind==='all'?0:1)+(tag?1:0)} leading={<ProSearchField label={t('Buscar proveedores','Search suppliers')} placeholder={t('Buscar proveedor','Search supplier')} value={search} onChange={value=>setSearch(value)}/>}>
   <div><span className={etiqueta}>{t('Tipo','Type')}</span><Desplegable aria-label={t('Tipo','Type')} value={kind} onChange={event=>{setKind(event.target.value as typeof kind);setPage(null);}}><option value="all">{t('Todos','All')}</option><option value="supplier">{t('Proveedores','Suppliers')}</option><option value="subcontractor">{t('Subcontratistas','Subcontractors')}</option></Desplegable></div>
   {tagOptions.length>0&&<div data-vendor-tag-filter><span className={etiqueta}>{t('Etiqueta u oficio','Tag or trade')}</span><Desplegable aria-label={t('Etiquetas','Tags')} value={tag} onChange={event=>setTag(event.target.value)}><option value="">{t('Todas','All')}</option>{tagOptions.map(option=><option key={option} value={option}>{option}</option>)}</Desplegable></div>}
  </ProPhoneFilters>
  {notice&&<p role="status" className="rounded-xl bg-[#eef9f3] p-3 text-sm text-[#175b42]">{notice}</p>}
  {error&&<div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"><span>{error}</span><Button type="button" variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></div>}
  {!page&&loading?<PanelListSkeleton compacto rows={3} className="p-4" />
  :page&&!items.length?<div data-company-vendors-empty><PanelEmptyState icon={Truck} title={filtered?t('Ningún proveedor coincide con la búsqueda.','No suppliers match your search.'):status==='archived'?t('No tiene proveedores archivados.','You have no archived suppliers.'):t('Todavía no tiene proveedores.','You have no suppliers yet.')} description={filtered?t('Pruebe con otro nombre o tipo.','Try another name or type.'):status==='archived'?t('Los que archive aparecerán aquí.','Suppliers you archive will appear here.'):t('Agregue a quienes le venden materiales o trabajan como subcontratistas.','Add the people who sell you materials or work as subcontractors.')}/></div>
  :page&&<>
   <ul className="space-y-2.5">{items.map(v=>{const line=(kind:'po'|'ex',name:string,total:number,paid:number)=><span data-company-vendor-figures={kind} className="block">{name}: <span className="whitespace-nowrap">{money(total)}</span> · <span className="whitespace-nowrap">{paid>=total?t('pagado','paid'):t('pagado ','paid ')+money(paid)}</span></span>;return <li key={v.id} data-company-vendor={v.id}><ProRecordCard icon={v.kind==='subcontractor'?HardHat:Truck} title={v.name} subtitle={<>{[kindLabel(v.kind),v.contactName,proPhone(v.phone)].filter(Boolean).join(' · ')}{tagChips(v.trade)}</>} meta={<>{v.address&&<span className="block">{v.address}</span>}{v.purchaseOrders.count>0&&line('po',t('Órdenes de compra','Purchase orders'),v.purchaseOrders.committedCents,v.purchaseOrders.paidCents)}{v.expenses.count>0&&line('ex',t('Gastos','Expenses'),v.expenses.amountCents,v.expenses.paidCents)}</>} disabled={busy} onOpen={()=>void openEdit(v)} openLabel={t(`Editar ${v.name}`,`Edit ${v.name}`)} actionsLabel={t(`Opciones de ${v.name}`,`Options for ${v.name}`)} actions={[{label:t('Editar','Edit'),onClick:()=>void openEdit(v)},{label:v.archived?t('Restaurar','Restore'):t('Archivar','Archive'),onClick:()=>void toggleArchive(v)}]}/></li>;})}</ul>
   {page.nextCursor&&<Button type="button" variant="secondary" disabled={loading} onClick={()=>void load(page.nextCursor!)}>{loading?t('Cargando…','Loading…'):t('Ver más proveedores','Show more suppliers')}</Button>}
  </>}
  {editor&&<ProModal open onClose={()=>void close()} title={editor.mode==='create'?t('Agregar proveedor','Add supplier'):t('Editar proveedor','Edit supplier')} size="lg" mobilePresentation="fullscreen" footer={<><Button type="button" variant="secondary" disabled={saving} onClick={()=>void close()}>{t('Cancelar','Cancel')}</Button><Button type="submit" form="company-vendor-form" disabled={saving||detailLoading||conflict}>{saving?t('Guardando…','Saving…'):uncertain?t('Reintentar guardado','Retry save'):t('Guardar proveedor','Save supplier')}</Button></>}>
   <form id="company-vendor-form" data-company-vendor-form noValidate onSubmit={event=>void save(event)} className="min-w-0 space-y-4">
    {formError&&<div role="alert" className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"><p>{formError}</p>{conflict&&<Button type="button" variant="secondary" onClick={()=>void reloadConflict()}>{t('Recargar proveedor','Reload supplier')}</Button>}</div>}
    {detailLoading&&<PanelListSkeleton compacto rows={3} />}
    <fieldset disabled={saving||uncertain||detailLoading} aria-busy={detailLoading} className="grid min-w-0 gap-4 sm:grid-cols-2">
     <label className="block text-sm font-medium text-[#374151] sm:col-span-2">{t('Nombre o razón social','Name or company name')}<span className="mt-1 block font-normal"><Input value={draft.name} maxLength={160} required autoComplete="organization" onChange={e=>set({name:e.target.value})}/></span></label>
     <div className="block text-sm font-medium text-[#374151]">{t('Tipo','Type')}<span className="mt-1 block font-normal"><Desplegable aria-label={t('Tipo','Type')} value={draft.kind} disabled={saving||uncertain||detailLoading} onChange={e=>set({kind:e.target.value as CompanyVendorKind})}><option value="supplier">{t('Proveedor','Supplier')}</option><option value="subcontractor">{t('Subcontratista','Subcontractor')}</option></Desplegable></span></div>
     <label className="block text-sm font-medium text-[#374151]">{t('Etiquetas u oficio (opcional, separe con comas)','Tags or trade (optional, separate with commas)')}<span className="mt-1 block font-normal"><Input value={draft.trade} maxLength={80} list="company-vendor-trades" onChange={e=>set({trade:e.target.value})}/></span><datalist id="company-vendor-trades">{vendorTradeSuggestions[en?'en':'es'].map(item=><option key={item} value={item}/>)}</datalist></label>
     <label className="block text-sm font-medium text-[#374151]">{t('Persona de contacto (opcional)','Contact person (optional)')}<span className="mt-1 block font-normal"><Input value={draft.contactName} maxLength={160} autoComplete="off" onChange={e=>set({contactName:e.target.value})}/></span></label>
     <label className="block text-sm font-medium text-[#374151]">{t('Identificación (opcional)','ID number (optional)')}<span className="mt-1 block font-normal"><Input value={draft.identification} maxLength={40} autoComplete="off" onChange={e=>set({identification:e.target.value})}/></span></label>
     <label className="block text-sm font-medium text-[#374151]">{t('Correo (opcional)','Email (optional)')}<span className="mt-1 block font-normal"><Input type="email" inputMode="email" value={draft.email} maxLength={254} autoComplete="off" onChange={e=>set({email:e.target.value})}/></span></label>
     <label className="block text-sm font-medium text-[#374151]">{t('Teléfono (opcional)','Phone (optional)')}<span className="mt-1 block font-normal"><Input type="tel" inputMode="tel" value={draft.phone} maxLength={40} autoComplete="off" onChange={e=>set({phone:e.target.value})}/></span></label>
     <label className="block text-sm font-medium text-[#374151] sm:col-span-2">{t('Dirección (opcional)','Address (optional)')}<span className="mt-1 block font-normal"><Textarea data-company-vendor-address value={draft.address} maxLength={300} autoComplete="street-address" onChange={e=>set({address:e.target.value})}/></span></label>
     <label className="block text-sm font-medium text-[#374151] sm:col-span-2">{t('Notas internas (opcional)','Internal notes (optional)')}<span className="mt-1 block font-normal"><Textarea value={draft.notes} maxLength={2000} onChange={e=>set({notes:e.target.value})}/></span></label>
    </fieldset>
    <p className="text-xs text-[#52627a]">{t('Solo para su control interno: ContrataCR no le envía nada al proveedor.','For your internal records only: ContrataCR does not send anything to the supplier.')}</p>
    {editor.mode==='edit'&&<FilaPlegable titulo={t('Historial de cambios','Change history')}>{detailLoading?<PanelListSkeleton compacto rows={3} className="mt-2" />:history.length?<ul className="mt-2 space-y-1 text-sm">{history.map(item=><li key={item.actionId} className="break-words text-[#52627a]"><span className="font-semibold text-[#162543]">{actionLabel[item.action]}</span> · {new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'}).format(new Date(item.at))}</li>)}</ul>:<p className="mt-2 text-sm text-[#52627a]">{t('Sin cambios registrados desde el directorio.','No changes recorded from the directory yet.')}</p>}</FilaPlegable>}
   </form>
  </ProModal>}
 </section>;
}
