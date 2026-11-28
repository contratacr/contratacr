// Finance: the money story of each project, through the same writers (RPCs + zod schemas) as the /api/pro routes.
//   agreed amount = accepted quote (ledger agreement) → change orders (p1 accepted by the linked client, p5 deductive
//   recorded by the owner, p2/p5 pending: the «what-if» margin) → contracts (p1 shared and accepted by the client's
//   own account, typed name; drafts on p2/p5/p10; never sent for e-signature) → retainers, credit note, refund →
//   invoices (p1/p2 progress billing by % of the agreed amount, p5 payment-plan installments, p4/p8/p9 one final
//   invoice each, fully paid; a direct invoice) → payments with date, method and reference → expenses with suppliers,
//   allocated to the budget cost codes (purchasing seeds the codes) → payables with due dates → profit targets,
//   document branding and the accounting mapping (stored only, no QuickBooks connection).
// Nothing is issued to Hacienda, e-mailed, charged or sent; no notification/outbox writer is used.
// Not seeded (explained in the report): e-signature requests (row 41; authenticated acceptance is used), payment links
// (row 49: the link token is an HMAC of a server-only secret and needs the processor integration), electronic invoices
// (row 58: issuing locks the draft and needs the company's legal ID), AI expense capture (row 77: nothing is stored).
import {uuid,must,tid,crDate,appModules,DEMO_NAME} from '../lib.mjs';
import {vendorId,budgetCodeId} from './purchasing.mjs';

