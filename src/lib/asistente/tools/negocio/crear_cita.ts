import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,SIN_ACCESO,SIN_ACCESO_APPLY,UUID_RE,fechaLarga,horaLarga,parseFecha,parseHora,preguntaCliente,rangoCita,tarjeta} from '@/lib/asistente/tools/negocio/_comun';

/**
 * Cita o visita con un cliente existente, en hora de Costa Rica («mañana a las 3», «el lunes a las 8 de la mañana»).
 * Guarda por el mismo camino que la Agenda (saveAppointment + pro_patch_core 'work', etapa «scheduled»), así respeta
 * los choques de horario y la anticipación configurados. Dura una hora; se cambia en la Agenda.
 */
const DURACION_MIN=60;
export default defineTool({
 name:'crear_cita',
 group:'negocio',
 description:'Agendar una cita o visita con un cliente (día y hora).',
 parameters:params({cliente:'Nombre del cliente.',fecha:'Fecha AAAA-MM-DD tomada del calendario (o como la dijo: «mañana», «el lunes»).',hora:'Hora HH:MM de 24 horas (o como la dijo: «a las 3»); texto vacío si no la dijo.',motivo:'Para qué es la cita; texto vacío si no lo dijo.'},['hora','motivo']),
 input:z.object({
  cliente:textoObligatorio(160),
  fecha:textoObligatorio(80),
  hora:texto(40),
  motivo:texto(160),
  clienteId:texto(160).optional(),
  id:texto(60).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'PATCH /api/pro/agenda (saveAppointment + pro_patch_core)',
 async propose(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   const fecha=parseFecha(input.fecha,ctx.today.date)??parseFecha(input.hora,ctx.today.date);
   if(!fecha)return {kind:'question',text:'¿Para qué día es la cita?'};
   const hora=parseHora(input.hora)??parseHora(input.fecha);
   if(!hora)return {kind:'question',text:`¿A qué hora es la cita del ${fechaLarga(fecha)}?`};
   const {start}=rangoCita(fecha,hora,DURACION_MIN);
   if(Date.parse(start)<Date.now()+15*60000)return {kind:'question',text:'Esa hora ya pasó o es muy pronto. ¿Para qué día y hora es la cita?'};
   const matches=await s.buscarCliente(a.db,a.owner,input.cliente);
   if(matches.length!==1)return preguntaCliente(input.cliente,matches);
   const client=matches[0]!;
   return tarjeta('crear_cita','Agendar cita',[
    {label:'Cliente',value:client.name},
    {label:'Fecha',value:fechaLarga(fecha)},
    {label:'Hora',value:`${horaLarga(hora)} (hora de Costa Rica)`},
    {label:'Duración',value:'1 hora'},
    {label:'Motivo',value:input.motivo||'Cita'},
   ],{cliente:input.cliente,fecha,hora,motivo:input.motivo,clienteId:client.id,id:crypto.randomUUID()});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.clienteId||!input.id||!UUID_RE.test(input.id))return {ok:false,error:'Revise los datos antes de confirmar.'};
   const fecha=parseFecha(input.fecha,ctx.today.date),hora=parseHora(input.hora);
   if(!fecha||!hora)return {ok:false,error:'Revise la fecha y la hora.'};
   const {start,end}=rangoCita(fecha,hora,DURACION_MIN);
   if(Date.parse(start)<Date.now()+15*60000)return {ok:false,error:'Elija un horario futuro.'};
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO_APPLY;
   const r=await s.guardarTrabajo(a.db,a.owner,{id:input.id,clientId:input.clienteId,service:(input.motivo||'Cita').slice(0,160),start,end,stage:'scheduled'});
   return r.ok?{ok:true,text:`Cita agendada el ${fechaLarga(fecha)} a las ${horaLarga(hora)}.`,href:s.enlaces.trabajo(input.id)}:{ok:false,error:r.error};
  }catch{return FALLO_GUARDADO;}
 },
});
