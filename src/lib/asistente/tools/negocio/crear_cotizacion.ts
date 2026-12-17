import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/app/api/pro (cotizaciones) / src/app/api/quotes.
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'crear_cotizacion',
 group:'negocio',
 description:"Preparar una cotización para un cliente con el trabajo y el monto.",
 parameters:params({"cliente":"Nombre del cliente.","descripcion":"Trabajo a cotizar.","monto":"Monto en colones solo con números; texto vacío si no lo dijo."},["monto"]),
 input:z.object({
 cliente:textoObligatorio(200),
 descripcion:textoObligatorio(2000),
 monto:texto(200),
 }),
 auth:'admin_pro',
 write:true,
 status:'planned',
 backedBy:"src/app/api/pro (cotizaciones) / src/app/api/quotes",
 propose:pendiente,
});
