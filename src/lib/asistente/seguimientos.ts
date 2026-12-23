/** What is offered under an answer. Pure: the chat (window, phone screen, sheet) runs it when it paints. */
export type Seguimiento={label:string;text:string;/** What it asks, about whom: «ficha:negocio/soda-lupita:resenas», «publicar:plomeria». Same key = same question, however it is worded and in any language. */clave?:string};
type Estado={id:string;datos?:Record<string,unknown>};
type Mensaje={role:'user'|'assistant';body:string;/** Keys this answer already covered, also when the answer was that there is nothing. */hecho?:string[];flujo?:{estado:Estado};card?:{flujo?:Estado}|null};

const plano=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
/** A guided conversation that was opened answers the suggestion that opens it. */
const deFlujo=(e?:Estado)=>!e?[]:[`flujo:${e.id}`,...(e.id==='crear_solicitud'&&e.datos?.servicio?[`publicar:${String(e.datos.servicio)}`]:[]),...(e.id==='pedir_cotizacion'&&e.datos?.profesional?[`cotizar:${String(e.datos.profesional)}`]:[])];

/** At most three, and none that this conversation already asked or answered. Another business has other keys, so its questions come back. */
export function seguimientosUtiles(propuestos:readonly Seguimiento[]|undefined,mensajes:readonly Mensaje[]):Seguimiento[]{
 if(!propuestos?.length)return [];
 const hechas=new Set(mensajes.flatMap(m=>[...(m.hecho??[]),...deFlujo(m.flujo?.estado),...deFlujo(m.card?.flujo)]));
 const dichas=new Set(mensajes.filter(m=>m.role==='user').map(m=>plano(m.body)));
 // Without a key only the exact words can tell; with one, the words may be about somebody else.
 return propuestos.filter(s=>s.clave?!hechas.has(s.clave):!dichas.has(plano(s.text))).slice(0,3);
}
