import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/app/api/ai-assistant/route.ts (resolveSearch, realProfessionalMatches).
// Al implementarlo: propose() no guarda nada. Ver docs/asistente/plan.md.
export default defineTool({
 name:'buscar_profesionales',
 group:'buscar',
 description:"Buscar profesionales de un servicio (plomería, electricidad, limpieza…) en una zona de Costa Rica.",
 parameters:params({"servicio":"Servicio u oficio con las palabras de la persona, por ejemplo «fontanero» o «arreglar aires».","lugar":"Provincia, cantón o distrito de Costa Rica; texto vacío si no lo dijo.","cuando":"Cuándo lo necesita («hoy», «mañana», «ahora»); texto vacío si no lo dijo."},["lugar","cuando"]),
 input:z.object({
 servicio:textoObligatorio(200),
 lugar:texto(200),
 cuando:texto(200),
 }),
 auth:'public',
 write:false,
 status:'planned',
 backedBy:"src/app/api/ai-assistant/route.ts (resolveSearch, realProfessionalMatches)",
 propose:pendiente,
});
