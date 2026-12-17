import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/lib/jobs (empleos).
// Al implementarlo: propose() no guarda nada. Ver docs/asistente/plan.md.
export default defineTool({
 name:'buscar_empleos',
 group:'buscar',
 description:"Buscar ofertas de empleo publicadas por puesto y zona.",
 parameters:params({"puesto":"Puesto o área de trabajo.","lugar":"Provincia o cantón; texto vacío si no lo dijo."},["lugar"]),
 input:z.object({
 puesto:textoObligatorio(200),
 lugar:texto(200),
 }),
 auth:'public',
 write:false,
 status:'planned',
 backedBy:"src/lib/jobs (empleos)",
 propose:pendiente,
});
