import {applyDocumentBranding,printImgSrc} from '@/lib/pro/document-branding';
import {loadPrintBranding} from '@/lib/pro/document-branding-server';
import {z} from 'zod';
import {proApiAccess,proDbFailure} from '@/lib/pro/api-access';
import {directPaymentReceipt} from '@/lib/pro/payment-receipts';
import type {PaymentOverviewDetail} from '@/lib/pro/payment-overview';
import {paymentReceiptPrintHtml} from '@/lib/pro/payment-receipt-print';
const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"};
function privateError(response:Response){const secured=new Headers(response.headers);for(const [key,value]of Object.entries(headers))secured.set(key,value);return new Response(response.body,{status:response.status,statusText:response.statusText,headers:secured});}
/** `?payment=`: a payment without a project, read from the payment itself (nothing is stored). */
async function directReceipt(db:Awaited<ReturnType<typeof proApiAccess>>['db'],user:string,id:string){
 const read=await db!.rpc('pro_payment_overview_read',{p_user:user,p_id:id,p_client:'',p_after:null});if(read.error||!read.data)return {error:read.error,data:null};
 const detail=read.data as PaymentOverviewDetail,application=detail.applications.find(item=>!item.voided)??detail.applications[0];
 const [issuer,draft]=await Promise.all([db!.rpc('pro_invoice_issuer_read',{p_user:user}),application?db!.from('pro_invoice_drafts').select('receiver_name,receiver_identification,receiver_email,receiver_phone,receiver_address').eq('user_id',user).eq('id',application.draftId).maybeSingle():null]);
 const error=issuer.error??draft?.error??null;if(error)return {error,data:null};const to=draft?.data;
 return {error:null,data:directPaymentReceipt({payment:detail.payment,issuer:(issuer.data as {issuer?:object}|null)?.issuer??null,receiver:to?{name:to.receiver_name,identification:to.receiver_identification,email:to.receiver_email,phone:to.receiver_phone,address:to.receiver_address}:null})};
}
export async function GET(req:Request){
 const access=await proApiAccess(req);if(access.error)return privateError(access.error);
 try{const params=new URL(req.url).searchParams,payment=params.get('payment'),id=z.string().uuid().parse(payment??params.get('id')),result=payment?await directReceipt(access.db,access.user.id,id):await access.db.rpc('pro_payment_receipt_read',{p_user:access.user.id,p_id:id});if(result.error)return privateError(proDbFailure(result.error));if(!result.data)return Response.json({error:'Recibo no encontrado.'},{status:404,headers});
  const nonce=crypto.randomUUID().replaceAll('-','');// Round 9: company branding.
  const html=applyDocumentBranding(paymentReceiptPrintHtml(result.data,nonce,new URL(req.url).searchParams.get('preview')==='1',new URL(req.url).searchParams.get('lang')==='en'),await loadPrintBranding(access.db,access.user.id),'receipt');return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; ${printImgSrc}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`}});
 }catch{return Response.json({error:'Consulta inválida.'},{status:400,headers});}
}
