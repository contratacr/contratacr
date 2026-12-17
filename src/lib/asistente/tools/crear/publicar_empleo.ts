import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: empleos de clientes (migración 775, revisión de administración).
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'publicar_empleo',
 group:'crear',
 description:"Preparar una oferta de empleo (puesto, zona, horario, salario). Pasa por revisión del equipo antes de publicarse.",
 parameters:params({"puesto":"Puesto.","lugar":"Provincia o cantón.","detalle":"Requisitos, horario y salario si los dijo; texto vacío si no."},["lugar","detalle"]),
 input:z.object({
 puesto:textoObligatorio(200),
 lugar:texto(200),
 detalle:texto(2000),
 }),
 auth:'signed_in',
 write:true,
 status:'planned',
 backedBy:"empleos de clientes (migración 775, revisión de administración)",
 propose:pendiente,
});
