'use client';
import {PRO_EINVOICE_VISIBLE} from '@/lib/pro/einvoice-switch';
import {FilaPlegable,abrirFilasDe} from '@/components/ui/fila-plegable';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {DIRECT_INVOICE_PENDING,FlowNext,ReviewRequest,WhatsAppSend} from './field-flow';
import {ProMoreOptions,useIsSmallPhone} from './pro-phone-kit';
import {proPhone} from '@/lib/pro/phone';
import {OverAgreed} from './over-agreed';
import {JobCustomerBalance} from './job-customer-balance';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore,type FormEvent} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {Button} from '@/components/ui/button';
import {Banknote,ChevronRight,ListChecks} from 'lucide-react';
import {CardActionsMenu} from '@/components/dashboard/card-actions-menu';
import {TOOLS_ROW,TOOLS_ROW_ICON} from '@/lib/pro/tools-catalog';
import {Modal} from '@/components/ui/modal';
import {useAppDialog} from '@/hooks/use-app-dialog';
import {InvoicePayments} from './invoice-payments';
import {InvoiceEinvoice} from './invoice-einvoice';
import {EinvoiceGate} from './einvoice-gate';
import {InvoiceDelivery} from './invoice-delivery';
import {InvoicePaymentLinkStep} from './payment-link-panel';
import {useProModuleShown} from './coming-soon-gate';
import {InvoiceDetailEditor} from './invoice-detail-editor';
import type {InvoiceManagement} from '@/lib/pro/invoice-management';
import {InvoiceArchiveGate} from './invoice-archive-gate';
import {InvoiceReceiverFields} from './invoice-receiver-fields';
import {InvoicePreparationFields} from './invoice-preparation-fields';
import {emptyInvoicePreparation,invoicePreparationSchema} from '@/lib/pro/invoice-preparation';
import {CatalogSelect} from './catalog-select';
import {useProSearchParams} from './use-pro-search-params';
import {closeProStep,pushProParams,replaceProParams} from '@/lib/pro/navigation';
import {inputCents} from '@/lib/pro/client-operations';
import {proMoney} from '@/lib/pro/money';
import type {Client} from '@/lib/pro/business';
import {invoiceReceiverSchema} from '@/lib/pro/invoice-drafts';
import type {InvoiceDraft,InvoiceSource,InvoiceSourceKind,InvoiceReceiver} from '@/lib/pro/invoice-drafts';
import {formatQuantity} from '@/lib/pro/allowances';
import {PanelListSkeleton} from '@/components/ui/content-loading';

