import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: /dashboard/profesional?tab=services.
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'agregar_servicio',
 group:'crear',
 description:"Agregar o cambiar un servicio del perfil profesional con sus zonas y precio de referencia.",
 parameters:params({"servicio":"Servicio a agregar o cambiar.","zonas":"Zonas donde lo ofrece; texto vacío si no lo dijo.","precio":"Precio de referencia en colones; texto vacío si no lo dijo."},["zonas","precio"]),
 input:z.object({
 servicio:textoObligatorio(200),
 zonas:texto(200),
 precio:texto(200),
 }),
 auth:'professional',
 write:true,
 status:'planned',
 backedBy:"/dashboard/profesional?tab=services",
 propose:pendiente,
});
