import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: /dashboard/profesional.
// Al implementarlo: propose() devuelve {kind:'confirm',card} sin guardar; apply() guarda con p_actor = la cuenta. Ver docs/asistente/plan.md.
export default defineTool({
 name:'configurar_perfil',
 group:'crear',
 description:"Ayudar a un profesional a completar su perfil: descripción, fotos, horario, zonas o verificación de cédula. Para agregar o cambiar un servicio o su precio use agregar_servicio.",
 parameters:params({"tema":{"description":"Qué parte del perfil.","enum":["descripcion","fotos","horario","zonas","verificar_cedula"]},"contenido":"Lo que dijo para esa parte (por ejemplo su horario o a qué se dedica); texto vacío si no."},["contenido"]),
 input:z.object({
 tema:textoObligatorio(200),
 contenido:texto(2000),
 }),
 auth:'professional',
 write:true,
 status:'planned',
 backedBy:"/dashboard/profesional",
 propose:pendiente,
});