// Several «Prepare invoice draft» actions can be mounted at once (job dialog,
// customer card, each connected quote). Only one may render the URL's editor:
// the action named by `facturaOrigen`, or, for an existing draft opened without
// an origin (billing, payment plan), the first action mounted. Round 7B bug 6.
const editorClaims:symbol[]=[];const claimListeners=new Set<()=>void>();
function claimEditor(token:symbol){editorClaims.push(token);for(const listener of claimListeners)listener();return()=>{const index=editorClaims.indexOf(token);if(index>=0)editorClaims.splice(index,1);for(const listener of claimListeners)listener();};}
function subscribeClaims(listener:()=>void){claimListeners.add(listener);return()=>{claimListeners.delete(listener);};}
export function invoiceOrigin(kind:InvoiceSourceKind,sourceId:string){return kind+':'+sourceId;}
export function InvoiceDraftAction({kind,sourceId,disabled=false,secondary=true,editorOnly=false}:{kind:InvoiceSourceKind;sourceId:string;disabled?:boolean;secondary?:boolean;/** The button lives elsewhere (the project summary): only the editor opens from here. */editorOnly?:boolean}){
 const [token]=useState(()=>Symbol('invoice-action'));
 useEffect(()=>claimEditor(token),[token]);
 const first=useSyncExternalStore(subscribeClaims,()=>editorClaims[0]===token,()=>false);
 const en=useLocale()==='en',params=useProSearchParams(),simple=useTranslations('ProSimple');
 // On a deep reload the parent portal is appended after its children. Mount
 // the editor on the next task so it stays above the quote/job dialog.
 const [parentMounted,setParentMounted]=useState(false);
 useEffect(()=>{const timer=setTimeout(()=>setParentMounted(true),0);return()=>clearTimeout(timer);},[]);
 const origin=invoiceOrigin(kind,sourceId),requestedOrigin=params.get('facturaOrigen'),mine=requestedOrigin?requestedOrigin===origin:first;
 const trigger=<Button variant="secondary" disabled={disabled} onClick={()=>pushProParams({factura:'nueva',facturaOrigen:origin})}>{en?'Prepare invoice draft':'Preparar cobro'}</Button>;
 return <>{editorOnly?null:secondary?<FilaPlegable montada titulo={simple('invoiceOptional')} atributos={{'data-invoice-options':''}}><div className="mt-3">{trigger}</div></FilaPlegable>:trigger}
 {parentMounted&&mine&&params.get('factura')&&<InvoiceDraftEditor key={kind+':'+sourceId} kind={kind} sourceId={sourceId}/>}</>;
}
type DraftEditorProps={known?:InvoiceManagement|null;kind?:InvoiceSourceKind;sourceId?:string;onSaved?:(draft:InvoiceDraft)=>void};
export function InvoiceDraftEditor(props:DraftEditorProps){const params=useProSearchParams(),id=params.get('factura')??'nueva';if(id!=='nueva'&&params.get('pagosFactura')===id)return <InvoicePayments id={id}/>;if(id!=='nueva'&&params.get('fiscalFactura')===id)return <EinvoiceGate><InvoiceEinvoice id={id}/></EinvoiceGate>;if(id!=='nueva'&&params.get('cobroFactura')===id)return <InvoicePaymentLinkStep id={id}/>;return <InvoiceArchiveGate id={params.get('factura')??'nueva'} known={props.known}>{onCreated=>params.get('detalleFactura')==='1'?<InvoiceDetailEditor onSaved={props.onSaved}/>:<InvoiceDraftForm {...props} onCreated={onCreated}/>}</InvoiceArchiveGate>;}
function InvoiceDraftForm({kind='work',sourceId='',onSaved,onCreated}:DraftEditorProps&{onCreated:(id:string)=>Promise<void>}){
 const en=useLocale()==='en',params=useProSearchParams(),id=params.get('factura')||'nueva';
 const linksShown=useProModuleShown('online_payments');
 const t=useCallback((es:string,eng:string)=>en?eng:es,[en]);
 const {confirm,dialogNode}=useAppDialog();
 const [source,setSource]=useState<InvoiceSource|null>(null),[draft,setDraft]=useState<InvoiceDraft|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[saving,setSaving]=useState(false),[dirty,setDirty]=useState(false),[notice,setNotice]=useState('');
 const small=useIsSmallPhone();
 const [receiver,setReceiver]=useState<InvoiceReceiver>({name:'',identification:'',email:'',phone:'',address:''}),[title,setTitle]=useState(''),[notes,setNotes]=useState(''),[client,setClient]=useState<Client>();
 const [preparation,setPreparation]=useState(emptyInvoicePreparation),[preparationError,setPreparationError]=useState('');
 const request=useRef(0),lock=useRef(false),revision=useRef(0),clientRequest=useRef(0);
 const [receiverLoading,setReceiverLoading]=useState(false);
 async function chooseClient(row:Client|undefined){const token=++clientRequest.current;setClient(row);setDirty(true);setError('');if(!row){setReceiverLoading(false);return;}setReceiverLoading(true);try{const response=await fetch('/api/pro/client-fiscal?'+new URLSearchParams({clientId:row.id}),{cache:'no-store'}),body=await response.json();if(!response.ok)throw Error(t('No se pudieron cargar los datos para cobros del cliente. Vuelva a seleccionarlo.','Could not load customer invoice details. Select the customer again.'));if(token===clientRequest.current)setReceiver({...body.receiver,phone:proPhone(body.receiver.phone)});}catch(e){if(token===clientRequest.current){setClient(undefined);setError((e as Error).message);}}finally{if(token===clientRequest.current)setReceiverLoading(false);}}
 const invalidate=useCallback(()=>{request.current++;},[]);
 const load=useCallback(async(after='')=>{
  const sequence=++request.current;setLoading(true);setError('');
  try{
   const query=id==='nueva'?new URLSearchParams({kind,sourceId}):new URLSearchParams({id,after});
   const response=await fetch('/api/pro/invoice-drafts?'+query,{cache:'no-store'}),body=await response.json();if(!response.ok)throw Error(t('No se pudo abrir el cobro. Revise que el origen y el cliente sigan disponibles.','Could not open the invoice. Check that the source and customer are available.'));if(sequence!==request.current)return;
   if(body.source){
    if(body.existingId){replaceProParams({factura:body.existingId});return;}
    setPreparation({...emptyInvoicePreparation(),...body.issuerDefaults,...body.preparationDefaults});setPreparationError('');setSource(body.source);setReceiver({...body.source.receiver,phone:proPhone(body.source.receiver.phone)});setTitle(body.source.title);setNotes(body.defaultNotes??'');setDirty(false);
   }else{
    const next:InvoiceDraft=body.draft;
    if(after&&revision.current!==next.revision)throw Error(t('El cobro cambió. Vuelva a abrirlo para ver sus registros.','The invoice changed. Reopen it to see its records.'));
    revision.current=next.revision;
    setDraft(old=>after&&old?{...next,materials:[...old.materials,...next.materials.filter(row=>!old.materials.some(item=>item.entryId===row.entryId))]}:next);
    if(!after){setPreparation(next.preparation??emptyInvoicePreparation());setPreparationError('');setReceiver({...next.receiver,phone:proPhone(next.receiver.phone)});setTitle(next.title);setNotes(next.notes);setDirty(false);}
    return next;
   }
  }catch(e){if(sequence===request.current)setError((e as Error).message);}
  finally{if(sequence===request.current)setLoading(false);}
 },[id,kind,sourceId,t]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>{clearTimeout(timer);invalidate();};},[load,invalidate]);
 async function close(){
  if(saving)return;
  if(dirty){const answer=await confirm({tone:'discard',title:t('¿Salir sin guardar?','Leave without saving?'),description:t('Los cambios de este formulario todavía no se han guardado.','Changes in this form have not been saved yet.'),confirmLabel:t('Salir sin guardar','Leave without saving')});if(!answer.confirmed)return;}
  closeProStep('factura','facturaOrigen');
 }
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(lock.current||loading||receiverLoading||error||!source&&!draft)return;
  const recipient=invoiceReceiverSchema.safeParse(receiver);if(!recipient.success){setPreparationError(t('Revise los datos del receptor.','Check recipient details.'));const key=String(recipient.error.issues[0].path[0]??'name'),field=document.querySelector<HTMLInputElement>(`#pro-invoice-draft [data-receiver-field="${key}"]`);abrirFilasDe(field);field?.focus();return;}
  const checked=invoicePreparationSchema.safeParse(preparation);
  if(!checked.success){setPreparationError(t('Revise las condiciones: una fecha válida y, para crédito, un plazo de 1 a 3650 días. Compruebe también el correo y el código de actividad de su negocio.','Check the terms: a valid date and, for credit, a term of 1–3650 days. Also check issuer email and activity code.'));return;}
  setPreparationError('');
  const values=new FormData(event.currentTarget);
  const payload:Record<string,unknown>=draft?{action:'update',id:draft.id,revision:draft.revision}:{action:'create',kind,sourceId,clientId:source?.clientId??client?.id,fingerprint:source?.fingerprint};
  if(!draft&&source?.totalCents===null){const amount=inputCents(String(values.get('total')||''));if(amount===null){setError(t('Defina un total válido para este cobro.','Set a valid total for this invoice.'));return;}payload.manualTotalCents=amount;}
  await mutate({...payload,title,notes,receiver:recipient.data,preparation:checked.data});
 }
 async function mutate(payload:Record<string,unknown>){
  if(lock.current)return;lock.current=true;setSaving(true);setError('');setNotice('');
  try{
   const response=await fetch('/api/pro/invoice-drafts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),body=await response.json();
   if(!response.ok)throw Error(response.status===409?t('El cobro o su origen cambiaron. Vuelva a abrirlo antes de guardar.','The invoice or source changed. Reopen it before saving.'):body.reason==='credit_notes'?t('El total no puede quedar por debajo de los pagos y las notas de crédito aplicados. Revierta primero la aplicación que desea corregir.','The total cannot be lower than applied payments and credit notes. Revert the application you want to correct first.'):body.reason==='emitted'?t('Este cobro ya se emitió como comprobante electrónico y quedó bloqueado. Para corregirlo emita una nota de crédito.','This invoice was already issued as an electronic document and is locked. Issue a credit note to correct it.'):body.reason==='applied_payments'?t('El total no puede ser menor que los pagos aplicados. Revise las aplicaciones antes de reducirlo.','The total cannot be lower than applied payments. Review applications before reducing it.'):t('No se pudo guardar. Revise el cliente y los datos del cobro.','Could not save. Check the customer and invoice details.'));
   setDirty(false);setNotice(t('Cobro guardado. Todavía no se ha enviado.','Invoice saved. It has not been sent yet.'));
   if(id==='nueva'){await onCreated(body.id);replaceProParams({factura:body.id});}else {const saved=await load();if(saved)onSaved?.(saved);}
  }catch(e){setError(e instanceof TypeError?t('No pudimos confirmar el resultado. Reabra este origen para recuperar su cobro.','We could not confirm the result. Reopen this source to recover its invoice.'):(e as Error).message);}finally{lock.current=false;setSaving(false);}
 }
 const content=draft??source;
 // One fixed button on phones: «Guardar borrador» while there is something to save; a saved draft offers what comes next.
 const listoParaEnviar=small&&!!draft&&!dirty;
 function irAEnviar(){const share=document.querySelector('[data-pro-invoice-share]');share?.scrollIntoView({behavior:'smooth',block:'start'});share?.querySelector<HTMLElement>('button:not(:disabled),a[href]')?.focus({preventScroll:true});}
 const money=(cents:number)=>proMoney(cents/100);
 function receiverField(key:keyof InvoiceReceiver,label:string,type='text',required=false){
  return <label className="block text-sm font-medium text-[#374151]">{label}<span className="mt-1 block font-normal"><Input autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label={label} type={type} required={required} maxLength={key==='address'?500:key==='phone'?30:key==='identification'?40:key==='email'?254:160} value={receiver[key]} onChange={e=>{setReceiver(old=>({...old,[key]:e.target.value}));setError('');setPreparationError('');setDirty(true);}}/></span></label>;
 }
 return <><Modal title={t('Cobro','Invoice')} ariaLabel={t('Cobro','Invoice')} onClose={()=>void close()} closeLabel={t('Cerrar','Close')} mobilePresentation="fullscreen" accionCabecera={draft&&(PRO_EINVOICE_VISIBLE||linksShown)?<CardActionsMenu label={t('Más opciones del cobro','More invoice options')} placement="down" triggerClassName="h-11 w-11 border-0 hover:border-transparent" actions={dirty||loading||saving?[]:[...(PRO_EINVOICE_VISIBLE?[{label:t('Comprobante electrónico','Electronic document'),onClick:()=>pushProParams({fiscalFactura:draft.id})}]:[]),...(linksShown?[{label:t('Cobro en línea','Online payment'),onClick:()=>pushProParams({cobroFactura:draft.id})}]:[])]}/>:undefined} footer={content&&!source?.multipleWorks?listoParaEnviar?<Button type="button" data-pro-invoice-send className="min-w-0 flex-1" disabled={loading||saving} onClick={irAEnviar}>{t('Enviar al cliente','Send to customer')}</Button>:<Button type="submit" form="pro-invoice-draft" variant={draft&&!dirty?'secondary':undefined} disabled={loading||receiverLoading||saving||!!error||!draft&&!source?.clientId&&!client}>{saving?t('Guardando…','Saving…'):t('Guardar cobro','Save invoice')}</Button>:undefined} footerNotice={error?<p role="alert" className="text-sm text-red-700">{error}</p>:undefined}>
  <div className="space-y-4" data-invoice-draft="">
   {draft&&content&&<div data-pro-detail-head className="space-y-2 border-b border-[#e8edf3] pb-4"><span className="inline-block rounded-full bg-[#eaf7fb] px-3 py-1 text-xs font-bold text-[#00719a]">{t('Preparado','Prepared')}</span><h3 className="break-words text-xl font-bold">{title}</h3><p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="min-w-0 break-words text-[15px] font-semibold">{receiver.name}</span><span className="text-xl font-bold">{content.totalCents===null?t('Por definir','To be set'):money(content.totalCents)}</span></p></div>}
   {loading&&!content&&<PanelListSkeleton compacto rows={4}/>}
   {error&&<Button variant="secondary" disabled={loading||saving} onClick={()=>void load()}>{t('Volver a cargar','Reload')}</Button>}
   {receiverLoading&&<PanelListSkeleton compacto rows={3} />}{notice&&<p role="status" className="text-sm text-green-800">{notice}</p>}
   {content&&<>
    {source?.multipleWorks?<p role="alert" className="text-sm font-semibold text-red-700">{t('Esta cotización tiene varios trabajos. Prepare el cobro desde el proyecto correspondiente para elegir su importe y sus materiales.','This quote has several projects. Prepare the invoice from the relevant project to choose its amount and materials.')}</p>:null}
    {draft?.sourceChanged&&<div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
     <p>{draft.sourceAvailable?t('El origen cambió. Este cobro conserva los datos guardados; actualícelo para revisar los nuevos importes, materiales y abonos.','The source changed. This invoice retains its saved data; refresh to review new amounts, materials and payments.'):t('El origen ya no está disponible.','The source is no longer available.')}</p>
     {draft.sourceAvailable&&<Button variant="secondary" disabled={saving||loading||dirty||!!error||draft.sourceNeedsAmount} onClick={()=>void mutate({action:'refresh',id:draft.id,revision:draft.revision,fingerprint:draft.currentFingerprint})}>{t('Actualizar desde el origen','Refresh from source')}</Button>}
     {draft.sourceNeedsAmount&&<p>{t('Defina el importe acordado de este proyecto antes de actualizar el cobro. No se reutilizará automáticamente el total de una cotización compartida.','Set this project’s agreed amount before refreshing the invoice. A shared quote’s full amount will not be reused automatically.')}</p>}
     {dirty&&<p>{t('Guarde sus cambios antes de actualizar el origen.','Save your changes before refreshing the source.')}</p>}
    </div>}
    {(()=>{const job='workId' in content&&content.workId?content.workId:content.kind==='work'?content.sourceId:kind==='work'&&sourceId?sourceId:null;return job&&content.totalCents!==null?<OverAgreed workId={job} totalCents={content.totalCents} self={draft?.id}/>:null;})()}
    <dl className="space-y-2 rounded-2xl bg-[#f3f8fb] p-4 text-sm">
     <div>{t('Total del cobro: ','Invoice total: ')}<strong>{content.totalCents===null?t('Por definir','To be set'):money(content.totalCents)}</strong></div>
     {(draft?.kind==='direct'||draft?.editedDetail||content.basis!=='agreement')&&<div className="text-xs text-[#52627a]">{draft?.kind==='direct'?t('Cobro preparado con el cliente y las líneas guardadas.','Direct invoice prepared with the saved customer and lines.'):draft?.editedDetail?t('Importe calculado del detalle editado.','Amount calculated from edited details.'):content.basis==='quote'?t('Importes copiados de la cotización.','Amounts copied from the quote.'):t('Importe preparado manualmente.','Manually prepared amount.')}</div>}
     {!!content.paidCents&&<div>{t('Abonos del proyecto al preparar: ','Project payments when prepared: ')}{money(content.paidCents)}</div>}
     {content.balanceCents!==null&&!!content.paidCents&&<div>{t('Saldo del proyecto al preparar el cobro: ','Project balance when the invoice was prepared: ')}{money(content.balanceCents)}</div>}{(()=>{const job='workId' in content&&content.workId?content.workId:content.kind==='work'?content.sourceId:null;return job?<JobCustomerBalance key={job} workId={job}/>:null;})()}
     {content.materialCount>0&&<div>{t('Materiales utilizados: ','Used materials: ')}{content.materialCount} · {t('Costo: ','Cost: ')}{proMoney(content.materialCost)}</div>}
    </dl>
    {draft&&<FlowNext step={draft.balanceCents!==null&&draft.balanceCents<=0?"paid":"invoice"} pending={draft.kind==='direct'?DIRECT_INVOICE_PENDING:undefined}>{draft.balanceCents!==null&&draft.balanceCents<=0?<ReviewRequest clientId={draft.clientId}/>:<><Button data-flow-next-payment disabled={dirty||loading||saving} onClick={()=>pushProParams({pagosFactura:draft.id})}>{t('Registrar pago','Record payment')}</Button><WhatsAppSend clientId={draft.clientId} phone={draft.receiver.phone} template="invoice" vars={{monto:money(draft.totalCents)}}/></>}</FlowNext>}
    {draft&&<div className="space-y-2">
     <button type="button" className={TOOLS_ROW+' disabled:opacity-60'} disabled={dirty||loading||saving} onClick={()=>pushProParams({detalleFactura:'1'})}><span className={TOOLS_ROW_ICON}><ListChecks aria-hidden/></span><span className="min-w-0 flex-1 break-words">{t('Editar detalle de cobro','Edit invoice details')}</span><ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/></button>
     <button type="button" className={TOOLS_ROW+' disabled:opacity-60'} disabled={dirty||loading||saving} onClick={()=>pushProParams({pagosFactura:draft.id})}><span className={TOOLS_ROW_ICON}><Banknote aria-hidden/></span><span className="min-w-0 flex-1 break-words">{t('Pagos del cobro','Invoice payments')}</span><ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/></button>
     {dirty&&<p className="text-[13px] text-[#68778d]">{t('Guarde estos cambios antes de editar las líneas.','Save these changes before editing lines.')}</p>}
     {draft.editedDetail&&draft.kind!=='direct'&&<p className="text-[13px] text-[#68778d]">{t('Importe del origen guardado: ','Saved source amount: ')}{money(draft.editedDetail.sourceTotalCents)} · {t('El detalle editado se conserva al actualizar el origen.','Edited details are retained when refreshing the source.')}</p>}
     <div data-pro-invoice-share><InvoiceDelivery id={draft.id} blocked={dirty||loading||saving}/></div>
    </div>}
    {!source?.multipleWorks&&<ProMoreOptions label={t('Datos del cobro','Invoice data')} defaultOpen={!draft}><form id="pro-invoice-draft" onSubmit={save} className="space-y-4">
     <fieldset disabled={saving||loading||receiverLoading} className="space-y-4">
      <InvoicePreparationFields value={preparation} onChange={value=>{setPreparation(value);setPreparationError('');setDirty(true);}} error={preparationError} receiverId={receiver.identification}/>
      {!draft&&source&&!source.clientId&&<CatalogSelect kind="clients" value={client?.id??''} selected={client} label={t('Cliente guardado','Saved customer')} required onChange={row=>void chooseClient(row)}/>}
      <label className="block text-sm font-medium text-[#374151]">{t('Concepto del cobro','Invoice title')}<span className="mt-1 block font-normal"><Input aria-label={t('Concepto del cobro','Invoice title')} required maxLength={160} value={title} onChange={e=>{setTitle(e.target.value);setDirty(true);}}/></span></label>
      {receiverField('name',t('Nombre del receptor','Recipient name'),'text',true)}
      {!draft&&source?.totalCents===null&&<label className="block text-sm font-medium text-[#374151]">{t('Total previsto en colones','Expected total in CRC')}<span className="mt-1 block font-normal"><Input aria-label={t('Total previsto en colones','Expected total in CRC')} name="total" type="number" inputMode="decimal" min="0" max="100000000" step="0.01" required onChange={()=>setDirty(true)}/></span>{source.sharedQuote&&<span className="mt-1 block text-xs font-normal">{t('El presupuesto abarca varios trabajos. Indique solo el importe de este proyecto.','The quote covers several projects. Enter only this project’s amount.')}</span>}</label>}
      <FilaPlegable montada titulo={t('Identificación y contacto','Identification and contact')}><div className="mt-3 space-y-3"><InvoiceReceiverFields value={receiver} onChange={value=>{setReceiver(old=>({...old,...value}));setError('');setPreparationError('');setDirty(true);}}/><p className="text-xs text-[#68778d]">{t('Se guardan solo en este cobro; la ficha del cliente no se modifica.','Saved only in this invoice; the customer record is unchanged.')}</p></div></FilaPlegable>
      <label className="block text-sm font-medium text-[#374151]">{t('Notas del cobro (opcional)','Invoice notes (optional)')}<span className="mt-1 block font-normal"><Textarea aria-label={t('Notas del cobro (opcional)','Invoice notes (optional)')} maxLength={2000} value={notes} onChange={e=>{setNotes(e.target.value);setDirty(true);}} className="min-h-24"/></span></label>
     </fieldset>
    </form></ProMoreOptions>}
    {draft?.editedDetail&&<FilaPlegable montada titulo={<>{t('Detalle de cobro','Invoice details')} ({draft.editedDetail.lines.length})</>}><div className="mt-3 space-y-3">{draft.editedDetail.lines.map((line,index)=><p key={index} className="break-words text-sm">{line.description}<span className="block text-xs text-[#68778d]">{formatQuantity(line.quantity,en)} × {(()=>{const price=Number(line.unitPrice);return Math.abs(price*100-Math.round(price*100))<1e-6?proMoney(price,en):new Intl.NumberFormat(en?'en-US':'es-CR',{style:'currency',currency:'CRC',maximumFractionDigits:5}).format(price);})()}{PRO_EINVOICE_VISIBLE||line.cabys?<> · CABYS: {line.cabys||t('pendiente','pending')}</>:null}</span></p>)}</div></FilaPlegable>}
    {!!draft?.charges?.length&&<FilaPlegable montada titulo={<>{t('Otros cargos','Other charges')} ({draft.charges.length})</>}><div className="mt-3 space-y-3">{draft.charges.map((charge,index)=><p key={index} className="break-words text-sm">{charge.description}<span className="block text-xs text-[#68778d]">{charge.mode==='amount'?proMoney(Number(charge.value)):charge.value+'% '+t('sobre ','of ')+proMoney(Number(charge.base))}{charge.thirdParty?' · '+charge.thirdParty.name:''}</span></p>)}<p className="text-xs text-[#68778d]">{t('Incluidos en el total. Puede modificarlos en Editar detalle de cobro.','Included in the total. Change them in Edit invoice details.')}</p></div></FilaPlegable>}
    {content.lines.length>0&&<FilaPlegable montada titulo={<>{draft?.editedDetail?t('Detalle del origen','Source details'):t('Detalle reutilizado','Reused details')} ({content.lines.length})</>}><div className="mt-3 space-y-3">{content.lines.map((line,index)=><p key={index} className="break-words text-sm">{line.description}<span className="block text-[#52627a]">{formatQuantity(line.quantity,en)} × {proMoney(line.unitAmount)}</span></p>)}<p className="text-xs text-[#68778d]">{t('Detalle tomado del origen.','Details taken from the source.')}</p></div></FilaPlegable>}
    {draft&&draft.materialCount>0&&<FilaPlegable montada titulo={<>{t('Materiales del cobro','Invoice materials')} ({draft.materialCount})</>}><div className="mt-3 space-y-3">{draft.materials.map(material=><p key={material.entryId} className="break-words text-sm">{material.name} · {formatQuantity(material.quantity,en)}<span className="block text-xs text-[#68778d]">{t('Costo unitario: ','Unit cost: ')}{proMoney(material.unitCost)}</span></p>)}{draft.nextCursor&&<Button variant="secondary" disabled={loading||saving} onClick={()=>void load(draft.nextCursor!)}>{t('Ver más materiales','Show more materials')}</Button>}</div></FilaPlegable>}
   </>}
   <p className="text-[13px] leading-5 text-[#68778d]">{t('Documento para su control y para su cliente. No es un comprobante fiscal ni registra dinero recibido.','A document for you and your customer. It is not a tax invoice and does not record money received.')}</p>
  </div>
 </Modal>{dialogNode}</>;
}
