/**
 * «IF THEY PAY ME 485 000 A MONTH, HOW MUCH IS IT A DAY» (28-Dec-2026, round 103). Neither order answered it. It is only a division, said as such: by the days of the
 * calendar and by the days they may work, because the number changes, and no rule of what is paid. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const MONTO=/(?:[₡¢$]\s?)?(\d{1,3}(?:[., ]\d{3})+|\d+(?:[.,]\d{1,2})?)(?:\s?(mil(?!l)|k)\b)?/g;
const GANA=/\b(?:me (?:pagan|pagarian|ofrecen|dan)|gano|ganar|ganaria|(?:mi )?(?:sueldo|salario)|pagan|i (?:make|earn|get paid)|(?:they )?pay me|(?:my )?(?:salary|wage))\b/;
const MES=/\b(?:(?:al|por|cada|el) mes|mensual(?:es)?|(?:a|per|each) month|monthly)\b/,QUINCENA=/\b(?:(?:la|por|a la|cada|de) quincena|quincenal(?:es)?|every two weeks|biweekly)\b/,DIA=/\b(?:(?:al|por|cada|el|un) dia|diari[oa]s?|(?:a|per|each|the) day|daily)\b/;
const OTRA=/\b(?:horas?|hours?|hourly|extras?|overtime|despid\w*|despedid[oa]|liquidacion|aguinaldo|vacaciones|cesantia|preaviso|rebaj\w*|descont\w*|deduc\w*|severance|vacation|cotiz\w*|quote|semanas?|weeks?|cliente|client|alquil\w*|rent|ahorr\w*|save|prestamo|loan|impuesto|tax\w*)\b/;
const pon=(n:number,l:L)=>{const x=(Math.round(n*100)/100).toFixed(2).replace(/\.00$/,''),[a,b]=x.split('.'),m=a!.replace(/\B(?=(\d{3})+$)/g,l==='es'?' ':',');return b?`${m}${l==='es'?',':'.'}${b}`:m;};
export function sueldoPorDia(texto:string,l:L):string|null{
 const t=llano(texto).replace(/(?<=\w)[?!]+/g,' ');if(t.length>140||!GANA.test(t)||OTRA.test(t)||!DIA.test(t)||!/\b(?:cuanto|cuanta|how much|what)\b/.test(t))return null;
 const xs=[...t.matchAll(MONTO)];if(xs.length!==1)return null;
 const [,crudo,mil]=xs[0]!,n=(/^\d{1,3}(?:[., ]\d{3})+$/.test(crudo!)?Number(crudo!.replace(/[., ]/g,'')):Number(crudo!.replace(',','.')))*(mil?1000:1);if(!(n>0)||n>1e9)return null;
 const mes=MES.test(t),quincena=QUINCENA.test(t);if(mes===quincena)return null;
 const en=l==='en',fin=en?'It is only the math: which one applies to your pay or to a settlement, the Ministry of Labor confirms.':'Es solo la cuenta: cuál se usa en su pago o en una liquidación lo confirma el Ministerio de Trabajo.';
 // What comes first: the day, and the month is asked.
 const d=t.search(DIA),i=xs[0]!.index,p=t.search(/\b(?:cuanto|cuanta|how much|what)\b/),delDia=p>i?d>i&&d<p:d>i;
 if(delDia)return quincena?null:en?`${pon(n,l)} a day is ${pon(n*30,l)} for 30 days, ${pon(n*26,l)} if you work 26 days in the month and ${pon(n*22,l)} if you work 22. ${fin}`:`${pon(n,l)} por día son ${pon(n*30,l)} por 30 días, ${pon(n*26,l)} si trabaja 26 días al mes y ${pon(n*22,l)} si trabaja 22. ${fin}`;
 const [todo,a,b]=mes?[30,26,22]:[15,13,11];
 return en?`${pon(n,l)} split over ${todo} calendar days is ${pon(n/todo!,l)} a day. If you split it only over the days you work, it is ${pon(n/a!,l)} with ${a} days or ${pon(n/b!,l)} with ${b}. ${fin}`:`${pon(n,l)} entre ${todo} días corridos son ${pon(n/todo!,l)} por día. Si lo reparte solo entre los días que trabaja, son ${pon(n/a!,l)} con ${a} días o ${pon(n/b!,l)} con ${b}. ${fin}`;
}
