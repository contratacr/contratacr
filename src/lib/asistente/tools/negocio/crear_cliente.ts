import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,SIN_ACCESO,SIN_ACCESO_APPLY,UUID_RE,tarjeta} from '@/lib/asistente/tools/negocio/_comun';

/**
 * Cliente nuevo. Reutiliza el asistente de Pro (src/lib/pro/assistant/core.ts): similarClients para avisar de un
 * posible duplicado y applyActions → pro_client_write_record con p_actor = la cuenta. Los ids salen de propose():
 * confirmar dos veces no duplica (el RPC es idempotente por actionId).
 */
const correoValido=(v:string)=>z.string().email().max(254).safeParse(v).success;
export default defineTool({
 name:'crear_cliente',
 group:'negocio',
 description:'Registrar un cliente nuevo del profesional (nombre y, si lo dijo, teléfono y correo).',
 parameters:params({nombre:'Nombre completo tal como lo escribió.',telefono:'Teléfono; texto vacío si no lo dijo.',correo:'Correo; texto vacío si no lo dijo.'},['telefono','correo']),
 input:z.object({
  nombre:textoObligatorio(160),
  telefono:texto(30),
  correo:texto(254),
  // Solo de la tarjeta (el modelo no los ve): ids generados en propose().
  id:texto(60).optional(),
  actionId:texto(60).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'src/lib/pro/assistant/core.ts (similarClients, applyActions → pro_client_write_record)',
 async propose(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   if(input.correo&&!correoValido(input.correo))return {kind:'question',text:`El correo "${input.correo}" no parece válido. ¿Me lo puede escribir de nuevo?`};
   const {similarClients}=await import('@/lib/pro/assistant/core');
   const dup=similarClients(input.nombre,await s.clientes(a.db,a.owner))[0];
   return tarjeta('crear_cliente','Registrar cliente',[
    {label:'Nombre',value:input.nombre},
    {label:'Teléfono',value:input.telefono},
    {label:'Correo',value:input.correo},
    dup&&{label:'Aviso',value:`Ya tiene un cliente llamado "${dup.name}". Confirme solo si es otra persona.`},
   ],{nombre:input.nombre,telefono:input.telefono,correo:input.correo,id:crypto.randomUUID(),actionId:crypto.randomUUID()});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.id||!input.actionId||!UUID_RE.test(input.id)||!UUID_RE.test(input.actionId))return {ok:false,error:'Revise los datos antes de confirmar.'};
   if(input.correo&&!correoValido(input.correo))return {ok:false,error:'Revise el correo.'};
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO_APPLY;
   const {applyActions}=await import('@/lib/pro/assistant/core');
   const [r]=await applyActions(await s.assistantDb(a.db,a.owner),a.owner,[{kind:'create_client',actionId:input.actionId,id:input.id,name:input.nombre,phone:input.telefono,email:input.correo,duplicateOf:null}],ctx.locale);
   return r?.ok?{ok:true,text:`Cliente registrado: ${input.nombre}.`,href:r.href}:{ok:false,error:r?.error??FALLO_GUARDADO.error};
  }catch{return FALLO_GUARDADO;}
 },
});
