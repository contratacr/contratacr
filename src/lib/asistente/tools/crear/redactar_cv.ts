import {z} from 'zod';
import {defineTool,params,pendiente,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/lib/cv/ia.ts (MODELO_IA_CV).
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'redactar_cv',
 group:'crear',
 description:"Redactar o mejorar el currículum de la persona con los datos que dio.",
 parameters:params({"seccion":{"description":"Parte del currículum.","enum":["perfil","experiencia","educacion","habilidades","completo"]},"contenido":"Datos que dio la persona."},[]),
 input:z.object({
 seccion:textoObligatorio(200),
 contenido:textoObligatorio(2000),
 }),
 auth:'signed_in',
 write:true,
 status:'planned',
 backedBy:"src/lib/cv/ia.ts (MODELO_IA_CV)",
 propose:pendiente,
});
