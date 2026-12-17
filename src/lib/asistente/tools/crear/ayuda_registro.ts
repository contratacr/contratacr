import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: PRODUCT_INTENTS en src/app/api/ai-assistant/route.ts.
// Al implementarlo: propose() no guarda nada. Ver docs/asistente/plan.md.
export default defineTool({
 name:'ayuda_registro',
 group:'crear',
 description:"Ayudar a crear una cuenta de cliente o de profesional, iniciar sesión o recuperar la contraseña.",
 parameters:params({"tema":{"description":"Qué necesita.","enum":["registrarse_cliente","registrarse_profesional","iniciar_sesion","recuperar_contrasena"]},"servicio":"Servicio que ofrece, si se registra como profesional; texto vacío si no."},["servicio"]),
 input:z.object({
 tema:textoObligatorio(200),
 servicio:texto(200),
 }),
 auth:'public',
 write:false,
 status:'planned',
 backedBy:"PRODUCT_INTENTS en src/app/api/ai-assistant/route.ts",
 propose:pendiente,
});
