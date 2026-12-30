'use client';
import {BarraDeLista} from '@/components/ui/barra-de-lista';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {useHasRoute} from './use-has-route';
import {ProRecordCard} from './record-card';
import {ProSectionActions} from './section-actions';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {ReceiptText} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {CardActionsMenu} from '@/components/dashboard/card-actions-menu';
import {Modal} from '@/components/ui/modal';
import {useAppDialog} from '@/hooks/use-app-dialog';
import type {InvoiceManagement} from '@/lib/pro/invoice-management';
import {PaymentOverview} from './payment-overview';
import {PaymentReceiptsWorkspace} from './payment-receipts';
import {InvoiceDocumentSettings} from './invoice-document-settings';
import {InvoiceRecurrenceWorkspace} from './invoice-recurrence-workspace';
import type {InvoiceDraft} from '@/lib/pro/invoice-drafts';
import {proMoney} from '@/lib/pro/money';
import {readableTitle} from '@/lib/pro/readable-title';
import {pushProParams,replaceProParams,navigatePro,closeProStep} from '@/lib/pro/navigation';
import {InvoiceIssuerSettings} from './invoice-issuer-settings';
import {InvoiceDetailEditor} from './invoice-detail-editor';
import {ServicePackageManager} from './service-packages';
import {InvoiceDraftEditor} from './invoice-draft';
import {ProSearchField} from './search-field';
import {useProSearchParams} from './use-pro-search-params';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';

