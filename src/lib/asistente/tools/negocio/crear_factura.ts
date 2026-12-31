import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,SIN_ACCESO,SIN_ACCESO_APPLY,colones,parseMonto,tarjeta} from '@/lib/asistente/tools/negocio/_comun';
import type {ToolContext,ToolResult} from '@/lib/asistente/types';

/**
 * BORRADOR de factura desde un trabajo terminado o una cotización aceptada. Mismo camino que «Preparar factura»
 * (/api/pro/invoice-drafts): pro_invoice_fiscal_source da el origen, el receptor y la huella; pro_invoice_extras_save
 * guarda el borrador con los valores por defecto del emisor. NUNCA se envía a Hacienda ni al cliente: emitir el
 * comprobante electrónico sigue siendo un paso aparte en Mi negocio.
 */
type Fuente={kind:'work'|'quote';sourceId:string;label:string};
type Source={clientId:string|null;receiver:Record<string,unknown>&{name?:string};title:string;totalCents:number|null;multipleWorks:boolean;fingerprint:string;existingId?:string|null;workId:string|null};
type Server=typeof import('@/lib/asistente/tools/negocio/_servidor');

/** El trabajo (prefiere los terminados) o, si no hay trabajo, la única cotización aceptada del cliente. */
async function buscarFuente(s:Server,a:{db:Parameters<Server['trabajos']>[0];owner:string},referencia:string):Promise<Fuente|{question:ToolResult}>{
 const r=await s.resolverTrabajo(a.db,a.owner,referencia,t=>!t.cancelled&&t.stage==='completed');
 if(!('question' in r))return {kind:'work',sourceId:r.workId,label:r.label};
 const clients=await s.buscarCliente(a.db,a.owner,referencia);
 if(clients.length===1){
  const links=await a.db.from('pro_quote_links').select('quoteId').eq('user_id',a.owner).eq('clientId',clients[0]!.id).limit(200);
  const ids=(links.data??[]).map(l=>String(l.quoteId)).filter(id=>/^[0-9a-f-]{36}$/i.test(id));
  if(!links.error&&ids.length){
   const quotes=await a.db.from('quotes').select('id,title,quote_number').in('id',ids).eq('status','accepted').is('deleted_at',null).limit(10);
   if(!quotes.error&&quotes.data?.length===1){const q=quotes.data[0]!;return {kind:'quote',sourceId:String(q.id),label:`Cotización #${q.quote_number} · ${q.title||clients[0]!.name}`};}
   if(!quotes.error&&(quotes.data?.length??0)>1)return {question:{kind:'question',text:`${clients[0]!.name} tiene varias cotizaciones aceptadas: ${quotes.data!.map(q=>'#'+q.quote_number+(q.title?' '+q.title:'')).join('; ')}. ¿Cuál desea cobrar? Ábrala en Mi negocio y toque "Preparar cobro".`}};
  }
 }
 return r;
}
async function fuente(db:Parameters<Server['trabajos']>[0],owner:string,f:{kind:string;sourceId:string}){
 const r=await db.rpc('pro_invoice_fiscal_source',{p_user:owner,p_kind:f.kind,p_id:f.sourceId});
 if(r.error)throw Error('source');
 return (r.data as Source|null)??null;
}
const enlace=(s:Server,f:{kind:string;sourceId:string},source:Source|null,clientLink:(id:string)=>string)=>f.kind==='work'?s.enlaces.trabajo(f.sourceId,'invoices'):source?.workId?s.enlaces.trabajo(source.workId,'invoices'):source?.clientId?clientLink(source.clientId):null;

