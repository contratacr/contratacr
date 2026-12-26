const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const DIA='(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|feriados?|fin(?:es)? de semana|entre semana|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|weekends?|weekdays?|holidays?|24 horas|24 hours|24 7|de noche|madrugada|at night|late night|overnight|manana|tomorrow)';
const CON_HORARIO=/\b(?:abr\w+|abiert[oa]s?|cierr\w+|atiend\w+|trabaj(?:e|en|an|a)|horarios?|open|opens|opened|closed?|hours)\b/,ES_DIA=new RegExp(`\\b${DIA}\\b`);
/** «Hoy es feriado, ¿alguno abre?»: a day of the week or a holiday is said next to the hours. */
export const nombraDia=(text:string)=>{const t=fold(text);return CON_HORARIO.test(t)&&ES_DIA.test(t);};
/** «Que abra domingo», «is any of them open on Sundays?»: a day, not this moment. */
export const pideDia=(text:string)=>nombraDia(text)&&!/\b(?:hoy|ahora|ahorita|now|today|tonight)\b/.test(fold(text));
