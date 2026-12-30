import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,IVA_LABEL,SIN_ACCESO,SIN_ACCESO_APPLY,UUID_RE,colones,parseIva,parseMonto,parseRenglones,preguntaCliente,tarjeta,type ModoIva} from '@/lib/asistente/tools/negocio/_comun';

/**
 * Cotización para un cliente existente, con renglones sacados del texto («pintar 3 cuartos, 45 mil cada uno; materiales
 * 20 mil»). IVA como el editor de cotizaciones: incluido por defecto, «más IVA» o «exento» si lo dice; los totales se
 * calculan con quoteTotals() (src/lib/quotes.ts) y el SQL los vuelve a calcular. Guarda por el mismo camino que «Nueva
 * cotización» de Mi negocio (pro_direct_project_quote_create, contexto directo, idempotente por clientActionId).
 * No se envía al cliente: el profesional decide cuándo compartirla.
 */
const VALID_DAYS=15;
function lineas(input:{cliente:string;descripcion:string;monto:string}){
 return parseRenglones(input.descripcion,{cliente:input.cliente,montoTotal:parseMonto(input.monto)});
}
export default defineTool({
 name:'crear_cotizacion',
 group:'negocio',
 description:'Preparar una cotización para un cliente con los trabajos y sus montos (por ejemplo "pintar 3 cuartos a Juan, 45 mil cada uno").',
 parameters:params({
  cliente:'Nombre del cliente.',
  descripcion:'Los trabajos con sus montos tal como los dijo, por ejemplo "pintar 3 cuartos, 45 mil cada uno; materiales 20 mil".',
  monto:'Monto total en colones si lo dijo aparte (por ejemplo "45 mil" o "₡45.000"); texto vacío si no.',
  iva:'"más IVA", "IVA incluido" o "exento" si lo dijo; texto vacío si no.',
 },['monto','iva']),
 input:z.object({
  cliente:textoObligatorio(160),
  descripcion:textoObligatorio(2000),
  monto:texto(60),
  iva:texto(60),
  clienteId:texto(160).optional(),
  actionId:texto(60).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'src/lib/quotes.ts (quoteTotals) + pro_direct_project_quote_create (/api/pro/quote-create)',
 async propose(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   if(await s.enObjeto(a.owner))return {kind:'answer',text:s.SOLO_EN_MI_NEGOCIO,href:'/dashboard/pro',ctaLabel:'Abrir'};
   const items=lineas(input);
   if(!items.length)return {kind:'question',text:'¿Por cuánto es la cotización? Puede decirlo por trabajo, por ejemplo "45 mil cada cuarto".'};
   const matches=await s.buscarCliente(a.db,a.owner,input.cliente);
   if(matches.length!==1)return preguntaCliente(input.cliente,matches);
   const client=matches[0]!,modo:ModoIva=parseIva(input.iva,input.descripcion);
   const {quoteTotals}=await import('@/lib/quotes');
   const totals=quoteTotals(items,modo);
   return tarjeta('crear_cotizacion','Crear cotización',[
    {label:'Cliente',value:client.name},
    ...items.map((it,i)=>({label:items.length>1?`Renglón ${i+1}`:'Trabajo',value:it.quantity===1?`${it.description}: ${colones(it.unit_price)}`:`${it.description}: ${it.quantity} × ${colones(it.unit_price)} = ${colones(it.quantity*it.unit_price)}`})),
    {label:'IVA',value:IVA_LABEL[modo]},
    modo!=='exento'&&{label:modo==='incluido'?'IVA incluido':'IVA',value:colones(totals.tax_amount)},
    {label:'Total',value:colones(totals.total)},
    {label:'Validez',value:`${VALID_DAYS} días`},
    {label:'Envío',value:'Se guarda en Mi negocio. No se envía al cliente hasta que usted la comparta.'},
   ],{cliente:input.cliente,descripcion:input.descripcion,monto:input.monto,iva:modo,clienteId:client.id,actionId:crypto.randomUUID()});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.clienteId||!input.actionId||!UUID_RE.test(input.actionId))return {ok:false,error:'Revise los datos antes de confirmar.'};
   const items=lineas(input);if(!items.length)return {ok:false,error:'Falta el monto de la cotización.'};
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a||!ctx.req)return SIN_ACCESO_APPLY;
   if(await s.enObjeto(a.owner))return {ok:false,error:s.SOLO_EN_MI_NEGOCIO};
   const client=await s.clientePorId(a.db,a.owner,input.clienteId);
   if(!client)return {ok:false,error:'El cliente ya no está disponible.'};
   const [{directProjectQuoteSchema,directProjectPublicCode},{writeSourceColumns}]=await Promise.all([import('@/lib/pro/direct-project-quotes'),import('@/lib/security/write-guard')]);
   const title=(items.length===1?items[0]!.description:`Cotización para ${client.name}`).slice(0,160);
   const body=directProjectQuoteSchema.parse({
    context:'direct',clientActionId:input.actionId,proClientId:client.id,
    clientName:String(client.name).slice(0,160),clientPhone:client.phone?String(client.phone).slice(0,40):null,clientCedula:null,
    clientEmail:typeof client.email==='string'&&client.email?client.email.slice(0,254):null,
    title,notes:null,items,taxMode:parseIva(input.iva,input.descripcion),validDays:VALID_DAYS,
   });
   const source={...writeSourceColumns(ctx.req),public_code:directProjectPublicCode()};
   const saved=await a.db.rpc('pro_direct_project_quote_create',{p_actor:a.owner,p_input:body,p_source:source});
   if(saved.error)return {ok:false,error:saved.error.code==='42501'?'Su cuenta no puede crear cotizaciones en este momento.':saved.error.code==='40001'?'El cliente cambió. Intente de nuevo.':FALLO_GUARDADO.error};
   const quote=(saved.data as {quote?:{total?:number;quote_number?:number}}|null)?.quote;
   const {assistantLinks}=await import('@/lib/pro/assistant/core');
   return {ok:true,text:`Cotización${quote?.quote_number?' #'+quote.quote_number:''} creada para ${client.name}${typeof quote?.total==='number'?' por '+colones(quote.total):''}. No se envió al cliente.`,href:assistantLinks.client(ctx.locale,client.id)};
  }catch{return FALLO_GUARDADO;}
 },
});