export default defineTool({
 name:'crear_factura',
 group:'negocio',
 description:'Preparar el COBRO de un trabajo terminado o una cotización aceptada de un cliente. Es un documento interno.',
 parameters:params({cliente:'Cliente o trabajo a cobrar, por ejemplo "Juan Pérez" o "baño de Ana".',concepto:'Concepto o título del cobro; texto vacío si no lo dijo.',monto:'Monto en colones si lo dijo (por ejemplo "45 mil"); texto vacío si no.'},['concepto','monto']),
 input:z.object({
  cliente:textoObligatorio(160),
  concepto:texto(160),
  monto:texto(60),
  kind:z.enum(['work','quote']).optional(),
  sourceId:texto(160).optional(),
  fingerprint:z.string().regex(/^[a-f0-9]{32}$/).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'/api/pro/invoice-drafts (pro_invoice_fiscal_source, pro_invoice_extras_save)',
 async propose(input,ctx:ToolContext){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   if(await s.enObjeto(a.owner))return {kind:'answer',text:s.SOLO_EN_MI_NEGOCIO,href:'/dashboard/pro',ctaLabel:'Abrir'};
   const f=await buscarFuente(s,a,input.cliente);if('question' in f)return f.question;
   const workStage=f.kind==='work'?(await s.trabajoPorId(a.db,a.owner,f.sourceId))?.stage:null;
   const source=await fuente(a.db,a.owner,f);
   const {assistantLinks}=await import('@/lib/pro/assistant/core');
   const href=enlace(s,f,source,id=>assistantLinks.client(ctx.locale,id));
   if(!source)return {kind:'answer',text:'Ese trabajo no está disponible para cobrar.'};
   if(source.existingId)return {kind:'answer',text:`Ya tiene un cobro para ${f.label}. Ábralo para revisarlo.`,href,ctaLabel:'Abrir'};
   if(source.multipleWorks||!source.clientId)return {kind:'answer',text:'Ese origen necesita que elija el cliente o el trabajo en Mi negocio. Ábralo y toque "Preparar cobro".',href,ctaLabel:'Abrir'};
   const monto=parseMonto(input.monto);
   if(source.totalCents===null&&!monto)return {kind:'question',text:`¿Por cuánto es el cobro de ${f.label}?`};
   const total=source.totalCents!==null?source.totalCents/100:monto!;
   return tarjeta('crear_factura','Preparar cobro',[
    {label:'Cliente',value:String(source.receiver?.name??'')},
    {label:'Origen',value:f.label},
    f.kind==='work'&&workStage!=='completed'&&{label:'Aviso',value:'Ese trabajo todavía no está marcado como terminado. Confirme solo si ya puede cobrarlo.'},
    {label:'Concepto',value:input.concepto||source.title},
    {label:'Total',value:colones(total)+(source.totalCents!==null&&monto&&Math.round(monto*100)!==source.totalCents?' (según el trabajo; el monto que dijo no cambia el total)':'')},
    {label:'Importante',value:'No se envía al cliente ni registra dinero recibido. Usted lo revisa y lo envía desde Mi negocio.'},
   ],{cliente:input.cliente,concepto:input.concepto,monto:source.totalCents===null?input.monto:'',kind:f.kind,sourceId:f.sourceId,fingerprint:source.fingerprint});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.kind||!input.sourceId||!input.fingerprint)return {ok:false,error:'Revise los datos antes de confirmar.'};
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO_APPLY;
   if(await s.enObjeto(a.owner))return {ok:false,error:s.SOLO_EN_MI_NEGOCIO};
   const f={kind:input.kind,sourceId:input.sourceId};
   // Se vuelve a leer el origen al confirmar, pero se manda la huella de la TARJETA: si el trabajo cambió desde que la
   // persona la vio, no se guarda (y el SQL también lo rechazaría) y se le pide revisarlo de nuevo.
   const source=await fuente(a.db,a.owner,f);
   const {assistantLinks}=await import('@/lib/pro/assistant/core');
   const href=enlace(s,f,source,id=>assistantLinks.client(ctx.locale,id));
   if(!source)return {ok:false,error:'Ese origen ya no está disponible para cobrar.'};
   if(source.existingId)return {ok:true,text:'Ya existía un cobro para ese trabajo. No se creó otro.',href};
   if(source.multipleWorks||!source.clientId)return {ok:false,error:'Prepare este cobro desde Mi negocio.'};
   if(input.fingerprint!==source.fingerprint)return {ok:false,error:'El trabajo o su monto cambiaron desde que vio la tarjeta. Pídalo de nuevo para revisar el total.'};
   const monto=parseMonto(input.monto);
   if(source.totalCents===null&&!monto)return {ok:false,error:'Falta el monto del cobro.'};
   const [{invoiceMutationSchema,invoiceReceiverSchema},{preparationFromDefaults,documentDefaultsSchema},{invoiceIssuerSchema},{crTodayISO}]=await Promise.all([
    import('@/lib/pro/invoice-drafts'),import('@/lib/pro/invoice-document-settings'),import('@/lib/pro/invoice-preparation'),import('@/lib/time-cr'),
   ]);
   // Los mismos valores por defecto que GET /api/pro/invoice-drafts para un borrador nuevo.
   const [defaults,documents,identity]=await Promise.all([
    a.db.rpc('pro_invoice_issuer_read',{p_user:a.owner}),a.db.rpc('pro_invoice_document_settings_read',{p_user:a.owner}),a.db.rpc('pro_company_fiscal_identity',{p_owner:a.owner}),
   ]);
   if(defaults.error||documents.error||identity.error)return FALLO_GUARDADO;
   const issuer=invoiceIssuerSchema.parse({...defaults.data.issuer,...(identity.data?.issuer??{})});
   const docDefaults=documentDefaultsSchema.parse(documents.data.defaults);
   const receiver=invoiceReceiverSchema.safeParse(source.receiver);
   const payload=invoiceMutationSchema.parse({
    action:'create',kind:f.kind,sourceId:f.sourceId,clientId:source.clientId,fingerprint:input.fingerprint,
    ...(source.totalCents===null?{manualTotalCents:Math.round(monto!*100)}:{}),
    title:(input.concepto||source.title).slice(0,160),notes:docDefaults.notes??'',
    receiver:receiver.success?receiver.data:{name:String(source.receiver?.name||input.cliente).slice(0,160),identification:'',email:'',phone:'',address:''},
    preparation:preparationFromDefaults(docDefaults,issuer,crTodayISO()),
   });
   const saved=await a.db.rpc('pro_invoice_extras_save',{p_user:a.owner,p_input:payload});
   if(saved.error)return {ok:false,error:saved.error.code==='40001'?'El trabajo cambió. Intente de nuevo.':saved.error.code==='22023'||saved.error.code==='23514'?'Revise el cliente y los impuestos en Mi negocio. No se guardó nada.':FALLO_GUARDADO.error};
   return {ok:true,text:'Cobro guardado. Todavía no se envió al cliente.',href};
  }catch{return FALLO_GUARDADO;}
 },
});
