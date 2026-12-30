import {z} from 'zod';
import {emptyInvoiceIssuer,type InvoiceIssuer} from './invoice-preparation';
import type {PaymentOverviewRow} from './payment-overview';
import type {InvoiceDraft} from './invoice-drafts';

export const paymentReceiptPrepareSchema=z.object({entryId:z.string().uuid()});
export const paymentReceiptQuerySchema=z.object({id:z.string().uuid().optional(),q:z.string().trim().max(160).default(''),status:z.enum(['all','active','reversed']).default('all'),clientId:z.string().max(160).default(''),after:z.string().max(1000).default('')});
export const paymentReceiptCursorSchema=z.object({at:z.string().datetime({offset:true}).max(40),id:z.string().uuid()});
/** Internal copy of an existing payment. It never creates a payment or debt. */
export type PaymentReceipt={id:string;entryId:string;clientId:string;workId:string;clientName:string;workTitle:string;receiver:InvoiceDraft['receiver'];issuer:InvoiceIssuer;amountCents:number;currency:'CRC';paymentRegisteredAt:string;preparedAt:string;note:string;reversed:boolean;voidedAt:string|null;voidReason:string|null};

/** The receipt of a payment that has no project (an invoice made directly for a customer). Those are not kept as a stored receipt: it is
 * read from the payment itself, with the customer data of its invoice and the current data of the business. */
export function directPaymentReceipt({payment,receiver,issuer,voidReason}:{payment:PaymentOverviewRow;receiver:Partial<InvoiceDraft['receiver']>|null;issuer:Partial<InvoiceIssuer>|null;voidReason?:string|null}):PaymentReceipt{
 return {id:payment.id,entryId:payment.entryId??'',clientId:payment.clientId,workId:payment.workId??'',clientName:payment.clientName,workTitle:payment.workTitle??'',
  receiver:{name:payment.clientName,identification:'',email:'',phone:'',address:'',...receiver},issuer:{...emptyInvoiceIssuer(),...issuer},amountCents:payment.amountCents,currency:'CRC',
  paymentRegisteredAt:payment.registeredAt,preparedAt:'',note:payment.reference??'',reversed:payment.reversed,voidedAt:null,voidReason:voidReason??null};
}

export type PaymentReceiptSummary=Omit<PaymentReceipt,'receiver'|'issuer'>;
