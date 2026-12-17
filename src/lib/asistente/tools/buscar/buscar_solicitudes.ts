import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: /solicitudes.
// Al implementarlo: propose() no guarda nada. Ver docs/asistente/plan.md.
export default defineTool({
 name:'buscar_solicitudes',
 group:'buscar',
 description:"Buscar solicitudes de trabajo publicadas por clientes (para profesionales que buscan clientes).",
 parameters:params({"servicio":"Servicio de las solicitudes.","lugar":"Provincia o cantón; texto vacío si no lo dijo."},["lugar"]),
 input:z.object({
 servicio:textoObligatorio(200),
 lugar:texto(200),
 }),
 auth:'public',
 write:false,
 status:'planned',
 backedBy:"/solicitudes",
 propose:pendiente,
});
