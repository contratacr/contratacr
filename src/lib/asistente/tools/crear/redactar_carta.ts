import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/lib/cv/ia.ts.
// Al implementarlo: propose() no guarda nada. Ver docs/asistente/plan.md.
export default defineTool({
 name:'redactar_carta',
 group:'crear',
 description:"Redactar una carta de presentación para un puesto.",
 parameters:params({"puesto":"Puesto o empresa al que aplica.","contenido":"Datos de la persona para la carta; texto vacío si no hay."},["contenido"]),
 input:z.object({
 puesto:textoObligatorio(200),
 contenido:texto(2000),
 }),
 auth:'signed_in',
 write:false,
 status:'planned',
 backedBy:"src/lib/cv/ia.ts",
 propose:pendiente,
});
