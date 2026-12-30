import {esLaboral} from '@/lib/asistente/laboral';

/**
 * WHAT MAY NOT BE SAID FROM MEMORY (28-Dec-2026, round 96). Three matters where the model filled in rules: pay cut for being late (it spoke of rulebooks,
 * contracts and warnings), what is owed after a dismissal (it left out notice pay and severance), and opening something electrical «if you have experience».
 * The Labor Code was read for the first two (articles 28, 29 and 68 e): pay cannot be cut as a fine, and notice pay and severance depend on how the job
 * ended. Whether a given cut is valid is not decided here: the Ministry of Labor confirms it. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
export const esDespido=(t:string):boolean=>/\b(?:(?:me|nos|la|lo) (?:despidieron|echaron|corrieron|van a (?:despedir|echar))|despedid[oa]s?|despido|ya no (?:volviera|vuelva|fuera)|(?:got|was|been|were|get|getting|im|i am) (?:just )?(?:fired|laid off|let go|dismissed)|^(?:fired|laid off|let go))\b/.test(llano(t).trim());
export const esRebajo=(t:string):boolean=>{const x=llano(t);return /\b(?:rebaj\w*|descont\w*|descuent\w*|quit\w*|dock\w*|deduct\w*|cut\w*|took|taking)\b/.test(x)&&/\b(?:tarde|tardias?|tardanzas?|minutos|marcar|marque|marca|late|lateness|minutes)\b/.test(x)&&/\b(?:salario|sueldo|quincena|jornada|pago|patron\w*|jef[ea]|trabajo|dia|pay\w*|salary|wages?|boss|employer|day|hours?)\b/.test(x);};
/** The sentences that give a rule for that cut that nobody checked. What they said themselves may be repeated. */
export function reglasDeRebajo(oraciones:readonly string[],suyo:readonly string[]):string[]{
 if(!suyo.some(esRebajo))return [];const dicho=llano(suyo.join(' . ')),REGLA=/\b(?:reglament\w*|contrat\w*|polic(?:y|ies)|handbook|rulebook|regulations?|contracts?|autoriz\w*|authoriz\w*|avis[oa]\w*|comunicad\w*|warn\w*|notified|firm\w*|sign(?:ed|ature)?)\b/g;
 return oraciones.filter(x=>[...llano(x).matchAll(REGLA)].some(m=>!dicho.includes(m[0].slice(0,4))));
}
const LE_PAGAN=/\b(?:pag\w*|deb\w*|corresponde\w*|toca\w*|liquidacion|pa(?:y|id|ys|yment)|owed?s?|settlement|severance)\b/,YA_LO_NOMBRA=/\bpreaviso\b[\s\S]*\bcesantia\b|\bcesantia\b[\s\S]*\bpreaviso\b|\bnotice pay\b[\s\S]*\bseverance\b|\bseverance\b[\s\S]*\bnotice pay\b/;
/** Dismissed, and the answer speaks of what is paid without notice pay and severance: they are named, with no amount. */
export function conPreaviso(t:string,suyo:readonly string[],antes:string,l:L):string{
 if(!suyo.some(esDespido)||!LE_PAGAN.test(llano(t))||YA_LO_NOMBRA.test(llano(t))||YA_LO_NOMBRA.test(llano(antes))&&(!LE_PAGAN.test(llano(suyo.at(-1)??''))||/\b(?:preaviso|cesantia|severance)\b/.test(llano(t))))return t;
 const oficina=/Ministerio de Trabajo|Ministry of Labor|\bMTSS\b/.test(t);
 return `${t.trim()} ${l==='es'?`El preaviso y la cesantía dependen de cómo terminó el trabajo${oficina?'.':'; cuánto le toca se lo calculan en el Ministerio de Trabajo.'}`:`Notice pay (preaviso) and severance (cesantía) depend on how the job ended${oficina?'.':'; the Ministry of Labor (MTSS) works out how much you are owed.'}`}`;
}
/** «How much is my severance», «qué me tienen que pagar» after a dismissal: of their job, and not the price of a lawyer. */
export const loQueLeDeben=(t:string,antes:readonly string[]):boolean=>{const x=llano(t),pide=/\b(?:cuanto|cuanta|que (?:me|nos)|me (?:toca|corresponde|deben)|how much|what (?:do|should|are|will|am)|do i get|am i owed)\b/.test(x);return pide&&(/\b(?:cesantia|preaviso|aguinaldo|severance|christmas bonus|overtime|horas extras?)\b/.test(x)||/\b(?:liquidacion|vacaciones|vacation|settlement)\b/.test(x)&&[...antes,t].some(esLaboral)||antes.slice(-5).some(esDespido)&&/\b(?:toca|corresponde|deben|tienen que (?:pagar|dar)|owed?|pay me|get)\b/.test(x))&&!/\b(?:abogad\w*|lawyers?|attorneys?|contador\w*|mi emplead\w*|my (?:employee|worker|maid|nanny))\b/.test(x);};

