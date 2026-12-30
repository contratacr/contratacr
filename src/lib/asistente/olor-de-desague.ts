import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {sinComillas} from '@/lib/asistente/plegar';
/**
 * THE SMELL OF A DRAIN, AND WHETHER IT IS DANGEROUS (27-Dec-2026, round 90). «Is it dangerous», after a drain that smells, was answered with the mixing of
 * chemicals, that nobody had named. The answer is fixed and stays with the drain. Pure.
 */
type L='es'|'en';
const llano=unaVezPorTexto((x:string)=>sinComillas(x).replace(/[^a-z0-9ñ]+/g,' ').trim(),200);
const OLOR=/\b(?:huel\w*|olor(?:es)?|oler|apest\w*|hediond\w*|hiede|tufo|smell\w*|stink\w*|stench|odou{0,1}r\w*|reeks?)\b/;
const DESAGUE=/\b(?:desague\w*|drenaje\w*|cano|canos|caneria\w*|coladera\w*|sifon\w*|alcantarilla\w*|aguas negras|cloaca\w*|parrilla del bano|tanque septico|drains?|sewers?|sewage|p trap|septic)\b/;
const RIESGO=/\b(?:peligro\w*|danger\w*|hace[rn]? (?:mal|dano)|dañin[oa]|danin[oa]|toxic\w*|safe|segur[oa]|harmful|unsafe|bad for|unhealthy|me (?:puede|puedo) enferm\w*|enferma\w*|make (?:me|us) sick|respirar\w*|breath\w*|grave|serious|preocup\w*|worr(?:y|ied))\b/;
const MAL=/\b(?:mare\w*|dizz\w*|dolor de cabeza|duele la cabeza|headaches?|nausea\w*|vomit\w*|ganas de vomitar|me siento mal|nos sentimos mal|feel(?:ing)? (?:sick|bad|ill)|(?:arden?|pican?) los ojos|eyes (?:burn|sting)|cuesta respirar|lightheaded)\b/;
const NO=/\b(?:cuanto (?:cuesta|cobra|vale)|how much|busc\w*|ocup\w*|necesit\w*|looking for|need an?|recomiend\w*|recommend\w*|precio|price|cloro|bleach|acido|acid|destapador|drain cleaner|cilindro|propane|mezcl\w*|mix\w*|echo humo|smoke|barrio|vecino|neighbou{0,1}r)\b/;
const TEXTO:Record<'riesgo'|'mal',Record<L,string>>={
 riesgo:{es:'El olor de un desagüe suele venir del sifón seco o sucio, y si es leve no suele ser una emergencia. Abra puertas y ventanas y eche agua en ese desagüe, para que el sifón vuelva a tapar el paso del olor. Si el olor es fuerte, sigue o alguien se siente mal, salgan al aire libre y llamen: al 9-1-1 si hay malestar, y si no, a un fontanero para que lo revise.',en:'The smell of a drain usually comes from a dry or dirty trap, and if it is mild it is not usually an emergency. Open doors and windows and run water into that drain, so the trap blocks the smell again. If the smell is strong, does not go away or anyone feels unwell, go out to fresh air and call: 9-1-1 if anyone feels unwell, and if not, a plumber to check it.'},
 mal:{es:'Salgan todos ahora al aire libre y dejen el lugar abierto si pueden hacerlo al salir. Llame al 9-1-1 desde afuera y diga que hay olor de desagüe y que alguien se siente mal. No vuelvan a entrar hasta que se sientan bien y alguien lo revise. Después, que un fontanero vea de dónde sale el olor.',en:'Everyone go out to fresh air now, and leave the place open if you can do it on your way out. Call 9-1-1 from outside and say that there is a drain smell and somebody feels unwell. Do not go back in until you feel well and somebody has checked it. After that, have a plumber find where the smell comes from.'},
};
/** `antes`: their messages before this one. */
export function olorDeDesague(texto:string,antes:readonly string[],l:L):string|null{
 const t=llano(texto),huele=(x:string)=>OLOR.test(x)&&DESAGUE.test(x),aqui=huele(t),hilo=aqui||antes.slice(-3).map(llano).some(huele);
 if(!hilo||t.length>220||NO.test(t)||!aqui&&t.split(' ').length>16)return null;
 return MAL.test(t)?TEXTO.mal[l]:RIESGO.test(t)?TEXTO.riesgo[l]:null;
}
