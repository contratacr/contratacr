import {z} from 'zod';
import {defineTool,params,pendiente,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/lib/pro/assistant/core.ts (anotar_en_proyecto).
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'anotar_en_proyecto',
 group:'negocio',
 description:"Anotar en la bitácora privada de un proyecto lo que se hizo o pasó. Nunca se envía al cliente.",
 parameters:params({"referencia":"Cliente o proyecto, por ejemplo «baño de Ana Solís».","texto":"La nota en primera persona, breve, sin inventar datos."},[]),
 input:z.object({
 referencia:textoObligatorio(200),
 texto:textoObligatorio(2000),
 }),
 auth:'admin_pro',
 write:true,
 status:'planned',
 backedBy:"src/lib/pro/assistant/core.ts (anotar_en_proyecto)",
 propose:pendiente,
});
