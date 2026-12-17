import {z} from 'zod';
import {defineTool,params,textoObligatorio} from '@/lib/asistente/define';

/**
 * Borrador de WhatsApp para un cliente. NO envía nada ni guarda nada: devuelve el texto para copiar (y, si la ruta
 * resuelve el teléfono del cliente, un enlace wa.me que abre WhatsApp con el texto; la persona lo envía ella misma).
 */
export default defineTool({
 name:'redactar_whatsapp',
 group:'negocio',
 description:'Redactar un mensaje de WhatsApp para un cliente (avisos, recordatorios, cotización lista). No lo envía: el profesional lo copia.',
 parameters:params({cliente:'Nombre del cliente.',mensaje:'El mensaje completo, cordial y breve, tratando al cliente de usted, sin inventar datos.'}),
 input:z.object({cliente:textoObligatorio(160),mensaje:textoObligatorio(1000)}),
 auth:'admin_pro',
 write:false,
 status:'live',
 async propose(input){return {kind:'draft',title:`Mensaje para ${input.cliente}`,text:input.mensaje,copyLabel:'Copiar mensaje'};},
});
