import {z} from 'zod';
import {defineTool,params,pendiente,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/app/api/pro (facturación, accounting).
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'crear_factura',
 group:'negocio',
 description:"Preparar una factura o cobro para un cliente.",
 parameters:params({"cliente":"Nombre del cliente.","concepto":"Concepto del cobro.","monto":"Monto en colones solo con números."},[]),
 input:z.object({
 cliente:textoObligatorio(200),
 concepto:textoObligatorio(200),
 monto:textoObligatorio(200),
 }),
 auth:'admin_pro',
 write:true,
 status:'planned',
 backedBy:"src/app/api/pro (facturación, accounting)",
 propose:pendiente,
});
