/**
 * «DAY 3 IS ONLY HALF A DAY», «ONE WINDOW LESS» (27-Dec-2026, round 90): how many there are changed with words, and the total stayed the one of before. The
 * new amount of days, hours or things is written over the line that was told, so that the sum and the text read the same thing. Only with one line that
 * has a price for each one; with more than one, or when it is not known which day is the half one, it is asked and there is no total. Pure.
 */
const plano=(t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9₡$.,]+/g,' ').replace(/[.,]+(?=\s|$)/g,'').trim();
const NUMERO:Record<string,number>={un:1,una:1,uno:1,one:1,a:1,an:1,otro:1,otra:1,another:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10};
const CANT='(?:\\d{1,3}(?:[.,]5)?|un|una|uno|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten)',num=(x:string)=>NUMERO[x]??Number(x.replace(',','.'));
const ANTES='(?:(?:no|ah|ay|oh|ok|bueno|perdon|sorry|wait|y|and|pero|but|mejor|actually|al final|ya|then|so|es que|quit\\w*|pong\\w*|agreg\\w*|sum\\w*|add|take off|take|remove|make it|con|with|son|seran|its|there(?: i|)s|serian|hay|van|va) )*';
const ORDINAL='(?:primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|sext[oa]|ultim[oa]|otro|first|second|third|fourth|fifth|sixth|last|other|final)',SEMANA='(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|(?:mon|tues|wednes|thurs|fri|satur|sun)day)';
/** One day that was named: «day 3», «the last day», «one of the days», «el viernes». */
const ESE_DIA=new RegExp(`\\b(?:day (?:\\d{1,2}|one|two|three|four|five|six)|dia (?:\\d{1,2}|uno|dos|tres|cuatro|cinco|seis)|(?:the |el )?${ORDINAL} (?:day|dia)|(?:one|1) (?:of the|of those) days|uno de (?:los|esos) dias|one day (?:is|will be|was)|un dia (?:es|sera|fue|solo|nada mas)|(?:the|el|on) ${SEMANA}|${SEMANA} (?:is|will be|only|es|solo|sera))\\b`);
const MEDIO=/\b(?:medio dia|media jornada|half (?:a |of a )?day|half days?|la mitad del dia|only half|solo la mitad)\b/,VARIOS=new RegExp(`\\b(${CANT}) (?:(?:of the |of those |de los |de esos )?(?:days|dias)) (?:are|will be|son|seran|van a ser|solo son|are only|son solo) (?:only |solo |de )?(?:half days|half a day|medio dia|medios dias|media jornada)\\b`);
const NO_VA=/\b(?:no (?:voy|vamos|trabaj\w*|se trabaja|cuenta|va)|(?:is|will be) (?:off|out)|not working|dont work|wont work|no work)\b/;
/** Each one more or less: «one day less», «una ventana menos», «two more doors», «medio día más». */
const MENOS=[new RegExp(`^${ANTES}(${CANT}|medio|media|half (?:an?|of an?)) ([a-z]{3,}) (?:de )?(menos|less|fewer|mas|more|extra)$`),new RegExp(`^${ANTES}(${CANT}|otro|otra|another) (less|fewer|more|extra|mas) ([a-z]{3,})$`),new RegExp(`^${ANTES}(otro|otra|another|an extra) ([a-z]{3,})(?: (?:mas|more))?$`)];
/** «Al final son 2 días y medio». */
const SON=new RegExp(`^${ANTES}(?:(?:solo|only|just|fueron|will be) )*(${CANT}) (?:([a-z]{3,}) (?:y medi[oa]|and a half)|(?:y medi[oa]|and a half) ([a-z]{3,}))$`);
/** «The client wants 20 shirts now», «ahora quiere 18 gorras»: how many there are, and no longer the ones of before. Not «also» nor «3 more». */
const AHORA_SON=new RegExp(`^${ANTES}(?:(?:el|la|the|my|mi) )?(?:(?:client[ea]?|customer|senora?|she|he|they|we|ella|ellos|now|ahora) )*(?:(?:wants?|needs?|quieren?|ocupan?|necesitan?|piden?|pidio|asked for|changed (?:it |his mind |her mind )?to|cambio a|va a ser|van a ser) |make it )+(?:now |ahora |que sean )?(${CANT}) ((?:[a-z]+ ){0,2}?[a-z]{3,})(?: (?:now|instead|ahora|mejor|en total|in total|en vez de .*|instead of .*|not .*|no .*))*$`);
const NO_COSA=/^(?:mil|colones|dolares|dollars|bucks|usd|por|cada|each|percent|ciento|menos|mas|less|more|personas?|people|vez|veces|times?|copias?|preguntas?|cosas?|things?|cosita|question|detalles?|favor|poco|dato|minutos?|minutes?|semanas?|weeks?|meses|mes|months?|cotizacion\w*|quotes?|client\w*|customers?)$/;
const raiz=(w:string)=>w.replace(/(?:es|s)$/,'').slice(0,6);
type Cambio={mas:number}|{pon:number;/** Words may go between: «14 custom t shirts». */con?:true};
/** What a message changes, and of which thing. `donde`: the day is not named. */
function cambio(t:string):{que:string;c:Cambio;duda?:boolean}|null{
 if(t.split(' ').length>14)return null;
 {const m=SON.exec(t),que=m?.[2]??m?.[3];if(m&&que&&!NO_COSA.test(que))return {que,c:{pon:num(m[1]!)+.5}};}
 {const m=/\b(?:also|tambien|ademas|otr[oa]s?|another|more|mas|extra|less|fewer|menos)\b/.test(t)?null:AHORA_SON.exec(t),que=m?.[2]?.split(' ').at(-1);if(m&&que&&!NO_COSA.test(que)&&!/^(?:dias?|days?|horas?|hours?)$/.test(que))return {que,c:{pon:num(m[1]!),con:true}};}
 {const m=VARIOS.exec(t);if(m)return {que:/days/.test(m[0])?'day':'dia',c:{mas:-num(m[1]!)/2}};}
 const que=/\bdays?\b|\bhalf\b/.test(t)?'day':'dia';
 if(MEDIO.test(t)&&!/\b(?:mas|more|extra|menos|less|cobr\w*|charg\w*|precio|price|manana|tomorrow|puedo|can)\b/.test(t)){if(ESE_DIA.test(t))return {que,c:{mas:-.5}};return /^(?:(?:y|and|pero|but|es|its|it is|is|solo|only|just|sera|fue|nada mas|a) )*(?:medio dia|half a day|media jornada|half day)$/.test(t)?{que,c:{mas:-.5},duda:true}:null;}
 if(ESE_DIA.test(t)&&NO_VA.test(t))return {que,c:{mas:-1}};
 for(const [i,r] of MENOS.entries()){const m=r.exec(t);if(!m)continue;const cosa=i===1?m[3]!:m[2]!,signo=i===0?/^(?:menos|less|fewer)$/.test(m[3]!)?-1:1:i===1?/^(?:less|fewer)$/.test(m[2]!)?-1:1:1,v=/^(?:medi|half)/.test(m[1]!)?.5:m[1]==='an extra'?1:num(m[1]!);if(NO_COSA.test(cosa)||!Number.isFinite(v))return null;return {que:cosa,c:{mas:signo*v}};}
 return null;
}
/** A day in the other language is the same day. */
const formas=(que:string):string=>/^(?:dias?|days?)$/.test(que)?'(?:d[ií]as?|days?)':/^(?:horas?|hours?|hrs?)$/.test(que)?'(?:horas?|hours?|hrs?)':`${raiz(que)}\\p{L}*`;
const CADA_UNO=/\b(?:a|at|de|x) [₡$]? ?\d|\b(?:cada|each|por|per|el|la|al|a|an) (?:dia|day|hora|hour|un[oa]|one)\b|\b(?:cada un[oa]|each|apiece|c\/u)\b/,PRECIO=/[₡$] ?\d|\d ?(?:mil|k|colones|dolares|dollars?|bucks|usd)\b|\d{4,}|\d[.,]\d{3}\b|\b(?:a|at) \d{2,}/;
export type Cantidades={xs:string[];/** The last message that changed one of them; -1, none. */ultimo:number;/** It changed something and it is not known what: no total. */duda:number;/** The new amounts: a sum without them left something out. */nuevos:number[]};
export function conCantidades(dichos:readonly string[]):Cantidades{
 const xs=[...dichos];const nuevos=new Map<number,number>();let ultimo=-1,duda=-1;
 dichos.forEach((x,i)=>{
  if(!i||/\?\s*$/.test(x))return;const c=cambio(plano(x));if(!c)return;
  const re=new RegExp(`(?<![\\d.,\\p{L}])(\\d{1,3}(?:[.,]5)?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten|una?|one)(?= (?:full |whole )?${'con' in c.c&&c.c.con?'(?:(?!(?:at|a|por|for|de|and|y|x|cada|each)\\s)\\p{L}+[ -]){0,3}':''}${formas(c.que)}(?!\\p{L})( (?:y medi[oa]|and a half)(?!\\p{L}))?)`,'giu');
  /* With a price for each one, in that line or alone in the next one. */const lineas=xs.flatMap((y,j)=>{if(j>=i||!y.trim())return [];const ms=[...y.matchAll(re)].filter(m=>!/^(?:una?|one)$/i.test(m[1]!));return ms.map(m=>({j,m,y}));}),conPrecio=lineas.filter(o=>{const t=plano(o.y);return CADA_UNO.test(t)&&PRECIO.test(t)||xs.slice(o.j+1,i).some(z=>{const u=plano(z);return PRECIO.test(u)&&/\b(?:cada|each|por|per|el|la|al|a|an) (?:dia|day|hora|hour|un[oa])\b|\beach\b/.test(u);});});
  /* «3 cuartos por 90 mil», and one less: the price of all of them is another one. */if(!conPrecio.length){if(lineas.some(o=>PRECIO.test(plano(o.y))))duda=i;return;}
  if(conPrecio.length>1||c.duda){duda=i;return;}
  const {j,m,y}=conPrecio[0]!,antes=num(m[1]!.toLowerCase())+(m[2]?.5:0),va='pon' in c.c?c.c.pon:antes+c.c.mas;if(!(va>0)||!Number.isFinite(va)){duda=i;return;}
  xs[j]=`${y.slice(0,m.index)}${va}${y.slice(m.index!+m[1]!.length).replace(m[2]??'\u0000','')}`;nuevos.set(j,va);xs[i]='';ultimo=i;
 });
 /* They told it again, with its price: that is the line now. */if(duda>=0){const c=cambio(plano(dichos[duda]!)),r=new RegExp(`(?<![\\d.,\\p{L}])\\d{1,3}(?:[.,]5)? ${formas(c?.que??'dia')}(?!\\p{L})`,'iu'),j=dichos.findIndex((y,i)=>i>duda&&r.test(y)&&PRECIO.test(plano(y)));if(j>=0){for(let i=0;i<j;i++)if(r.test(xs[i]!)&&PRECIO.test(plano(xs[i]!)))xs[i]='';xs[duda]='';ultimo=j;duda=-1;}}
 /* «2,5 días», in the way the readers of amounts take it. */if(ultimo>=0)xs.forEach((x,i)=>{xs[i]=x.replace(/(?<![\d.,])(\d{1,3}),5(?= \p{L})/gu,'$1.5');});
 return {xs,ultimo,duda,nuevos:[...nuevos].filter(([j])=>xs[j]).map(([,v])=>v)};
}
export const DUDA_DE_CANTIDAD={es:'Para no darle un total equivocado: ¿cuánto queda en total y a qué precio cada uno? Por ejemplo: "2,5 días a 30 mil el día".',en:'So that I do not give you a wrong total: how much is there now in all, and at what price each? For example: "2.5 days at 30 a day".'};
