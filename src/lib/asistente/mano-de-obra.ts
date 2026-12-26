import {categoriaDe} from '@/lib/asistente/tools/buscar/entender';
import {pidePrecio} from '@/lib/asistente/limites';

/**
 * «¿Y SOLO LA MANO DE OBRA?» (26-Dec-2026, round 52): the labor of the trade they are looking at, or of the one they name. Alone, those words are
 * another name of construction in the catalogue, and a person looking for a painter got the price of building a house. Pure.
 */
type L='es'|'en';
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const MANO=/\b(?:(?:(?:solo|solamente|nada mas|unicamente) )?(?:de |en |por |con )?(?:la |su )?(?:pura )?mano de obra(?: sola| nada mas| solamente)?|sin (?:los |el )?materiales?|(?:(?:just|only) )?(?:the )?labou?r(?: (?:only|alone|costs?|price|rate|charge))?|cost of (?:the )?labou?r|without (?:the )?materials?)\b/g;
/** Not the price of a job: their own quote, a crew they hire, the labor law. */
const NO_ES_ESO=/\b(?:cobro|cobrar|cotizacion|cotizar|factura|mi cliente|calificada|ley|leyes|ministerio|codigo de trabajo|labou?r (?:law|day|union|lawyer)|i charge|my (?:client|customer)|invoice|child ?birth|in labou?r|contratar mano de obra|busco mano de obra|necesito mano de obra|ocupo mano de obra)\b/;
/** The words of the question itself, which name no trade. */
const PREGUNTA=/\b(?:cuanto|cuanta|cuesta|cuestan|cobran?|vale|valen|sale|salen|seria|es|precio|precios|costo|de|del|por|para|y|la|el|los|las|un|una|mas o menos|how much|is|are|does|do|the|for|of|a|an|cost|price|rate|what|whats|and|it|they|charge|usually|only|just|solo|entonces|pero|but)\b/g;
/** What they ask the labor of. `servicio` empty: nothing says which trade. null = they do not ask that. */
export function manoDeObra(text:string,o:{/** The trade of the open list. */abierta:string;antes:readonly string[];/** What was answered last. */dicho:string;l:L}):{servicio:string}|null{
 const t=fold(text);if(t.split(' ').length>18||NO_ES_ESO.test(t))return null;
 // The trade, after it was asked for.
 if(o.dicho===QUE_TRABAJO[o.l]&&t.split(' ').length<=8){const c=categoriaDe(t.replace(PREGUNTA,' ').replace(/\s+/g,' ').trim()||t,o.l);if(c)return {servicio:c.id};}
 MANO.lastIndex=0;if(!MANO.test(t))return null;MANO.lastIndex=0;
 const deLista=!!o.abierta||/\b(?:guia de precios|precios publicados|price guide|prices published)\b/i.test(o.dicho),corta=t.replace(MANO,' ').replace(PREGUNTA,' ').trim();
 if(!pidePrecio(text)&&!/\b(?:precio|costo|cost|rate|price|cuanto|cuanta|how much|whats?)\b/.test(t)&&!(deLista&&!corta))return null;
 const dentro=corta?categoriaDe(t.replace(MANO,' ').replace(/\s+/g,' ').trim(),o.l)?.id??categoriaDe(corta,o.l)?.id:null;
 if(dentro)return {servicio:dentro};
 if(o.abierta)return {servicio:o.abierta};
 for(const x of o.antes.slice(-3).reverse()){MANO.lastIndex=0;const c=categoriaDe(fold(x).replace(MANO,' '),o.l);if(c)return {servicio:c.id};}
 return {servicio:''};
}
/** After the prices: `guia`, whether there is a guide to speak of. */
export const sinSeparar=(guia:boolean,l:L):string=>`${guia?l==='es'?'La guía no dice aparte cuánto es solo la mano de obra. ':'The guide does not say how much the labor alone is. ':''}${l==='es'?'Cuando les escriba, dígales si usted pone los materiales y pida el precio de la mano de obra por separado.':'When you write to them, say whether you provide the materials and ask for the labor as a separate price.'}`;
export const QUE_TRABAJO:Record<L,string>={
 es:'¿De qué trabajo quiere saber la mano de obra? Dígame, por ejemplo, "pintar una casa" o "poner cerámica", y busco los precios publicados.',
 en:'Which job do you want the labor price for? Tell me, for example, "painting a house" or "laying tile", and I will look for published prices.',
};
