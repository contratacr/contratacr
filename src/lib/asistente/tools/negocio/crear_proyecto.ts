import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,SIN_ACCESO,SIN_ACCESO_APPLY,UUID_RE,preguntaCliente,tarjeta} from '@/lib/asistente/tools/negocio/_comun';

/**
 * Proyecto (trabajo) nuevo para un cliente existente, sin fechas: el mismo camino que «Nuevo proyecto» de Mi negocio
 * (saveAppointment + pro_patch_core 'work', etapa «new»). La dirección, si la dijo, queda como nota privada del proyecto
 * (applyActions → pro_project_notes_mutate), porque el trabajo no tiene campo de dirección.
 */
export default defineTool({
 name:'crear_proyecto',
 group:'negocio',
 description:'Crear un proyecto o trabajo nuevo para un cliente.',
 parameters:params({cliente:'Nombre del cliente.',servicio:'Trabajo o servicio del proyecto.',direccion:'Lugar del trabajo; texto vacío si no lo dijo.'},['direccion']),
 input:z.object({
  cliente:textoObligatorio(160),
  servicio:textoObligatorio(160),
  direccion:texto(300),
  clienteId:texto(160).optional(),
  id:texto(60).optional(),
  notaId:texto(60).optional(),
  actionId:texto(60).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'src/components/pro/project-create.tsx → PATCH /api/pro/agenda (saveAppointment + pro_patch_core)',
 async propose(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   const matches=await s.buscarCliente(a.db,a.owner,input.cliente);
   if(matches.length!==1)return preguntaCliente(input.cliente,matches);
   const client=matches[0]!;
   const servicio=input.servicio.charAt(0).toUpperCase()+input.servicio.slice(1);
   return tarjeta('crear_proyecto','Crear proyecto',[
    {label:'Cliente',value:client.name},
    {label:'Proyecto',value:servicio},
    {label:'Dirección',value:input.direccion},
    {label:'Fechas',value:'Sin programar. Puede ponerlas después en el proyecto.'},
   ],{cliente:input.cliente,servicio,direccion:input.direccion,clienteId:client.id,id:crypto.randomUUID(),notaId:crypto.randomUUID(),actionId:crypto.randomUUID()});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.clienteId||!input.id||!UUID_RE.test(input.id))return {ok:false,error:'Revise los datos antes de confirmar.'};
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO_APPLY;
   const r=await s.guardarTrabajo(a.db,a.owner,{id:input.id,clientId:input.clienteId,service:input.servicio,start:'',end:'',stage:'new'});
   if(!r.ok)return {ok:false,error:r.error};
   let extra='';
   if(input.direccion&&input.notaId&&input.actionId&&UUID_RE.test(input.notaId)&&UUID_RE.test(input.actionId)){
    const {applyActions}=await import('@/lib/pro/assistant/core');
    const [n]=await applyActions(await s.assistantDb(a.db,a.owner),a.owner,[{kind:'add_note',actionId:input.actionId,id:input.notaId,workId:input.id,workLabel:'',reference:input.cliente,candidates:[],body:'Dirección: '+input.direccion}],ctx.locale).catch(()=>[undefined]);
    if(!n?.ok)extra=' No se pudo guardar la dirección; agréguela en las notas del proyecto.';
   }
   return {ok:true,text:`Proyecto creado: ${input.servicio}.${extra}`,href:s.enlaces.trabajo(input.id)};
  }catch{return FALLO_GUARDADO;}
 },
});
