import {z} from 'zod';
import {defineTool,params,pendiente,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: pro_work (seguimiento de trabajos).
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'actualizar_trabajo',
 group:'negocio',
 description:"Cambiar el estado de un trabajo o proyecto (por ejemplo «en proceso», «terminado») para el seguimiento, solo cuando el profesional pide cambiar el estado. Un avance o trabajo hecho se anota con anotar_en_proyecto.",
 parameters:params({"referencia":"Cliente o proyecto.","estado":"Nuevo estado con las palabras del profesional."},[]),
 input:z.object({
 referencia:textoObligatorio(200),
 estado:textoObligatorio(200),
 }),
 auth:'admin_pro',
 write:true,
 status:'planned',
 backedBy:"pro_work (seguimiento de trabajos)",
 propose:pendiente,
});