type DraftRow=InvoiceManagement&{id:string;title:string;receiver:string;client:string;clientId:string;work:string|null;quote:string|null;totalCents:number;createdAt:string;updatedAt:string};
export function InvoiceWorkspace(){
 const has=useHasRoute(),en=useLocale()==='en',params=useProSearchParams(),search=params.get('buscarFactura')??'',query=search.trim(),draftId=params.get('factura'),archived=params.get('archivadas')==='1';
 const t=useCallback((es:string,eng:string)=>en?eng:es,[en]);
 const [refresh,setRefresh]=useState(0),[actionBusy,setActionBusy]=useState(''),[notice,setNotice]=useState('');
 const {confirm,dialogNode}=useAppDialog(),actionLock=useRef(false),copies=useRef(new Map<string,{action:'duplicate';id:string;revision:number;managementRevision:number;requestId:string}>());
 const [selected,setSelected]=useState<InvoiceManagement|null>(null),[selectionLoading,setSelectionLoading]=useState(false),[selectionError,setSelectionError]=useState('');
 useEffect(()=>{let alive=true;const timer=setTimeout(()=>{setSelected(null);setSelectionError('');if(!draftId||draftId==='nueva'){setSelectionLoading(false);return;}setSelectionLoading(true);void fetch('/api/pro/invoice-management?'+new URLSearchParams({id:draftId}),{cache:'no-store'}).then(async response=>{if(!response.ok)throw Error(t('No se pudo comprobar el cobro.','Could not check the invoice.'));const body=await response.json();if(alive)setSelected(body);}).catch(e=>{if(alive)setSelectionError((e as Error).message);}).finally(()=>{if(alive)setSelectionLoading(false);});},0);return()=>{alive=false;clearTimeout(timer);};},[draftId,refresh,t]);
 const listKey=(archived?'1':'0')+'|'+query;
 const [rows,setRows]=useState<DraftRow[]>([]),[cursor,setCursor]=useState<string|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[dataQuery,setDataQuery]=useState(listKey),[retryAfter,setRetryAfter]=useState('');
 const pending=dataQuery!==listKey;
 const sequence=useRef(0),busy=useRef(false);
 const setSearch=(value:string)=>replaceProParams({buscarFactura:value||null});
 const invalidate=useCallback(()=>{sequence.current++;},[]);
  const [settledKey,setSettledKey]=useState<string|null>(null),shownKey=useRef<string|null>(null);
 const load=useCallback(async(after='')=>{
  const token=++sequence.current;busy.current=true;setDataQuery(listKey);setLoading(true);setError('');setRetryAfter(after);
  try{
   const response=await fetch('/api/pro/invoice-management?'+new URLSearchParams({q:query,after,archived:archived?'1':'0'}),{cache:'no-store'}),body=await response.json();
   if(!response.ok)throw Error(t('No se pudieron cargar los cobros. Intente nuevamente.','Could not load invoices. Please try again.'));
   if(token!==sequence.current)return;
   setRows(old=>after?[...old,...(body.rows as DraftRow[]).filter(row=>!old.some(item=>item.id===row.id))]:body.rows);setCursor(body.nextCursor);setSettledKey(listKey);
  }catch(e){if(token===sequence.current)setError(e instanceof TypeError?t('Revise su conexión e intente nuevamente.','Check your connection and try again.'):(e as Error).message);}
  finally{if(token===sequence.current){busy.current=false;setLoading(false);}}
 },[query,t,archived,listKey]);
 useEffect(()=>{const timer=setTimeout(()=>{if(shownKey.current!==listKey){shownKey.current=listKey;setRows([]);setCursor(null);}void load();},300);return()=>{clearTimeout(timer);invalidate();};},[load,invalidate,refresh,listKey]);
 function saved(draft:InvoiceDraft){
  setSelected(old=>old?.id===draft.id?{...old,revision:draft.revision}:old);
  const fold=(value:string)=>value.toLowerCase().replace(/[áéíóúüñ]/g,letter=>({'á':'a','é':'e','í':'i','ó':'o','ú':'u','ü':'u','ñ':'n'})[letter]!);
  setRows(old=>old.map(row=>row.id===draft.id?{...row,title:draft.title,receiver:draft.receiver.name,totalCents:draft.totalCents,updatedAt:draft.updatedAt,revision:draft.revision}:row).filter(row=>fold([row.title,row.receiver,row.client,row.work,row.quote].filter(Boolean).join(' ')).includes(fold(query.trim()))));
 }
 async function manage(row:InvoiceManagement,action:'archive'|'restore'|'duplicate'){
  if(actionLock.current)return;
  if(action==='archive'&&!(await confirm({title:t('¿Archivar este cobro?','Archive this invoice?'),description:t('Podrá restaurarlo. No se elimina.','You can restore it. It is not deleted.'),confirmLabel:t('Archivar cobro','Archive invoice')})).confirmed)return;
  actionLock.current=true;setActionBusy(row.id);setError('');setNotice('');setRetryAfter('');
  const base={id:row.id,revision:row.revision,managementRevision:row.managementRevision};
  const payload=action==='duplicate'?(copies.current.get(row.id)??{...base,action,requestId:crypto.randomUUID()}):{...base,action};
  if(payload.action==='duplicate')copies.current.set(row.id,payload);
  try{const response=await fetch('/api/pro/invoice-management',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),body=await response.json();if(!response.ok){if(response.status===409&&action==='duplicate')copies.current.delete(row.id);throw Error(response.status===409?t('El cobro cambió. Actualice la lista antes de repetir.','The invoice changed. Refresh the list before retrying.'):t('No se pudo completar la acción.','Could not complete the action.'));}
   if(action==='duplicate'){copies.current.delete(row.id);pushProParams({factura:body.id,detalleFactura:null});setNotice(t('Copia independiente creada. No registra deuda ni mueve inventario.','Independent copy created. It does not create debt or move stock.'));}
   else setNotice(action==='archive'?t('Cobro archivado.','Invoice archived.'):t('Cobro restaurado.','Invoice restored.'));
   setRefresh(value=>value+1);
  }catch(e){setError(e instanceof TypeError?t('No se pudo confirmar la acción. Intente de nuevo.','Could not confirm the action. Try again.'):(e as Error).message);}finally{actionLock.current=false;setActionBusy('');}
 }
 function actions(row:InvoiceManagement){return <div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" disabled={!!actionBusy} onClick={()=>void manage(row,row.archived?'restore':'archive')}>{row.archived?t('Restaurar','Restore'):t('Archivar','Archive')}</Button><Button type="button" variant="secondary" disabled={!!actionBusy} onClick={()=>void manage(row,'duplicate')}>{t('Duplicar cobro','Duplicate invoice')}</Button><a href={'/api/pro/invoice-print?'+new URLSearchParams({id:row.id,...(en?{lang:'en'}:{})})} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-[#e5e7eb] px-4 text-sm font-semibold">{t('Imprimir','Print')}</a></div>;}
 if(params.get('recurrencias')==='1'&&has('invoice-recurrence'))return <div className="space-y-4"><Button type="button" variant="secondary" onClick={()=>closeProStep('recurrencias','recurrentesQ','recurrente')}>{t('Volver a Cobros','Back to invoices')}</Button><InvoiceRecurrenceWorkspace/></div>;
 const draftTabs=<div role="group" aria-label={t('Mostrar cobros','Show invoices')}><StatusFilterTabs tabs={[{id:'active'},{id:'archived'}]} value={archived?'archived':'active'} onChange={value=>replaceProParams({archivadas:value==='archived'?'1':null})} labelFor={value=>value==='archived'?t('Archivados','Archived'):t('Activos','Active')} variant="pills" limpiable={false}/></div>;
 const searchField=<ProSearchField label={t('Buscar cobros','Search invoices')} placeholder={t('Buscar por cliente, cotización o trabajo','Search by customer, quote or project')} value={search} onChange={setSearch}/>;
 // The list bar of the visual contract at every width: ONE main action, the filter, the search. The rest of the actions
 // stay in the header's «…».
 return <section data-pro-invoice-list className="space-y-4" aria-label={t('Cobros','Invoices')}>
  <h2 className="sr-only">{t('Cobros','Invoices')}</h2>
  <BarraDeLista subtitulo={t('Prepare un cobro o termine los que dejó empezados.','Prepare an invoice or finish the ones you started.')}
   accion={{etiqueta:t('Nuevo cobro','New invoice'),onClick:()=>pushProParams({factura:'nueva',detalleFactura:'1'}),atributos:{'data-pro-write':'finance.write'}}} filtro={draftTabs}/>
  <ProSectionActions><CardActionsMenu label={t('Opciones de cobros','Billing options')} placement="down" triggerClassName="h-11 w-11 border-0 hover:border-transparent" actions={[{label:t('Configurar emisor','Your business on invoices'),onClick:()=>pushProParams({emisor:'1'})},{label:t('Configurar documentos','Document settings'),onClick:()=>pushProParams({configDocumento:'1'})},...(has('invoice-recurrence')?[{label:t('Cobros recurrentes','Recurring invoices'),onClick:()=>pushProParams({recurrencias:'1'})}]:[]),{label:t('Recibos de pagos','Payment receipts'),onClick:()=>pushProParams({recibos:'1'})}]}/></ProSectionActions>
  {notice&&<p role="status" className="text-sm text-green-800">{notice}</p>}
  {searchField}
  <p className="text-[13px] leading-5 text-[#68778d]">{t('Son para su control y para enviar a su cliente. No son comprobantes fiscales.','For your own records and to send to your customer. They are not tax invoices.')}</p>
  {error&&!pending&&<div role="alert" className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><p>{error}</p><Button variant="secondary" disabled={loading} onClick={()=>void load(retryAfter)}>{t('Reintentar','Retry')}</Button></div>}
  {pending||loading&&!rows.length&&settledKey!==listKey?<PanelListSkeleton compacto rows={3} className="py-8" />:!error&&!rows.length&&!cursor?<PanelEmptyState icon={ReceiptText} title={query?t('No hay cobros para esta búsqueda.','No invoices match this search.'):archived?t('No hay cobros archivados.','There are no archived invoices.'):t('Todavía no tiene cobros.','You have no invoices yet.')}
   action={query?<Button variant="secondary" onClick={()=>{setSearch('');replaceProParams({buscarFactura:null});}}>{t('Ver todos los cobros','View all invoices')}</Button>:archived?<Button variant="secondary" onClick={()=>replaceProParams({archivadas:null})}>{t('Ver cobros activos','View active invoices')}</Button>:<Button variant="secondary" onClick={()=>navigatePro('quotes')}>{t('Cobrar una cotización','Invoice a quote')}</Button>}/>:null}
  <div className="space-y-2">{(!pending?rows:[]).map(row=><ProRecordCard key={row.id} icon={ReceiptText} title={readableTitle(row.title,en)} subtitle={row.client}
   amount={proMoney(row.totalCents/100)} meta={<>{row.receiver!==row.client&&<span className="block max-sm:hidden">{t('Cliente: ','Recipient: ')}{row.receiver}</span>}{row.work&&<span className="block max-sm:hidden">{t('Proyecto: ','Project: ')}{row.work}</span>}{row.quote&&<span className="block max-sm:hidden">{t('Cotización: ','Quote: ')}{row.quote}</span>}<span className="block">{t('Actualizado ','Updated ')}{new Intl.DateTimeFormat(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',dateStyle:'medium'}).format(new Date(row.updatedAt))}</span></>}
   onOpen={()=>pushProParams({factura:row.id})} openLabel={t('Editar cobro','Edit invoice')} openAriaLabel={t('Editar cobro: ','Edit invoice: ')+row.title}
   actionsLabel={t('Opciones del cobro: ','Invoice options: ')+row.title} actions={actionBusy?[]:[
    {label:row.archived?t('Restaurar','Restore'):t('Archivar','Archive'),onClick:()=>void manage(row,row.archived?'restore':'archive')},
    {label:t('Duplicar cobro','Duplicate invoice'),onClick:()=>void manage(row,'duplicate')},
    {label:t('Imprimir','Print'),onClick:()=>{window.open('/api/pro/invoice-print?'+new URLSearchParams({id:row.id,...(en?{lang:'en'}:{})}),'_blank','noopener,noreferrer');}}
   ]}/>)}</div>
  {cursor&&!pending&&<Button variant="secondary" disabled={loading||!!error||search.trim()!==query} onClick={()=>{if(!busy.current)void load(cursor);}}>{t('Ver más cobros','Show more invoices')}</Button>}
  {params.get('configDocumento')==='1'&&<InvoiceDocumentSettings/>}
  {params.get('configDocumento')!=='1'&&params.get('emisor')==='1'&&<InvoiceIssuerSettings/>}
  {params.get('configDocumento')!=='1'&&params.get('emisor')!=='1'&&draftId==='nueva'&&<InvoiceDetailEditor key="direct-new" onCreated={()=>setRefresh(value=>value+1)}/>}
  {params.get('configDocumento')!=='1'&&params.get('emisor')!=='1'&&draftId&&draftId!=='nueva'&&(selectionLoading||selectionError||!selected||selected.id!==draftId?<Modal closeLabel={t('Cerrar diálogo','Close dialog')} title={t('Cobro','Invoice')} ariaLabel={t('Cobro','Invoice')} onClose={()=>closeProStep('factura','detalleFactura')} mobilePresentation="fullscreen"><p role={selectionError?'alert':'status'}>{selectionError||t('Comprobando cobro…','Checking invoice…')}</p>{selectionError&&<Button type="button" onClick={()=>setRefresh(value=>value+1)}>{t('Reintentar','Retry')}</Button>}</Modal>:selected.archived&&params.get('pagosFactura')!==draftId?<Modal closeLabel={t('Cerrar diálogo','Close dialog')} title={t('Cobro archivado','Archived invoice')} ariaLabel={t('Cobro archivado','Archived invoice')} onClose={()=>closeProStep('factura','detalleFactura')} mobilePresentation="fullscreen"><p className="mb-4 text-sm">{t('Restaure el cobro para editarlo.','Restore the invoice to edit it.')}</p>{actions(selected)}<Button type="button" variant="secondary" onClick={()=>pushProParams({pagosFactura:selected.id})}>{t('Pagos del cobro','Invoice payments')}</Button></Modal>:<InvoiceDraftEditor key={draftId} known={selected} onSaved={saved}/>)}
  <PaymentReceiptsWorkspace/>
  <PaymentOverview/>
  <ServicePackageManager/>
  {dialogNode}
 </section>;
}
