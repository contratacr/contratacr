const fold=(t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const addDays=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const MESES=/\b\d{1,2}\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre)\b|\b\d{1,2}\/\d{1,2}\b/;
/** Fecha dicha con palabras («mañana», «el jueves», «pasado mañana», «hoy») calculada aquí, no por el modelo
 *  (en la evaluación GLM equivocó 2 de 3 días de la semana). null si no hay o si dijo una fecha con número. */
export function fechaDelTexto(text:string,today:string):string|null{
 const t=fold(text);if(MESES.test(t))return null;
 // Con dos o más fechas en la frase («el jueves… y el viernes») no se adivina cuál va con cada llamada.
 const dichas=(t.match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|hoy|pasado manana)\b/g)??[]).length+(/(?<!\b(?:la|en la|por la|de la|esta|cada|pasado)\s)\bmanana\b/.test(t)?1:0);
 if(dichas>1&&!/\bhoy\s+(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(t))return null;
 if(/\bpasado manana\b/.test(t))return addDays(today,2);
 const w=/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.exec(t);
 if(w){const target=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'].indexOf(w[1]!),current=new Date(today+'T00:00:00Z').getUTCDay();let diff=(target-current+7)%7;if(diff===0&&!/\bhoy\b/.test(t))diff=7;return addDays(today,diff);}
 if(/(?<!\b(?:la|en la|por la|de la|esta|cada|pasado)\s)\bmanana\b/.test(t))return addDays(today,1);
 if(/\bhoy\b/.test(t))return today;
 return null;
}
