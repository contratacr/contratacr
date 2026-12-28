'use client';
import type {ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {CheckSquare,Clock,FileText,FolderOpen,NotebookPen,Receipt,ScrollText,Wallet,type LucideIcon} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {proMoney} from '@/lib/pro/money';
import {proCount} from '@/lib/pro/plural';
import {FlowSteps,ReviewRequest,WhatsAppSend} from './field-flow';
import {ProQuickContact} from './pro-phone-kit';
import {ProRecordCard} from './record-card';
import {useFacts,usePart} from './work-overview';

type Section='estimates'|'tasks'|'time'|'files'|'updates'|'costs'|'invoices'|'notes';
/**
 * The open project in «Modo sencillo»: what to do now (one button), how to reach the customer, how the money stands and
 * where each thing is. Everything else of the project waits in one closed row, so nothing is lost and nothing repeats.
 */
export function SimpleJobSummary({workId,clientId,dated,startLabel,cancelled,completed,disabled,problem,onOpen,onDates,onFinish,onAgreement,onPayment,children}:{
 workId:string;clientId?:string|null;dated:boolean;/** The date of the visit, for the reminder. */startLabel?:string;cancelled:boolean;completed:boolean;disabled:boolean;problem?:string;
 onOpen:(view:Section)=>void;onDates:()=>void;onFinish:()=>void;onAgreement:()=>void;onPayment:()=>void;children:ReactNode;
}){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const header=useFacts(workId),client=usePart(workId,'client'),finance=usePart(workId,'finance'),open=usePart(workId,'open');
 const facts=header.facts,f=finance.data,o=open.data,c=client.data?.client,money=(cents:number)=>proMoney(cents/100,en);
 const accepted=facts?.estimateAccepted===true,waiting=(o?.quotesWaiting??0)>0,balance=f?.balanceCents??0,settled=f?.agreedCents!=null&&balance<=0;
 const failed=(header.failed&&!facts)||(finance.failed&&!f)||(open.failed&&!o);
 const ready=!!facts&&!!f&&!!o;
 const step:{text:string;label?:string;act?:()=>void;name:string}=
  cancelled?{name:'cancelled',text:t('Este proyecto está cancelado.','This project is cancelled.')}
  :completed&&f?.agreedCents===null?{name:'amount',text:t('El trabajo está terminado. Anote cuánto acordó con el cliente para llevar el cobro.','The work is finished. Record the agreed amount to keep track of the payment.'),label:t('Anotar importe','Record amount'),act:onAgreement}
  :completed&&balance>0?{name:'collect',text:t('El trabajo está terminado. Cuando reciba el dinero, anótelo aquí y podrá dar un recibo.','The work is finished. When you receive the money, record it here and you can give a receipt.'),label:t('Registrar pago','Record payment'),act:onPayment}
  :completed?{name:'done',text:t('El trabajo está terminado y no hay saldo pendiente.','The work is finished and nothing is owed.')}
  :!accepted&&facts?.estimateAwaitingContinue?{name:'estimates',text:t('El cliente aceptó la cotización. Continúela en este proyecto.','The customer accepted the quote. Continue it into this project.'),label:t('Revisar cotización aceptada','Review accepted quote'),act:()=>onOpen('estimates')}
  :!accepted&&waiting&&!dated?{name:'waiting',text:t('El cliente ya tiene la cotización. Falta su respuesta.','The customer has the quote. Their answer is pending.'),label:t('Ver cotización','View quote'),act:()=>onOpen('estimates')}
  :!accepted&&!dated?{name:'estimates',text:t('Prepare la cotización y envíesela a su cliente.','Prepare the quote and send it to your customer.'),label:t('Ir a las cotizaciones','Go to quotes'),act:()=>onOpen('estimates')}
  :!dated?{name:'dates',text:t('El cliente aceptó la cotización. Póngale fecha al trabajo.','The customer accepted the quote. Set the date of the work.'),label:t('Poner fecha','Set date'),act:onDates}
  :{name:'finish',text:t('Cuando termine el trabajo, márquelo aquí.','When the work is finished, mark it here.'),label:t('Marcar como terminado','Mark as finished'),act:onFinish};
 const rows:{view:Section;icon:LucideIcon;title:string;note?:string}[]=[
  {view:'estimates',icon:FileText,title:t('Cotizaciones','Quotes'),note:accepted?t('Aceptada','Accepted'):waiting?t('Esperando respuesta','Waiting for an answer'):undefined},
  {view:'tasks',icon:CheckSquare,title:t('Tareas','Tasks'),note:o?(o.openTasks?proCount(o.openTasks,en,['pendiente','pendientes'],['pending','pending']):t('Ninguna pendiente','None pending')):undefined},
  {view:'time',icon:Clock,title:t('Horas','Time'),note:t('Tiempo trabajado','Time worked')},
  {view:'updates',icon:NotebookPen,title:t('Bitácora','Daily log'),note:t('Lo que se hizo cada día','What was done each day')},
  {view:'files',icon:FolderOpen,title:t('Archivos','Files'),note:t('Fotos y documentos','Photos and documents')},
  {view:'costs',icon:Wallet,title:t('Costos y pagos','Costs and payments'),note:f&&!f.costsHidden?t('Costos: ','Costs: ')+money(f.costCents??0):undefined},
  {view:'invoices',icon:Receipt,title:t('Facturas','Invoices'),note:f?(f.invoiceCount?proCount(f.invoiceCount,en,['factura','facturas'],['invoice','invoices']):t('Ninguna todavía','None yet')):undefined},
  {view:'notes',icon:ScrollText,title:t('Notas y llamadas','Notes and calls'),note:t('Solo las ve usted','Only you see them')},
 ];
 return <div data-simple-job className="space-y-5">
  <section data-work-next-step className="space-y-3 rounded-2xl bg-[#f3f8fb] p-4">
   {ready?<>
    <FlowSteps finished={completed&&settled} step={completed&&settled?'paid':completed?'invoice':accepted||dated?'job':'quote'} pending={accepted?undefined:['quote']}/>
    <div><h2 className="text-[17px] font-extrabold text-[#162543]">{t('Siguiente paso','Next step')}</h2><p className="mt-1 text-[15px] text-[#3d4d66]">{step.text}</p></div>
    {step.act&&<Button type="button" data-work-next-action={step.name} data-work-finish={step.name==='finish'?'':undefined} className="w-full sm:w-auto" disabled={disabled} onClick={step.act}>{step.label}</Button>}
    {!!clientId&&!cancelled&&(dated||completed)&&<div data-flow-whatsapp className="flex flex-wrap gap-2">
     {!completed?<><WhatsAppSend clientId={clientId} workId={workId} template="reminder" vars={{fecha:startLabel}} label={t('Recordar la cita','Remind the appointment')}/><WhatsAppSend clientId={clientId} workId={workId} template="on_way" label={t('Voy en camino','On my way')}/></>
     :balance>0?<WhatsAppSend clientId={clientId} workId={workId} template={f.paidCents>0?'payment_reminder':'invoice'} vars={{monto:money(balance)}} label={f.paidCents>0?t('Recordar el pago','Remind the payment'):t('Enviar el cobro','Send the amount due')}/>
     :f.agreedCents!==null?<ReviewRequest clientId={clientId} workId={workId}/>:null}
    </div>}
   </>:failed?<div role="alert" className="space-y-2 text-sm"><p>{t('No se pudo cargar el resumen del proyecto.','Could not load the project summary.')}</p><Button type="button" variant="outline" onClick={()=>{header.retry();finance.retry();open.retry();}}>{t('Reintentar','Retry')}</Button></div>
   :<PanelListSkeleton compacto rows={2}/>}
   {problem&&<p role="alert" className="text-sm text-red-700">{problem}</p>}
  </section>
  <ProQuickContact phone={c?.phone} email={c?.email}/>
  {f&&<section aria-label={t('Dinero del proyecto','Project money')} className="rounded-2xl border border-[#e5e7eb] bg-white px-4 py-1"><dl className="divide-y divide-[#eef2f6] text-[15px]">
   {[[t('Acordado con el cliente','Agreed with the customer'),f.agreedCents===null?t('Sin definir','Not set'):money(f.agreedCents)],[t('Recibido','Received'),money(f.paidCents)],...(f.balanceCents!==null?[[t('Falta por cobrar','Left to collect'),money(f.balanceCents)]]:[])].map(([label,value])=><div key={label} className="flex justify-between gap-3 py-2.5"><dt className="min-w-0 text-[#52627a]">{label}</dt><dd className="shrink-0 font-extrabold tabular-nums text-[#162543]">{value}</dd></div>)}
  </dl></section>}
  <div className="grid gap-2.5 md:grid-cols-2">{rows.map(row=><ProRecordCard key={row.view} icon={row.icon} title={row.title} subtitle={row.note} disabled={disabled} onOpen={()=>onOpen(row.view)} openLabel={t('Abrir','Open')}/>)}</div>
  <FilaPlegable titulo={t('Más del proyecto','More about the project')} atributos={{'data-simple-job-more':''}}><div className="space-y-4 pt-2">{children}</div></FilaPlegable>
 </div>;
}
