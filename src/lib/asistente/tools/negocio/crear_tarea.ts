import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,SIN_ACCESO,SIN_ACCESO_APPLY,UUID_RE,fechaLarga,horaLarga,parseFecha,parseHora,tarjeta} from '@/lib/asistente/tools/negocio/_comun';

/**
 * Tarea pendiente en un proyecto (algo por hacer, una visita, un cobro). Reutiliza el asistente de Pro: resolveProject y
 * applyActions → pro_work_tasks_mutate con p_actor = la cuenta. Fecha y hora en español de Costa Rica («el lunes», «a las 3»).
 */
export default defineTool({
 name:'crear_tarea',
 group:'negocio',
 description:'Crear una tarea pendiente en un proyecto: algo por hacer, una visita próxima o un cobro pendiente.',
 parameters:params({referencia:'Cliente o proyecto.',titulo:'Título corto, por ejemplo "Cobrar ₡50.000".',fecha:'Fecha AAAA-MM-DD del calendario (o como la dijo, por ejemplo "el lunes"); texto vacío si no la dijo.',hora:'Hora HH:MM; texto vacío si no la dijo.'},['fecha','hora']),
 input:z.object({
  referencia:textoObligatorio(160),
  titulo:textoObligatorio(160),
  fecha:texto(80),
  hora:texto(40),
  workId:texto(160).optional(),
  id:texto(60).optional(),
  actionId:texto(60).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'src/lib/pro/assistant/core.ts (resolveProject, applyActions → pro_work_tasks_mutate)',
 async propose(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   const fecha=parseFecha(input.fecha,ctx.today.date),hora=parseHora(input.hora);
   if(input.fecha&&!fecha)return {kind:'question',text:`No entendí la fecha "${input.fecha}". ¿Para qué día es la tarea?`};
   const r=await s.resolverTrabajo(a.db,a.owner,input.referencia);if('question' in r)return r.question;
   return tarjeta('crear_tarea','Crear tarea',[
    {label:'Proyecto',value:r.label},
    {label:'Tarea',value:input.titulo},
    {label:'Fecha',value:fecha?fechaLarga(fecha):'Sin fecha'},
    hora?{label:'Hora',value:horaLarga(hora)}:null,
   ],{referencia:input.referencia,titulo:input.titulo,fecha:fecha??'',hora:hora??'',workId:r.workId,id:crypto.randomUUID(),actionId:crypto.randomUUID()});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.workId||!input.id||!input.actionId||!UUID_RE.test(input.id)||!UUID_RE.test(input.actionId))return {ok:false,error:'Revise los datos antes de confirmar.'};
   const fecha=parseFecha(input.fecha,ctx.today.date),hora=parseHora(input.hora);
   const title=(hora&&!input.titulo.includes(hora)?`${input.titulo} (${hora})`:input.titulo).slice(0,160);
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO_APPLY;
   const {applyActions,AssistantAuthError}=await import('@/lib/pro/assistant/core');
   try{
    const [r]=await applyActions(await s.assistantDb(a.db,a.owner),a.owner,[{kind:'create_task',actionId:input.actionId,id:input.id,workId:input.workId,workLabel:'',reference:input.referencia,candidates:[],title,dueDate:fecha,details:''}],ctx.locale);
    return r?.ok?{ok:true,text:`Tarea creada: ${title}.`,href:r.href}:{ok:false,error:r?.error??FALLO_GUARDADO.error};
   }catch(e){if(e instanceof AssistantAuthError)return {ok:false,error:'Ese proyecto no está disponible. No se guardó nada.'};throw e;}
  }catch{return FALLO_GUARDADO;}
 },
});
