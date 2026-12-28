/**
 * WAGES, VACATION, OVERTIME AND DISMISSAL (28-Dec-2026, round 95). «Mi patrón no me ha pagado las vacaciones» got «No doy consejos legales, pero puedo
 * buscarle un abogado». First what the right is, in general and with no amounts; then what to ask in writing and the Ministry of Labor, which is where it is
 * calculated; a lawyer only as a button. With the first model on, it answers with the whole chat, and this is what there is without it. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const EMPLEO=/\b(?:me (?:echaron|corrieron)|laid off|let (?:me )?go|notice pay|patron[oa]?|jef[ea]|emplead[oa]r\w*|empresa|trabaj\w*|brete|salario|sueldo|quincena|aguinaldo|vacaciones|liquidacion|cesantia|preaviso|horas? extras?|despid\w*|despedid\w*|boss|employer|job|work\w*|wages?|salary|paycheck|overtime|vacation|fired|severance|christmas bonus)\b/;
const MATERIA:readonly {si:RegExp;es:string;en:string;/** What to ask in writing, when it is not the payment itself. */pida?:Record<L,string>}[]=[
 /* Labor Code, article 68 e, read on 28-Dec-2026. */{si:/\b(?:rebaj\w*|descont\w*|descuent\w*|dock\w*|deduct\w*)\b/,es:'El salario no se puede rebajar como multa. No pagar los minutos que no trabajó, o una suspensión, es otra cosa.',en:'Pay cannot be cut as a fine. Not paying the minutes you did not work, or a suspension, is another matter.',pida:{es:'Pida por escrito el detalle de ese rebajo y guarde el mensaje y sus comprobantes de pago. Si procede o no se lo confirman en el Ministerio de Trabajo.',en:'Ask in writing for the detail of that cut, and keep the message and your pay slips. The Ministry of Labor (MTSS) confirms whether it is valid.'}},
 {si:/\b(?:horas? extras?|overtime)\b/,es:'Las horas extra se pagan aparte del salario y con recargo.',en:'Overtime is paid on top of the salary and at a higher rate.'},
 {si:/\b(?:vacaciones|vacation)\b/,es:'Las vacaciones pagadas son un derecho suyo. Si ya no trabaja ahí, las que no disfrutó se le pagan al salir.',en:'Paid vacation is your right. If you no longer work there, the days you did not take are paid when you leave.'},
 {si:/\b(?:aguinaldo|christmas bonus|thirteenth month)\b/,es:'El aguinaldo es un derecho de quien trabaja con salario. Si salió antes de diciembre, le toca la parte de lo trabajado.',en:'The Christmas bonus (aguinaldo) is a right of whoever works for a salary. If you left before December, you get the part for the time you worked.'},
 {si:/\b(?:liquidacion|cesantia|preaviso|despid\w*|despedid\w*|echaron|fired|severance)\b/,es:'Al salir de un trabajo siempre se pagan los días trabajados y la parte de vacaciones y de aguinaldo. El preaviso y la cesantía dependen de cómo terminó.',en:'When a job ends, the days worked and the part of vacation and Christmas bonus are always paid. Notice pay and severance depend on how it ended.'},
 {si:/./,es:'El salario se le tiene que pagar completo y en la fecha acordada.',en:'Your salary has to be paid in full and on the agreed date.'}];
/** Whether what they are telling is of a job of theirs, where they are the one who works. */
export const esLaboral=(text:string):boolean=>{const t=llano(text);return EMPLEO.test(t)&&!/\b(?:mi emplead[oa]|mis emplead[oa]s|my employee|my worker|mi trabajador|le (?:pago|debo) a)\b/.test(t);};
export function derechoLaboral(text:string,l:L):string{
 const t=llano(text),m=MATERIA.find(x=>x.si.test(t))!;if(m.pida)return `${m[l]} ${m.pida[l]}`;
 return l==='es'?`${m.es} Pídalo por escrito, con las fechas, y guarde el mensaje y sus comprobantes de pago. Si no le responden, vaya al Ministerio de Trabajo: ahí le confirman cuánto le toca y cómo reclamarlo.`
  :`${m.en} Ask for it in writing, with the dates, and keep the message and your pay slips. If they do not answer, go to the Ministry of Labor (MTSS): there they confirm how much you are owed and how to claim it.`;
}
/** They asked for a lawyer themselves. */
export const pideAbogado=(xs:readonly string[]):boolean=>xs.some(x=>/\b(?:abogad\w*|licenciad[oa]|notari\w*|lawyers?|attorneys?|notary)\b/.test(llano(x)));
/** The answer already sends them to an office that takes the claim: the list of lawyers under it goes first in their eyes. */
export const mandaAUnaOficina=(t:string):boolean=>/Ministerio de Trabajo|Ministry of Labor|\bMTSS\b|\bMEIC\b|Casas? de Justicia|\bOIJ\b|\bSENASA\b|Ministerio de Salud|Ministry of Health|Defensor[ií]a de los Habitantes|[Mm]unicipali(?:dad|ty)/.test(t);
