import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: /promociones.
// Al implementarlo: propose() no guarda nada. Ver docs/asistente/plan.md.
export default defineTool({
 name:'buscar_promociones',
 group:'buscar',
 description:"Buscar promociones y descuentos vigentes de negocios.",
 parameters:params({"tema":"Qué promoción busca, por ejemplo «pizza» o «gimnasio».","lugar":"Provincia o cantón; texto vacío si no lo dijo."},["lugar"]),
 input:z.object({
 tema:textoObligatorio(200),
 lugar:texto(200),
 }),
 auth:'public',
 write:false,
 status:'planned',
 backedBy:"/promociones",
 propose:pendiente,
});
