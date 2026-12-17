import {z} from 'zod';
import {defineTool,params,textoObligatorio} from '@/lib/asistente/define';

/** Siempre disponible: UNA pregunta corta cuando falta un dato indispensable o no se entiende el pedido. */
export default defineTool({
 name:'preguntar',
 group:'general',
 description:'Hacer UNA pregunta corta cuando no se entiende qué quiere la persona o falta un dato indispensable (por ejemplo la zona).',
 parameters:params({pregunta:'La pregunta, tratando a la persona de usted.'}),
 input:z.object({pregunta:textoObligatorio(300)}),
 auth:'public',
 write:false,
 status:'live',
 async propose(input){return {kind:'question',text:input.pregunta};},
});
