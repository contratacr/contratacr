import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/lib/pro/assistant/core.ts (crear_cliente).
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'crear_cliente',
 group:'negocio',
 description:"Registrar un cliente nuevo del profesional.",
 parameters:params({"nombre":"Nombre completo tal como lo escribió.","telefono":"Teléfono; texto vacío si no lo dijo.","correo":"Correo; texto vacío si no lo dijo."},["telefono","correo"]),
 input:z.object({
 nombre:textoObligatorio(200),
 telefono:texto(200),
 correo:texto(200),
 }),
 auth:'admin_pro',
 write:true,
 status:'planned',
 backedBy:"src/lib/pro/assistant/core.ts (crear_cliente)",
 propose:pendiente,
});
