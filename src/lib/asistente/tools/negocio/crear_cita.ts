import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/app/api/pro/agenda, appointment-*.
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'crear_cita',
 group:'negocio',
 description:"Agendar una cita o visita con un cliente.",
 parameters:params({"cliente":"Nombre del cliente.","fecha":"Fecha AAAA-MM-DD tomada del calendario.","hora":"Hora HH:MM de 24 horas; texto vacío si no la dijo.","motivo":"Para qué es la cita; texto vacío si no lo dijo."},["hora","motivo"]),
 input:z.object({
 cliente:textoObligatorio(200),
 fecha:textoObligatorio(200),
 hora:texto(200),
 motivo:texto(200),
 }),
 auth:'admin_pro',
 write:true,
 status:'planned',
 backedBy:"src/app/api/pro/agenda, appointment-*",
 propose:pendiente,
});
