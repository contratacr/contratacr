import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {sinComillas} from '@/lib/asistente/plegar';
/**
 * «QUIERO COBRARLE A UN CLIENTE» (27-Dec-2026, round 89). It opens a quote like «quiero hacer una cotización»: without the word, it was not understood, and
 * the work told next («corte de zacate 25 mil») was taken as a search. Nothing here says how much to charge. Rules only, pure.
 * 'abre': they are going to give a price. 'pregunta': they ask how much to charge; it is a quote only once they say an amount.
 */
const llano=unaVezPorTexto((x:string)=>sinComillas(x).replace(/[^a-z0-9%$₡.,]+/g,' ').replace(/[.,]+(?=\s|$)/g,'').trim(),200);
const CLIENTE='(?:(?:un|una|mi|el|la|otro|otra|este|esta) (?:client[ea]|senora?|muchach[oa]|vecin[oa])|unos clientes|mis clientes|(?:a|an|my|the|this|another) (?:new )?(?:client|customer|homeowner))',TRABAJO='(?:(?:un|una|el|este|mi|otro) (?:trabajo|trabajito|brete|chamba|proyecto)|(?:a|an|the|this|my|some) (?:small |big )?(?:job|work|project))';
const VOY='(?:hola|buenas|hi|hello|hey|ok|pues|bueno|mae|yo|es que|ayudeme a|ayudame a|me ayuda a|help me|i|im|ive|le|quiero|quisiera|necesito|ocupo|tengo que|debo|voy a|vamos a|me toca|como|need|want|have|got|would like|going|gonna|wanna|to) ',POR='(?: (?:por|para|de|for|on) (.{3,80}))?';
const ABRE=[
 `(?:cobrar(?:le|les)?|facturarle|ponerle precio|poner precio|ponerle un precio)(?: ${TRABAJO})?(?: a (?:${CLIENTE}|${TRABAJO}))(?: ${TRABAJO})?${POR}`,
 `cobrar(?:le)? ${TRABAJO}${POR}`,
 `(?:pasar|dar|mandar|enviar|decir)(?:le|les)? (?:un |el |los |mi )?precios? a ${CLIENTE}${POR}`,
 `decir(?:le)? a ${CLIENTE} (?:cuanto|en cuanto) (?:le |les )?(?:sale|cuesta|cobro|vale|es|seria|queda|voy a cobrar)${POR}`,
 `${CLIENTE} (?:me |nos )?(?:esta )?(?:pidio|pide|pidiendo|quiere|pregunto|pregunta)(?: (?:un|el))? (?:precio|cuanto (?:le )?(?:cobro|sale|cuesta))${POR}`,
 `(?:bill|charge|invoice) ${CLIENTE}${POR}`,`(?:give|send|tell|get) ${CLIENTE} (?:a |the |my |an? )?price${POR}`,`(?:give|send) (?:a|the|my) price to ${CLIENTE}${POR}`,`tell ${CLIENTE} how much (?:it is|it costs|it will be|it will cost|i charge)${POR}`,
 `price (?:up )?${TRABAJO}${POR}`,`(?:bill|charge) for ${TRABAJO}${POR}`,`${CLIENTE} (?:is )?(?:asked|asking|asks|wants)(?: me)?(?: for)? (?:a|the|my) price${POR}`,
].map(x=>new RegExp(`^(?:${VOY})*${x}$`));
const PREGUNTA=/\b(?:(?:cuanto|que precio) (?:le |les |deberia |puedo |tengo que |se )*(?:cobro|cobrar\w*|pido|pedir\w*|pongo)|how much (?:should|do|can|would|could) i (?:charge|bill|ask)|what (?:should|do|can) i charge)\b/;
/** To collect what is owed, how to be paid, or somebody else's price: another matter. */
const OTRA=/\b(?:debe[n]?|debia|deuda|owes?|owed|pendiente|no (?:me |nos )?(?:paga\w*|quiere\w*|ha pagado)|(?:wont|doesnt|didnt|not) pay\w*|atrasad\w*|late|overdue|tarjeta|card|sinpe|paypal|contratacr|me (?:quiere\w*|van a|va a|cobr\w*)|charge me|charging me|charged me|comision|intereses?|juicio|demand\w*|sue|court)\b/;
export function cobraACliente(texto:string):{como:'abre'|'pregunta';/** «Por cortar el zacate»: the work, in their words. */obra:string|null}|null{
 if(texto.length>200)return null;const t=llano(texto);if(!t||/\d/.test(t)||OTRA.test(t))return null;
 if(PREGUNTA.test(t))return {como:'pregunta',obra:/ (?:por|for) ((?!hora\b|dia\b|hour\b)[^?.,!]{3,80})/i.exec(texto)?.[1]?.trim()??null};
 /* «Help me price a job»: whose, is asked. */if(/\bhelp me\b|\bayud\w*/.test(t)&&!new RegExp(CLIENTE).test(t))return null;
 for(const r of ABRE)if(r.test(t))return {como:'abre',obra:/ (?:por|for) (?!(?:an?|my|the|this|un|una|mi|el) (?:client|customer|trabajo|job|work)\b)([^?.,!]{3,80})/i.exec(texto)?.[1]?.trim()??null};
 return null;
}
