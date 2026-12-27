import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {AsistenteReply} from '@/lib/asistente/respuesta';

/**
 * THERE IS ALWAYS A WAY OUT (Isaac, 25-Dec-2026). An answer with nothing to tap leaves the person stuck, so the route passes every answer
 * of the public assistant through `conSalida`: with no button of its own, the general options go under it. They are fixed pages; nothing
 * is guessed about what the person meant. A question that waits for their answer is not an end (`esperaRespuesta`). Pure.
 */
type Copia=(clave:string)=>string;
export function opciones(locale:'es'|'en',copia:Copia,herramientas:boolean):{title:string;href:string}[]{
 const p=prefijoDeIdioma(locale);
 return [{title:copia('opcionBuscar'),href:`${p}/servicios`},{title:copia('opcionSolicitud'),href:`${p}/publicar-solicitud`},
  // Herramientas is not a page where Pro is off.
  ...(herramientas?[{title:copia('opcionHerramientas'),href:`${p}/herramientas`}]:[]),{title:copia('opcionSoporte'),href:`${p}/soporte`}];
}
export const tieneSalida=(r:AsistenteReply):boolean=>r.kind==='confirm'||r.kind==='draft'||r.kind==='question'&&(!!r.chips?.length||!!r.flujo)
 ||r.kind==='answer'&&(!!r.href&&!!r.ctaLabel||!!r.items?.length||!!r.followUps?.length||!!r.professionals?.length||!!r.suggestedService);
/** The way out of an answer that is already complete (a text they asked for, a comparison): one chip, not the whole general menu under it. */
export const masOpciones=(copia:Copia):{label:string;text:string}[]=>{const x=copia('masOpciones');return [{label:x,text:x}];};
/** A question that waits for what the person tells next (what the letter says, the price, the area): the way out is to answer it, and the general
 *  menu under it takes them somewhere else. Not what is inside a text to copy, nor the questions that the menu itself answers. */
const LA_CONTESTA_EL_MENU=/(?:de|of) (?:estas|these)\b|(?:qué necesita|qué quiere hacer|what do you need|what do you want to do)\?/i;
export const esperaRespuesta=(texto:string):boolean=>{const suyo=texto.replace(/"[^"]*"|“[^”]*”/g,' ');return suyo.includes('?')&&!LA_CONTESTA_EL_MENU.test(suyo);};
/** `sinOpciones`: what must stay alone (an emergency, a goodbye). */
export function conSalida(replies:readonly AsistenteReply[],items:{title:string;href:string}[],sinOpciones:readonly string[]=[]):AsistenteReply[]{
 const ultima=replies.at(-1);
 if(!ultima||replies.some(tieneSalida)||!('text' in ultima)||sinOpciones.includes(ultima.text)||esperaRespuesta(ultima.text))return [...replies];
 return [...replies.slice(0,-1),{...(ultima.kind==='question'?{kind:'answer' as const,text:ultima.text,...(ultima.busqueda?{busqueda:ultima.busqueda}:{})}:ultima as Extract<AsistenteReply,{kind:'answer'}>),items}];
}
