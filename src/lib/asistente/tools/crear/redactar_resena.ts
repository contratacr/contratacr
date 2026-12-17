import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: /api/reviews.
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'redactar_resena',
 group:'crear',
 description:"Ayudar a escribir una reseña sobre un profesional o negocio que la persona contrató o visitó.",
 parameters:params({"destino":"Nombre del profesional o negocio.","experiencia":"Lo que contó de su experiencia.","estrellas":"De 1 a 5 si lo dijo; texto vacío si no."},["estrellas"]),
 input:z.object({
 destino:textoObligatorio(200),
 experiencia:textoObligatorio(2000),
 estrellas:texto(200),
 }),
 auth:'signed_in',
 write:true,
 status:'planned',
 backedBy:"/api/reviews",
 propose:pendiente,
});