const S='finance';
const C=n=>Math.round(n*100); // colones → céntimos
const why=error=>error.issues?error.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join('; '):error.message;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica'}).format(new Date());
const P=Object.fromEntries([['p1','c1'],['p2','c2'],['p4','c4'],['p5','c5'],['p8','c9'],['p9','c10'],['p10','c11']].map(([w,c])=>[w,{workId:tid(w),clientId:tid(c)}]));

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const client=ctx.accounts?.cliente,request=ctx.clientLinks?.[tid('p1')];
 const app=appModules(`export {operationSchema} from './src/lib/pro/client-operations';export {workChangeMutation} from './src/lib/pro/work-changes';
  export {contractMutationSchema,contractClientMutationSchema} from './src/lib/pro/contracts';export {invoiceMutationSchema} from './src/lib/pro/invoice-drafts';
  export {invoicePaymentMutation} from './src/lib/pro/invoice-payments';export {creditMutationSchema} from './src/lib/pro/credits-retainers';
  export {paymentPlanMutationSchema} from './src/lib/pro/payment-plan';export {expenseMutationSchema} from './src/lib/pro/expenses';
  export {workCostMutationSchema} from './src/lib/pro/work-costs';export {payableMutationSchema} from './src/lib/pro/payables';
  export {workBillingCreateSchema} from './src/lib/pro/work-billing';export {workBudgetMutationSchema} from './src/lib/pro/work-budget';
  export {clientDashboardMutationSchema} from './src/lib/pro/client-dashboard';export {profitTargetMutationSchema} from './src/lib/pro/work-profitability';
  export {documentBrandingInputSchema} from './src/lib/pro/document-branding';export {accountingMutationSchema} from './src/lib/pro/integrations/accounting/model';`);
 // Things that happened (payments, receipts, expenses) are never dated after today, whatever the anchor.
 const past=offset=>{const d=crDate(anchor,offset),t=today();return d>t?t:d;};
 const id=key=>uuid(`${S}:${key}`);
 // Bank-style references built from the payment date (no bank names).
 const ref=(prefix,day,n)=>`${prefix}-${past(day).replaceAll('-','')}-${n}`;
 const exists=async(table,filters)=>{let q=db.from(table).select('*').limit(1);for(const [k,v] of Object.entries(filters))q=q.eq(k,v);return (await must(`check ${table}`,q))[0]??null;};
 // One RPC; a concurrent revision conflict (40001) rebuilds the input from fresh state and retries.
 const call=async(fn,args,build)=>{for(let i=0;;i++){const extra=build?await build():{};const {data,error}=await db.rpc(fn,{...args,...extra});
  if(!error)return data;if(error.code==='40001'&&build&&i<4){await new Promise(r=>setTimeout(r,200*(i+1)));continue;}
  throw new Error(`${fn}: ${error.message}${error.details?` (${error.details})`:''}`);}};
 const tally={created:0,done:0,planned:0,skipped:0};
 const count=(area)=>{ctx.counts[`${S}.${area}`]=(ctx.counts[`${S}.${area}`]||0)+1;};
 /** One idempotent step: `done` checks the writer's receipt; dry run only counts. Skips are reported as failures at the end. */
 async function step(area,label,done,run){
  count(area);
  if(await done()){tally.done++;return;}
  if(!apply){tally.planned++;return;}
  try{await run();tally.created++;log(S,`${area}: ${label}`);}
  catch(error){tally.skipped++;log(S,`${area}: SKIPPED ${label}: ${why(error)}`);}
 }
 const account=w=>call('pro_work_account',{p_user:owner,p_work:P[w].workId});

 // 0. Client view of p1 (Proyecto › Vista del cliente): show contracts and finances, so the linked client can read and
 //    accept the contract and see her invoices. Other options keep their stored value.
 await step('clientView','vista del cliente p1',async()=>{const r=await call('pro_client_dashboard_read',{p_actor:owner,p_work:P.p1.workId});return !!(r?.settings?.showContracts&&r.settings.showFinances);},
  ()=>call('pro_client_dashboard_mutate',{p_actor:owner},async()=>{const s=(await call('pro_client_dashboard_read',{p_actor:owner,p_work:P.p1.workId})).settings;
   return {p_input:app.clientDashboardMutationSchema.parse({workId:P.p1.workId,actionId:id(`dashboard:p1:${s.revision}`),revision:s.revision,showUpdates:s.showUpdates,showDailyLogs:s.showDailyLogs,showFiles:s.showFiles,showContracts:true,showFinances:true,welcomeText:s.welcomeText})};}));

 // 1. Agreed amount (Cliente › Finanzas; Proyecto › Resumen): the accepted quote with IVA, as «Usar la cotización aceptada».
 const clientOp=input=>call('pro_record_client_operation',{p_user:owner},async()=>{const page=await call('pro_client_operations_page',{p_user:owner,p_client:input.clientId,p_work:input.workId});
  const {revision,...clean}=app.operationSchema.parse({...input,revision:page.revision});return {p_input:clean,p_revision:revision};});
 for(const k of ['p1','p2','p4','p5','p8','p9','p10'])await step('agreements',`acuerdo ${k}`,()=>exists('pro_client_entries',{user_id:owner,id:id(`agreement:${k}`)}),async()=>
  clientOp({...P[k],kind:'agreement',actionId:id(`agreement:${k}`),amountCents:(await call('pro_invoice_fiscal_source',{p_user:owner,p_kind:'work',p_id:P[k].workId}))?.totalCents??0}));

 // 2. Change orders (Proyecto › Extras y cambios). Order matters: an approval needs the agreement it was proposed on.
 const change=(key,{work,...input},actor=owner)=>call('pro_work_changes_mutate',{p_actor:actor},async()=>{const row=await exists('pro_work_changes',{owner_id:owner,id:id(`change:${key}`)});
  return {p_input:app.workChangeMutation.parse({id:id(`change:${key}`),...input,...(input.action==='propose'?{baseCents:(await account(work)).agreedCents}:{revision:row.revision})})};});
 const changeDone=(key,action)=>()=>exists('pro_work_change_actions',{owner_id:owner,id:id(`change:${key}:${action}`)});
 const CHANGES=[
  {key:'griferia',work:'p1',reason:'Cambio de grifería estándar a línea premium, solicitado por la clienta.',scheduleDays:3,
   lines:[{description:'Grifería monomando premium para cocina',amountCents:C(145000)},{description:'Juego de grifería termostática para ducha',amountCents:C(210000)}],accept:'client'},
  {key:'cochera',work:'p5',reason:'Se elimina el enchape de la cochera; el cliente lo contratará después de la entrega.',lines:[{description:'Rebaja: enchape de cochera, 26 m²',amountCents:-C(650000)}],
   accept:'El cliente aprobó la rebaja por escrito en la reunión de avance de obra.'},
  {key:'ampliacion',work:'p2',reason:'Ampliación de la terraza en 4 m² hacia el jardín.',scheduleDays:5,
   lines:[{description:'Estructura y cubierta adicional de 4 m²',amountCents:C(298000)},{description:'Dos luminarias LED adicionales',amountCents:C(56000)}]},
  {key:'cielo',work:'p5',reason:'Cielo raso en gypsum en el corredor y el alero frontal, solicitado por el cliente.',scheduleDays:4,
   lines:[{description:'Cielo raso en gypsum, 42 m²',amountCents:C(42*14500)},{description:'Pintura del cielo a dos manos',amountCents:C(126000)}]},
 ];
 for(const c of CHANGES){
  await step('changeOrders',`propuesta ${c.key}`,changeDone(c.key,'propose'),()=>change(c.key,{action:'propose',actionId:id(`change:${c.key}:propose`),workId:P[c.work].workId,work:c.work,reason:c.reason,lines:c.lines,...(c.scheduleDays?{scheduleDays:c.scheduleDays}:{})}));
  if(c.accept==='client')await step('changeOrders',`aprobación de la clienta ${c.key}`,changeDone(c.key,'accept'),async()=>{if(!client||!request)throw new Error('linked client missing');
   await change(c.key,{action:'accept',actionId:id(`change:${c.key}:accept`)},client.id);});
  else if(c.accept)await step('changeOrders',`aprobación registrada ${c.key}`,changeDone(c.key,'accept'),()=>change(c.key,{action:'record_acceptance',actionId:id(`change:${c.key}:accept`),note:c.accept}));
 }

 // 3. Contracts (Planificación › Contratos; clause library and template at Empresa › Plantillas).
 const contract=(key,input)=>call('pro_contracts_mutate',{p_actor:owner,p_input:app.contractMutationSchema.parse({actionId:id(`contract:${key}`),...input})});
 const act=key=>()=>exists('pro_contract_actions',{actor_id:owner,action_id:id(`contract:${key}`)});
 const contractRow=k=>exists('pro_contracts',{owner_id:owner,id:id(`contract-doc:${k}`)});
 const clauses=[
  ['alcance','Alcance de los trabajos','El contratista ejecutará los trabajos descritos en la cotización aceptada, con los materiales y acabados ahí indicados. Cualquier trabajo adicional se tramitará como orden de cambio por escrito.'],
  ['pago','Forma de pago','El cliente pagará un anticipo según el porcentaje indicado en este contrato y el saldo contra avance de obra. Los pagos se realizan por transferencia o SINPE a las cuentas del contratista.'],
  ['plazo','Plazo de ejecución','Los trabajos iniciarán en la fecha acordada y se ejecutarán en el plazo estimado del proyecto. Los atrasos por lluvia, falta de acceso o cambios solicitados por el cliente amplían el plazo en igual medida.'],
  ['garantia','Garantía','El contratista garantiza la mano de obra por doce meses a partir de la entrega. La garantía de materiales y equipos corresponde a la del fabricante.'],
  ['cambios','Órdenes de cambio','Toda modificación del alcance, del precio o del plazo debe constar en una orden de cambio aprobada por ambas partes antes de ejecutarse.'],
  ['obra','Orden y limpieza de la obra','El contratista mantendrá el área de trabajo ordenada, retirará los escombros al final de cada semana y protegerá los acabados existentes de la vivienda.'],
 ];
 for(const [key,title,body] of clauses)await step('contracts',`cláusula ${key}`,act(`clause:${key}`),()=>contract(`clause:${key}`,{action:'library_clause_create',id:id(`clause:${key}`),title,body}));
 const templateId=id('template:obra');
 await step('contracts','plantilla',act('template:obra'),()=>contract('template:obra',{action:'template_create',id:templateId,title:'Contrato de obra residencial',
  description:'Plantilla base para remodelaciones y construcción de vivienda.',depositPercent:40,libraryClauseIds:clauses.map(([key])=>id(`clause:${key}`))}));
 for(const [k,title,deposit] of [['p1','Contrato de remodelación de cocina y baño principal',40],['p5','Contrato de construcción de casa de 140 m²',20],['p2','Contrato de construcción de terraza techada',50],['p10','Contrato de cochera techada y portón eléctrico',30]])
  await step('contracts',`contrato ${k}`,act(`contract:${k}`),()=>contract(`contract:${k}`,{action:'contract_create',workId:P[k].workId,id:id(`contract-doc:${k}`),templateId,title,language:'es',estimateId:null,depositPercent:deposit}));
 // p1: shared to the linked client (client portal only; no e-signature request, no e-mail) and accepted by her own account.
 await step('contracts','contrato p1 compartido',act('share:p1'),async()=>contract('share:p1',{action:'share',id:id('contract-doc:p1'),revision:(await contractRow('p1')).revision}));
 await step('contracts','contrato p1 aceptado por la clienta',async()=>!!(client&&await exists('pro_contract_actions',{actor_id:client.id,action_id:id('contract:accept:p1')})),async()=>{
  if(!client||!request)throw new Error('linked client missing');
  const c=await contractRow('p1'),v=await exists('pro_contract_versions',{owner_id:owner,contract_id:c.id,version:c.latest_version});
  await call('pro_contracts_client_mutate',{p_actor:client.id,p_input:app.contractClientMutationSchema.parse({action:'accept',actionId:id('contract:accept:p1'),requestId:request,contractId:c.id,version:v.version,contentHash:v.content_hash,typedName:client.name})});});

 // 4. Retainers, credit note and refund (Proyecto › Créditos y anticipos).
 const credit=(key,input)=>call('pro_credits_mutate',{p_actor:owner},async()=>{const row=input.id?await exists('pro_credits',{owner_id:owner,id:input.id}):null;
  return {p_input:app.creditMutationSchema.parse({actionId:id(`credit:${key}`),...input,...(input.revision===true?{revision:row.revision}:{})})};});
 const crDone=key=>()=>exists('pro_credit_actions',{actor_id:owner,action_id:id(`credit:${key}`)});
 const ret5=id('credit-doc:p5-prima'),ret10=id('credit-doc:p10-anticipo'),note1=id('credit-doc:p1-nc');
 await step('credits','prima p5 solicitada',crDone('p5:create'),()=>credit('p5:create',{action:'create_retainer',workId:P.p5.workId,id:ret5,title:'Prima de inicio de obra (20 %)',
  amountCents:C(15500000),requestedOn:past(-124),note:'Según el contrato: 20 % al firmar, el resto por desembolsos del banco.'}));
 await step('credits','prima p5 recibida',crDone('p5:receive'),()=>credit('p5:receive',{action:'receive_retainer',workId:P.p5.workId,id:ret5,revision:true,
  source:'manual',entryId:null,amountCents:C(15500000),receivedOn:past(-121),method:'transfer',reference:ref('TRF',-121,'7731')}));
 await step('credits','anticipo p10 solicitado',crDone('p10:create'),()=>credit('p10:create',{action:'create_retainer',workId:P.p10.workId,id:ret10,title:'Anticipo para reservar la fecha y pedir el portón',
  amountCents:C(1500000),requestedOn:past(-12),note:'Se aplica a la primera factura del proyecto.'}));
 await step('credits','anticipo p10 recibido',crDone('p10:receive'),()=>credit('p10:receive',{action:'receive_retainer',workId:P.p10.workId,id:ret10,revision:true,
  source:'manual',entryId:null,amountCents:C(1500000),receivedOn:past(-10),method:'sinpe',reference:'SINPE-71220458'}));
 await step('credits','devolución parcial p10',crDone('p10:refund'),()=>credit('p10:refund',{action:'refund',workId:P.p10.workId,id:ret10,revision:true,amountCents:C(250000),refundedOn:past(-5),
  method:'transfer',reference:ref('TRF',-5,'0519'),note:'El cliente comprará el motor del portón por su cuenta.'}));
 await step('credits','nota de crédito p1',crDone('p1:note'),()=>credit('p1:note',{action:'create_credit_note',workId:P.p1.workId,id:note1,title:'Nota de crédito por cambio de mueble de baño',
  amountCents:C(120000),reason:'La clienta eligió un mueble de baño de menor precio que el cotizado.',note:null}));

 // 5. Invoices (Finanzas › Facturas; Proyecto › Facturas): internal drafts, never issued or sent.
 const draftOf=async requestId=>(await exists('pro_invoice_billing_requests',{user_id:owner,request_id:requestId}))?.draft_id??null;
 const updateDraft=async(draftId,prep,title)=>call('pro_invoice_extras_save',{p_user:owner},async()=>{const d=await exists('pro_invoice_drafts',{user_id:owner,id:draftId});
  return {p_input:app.invoiceMutationSchema.parse({action:'update',id:d.id,revision:d.revision,title:title??d.title,notes:d.notes??'',
   receiver:{name:d.receiver_name,identification:d.receiver_identification??'',email:d.receiver_email??'',phone:d.receiver_phone??'',address:d.receiver_address??''},
   preparation:{issuerName:'',issuerIdType:'',issuerId:'',issuerEmail:'',issuerPhone:'',issuerAddress:'',issuerActivity:'',saleCondition:'cash',creditDays:0,paymentMethod:'transfer',orderReference:'',...prep}})};});
 const drafts={};
 // 5a. Progress billing by % of the agreed amount (Facturar desde el trabajo): p1 anticipo 40 % + avance 30 %, p2 anticipo 50 %.
 //     The agreed amount already includes IVA (accepted quote), but the progress line takes the project's default IVA on
 //     top; as an owner would, the line is then edited (Detalle de la factura) so the invoice total is exactly the agreed share.
 const BILLING=[
  ['p1:anticipo','p1','Anticipo del 40 %: cocina y baño principal',4000,{plannedDate:past(-44),paymentMethod:'transfer',orderReference:'CTR-0001'}],
  ['p1:avance1','p1','Avance de obra del 30 %: demolición, muebles e instalaciones',3000,{plannedDate:past(-20),saleCondition:'credit',creditDays:8,paymentMethod:'transfer',orderReference:'CTR-0001'}],
  ['p2:anticipo','p2','Anticipo del 50 %: terraza techada',5000,{plannedDate:past(-19),paymentMethod:'sinpe'}],
 ];
 for(const [key,k,title,bps,prep] of BILLING){
  const rid=id(`billing:v2:${key}`);
  await step('invoices',title,async()=>!!await draftOf(rid),async()=>{const src=await call('pro_invoice_billing_sources',{p_user:owner,p_work:P[k].workId});
   await call('pro_invoice_billing_create',{p_user:owner,p_input:app.workBillingCreateSchema.parse({action:'create_billing',requestId:rid,workId:P[k].workId,fingerprint:src.fingerprint,title,
    notes:'Facturación por avance según el contrato.',lines:[],agreementBps:bps,timeIds:[],expenseIds:[]})});});
  drafts[key]=await draftOf(rid);
  if(drafts[key]||!apply)await step('invoices',`detalle con IVA incluido de ${title}`,async()=>{if(!drafts[key])return false;const item=await exists('pro_invoice_billing_items',{user_id:owner,draft_id:drafts[key]});
   return Math.abs((await exists('pro_invoice_drafts',{user_id:owner,id:drafts[key]})).total_cents-item.amount_cents)<=1;},()=>call('pro_invoice_extras_save',{p_user:owner},async()=>{
   const d=await exists('pro_invoice_drafts',{user_id:owner,id:drafts[key]}),item=await exists('pro_invoice_billing_items',{user_id:owner,draft_id:drafts[key]});
   return {p_input:app.invoiceMutationSchema.parse({action:'detail',id:d.id,revision:d.revision,lines:[{kind:'service',productId:null,sku:'',description:`${item.description} — ${bps/100} %`,unit:'Sp',cabys:'',quantity:'1',
    unitPrice:(item.amount_cents/113).toFixed(5),discountType:'percent',discount:'0',discountReason:'',taxTreatment:'vat',taxRate:'13'}]})};}));
  if(drafts[key]||!apply)await step('invoices',`fecha y condición de ${title}`,async()=>!!drafts[key]&&(await exists('pro_invoice_preparation',{user_id:owner,draft_id:drafts[key]}))?.planned_date===prep.plannedDate,()=>updateDraft(drafts[key],prep));
 }
 // 5b. One final invoice per finished project, from the accepted quote (Facturar › Trabajo).
 for(const [k,title,prep] of [['p4','Factura final: mantenimiento anual de áreas comunes',{plannedDate:past(-118),orderReference:'ADM-VR-2026'}],
  ['p8','Factura final: remodelación de oficinas',{plannedDate:past(-128),saleCondition:'credit',creditDays:30,paymentMethod:'transfer',orderReference:'HC-OC-114'}],
  ['p9','Factura final: baño de visitas',{plannedDate:past(-74),paymentMethod:'sinpe'}]]){
  const source=await call('pro_invoice_fiscal_source',{p_user:owner,p_kind:'work',p_id:P[k].workId});
  drafts[k]=source?.existingId??null;
  await step('invoices',title,async()=>!!drafts[k],async()=>{const {canton,district,province,neighborhood,activity,identificationType,...receiver}=source.receiver;
   drafts[k]=await call('pro_invoice_extras_save',{p_user:owner,p_input:app.invoiceMutationSchema.parse({action:'create',kind:'work',sourceId:P[k].workId,clientId:P[k].clientId,fingerprint:source.fingerprint,
    title,notes:'Trabajo entregado y recibido a satisfacción del cliente.',receiver,preparation:{issuerName:'',issuerIdType:'',issuerId:'',issuerEmail:'',issuerPhone:'',issuerAddress:'',issuerActivity:'',saleCondition:'cash',creditDays:0,paymentMethod:'transfer',orderReference:'',...prep}})});});
 }
 // 5c. Direct invoice with a discounted line (Finanzas › Facturas › Nueva factura).
 drafts.direct=id('invoice:direct:c3');
 await step('invoices','visita técnica y anteproyecto (directa)',()=>exists('pro_invoice_drafts',{user_id:owner,id:drafts.direct}),()=>call('pro_invoice_extras_save',{p_user:owner,p_input:app.invoiceMutationSchema.parse({action:'create_direct',requestId:drafts.direct,
  clientId:tid('c3'),title:'Visita técnica y anteproyecto del local',notes:'Se descuenta del contrato si se adjudica la obra.',lines:[
   {kind:'service',productId:null,sku:'SRV-VIS',description:'Visita técnica y levantamiento del local',unit:'visita',cabys:'',quantity:'1',unitPrice:'25000',discountType:'percent',discount:'0',discountReason:'',taxTreatment:'vat',taxRate:'13'},
   {kind:'service',productId:null,sku:'SRV-DIS',description:'Anteproyecto y distribución del local',unit:'proyecto',cabys:'',quantity:'1',unitPrice:'450000',discountType:'percent',discount:'10',discountReason:'Descuento por adjudicación de la obra',taxTreatment:'vat',taxRate:'13'}]})}));

 // 6. Payment plan on p5 (Proyecto › Plan de pagos): bank disbursements; installments due so far are invoiced. No reminders.
 const planId=id('plan:p5'),plan=(key,input)=>call('pro_payment_plan_mutate',{p_actor:owner},async()=>{const row=await exists('pro_payment_plans',{owner_id:owner,id:planId});
  return {p_input:app.paymentPlanMutationSchema.parse({actionId:id(`plan:${key}`),workId:P.p5.workId,planId,...input,...(input.action!=='create'?{revision:row.revision}:{})})};});
 const planDone=key=>()=>exists('pro_payment_plan_actions',{actor_id:owner,action_id:id(`plan:${key}`)});
 const DUE=[-95,-65,-35,-5,25,55,85];
 await step('paymentPlan','plan de 7 desembolsos',planDone('create'),async()=>{const a=await account('p5');const total=Math.floor(a.balanceCents/100)*100,each=Math.floor(total/DUE.length/100000)*100000;
  await plan('create',{action:'create',totalCents:total,downPaymentCents:0,downPaymentDate:null,schedule:{mode:'custom',items:DUE.map((d,i)=>({amountCents:i<DUE.length-1?each:total-each*(DUE.length-1),dueDate:crDate(anchor,d),milestoneId:null,taskId:null}))},
   feeCents:0,lateFeeCents:0,terms:'Pagos según los desembolsos del crédito bancario del cliente, contra avance de obra verificado por el banco. Transferencia o SINPE.'});});
 for(const seq of [1,2,3,4]){drafts[`plan${seq}`]=id(`plan:invoice${seq}`);
  await step('paymentPlan',`factura del desembolso ${seq}`,planDone(`invoice${seq}`),()=>plan(`invoice${seq}`,{action:'invoice',seq,language:'es'}));}

 // 7. Payments received on the invoices (Factura › Pagos; Finanzas › Pagos recibidos): date, method and reference.
 //    A new payment on a project invoice is also the ledger payment of the project (same writer chain as the app).
 const PAYMENTS=[
  ['p1:anticipo','p1:anticipo',1,-43,'transfer',ref('TRF',-43,'2231')],
  ['p2:anticipo','p2:anticipo',1,-18,'sinpe','SINPE-60918342'],
  ['p4','p4',1,-115,'transfer',ref('TRF',-115,'1180')],
  ['p8:1','p8',0.5,-125,'transfer',ref('TRF',-125,'5520')],['p8:2','p8',1,-98,'transfer',ref('TRF',-98,'6094')],
  ['p9','p9',1,-72,'sinpe','SINPE-55102877'],
  ['direct','direct',1,-3,'cash','Recibo 0412'],
  ['plan1','plan1',1,-93,'transfer',ref('TRF',-93,'8101')],['plan2','plan2',1,-63,'transfer',ref('TRF',-63,'8102')],['plan3','plan3',0.5,-30,'sinpe','SINPE-80331256'],
 ];
 for(const [key,d,share,day,method,reference] of PAYMENTS){
  const rid=id(`payment:${key.includes(':anticipo')?'v2:':''}${key}`);
  await step('payments',`pago ${key}`,()=>exists('pro_invoice_payment_requests',{user_id:owner,request_id:rid}),async()=>{if(!drafts[d])throw new Error('invoice missing');
   await call('pro_invoice_payment_mutate',{p_user:owner},async()=>{const page=await call('pro_invoice_payments_read',{p_user:owner,p_id:drafts[d],p_after:null,p_candidates_after:null});
    const amountCents=share===1?page.summary.balanceCents:Math.round(page.draft.totalCents*share/100)*100;
    return {p_input:app.invoicePaymentMutation.parse({action:'apply',requestId:rid,draftId:drafts[d],draftRevision:page.draft.revision,revision:page.revision,source:'new',amountCents,receivedOn:past(day),method,reference})};});});
 }
 // The credit note of p1 lowers the open progress invoice (still unpaid and past its due date: overdue).
 await step('credits','nota de crédito aplicada a la factura de avance p1',crDone('p1:apply2'),async()=>{if(!drafts['p1:avance1'])throw new Error('invoice missing');
  await credit('p1:apply2',{action:'apply',workId:P.p1.workId,id:note1,revision:true,draftId:drafts['p1:avance1'],amountCents:C(120000)});});

 // 8. Expenses with supplier, category, VAT, method (Finanzas › Gastos; Proyecto › Costos), allocated to budget codes.
 const costsPage=k=>call('pro_work_costs_read',{p_user:owner,p_client:P[k].clientId,p_work:P[k].workId,p_kind:'entries',p_search:'',p_after:null});
 const EXPENSES=[
  // [key, project, vendor, day, concept, colones, billable, category, budget code, paid: 'all'|colones|0, method]
  ['contenedor','p1','v8',-40,'Alquiler de contenedor para escombros, dos semanas',145000,false,'equipment','01.01','all','transfer'],
  ['tuberia-p1','p1','v1',-36,'Tubería, accesorios y llaves de paso para el baño',98000,false,'materials','04.01','all','card'],
  ['electrica-p1','p1','v4',-33,'Cable, tomas y centro de carga de la cocina',86000,false,'materials','04.02','all','transfer'],
  ['fontanero-p1','p1','v5',-30,'Subcontrato de fontanería del baño principal',180000,false,'subcontract','04.01','all','transfer'],
  ['cuarzo','p1','v14',-22,'Sobre de cuarzo blanco 3,2 m con instalación',720000,false,'materials','02.02','all','transfer'],
  ['griferia','p1','v1',-12,'Grifería premium para cocina y ducha (orden de cambio)',285000,true,'materials','03.02','all','card'],
  ['policarbonato','p2','v1',-16,'Láminas de policarbonato de 8 mm y tornillería',672000,false,'materials',null,'all','transfer'],
  ['estructura-p2','p2','v7',-14,'Subcontrato de estructura metálica galvanizada',980000,false,'subcontract',null,500000,'transfer'],
  ['excavacion','p5','v8',-115,'Excavación y relleno con retroexcavadora',1450000,false,'equipment','01.01','all','transfer'],
  ['cemento','p5','v2',-110,'Cemento y varilla para fundaciones',1240000,false,'materials','01.01',600000,'transfer'],
  ['concreto-fund','p5','v13',-105,'Concreto premezclado para placas de fundación',3650000,false,'materials','01.01','all','transfer'],
  ['concreto-vigas','p5','v13',-100,'Concreto premezclado para vigas de fundación',1600000,false,'materials','01.01','all','transfer'],
  ['paredes','p5','v2',-75,'Block, varilla y arena para paredes',4100000,false,'materials','01.02','all','transfer'],
  ['andamios','p5','v8',-60,'Alquiler de andamios por dos semanas',180000,true,'equipment','05.01','all','transfer'],
  ['losa','p5','v13',-45,'Concreto premezclado para losa y contrapiso',3200000,false,'materials','01.03',0,'transfer'],
  ['electrica-p5','p5','v9',-40,'Subcontrato de canalización eléctrica, primera etapa',950000,false,'subcontract','03.01','all','transfer'],
  ['techo','p5','v7',-20,'Subcontrato de estructura de techo y cubierta',2400000,false,'subcontract','02.01',1200000,'transfer'],
  ['pintura-p4','p4','v1',-148,'Pintura acrílica para fachadas y sellador',1050000,false,'materials',null,'all','transfer'],
  ['gypsum-p8','p8','v1',-165,'Láminas de gypsum, perfiles y tornillería',1380000,false,'materials',null,'all','transfer'],
  ['vinil-p8','p8','v3',-160,'Piso vinílico de alto tránsito, 115 m²',1420000,false,'materials',null,'all','transfer'],
  ['enchape-p9','p9','v3',-92,'Porcelanato y pegamento para el baño de visitas',395000,false,'materials',null,'all','card'],
  ['sanitarios-p9','p9','v1',-90,'Inodoro, lavatorio y grifería del baño de visitas',268000,false,'materials',null,'all','card'],
 ];
 for(const [key,k,v,day,concept,amount,billable,category,,,method] of EXPENSES)
  await step('expenses',concept,()=>exists('pro_work_cost_requests',{user_id:owner,request_id:id(`cost:${key}`)}),()=>call(`pro_work_cost_expense_create`,{p_user:owner},async()=>{const page=await costsPage(k);
   return {p_input:app.workCostMutationSchema.parse({clientId:P[k].clientId,workId:P[k].workId,requestId:id(`cost:${key}`),revision:page.revision,action:'create_expense',expenseId:id(`expense:${key}`),supplierId:vendorId(v),
    date:past(day),concept,amountCents:C(amount),expenseRevision:page.expenseRevision,billable,paymentMethod:method,vatRateBps:1300,category})};}));
 const expense=(key,input)=>call('pro_expense_meta_save',{p_user:owner},async()=>({p_input:app.expenseMutationSchema.parse({actionId:id(`expense-action:${key}`),
  revision:(await exists('pro_expense_state',{user_id:owner}))?.revision??0,...input})}));
 const expDone=key=>()=>exists('pro_expense_requests',{user_id:owner,action_id:id(`expense-action:${key}`)});
 await step('expenses','combustible del vehículo de obra',expDone('expense:combustible'),()=>expense('expense:combustible',{action:'expense',id:id('expense:combustible'),supplierId:vendorId('v15'),
  date:past(-6),dueDate:null,currency:'CRC',concept:'Combustible del vehículo de obra',amountCents:C(45000),billable:false,paymentMethod:'card',vatRateBps:null,category:'transport'}));
 // Supplier payments of each expense (paid in full, partly, or still open: see payables).
 for(const [i,[key,,,day,,amount,,,,paid,method]] of EXPENSES.entries()){if(!paid)continue;
  await step('expensePayments',`pago ${key}`,expDone(`pay:${key}`),()=>expense(`pay:${key}`,{action:'payment',expenseId:id(`expense:${key}`),amountCents:C(paid==='all'?amount:paid),date:past(day+2),
   method:method==='card'?'card':'transfer',reference:method==='card'?`Comprobante ${4100+i*7}`:ref('TRF',day+2,String(3300+i*13)),note:paid==='all'?'Pago total al proveedor.':'Abono parcial; el saldo queda por pagar.'}));}
 // Allocation of each cost to its budget code (Presupuesto › Costos › «Asignar a un código»).
 const budgetRead=(k,view)=>call('pro_work_budget_read',{p_actor:owner,p_work:P[k].workId,p_view:view,p_status:'all',p_query:'',p_code:null,p_kind:view==='costs'?'expense':null,p_after:null,p_revision:null,p_fingerprint:null});
 for(const [key,k,,,,,,,code] of EXPENSES){if(!code)continue;
  await step('budgetAllocations',`${key} → ${code}`,()=>exists('pro_work_budget_actions',{owner_id:owner,action_id:id(`assign:${key}`)}),()=>call('pro_work_budget_mutate',{p_actor:owner},async()=>{
   let item=null;for(let after=null,i=0;i<20&&!item;i++){const page=await call('pro_work_budget_read',{p_actor:owner,p_work:P[k].workId,p_view:'costs',p_status:'all',p_query:'',p_code:null,p_kind:'expense',p_after:after,p_revision:null,p_fingerprint:null});
    item=page.items.find(r=>r.id===id(`expense:${key}`)||r.title===EXPENSES.find(e=>e[0]===key)[4])??null;after=page.nextCursor;if(!after)break;}
   if(!item)throw new Error('cost not found in the budget');const o=await budgetRead(k,'overview');
   return {p_input:app.workBudgetMutationSchema.parse({action:'assign',actionId:id(`assign:${key}`),workId:P[k].workId,clientId:P[k].clientId,revision:o.revision,source:{kind:item.kind,id:item.id,fingerprint:item.fingerprint},codeId:budgetCodeId(k,code)})};}));}

 // 9. Payables (Finanzas › Cuentas por pagar): supplier bill numbers and due dates; two are past due.
 const payable=(key,kind,sourceId,input)=>step('payables',key,()=>exists('pro_payable_actions',{owner_id:owner,action_id:id(`payable:${key}`)}),()=>call('pro_payables_mutate',{p_actor:owner},async()=>{
  const bill=await exists('pro_payable_bills',{owner_id:owner,source_kind:kind,[kind==='expense'?'expense_id':'purchase_order_id']:sourceId});
  return {p_input:app.payableMutationSchema.parse({action:'save',actionId:id(`payable:${key}`),sourceKind:kind,sourceId,revision:bill?.revision??0,...input})};}));
 //    An expense's due date is edited in Expenses (same writer, same fields); the bill number in Payables.
 for(const [key,bill,due,note] of [['cemento','FE-00104582',past(-80),'Saldo pendiente; el proveedor dio prórroga verbal.'],['losa','FE-00031907',past(-15),'Crédito a 30 días con la concretera.'],
  ['techo','FE-00002214',crDate(anchor,10),'Segundo pago al terminar la cubierta.']]){
  const [,k,v,day,concept,amount,billable,category,,,method]=EXPENSES.find(e=>e[0]===key);
  await step('payables',`vencimiento ${key}`,async()=>(await exists('pro_internal_expenses',{user_id:owner,id:id(`expense:${key}`)}))?.due_date===due,()=>expense(`due:${key}`,{action:'expense',id:id(`expense:${key}`),supplierId:vendorId(v),
   date:past(day),dueDate:due,currency:'CRC',concept,amountCents:C(amount),billable,paymentMethod:method,vatRateBps:1300,category}));
  await payable(key,'expense',id(`expense:${key}`),{billNumber:bill,billDate:null,dueDate:null,note});
 }
 await payable('po2','purchase_order',uuid('purchasing:po:po2'),{billNumber:'FE-00105233',billDate:past(-8),dueDate:crDate(anchor,22),note:'Crédito a 30 días.'});

 // 10. Minimum margin per project (Presupuesto › Rentabilidad), used by the margin alerts.
 for(const [k,bp] of [['p1',2000],['p2',1800],['p5',1500]])
  await step('profitTargets',`margen mínimo ${k}`,async()=>(await exists('pro_work_profit_settings',{owner_id:owner,work_id:P[k].workId}))?.min_margin_bp===bp,()=>call('pro_work_profit_target_set',{p_actor:owner},async()=>{
   const row=await exists('pro_work_profit_settings',{owner_id:owner,work_id:P[k].workId});
   return {p_input:app.profitTargetMutationSchema.parse({action:'set_target',actionId:id(`profit:${k}:${row?.revision??0}`),workId:P[k].workId,revision:row?.revision??0,minMarginBp:bp})};}));

 // 11. Branded documents (Empresa › Documentos con su marca): colour, name, line and footer; no logo (no images).
 await step('branding','documentos con su marca',()=>exists('pro_document_branding',{owner_id:owner}),()=>call('pro_document_branding_save',{p_actor:owner},async()=>{
  const r=await call('pro_document_branding_read',{p_actor:owner});
  const input=app.documentBrandingInputSchema.parse({actionId:id('branding'),revision:r?.revision??0,theme:'marino',displayName:DEMO_NAME,tagline:'Construcción, remodelación y mantenimiento en el Valle Central',
   footer:'Precios en colones con IVA incluido. Garantía de mano de obra de doce meses.',logo:null});
  return {p_input:{actionId:input.actionId,revision:input.revision,theme:input.theme,displayName:input.displayName,tagline:input.tagline,footer:input.footer,logo:null}};}));

 // 12. Accounting mapping (Empresa › Contabilidad): stored only; no QuickBooks connection or sync (needs Intuit OAuth).
 await step('accounting','mapeo contable',()=>exists('pro_accounting_mappings',{owner_id:owner}),()=>call('pro_accounting_mapping_save',{p_actor:owner},async()=>{
  const m=await exists('pro_accounting_mappings',{owner_id:owner});const {action,...body}=app.accountingMutationSchema.parse({action:'save_mapping',actionId:id('accounting:mapping'),revision:m?.revision??0,
   incomeAccount:'4-01 Ingresos por construcción y remodelación',depositAccount:'1-01-02 Banco, cuenta corriente en colones',vatMap:{'08':'IVA por pagar 13 %','10':'Ventas exentas'},invoiceScope:'all'});
  return {p_input:{action,...body}};}));

 if(apply&&tally.skipped)throw new Error(`${tally.skipped} finance steps were skipped (see the log)`);
 log(S,`${tally.created} written, ${tally.done} already present, ${tally.planned} planned (dry run), ${tally.skipped} skipped`);
}