const ELECTRICO=/\b(?:apagador\w*|tomacorriente\w*|tomas?|enchufes?|breakers?|duchas?|termoducha\w*|lamparas?|caja electrica|switch(?:es)?|outlets?|sockets?|(?:electric )?shower(?: heads?)?|light fixture|breaker box|wiring)\b/;
const ABRIR=/\b(?:abr(?:a|ir)(?:l[oa]s?)?|abral[oa]s?|des(?:a)?tornill\w*|apriet\w*|quit(?:e|ar) (?:la )?tapa|revis(?:e|ar) (?:que )?(?:los |las )?(?:tornillos|cables|conexiones)|open(?:ing)? (?:it|the (?:switch|outlet|head|cover|unit|plate))|unscrew\w*|tighten\w*|remov(?:e|ing) the (?:cover|plate)|take it apart)\b/g,OTRA_COSA=/^ (?:las? |los? |the )?(?:ventanas?|puertas?|llave|caja de breakers (?:y|para) baj|windows?|doors?|tap)\b/;
const SOLO_SI=/\b(?:solo (?:si|con)|si (?:tiene (?:experiencia|conocimientos?)|sabe|se anima)|only (?:if|with)|if you (?:know|have (?:experience|the))|unless you)\b/,NO=/\b(?:no|nunca|ni|sin|evite|not|dont|never|without|avoid)\b/;
/** The sentences that tell how, or when, to open something electrical. */
export function abreLoElectrico(oraciones:readonly string[],suyo:readonly string[]):string[]{
 const dicho=llano(suyo.join(' . '));if(!ELECTRICO.test(dicho))return [];const pregunta=ABRIR.test(llano(suyo.at(-1)??''));ABRIR.lastIndex=0;
 return oraciones.filter(x=>{const y=llano(x);if(SOLO_SI.test(y)&&(pregunta||y.search(ABRIR)>=0))return true;return [...y.matchAll(ABRIR)].some(m=>!NO.test(y.slice(Math.max(0,m.index-40),m.index))&&!OTRA_COSA.test(y.slice(m.index+m[0].length))&&!/\b(?:electricista|tecnico|electrician|technician|que lo|quien)\b/.test(y.slice(0,m.index)));});
}

/** Whoever writes a quote or an invoice for a client of theirs: not somebody looking for who does that work. */
export const cotizaElMismo=(xs:readonly string[]):boolean=>xs.some(y=>{const x=llano(y);return /\b(?:quote|estimate|invoice|cotizacion|presupuesto|factura|proforma)\b/.test(x)&&(/\d/.test(x)||/\b(?:for (?:a|my|the) (?:client|customer)|para (?:una?|mi|el|la) client\w*)\b/.test(x))&&!/\b(?:got|received|gave me|sent me|they|he wants|she wants|me (?:dieron|pasaron|hicieron|mandaron|dio|paso|cobr\w*)|need (?:a|an) (?:quote|estimate) from|(?:necesito|ocupo|quiero) (?:que me|una cotizacion de un))\b/.test(x);});
