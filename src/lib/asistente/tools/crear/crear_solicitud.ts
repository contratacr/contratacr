import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: actionHref publish_request en src/app/api/ai-assistant/route.ts.
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'crear_solicitud',
 group:'crear',
 description:"Preparar una solicitud para que varios profesionales coticen. Abre el formulario ya lleno; la persona lo revisa y lo publica (ese es el paso «Confirmar»).",
 parameters:params({"servicio":"Servicio que necesita.","lugar":"Provincia o cantón.","detalle":"Detalles del trabajo con las palabras de la persona; texto vacío si no hay.","fecha":"Fecha AAAA-MM-DD tomada del calendario; texto vacío si no la dijo."},["lugar","detalle","fecha"]),
 input:z.object({
 servicio:textoObligatorio(200),
 lugar:texto(200),
 detalle:texto(2000),
 fecha:texto(200),
 }),
 auth:'public',
 write:true,
 status:'planned',
 backedBy:"actionHref publish_request en src/app/api/ai-assistant/route.ts",
 propose:pendiente,
});
