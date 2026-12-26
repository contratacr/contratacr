'use client';
import {Input} from '@/components/ui/input';
import {Desplegable} from '@/components/ui/desplegable';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import {InvoiceIssuerFields} from './invoice-issuer-fields';
import {useState} from 'react';
import {useLocale} from 'next-intl';
import {preparationDueDate,type InvoicePreparation} from '@/lib/pro/invoice-preparation';
export function InvoicePreparationFields({value,onChange,error,receiverId}:{value:InvoicePreparation;onChange:(value:InvoicePreparation)=>void;error:string;receiverId:string}){
 const en=useLocale()==='en',t=(es:string,eng:string)=>en?eng:es;
 const [saleOpen,setSaleOpen]=useState(false),[issuerOpen,setIssuerOpen]=useState(false);
 function change(key:keyof InvoicePreparation,next:string|number){onChange({...value,[key]:next,...(key==='saleCondition'&&next!=='credit'?{creditDays:0}:{})});}
 function text(key:keyof InvoicePreparation,label:string,maxLength:number,type='text'){
  return <label className="block text-sm font-medium text-[#374151]">{label}<span className="mt-1 block font-normal"><Input autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label={label} value={String(value[key])} type={type} maxLength={maxLength} onChange={e=>change(key,e.target.value)}/></span></label>;
 }
 function select(key:keyof InvoicePreparation,label:string,options:[string,string][]){
  return <label className="block text-sm font-medium text-[#374151]">{label}<span className="mt-1 block font-normal"><Desplegable aria-label={label} value={String(value[key])} onChange={e=>change(key,e.target.value)}><option value="">{t('Por definir','To be defined')}</option>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</Desplegable></span></label>;
 }
 const due=preparationDueDate(value),missing=[!value.issuerName&&t('Nombre del emisor','Issuer name'),(!value.issuerId||!value.issuerIdType)&&t('Tipo e identificación del emisor','Issuer identification and type'),!value.issuerEmail&&t('Correo del emisor','Issuer email'),!value.issuerAddress&&t('Dirección del emisor','Issuer address'),!value.issuerActivity&&t('Actividad económica del emisor','Issuer economic activity'),!receiverId&&t('Identificación del receptor','Recipient identification'),!value.plannedDate&&t('Fecha prevista','Planned date'),!value.saleCondition&&t('Condición de venta','Sale terms'),!value.paymentMethod&&t('Medio de pago previsto','Expected payment method')].filter(Boolean);
 // Launch fix: an incomplete fiscal profile is said up front (it was only inside the collapsed review), before anything is issued.
 const issuerMissing=[!value.issuerName&&t('nombre','name'),(!value.issuerId||!value.issuerIdType)&&t('tipo e identificación','identification and type'),!value.issuerEmail&&t('correo','email'),!value.issuerAddress&&t('dirección','address')].filter(Boolean) as string[];
 return <div className="space-y-3" data-invoice-preparation="">
  {issuerMissing.length>0&&<div role="alert" data-invoice-issuer-incomplete className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-[#5c3b00]"><p><strong>{t('Perfil fiscal incompleto.','Incomplete fiscal profile.')}</strong> {t('Faltan datos del emisor: ','Missing issuer details: ')}{issuerMissing.join(', ')}. {t('Sin ellos, este documento sale sin identificar a su negocio y no se puede emitir. Complételos en "Datos del emisor" (o en Facturación › Emisor de facturación para los borradores nuevos).','Without them this document does not identify your business and cannot be issued. Complete them in "Issuer details" (or in Billing › Billing issuer for new drafts).')}</p><button type="button" className="min-h-11 rounded-xl border border-amber-300 bg-white px-3 font-semibold" onClick={()=>setIssuerOpen(true)}>{t('Completar datos del emisor','Complete issuer details')}</button></div>}
  <FilaPlegable montada titulo={t('Condiciones de venta','Sale terms')} abiertaAlInicio={saleOpen||!!error} alCambiar={setSaleOpen}><div className="mt-3 space-y-3">
   {text('plannedDate',t('Fecha prevista del documento','Planned document date'),10,'date')}
   {select('saleCondition',t('Condición de venta','Sale condition'),[['cash',t('Contado','Cash sale')],['credit',t('Crédito','Credit sale')]])}
   {value.saleCondition==='credit'&&<><label className="block text-sm font-medium text-[#374151]">{t('Plazo de crédito (días)','Credit term (days)')}<span className="mt-1 block font-normal"><Input aria-label={t('Plazo de crédito (días)','Credit term (days)')} type="number" min="1" max="3650" step="1" value={value.creditDays||''} onChange={e=>change('creditDays',Number(e.target.value))}/></span></label>{due&&!Number.isNaN(due.getTime())&&<p className="text-sm">{t('Vencimiento previsto: ','Expected due date: ')}{new Intl.DateTimeFormat(en?'en-US':'es-CR',{timeZone:'UTC',dateStyle:'long'}).format(due)}</p>}</>}
   {select('paymentMethod',t('Medio de pago previsto','Expected payment method'),[['cash',t('Efectivo','Cash')],['card',t('Tarjeta','Card')],['transfer',t('Transferencia','Bank transfer')],['sinpe','SINPE'],['other',t('Otro','Other')]])}
   {text('orderReference',t('Orden o referencia comercial (opcional)','Order or commercial reference (optional)'),80)}
   <p className="text-xs text-[#68778d]">{t('Datos previstos del borrador. Elegir contado o un medio de pago no registra un cobro ni cambia el saldo del proyecto.','Planned draft details. Choosing a cash sale or payment method does not record a payment or change the job balance.')}</p>
  </div></FilaPlegable>
  <FilaPlegable montada titulo={t('Datos del emisor','Issuer details')} abiertaAlInicio={issuerOpen||!!error} alCambiar={setIssuerOpen}><div className="mt-3 space-y-3">
   <InvoiceIssuerFields value={value} onChange={issuer=>onChange({...value,...issuer})}/>
   <p className="text-xs text-[#68778d]">{t('Se guardan solo en este borrador. No cambian su perfil ni otros documentos. La identificación, actividad y autorización del emisor todavía requieren validación fiscal.','Saved only in this draft. They do not change your profile or other documents. Identification, activity and issuer authorization still need fiscal validation.')}</p>
  </div></FilaPlegable>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  <FilaPlegable montada titulo={<>{t('Revisar datos pendientes','Review missing details')} ({missing.length})</>}><div className="mt-2 space-y-2 text-xs text-[#52627a]">{missing.length?<ul className="list-disc space-y-1 pl-4">{missing.map(item=><li key={String(item)}>{item}</li>)}</ul>:<p>{t('Los campos de esta revisión están completos.','The fields in this review are complete.')}</p>}<p>{t('Puede guardar el borrador incompleto. Esta revisión no valida impuestos, CABYS, exoneraciones ni requisitos de Hacienda; no habilita la emisión.','You may save an incomplete draft. This review does not validate taxes, CABYS, exemptions or tax authority (Hacienda) requirements and does not enable issuance.')}</p></div></FilaPlegable>
 </div>;
}
