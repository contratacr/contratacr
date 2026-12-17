import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/lib/pro/assistant/core.ts (crear_tarea).
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'crear_tarea',
 group:'negocio',
 description:"Crear una tarea pendiente en un proyecto: algo por hacer o un cobro pendiente.",
 parameters:params({"referencia":"Cliente o proyecto.","titulo":"Título corto, por ejemplo «Cobrar ₡50.000».","fecha":"Fecha AAAA-MM-DD del calendario; texto vacío si no la dijo.","hora":"Hora HH:MM; texto vacío si no la dijo."},["fecha","hora"]),
 input:z.object({
 referencia:textoObligatorio(200),
 titulo:textoObligatorio(200),
 fecha:texto(200),
 hora:texto(200),
 }),
 auth:'admin_pro',
 write:true,
 status:'planned',
 backedBy:"src/lib/pro/assistant/core.ts (crear_tarea)",
 propose:pendiente,
});
