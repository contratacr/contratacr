import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {vueltoDe} from '@/lib/asistente/cuentas-claras';
import {noEsCuenta,palabrasDeMas} from '@/lib/asistente/no-es-cuenta';

/**
 * A SUM THAT GOES ON (26-Dec-2026, round 64). «35 metros a 6500 el metro», «y si le meto el iva», «ahora con 40 % de adelanto»: the first one was
 * taken for a trade, and what followed had nothing to follow. Here all their messages are read again every time, as one sum: lines, what changes,
 * what is taken out, and what is asked of it. Every number needs ONE place, or nothing is said. It only answers what the other readers do not.
 * Rules only, pure: the operation always goes in sight, and no exchange rate or price is made up.
 */
type L='es'|'en';
type Linea={q:number;/** What is counted: «metro», «hour». */u:string;p:number;/** All the words of the line. */de:string;sola:boolean;/** Per week, per day. */cada?:'dia'|'semana'|'mes'};
type Cuenta={ls:Linea[];dol:boolean|null;miles:number[];iva:boolean;desc:number;adel:number;cada:'mes'|'ano'|null;entre:number;movio:boolean;/** «A 8000 la hora», still without how many; or how many, still without the price. */falta:{p?:number;q?:number;u:string}|null;/** Not on this line («menos al envío»). */descNo:string;/** The amounts already have the VAT in them. */ivaInc:boolean;/** Given or to be given first, and what is left in so many payments. */dado:number;vuelto:boolean;cuotas:number;/** Colones for a dollar, by their own rate. */cambio:number;/** «60 y 40»: each part of it. */partes:readonly [number,number]|null};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
/** The numbers in digits, with «28 mil» already as 28000. null = one of them can be read in two ways. */
function enDigitos(x:string):{t:string;altos:Set<number>}|null{
 x=x.replace(/(\d+) (horas?|d[ií]as?|metros?|semanas?) y medi[ao](?!\p{L})/giu,'$1.5 $2').replace(/(\d+) and a half (hours?|days?|meters?)/gi,'$1.5 $2').replace(/(\d+) (hours?|days?) and a half/gi,'$1.5 $2');
 let y='',i=0;const altos=new Set<number>();
 for(const n of numerosDichos(x)){
  const s=x.slice(n.index,n.end);if(/^(?:un[oa]?|an?|one)$/i.test(s.trim()))continue;
  if(n.valores.length>1&&!/\d \d{3}$/.test(s))return null;
  y+=x.slice(i,n.index)+String(n.valores[0]);i=n.end;if(n.monto)altos.add(n.valores[0]!);
 }
 return {t:llano(y+x.slice(i)).replace(/₡/g,' ').replace(/(\d)([a-z])/g,'$1 $2').replace(/\b(?:hrs?|hs)\b/g,'hours').replace(/\bmts?\b/g,'metros').replace(/(\d)\.(?=\s|$)/g,'$1').replace(/[¿?¡!;:()"]/g,' ').replace(/\s+/g,' ').trim(),altos};
}
const N='(\\d+(?:\\.\\d+)?)',CADA='(?:el|la|cada|por|per|an?|each|x|/|al|the)',PAL='[a-zñ]+';
const raiz=(w:string)=>w.replace(/[^a-zñ0-9]+$/,'').replace(/(?:es|s)$/,'').slice(0,6);
const VACIAS=/^(?:de|del|la|el|los|las|y|and|con|en|a|the|of|for|por|para|un|una|son|es|mas|plus|me|le|se|lo|que|at|cada|each|to|in|it|is|are|also|tambien|otro|otra|others?|eso|ese|esos|its|cu|uno|hago|hice|cobro|charge|i|my|mi|ahi|ahora|now)$/;
const comparte=(a:string,b:string)=>{const x=new Set(a.split(' ').filter(w=>w.length>2&&!VACIAS.test(w)).map(raiz));return b.split(' ').some(w=>w.length>2&&!VACIAS.test(w)&&x.has(raiz(w)));};
const PERIODO=(x:string):Linea['cada']=>/\b(?:a la semana|por semana|semanales|cada semana|a week|per week|every week|weekly|la semana)\b/.test(x)?'semana':/\b(?:al dia|por dia|diari[oa]s?|a day|per day|daily)\b/.test(x)?'dia':/\b(?:al mes|por mes|mensual\w*|a month|per month|monthly)\b/.test(x)?'mes':undefined;
/** The lines of a message, and what was left without a place. */
function lineas(t:string,sigue=false):{ls:Linea[];resto:string}{
 const ls:Linea[]=[];let r=` ${t} `;
 const toma=(re:RegExp,f:(m:RegExpExecArray)=>Linea|null)=>{for(let m=re.exec(r);m;m=re.exec(r)){const l=f(m);if(!l)return;ls.push(l);r=`${r.slice(0,m.index)} | ${r.slice(m.index+m[0].length)}`;}};
 // «18000 per visit, 2 visits a week», «1200 el metro lineal de cerca, son 80 metros».
 toma(new RegExp(`\\$? ?${N}(?: colones| dollars| dolares| bucks)? ?${CADA} (${PAL})((?: (?!\\d|y |and |mas |plus )${PAL}){0,4})[ ,.y]*(?:(?:son|para|for|its|it is|fueron|hice|hago|and|y|i did|necesito|ocupo|quiere|quieren|por|x|serian|como) )*${N} \\2?(${PAL})`),m=>{
  const u=m[2]!;if(raiz(u)!==raiz(`${m[2]&&r.slice(m.index).includes(`${m[4]} ${m[2]}`)?m[2]:''}${m[5]}`)&&raiz(u)!==raiz(m[5]!))return null;return {q:Number(m[4]),u,p:Number(m[1]),de:`${u} ${m[3]??''}`,sola:false};});
 // «35 metros de cerámica a 6500 el metro», «4 hours of cleaning at $15 an hour», «6 x 800».
 toma(new RegExp(`(?<![\\d%]) ${N}((?: (?!\\d|y |and |mas |plus )${PAL}){0,6}),? (?:a|at|(?:por|for)(?=[^|,]{0,24} (?:cada|each|c ?\\/ ?u|apiece)\\b)|x|@|son a|cada un[oa] (?:a|en)|como a) ?\\$? ?${N}(?! ?%)(?: ?(?:colones|dollars|dolares|bucks))?(?: (?:${CADA} (?!mes\\b|month\\b|semana\\b|week\\b)${PAL}|c ?/ ?u|cada uno|each|apiece))?`),m=>{
  const q=Number(m[1]),p=Number(m[3]),de=(m[2]??'').trim(),despues=r.slice(m.index+m[0].length),palabras=de.split(' ').filter(w=>w&&!VACIAS.test(w));if(/\d ?$/.test(m[0])&&/^ ?(?:minut\w*|km|kilomet\w*|cuadras?|grados?|personas?|people|horas?|hours?|dias?|days?|anos?|years?|metros?|meters?|del?|of)\b/.test(despues)||/^(?:dolar\w*|dollars?|colon\w*|euros?|bucks|mil|us|splitting)$/.test(palabras[0]??''))return null;if(/ x /.test(m[0])&&!/\$/.test(m[0])&&p<500)return null;if(q>5000||!palabras.length&&!/ x | cada |each/.test(m[0]))return null;if(p<=q&&!/\$|cada|each|hora|hour|el |la |an? |c ?\/ ?u/.test(m[0]))return null;return {q,u:palabras[0]??'',p,de,sola:false};});
 toma(/ (\d+) ?x ?\$? ?(\d+(?:\.\d+)?)(?! ?%)/,m=>Number(m[2])>=500||/\$/.test(m[0])?{q:Number(m[1]),u:'',p:Number(m[2]),de:'',sola:false}:null);
 // «$25 an hour for plumbing, the job took 3.5 hours»: the rate and how many, wherever each of them is.
 for(const m of [...r.matchAll(new RegExp(`\\$? ?${N}(?: colones| dollars| dolares)? ?(?:${CADA}) (hora|dia|metro|hour|day|meter|foot|visita|visit|persona|person)(?: cuadrado| lineal)?`,'g'))]){
  const resto=r.replace(m[0],' | '),q=[...resto.matchAll(new RegExp(`(?<![\\d$.]) ${N} (${PAL})`,'g'))].filter(x=>raiz(x[2]!)===raiz(m[2]!)&&!new RegExp(`^ ?${CADA} `).test(resto.slice(x.index!+x[0].length-x[2]!.length)));
  if(q.length!==1)continue;ls.push({q:Number(q[0]![1]),u:m[2]!,p:Number(m[1]),de:m[2]!,sola:false});r=resto.replace(q[0]![0],' | ');
 }
 // «Y una maceta en 4500».
 toma(new RegExp(`(?:^| )(?:(?:y|and|mas|plus|,|\\|) )(?:un|una|a|an|one) (${PAL}(?: (?!\\d|y |and |mas |plus )${PAL}){0,2}) (?:en|a|at|for|de) \\$? ?${N}(?! ?(?:%|\\d|${CADA} ${PAL}|horas?|hours?|dias?|days?|metros?|personas?|people|minut\\w*|km))(?: ?(?:colones|dollars|dolares|bucks))?`),m=>Number(m[2])>=100||/\$/.test(m[0])?{q:1,u:'',p:Number(m[2]),de:m[1]!,sola:true}:null);
 // «Mas 45 mil de materiales», «plus 20 for supplies», «materiales 45 mil».
 toma(new RegExp(`(?:^| )(?:mas|plus|y|and|\\+|,|\\|) (?:(?:otros?|unos|fueron|son|like|como|another|add|agregue(?:le)?|sume(?:le)?) )*\\$? ?${N}(?! ?%)(?: ?(?:colones|dollars|dolares|bucks))?(?: (?:de|del|for|in|por|en|of|para) ((?:(?:el|la|los|las|the) )?${PAL}(?: (?!y |and |mas |plus )${PAL}){0,2}))?`),m=>{
  const de=(m[2]??'').trim();if(!de&&/^\s*(?:dias?|horas?|metros?|days?|hours?|visit\w*|personas?|people)/.test(r.slice(m.index+m[0].length)))return null;return {q:1,u:'',p:Number(m[1]),de,sola:true};});
 toma(new RegExp(`(?:^| )((?:(?:los|las|el|la|the) )?(?!a |y |and |son |de |mas |plus )${PAL}(?: (?!\\d|y |and |mas |plus |son |es |is |are |was |were |sale |salen |cuesta |vale )${PAL}){0,3})(?: (?:son|es|is|are|was|were|sale|salen|cuesta|vale))? \\$? ?${N}(?! ?(?:%|dias?\\b|horas?\\b|metros?\\b|days?\\b|hours?\\b|m2\\b|personas?\\b|people\\b))(?: ?(?:colones|dollars|dolares|bucks))?(?= [|,y]| and| mas| plus|,| $|$)`),m=>(ls.length||sigue)&&Number(m[2])>0&&!/\b(?:en|del?|desde|at|in|son|eran?|an?|of|from|esa|ese|that one)$/.test(m[1]!)&&!NO_SUMA.test(m[1]!)&&!/\b(?:pag\w*|paid|pays?|paying|gave|di|dio|dieron|with|con)\b/.test(m[1]!)?{q:1,u:'',p:Number(m[2]),de:m[1]!,sola:true}:null);
 return {ls,resto:r};
}
const DOL=/\$|\b(?:dolares|dollars?|usd|bucks)\b/,COL=/\b(?:colones|crc)\b/,PCT=/(\d+(?:\.\d+)?) ?(?:%|por ?ciento|percent)/;
/** One more message on the sum. null = something in it has no place. */
function sigue(c:Cuenta,texto:string):Cuenta|null{
 texto=texto.replace(/\b(?:de|from) (?:las )?(\d{1,2})(?::?(\d{2}))?(?: ?(am|pm|a\.m\.|p\.m\.))? (?:a|to|until|hasta) (?:las )?(\d{1,2})(?::?([0-5]\d))?(?: ?(am|pm|a\.m\.|p\.m\.))?(?![\d.,]*\d| ?(?:mil|colones|%))/i,(x,a,b,_c,d,e)=>{if(!/\b(?:hora|hour|estuvo|trabaj\w*|worked|vino)\b/i.test(texto))return x;let h=Number(d)+Number(e??0)/60-Number(a)-Number(b??0)/60;if(h<=0)h+=12;return h>0&&h<=14?`${Math.round(h*100)/100} horas`:x;});
 const d=enDigitos(texto);if(!d||/\d/.test(d.t)&&/\b(?:regal\w*|free|gratis|on me|cortesia|total|todo el|for all|for 5|yrs?|years?|anos|cm|pulgadas|inches)\b/.test(d.t)&&!/\b(?:cuanto es el total|total\?)/.test(d.t)&&lineas(d.t).ls.length)return null;
 const k:Cuenta={...c,ls:c.ls.map(x=>({...x})),miles:[...c.miles],movio:false};let t=d.t;
 const mueve=()=>{k.movio=true;};
 if(DOL.test(t)&&!/\bno (?:son )?(?:en )?dolares\b|\bnot dollars\b/.test(t)){if(c.dol===false&&c.ls.length)return null;k.dol=true;mueve();}else if(COL.test(t)||/\bno (?:son )?(?:en )?dolares\b|\bnot dollars\b/.test(t)){k.dol=false;mueve();}
 // «85 mil, no dólares», after taking 85 as 85 000.
 const tasa=/\b(\d{3}(?:\.\d+)?)(?: colones)? (?:por|per|el|x|a|for each|for a|cada) (?:dolar|dollar)\b/.exec(t);
 if(tasa&&c.ls.length&&c.dol){k.cambio=Number(tasa[1]);k.dol=true;mueve();return k;}
 if(/\b(?:iva|vat|tax) (?:ya )?(?:inclu\w*|included)\b|\b(?:con|including|incluye|includes) (?:el |the )?(?:iva|vat|tax) (?:inclu\w*)\b|\bincluye (?:el )?iva\b/.test(t)){const n=[...t.matchAll(/\d+(?:\.\d+)?/g)];if(!c.ls.length&&n.length===1&&(Number(n[0]![0])>=1000||k.dol===true)){k.ls.push({q:1,u:'',p:Number(n[0]![0]),de:'total',sola:true});k.dol=k.dol??false;}if(k.ls.length){k.ivaInc=true;k.iva=false;mueve();return k;}}
 if(c.ls.length&&/\b(?:cuanto|how much|what)\b.*\b(?:iva|vat|tax)\b/.test(t)&&!/\d/.test(t)){if(!c.ivaInc)k.iva=true;mueve();return k;}
 // «El adelanto del 40», without the sign.
 if(c.ls.length&&!PCT.test(t))t=t.replace(/\b((?:adelanto|anticipo|deposit) (?:del?|of)) (\d{1,2})(?= |$)/,'$1 $2 %');
 // «Lo parto con el ayudante, yo 60 y el 40», «vamos 70/30»: two parts that make 100, and both are told.
 const pr=/(?<![\d.,])(\d{2}) ?%?((?: ?[/-] ?| (?:y|and|para|for|to|el|la|yo|me|mi|him|her|them|a|ella|it|is|son|otro|other|por|ciento) ?(?:[a-z]+ ){0,3}))(\d{2}) ?%?(?![\d.,]*\d| ?(?:mil|minut\w*|km|kilo\w*|metros?|horas?|hours?|dias?|days?|anos|years?))/.exec(t);
 if(pr&&Number(pr[1])+Number(pr[3])===100&&/\b(?:part\w*|repart\w*|divid\w*|split\w*|vamos|quedamos|yo|mi parte|me toca|share|between|entre|con mi|with my|my part|socio|partner)\b/.test(t)&&(c.ls.length||/\b(?:cuanto|how much|whats)\b/.test(t))){
  k.partes=[Number(pr[1]),Number(pr[3])];k.entre=0;k.dado=0;mueve();t=t.replace(pr[0],' ').replace(/\b(?:el|la|the|del?|of|paying|los) (?:del? )?(?:\d{2})(?: ?%)?(?= |$)/g,x=>k.partes!.includes(Number(/\d+/.exec(x)![0]))?' ':x);
  if(!/\d/.test(t))return k.ls.length?k:null;
 }
 // «Pagué con 50 mil», «me dio un billete de 20 y otro de 5», asked for the change: what was given is never one more line.
 if(/\b(?:vuelto|vueltos|change|de vuelta)\b/.test(t)){
  const g=/\b(?:pag\w+|di|dio|dieron|dan|doy|paid|pays?|gave|give|gives|handed)(?: (?:me|us|him|her))?(?: (?:con|with|in))? (?:(?:un|a|el|the) )?(?:billetes? (?:de )?)?\$? ?(\d+(?:\.\d+)?)(?: (?:colones|dollars|dolares|bill))?(?: (?:y|and) (?:otro|un|another|a)(?: billete)?(?: de)? \$?(\d+))?/.exec(t);
  if(g){let v=Number(g[1])+Number(g[2]??0);if(v<1000&&k.dol!==true){if(v<1)return null;k.miles.push(v*1000);v*=1000;}k.dado=v;k.vuelto=true;mueve();t=t.replace(g[0],' ');}
 }
 // «Quítele 3 uniformes»: so many less of the one it names.
 if(c.ls.length){const qu=/\b(?:quit\w*|saqu\w*|reste\w*|menos|take off|remove|drop|minus|take away) (?:otr[oa]s? )?(\d+) ([a-zñ]+)/.exec(t);if(qu&&(t.match(/\d+/g)??[]).length===1&&!/^(?:mil|colones|dolar\w*|dollars?|bucks|por|percent)$/.test(qu[2]!)){const van=k.ls.filter(x=>!x.sola&&comparte(`${x.u} ${x.de}`,qu[2]!));if(van.length!==1||van[0]!.q<=Number(qu[1]))return null;van[0]!.q-=Number(qu[1]);mueve();return k;}}
 // «If I pay 60k up front and split the rest in 3 payments», «le di 20 mil, cuánto me da de vuelto».
 if(c.ls.length){const cu=/\b(?:en|in|into) (\d+) (?:pagos|tractos|cuotas|partes|payments|installments|parts)\b/.exec(t);if(cu){k.cuotas=Number(cu[1]);mueve();t=t.replace(cu[0],' ');}
  const da=/\b(?:le |les )?(?:di|doy|dimos|pago|pague|dejo|adelanto|abono|me (?:dio|dan|pago|adelanto)|i? ?(?:pay|paid|gave|put))\b[^\d%]{0,12}\$? ?(\d+(?:\.\d+)?)(?! ?(?:%|\d))/.exec(t);if(da){const v=Number(da[1]);if(v<1000&&k.dol!==true)return null;k.dado=v;k.partes=null;k.vuelto=/\b(?:vuelto|change|devolver|dar de vuelta)\b/.test(t);mueve();t=t.replace(da[0],' ');}
  if((cu||da)&&!/\d/.test(t))return k;
  const media=/\b(media hora|half (?:an )?hour|\d+ hour|\d+ horas?|una hora|an hour)\b.*\b(?:no (?:se |la |le |lo )*(?:pag\w*|cobr\w*|cuent\w*)|not (?:paid|counted)|doesnt count|unpaid)\b/.exec(t),ln=k.ls.filter(x=>/^ho?u?r/.test(x.u));
  if(media&&ln.length===1){const h=/media|half/.test(media[1]!)?0.5:Number(/\d+/.exec(media[1]!)?.[0]??1);if(ln[0]!.q<=h)return null;ln[0]!.q-=h;mueve();return k;}
 }
 // «Somos 3 hermanos, son 485 mil», «el mayor pone 200 mil y los otros 2 se reparten el resto».
 const ene=[...t.matchAll(/\d+(?:\.\d+)?/g)].map(m=>Number(m[0]));
 if(!c.ls.length&&ene.length===2){const g=/\b(?:somos|entre|between|there are|we are|split\w* (?:\w+ )?(?:between|among)) (?:los |las |the |us )?(\d+)\b/.exec(t),v=g?ene.find(x=>x!==Number(g[1])):undefined;if(g&&v&&v>=1000&&Number(g[1])>1&&Number(g[1])<=30&&!BUSCA.test(t)&&/\b(?:pagando|paying|split\w*|divid\w*|repart\w*|cuanto|a como|nos toca|how much|cada un[oa]|each)\b/.test(t)){k.ls.push({q:1,u:'',p:v,de:'total',sola:true});k.entre=Number(g[1]);if(k.dol===null)k.dol=false;mueve();return k;}}
 if(c.ls.length&&/\b(?:resto|rest|lo demas|what is left|whats left|remaining)\b/.test(t)&&/\b(?:repart\w*|divid\w*|split\w*|share)\b/.test(t)&&!k.cuotas){const g=/\b(?:otr[oa]s|other|demas|others|entre|between) (\d+)\b/.exec(t),v=ene.filter(x=>x!==Number(g?.[1]));if(g&&v.length===1&&(v[0]!>=1000||c.dol)){k.dado=v[0]!;k.vuelto=false;k.entre=Number(g[1]);mueve();return k;}}
 const nums=()=>[...t.matchAll(/\d+(?:\.\d+)?/g)].map(m=>Number(m[0]));
 if(nums().length===1&&c.miles.includes(nums()[0]!)&&!/%/.test(t)){k.miles=k.miles.filter(x=>x!==nums()[0]);mueve();return k;}
 // «Twice a week»: so many times the same.
 const veces=/\b(?:(\d+) (?:veces|times)|(twice)) (?:a la|por|a|per|each|every) (?:semana|week)\b/.exec(t),porSemana=veces?veces[2]?2:Number(veces[1]):0;if(veces){if(k.ls.length)return null;t=t.replace(veces[0],' ');}
 const pct=PCT.exec(t);
 if(pct){const v=Number(pct[1]);if(v<=0||v>100)return null;
  if(/\b(?:iva|tax|vat)\b/.test(t)&&v===13)k.iva=true;
  else if(/\b(?:adelant\w*|anticipo|up ?front|deposit|down|prima|sena|por adelantado|in advance)\b/.test(t))k.adel=v;
  else if(/\b(?:descuent\w*|menos|rebaj\w*|discount|off|less|quito|le hago|hago)\b/.test(t)){k.desc=v;const no=/\b(?:menos|excepto|except|but not|not) (?:al?|el|la|on|the|for)? ?(?:the |la |el )?([a-zñ]+)\b/.exec(t.replace(PCT,' '));if(no&&k.ls.some(x=>comparte(`${x.u} ${x.de}`,no[1]!)))k.descNo=no[1]!;else if(/\b(?:solo|solamente|nada mas|only|just) (?:en|a|al|on|the|de)\b|\b(?:off|en|on|of) (?:the |la |el |los |las )?[a-z]+ (?:only|solo|solamente|nada mas)\b/.test(t)&&k.ls.length>1)return null;else if(no&&/\btodo\b/.test(t))return null;}
  else return null;
  mueve();t=t.replace(PCT,' ').replace(/\b(?:antes|before) (?:del?|the)? ?(?:iva|vat|tax)\b/g,' ');
 }else if(/\b(?:mitad|half)\b/.test(t)&&/\b(?:adelant\w*|anticipo|up ?front|deposit|in advance)\b/.test(t)){k.adel=50;mueve();}
 if(/\b(?:iva|vat|sales tax|tax)\b/.test(t)){k.iva=!/\b(?:dont|do not|no (?:le |lo |la )?(?:pong\w*|agreg\w*|sum\w*|cobr\w*|llev\w*|incluy\w*)|not (?:add|charg\w*|includ\w*))\b/.test(t)&&!/\b(?:sin|without|no|quit\w*|minus|remove)\b (?:el |the )?(?:iva|vat|tax|sales tax)\b/.test(t);if(/\bno (?:se|estoy)\b|\bnot sure\b/.test(t))return null;mueve();t=t.replace(/\b(?:sin|con|mas|plus|without|with|y|and)? ?(?:el |the )?(?:iva|vat|sales tax|tax)\b/g,' ');}
 // Among how many it is split.
 const parte=/\bsomos (\d+)\b(?=.*\b(?:pagando|cada uno|cuanto)\b)/.exec(t)??/\b(?:entre|dividid[oa] (?:entre|en)|split (?:\w+ )?(?:between|by|in|among)|divided by|among) (?:los |las |the |nosotros |us )*(\d+)\b/.exec(t);
 if(parte){k.entre=Number(parte[1]);mueve();t=t.replace(parte[0],' ');}
 else if(/\b(?:a medias|entre (?:los |las )?dos|mitad y mitad|half each|50 ?\/ ?50|split (?:it |that )?with (?:my|a|the|one) \w+|(?:divid\w*|part\w*|compart\w*) (?:\w+ )?con (?:mi|el|la|un|una) \w+)\b/.test(t)){k.entre=2;mueve();}
 const p=PERIODO(t);
 if(c.ls.length&&!nums().length&&/\b(?:al mes|por mes|mensual\w*|a month|per month|monthly|al ano|a year|per year)\b/.test(t)&&c.ls.some(x=>x.cada)){k.cada=/\b(?:ano|year)\b/.test(t)?'ano':'mes';mueve();return k;}
 // Taken out: «sin los materiales», «quite el transporte».
 const fuera=/\b(?:sin|quit\w*|saqu\w*|without|drop|remove|take out|take off|skip|minus|no pong\w*|elimin\w*)\b(?: (?:el|la|los|las|lo de|the|de))* ([a-zñ]+(?: [a-zñ]+)?)/.exec(t);
 const quita=/\btake (?:the |out the )?([a-zñ]+)(?: [a-zñ]+)? (?:off|out)\b/.exec(t);if(quita&&!nums().length&&k.ls.length>1){const van=k.ls.filter(x=>comparte(`${x.u} ${x.de}`,quita[1]!));if(van.length!==1)return null;k.ls=k.ls.filter(x=>x!==van[0]);mueve();return k;}
 if(fuera&&!nums().length&&k.ls.length){const van=k.ls.filter(x=>comparte(`${x.u} ${x.de}`,fuera[1]!));if(van.length!==1||k.ls.length<2)return null;k.ls=k.ls.filter(x=>x!==van[0]);mueve();return k;}
 if(!k.ls.length&&nums().length===1){
  const v=nums()[0]!,tar=new RegExp(`${N}(?: colones| dollars| dolares)? ?${CADA} (${PAL})`).exec(t),can=new RegExp(`${N} (${PAL})`).exec(t),con=(q:number,p:number,u:string)=>{k.ls.push({q,u,p,de:u,sola:false});if(k.dol===null&&p>=1000)k.dol=false;k.falta=null;mueve();return k;};
  if(tar){if(c.falta?.q&&raiz(c.falta.u)===raiz(tar[2]!))return con(c.falta.q,v,tar[2]!);k.falta={p:v,u:tar[2]!};return k;}
  if(can&&v<=5000&&!d.altos.has(v)){if(c.falta?.p&&raiz(c.falta.u)===raiz(can[2]!))return con(v,c.falta.p,can[2]!);if(!lineas(t).ls.length&&/^(?:hora|dia|metro|hour|day|visit|m$|persona|pieza|meter|feet|foot)/.test(raiz(can[2]!))){k.falta={q:v,u:can[2]!};return k;}}
 }
 if(nums().length){
  const cambia=/^(?:(?:y|and|no|ah|mejor),? )*(?:el|la|los|las|the) [a-zñ ]{2,30} (?:a|at|are|is) \$? ?\d/.test(t)||/\b(?:cambi\w*|make (?:it|that|the)|mejor|eran?|son|fueron|digo|perdon|sorry|actually|change|pong\w*|suba\w*|baje\w*|it was|they were|i meant?|instead|en vez de|en lugar de|no eran|wait)\b/.test(t)&&!/\b(?:mas|plus|tambien|also|agreg\w*|add|sum\w*)\b/.test(t),ns=nums();
  // «No eran 4, eran 6»: the one denied goes away.
  const niega=/\b(?:no(?: eran?| son| fueron)?|not|en vez de|en lugar de|instead of) (\d+(?:\.\d+)?)\b/.exec(t);if(niega&&ns.length===2)t=t.replace(niega[0],' ');
  const solo=nums();
  /** «El envío son 3000»: a new thing with its amount, not a change of what there is. */const nueva=!niega&&solo.length===1&&(solo[0]!>=1000||d.altos.has(solo[0]!)||k.dol===true)&&!/\b(?:cambi\w*|mejor|digo|perdon|sorry|actually|change|no|make|eran?|wait|instead)\b/.test(t)&&(x=>x.length===1&&x[0]!.sola&&!!x[0]!.de&&!/\d/.test(lineas(t,true).resto)&&!k.ls.some(y=>comparte(`${y.u} ${y.de}`,x[0]!.de)))(lineas(t,true).ls);
  // «Déjelo a 2500 el metro»: another price for the one that is counted that way.
  const tarifa=k.ls.length&&solo.length===1&&/\b(?:dej\w*|cambi\w*|baj\w*|sub\w*|pong\w*|mejor|perdon|digo|make it|leave it|lower|change|actually|sorry)\b/.test(t)&&!/\b(?:mas|plus|tambien|also|agreg\w*|add|sum\w*)\b/.test(t)?new RegExp(`\\ba \\$? ?${N} ?${CADA} (${PAL})`).exec(t.replace(/\bat\b/g,'a')):null;
  if(tarifa){const v=Number(tarifa[1]),van=k.ls.filter(x=>!x.sola&&(/^(?:uno|una|each)$/.test(tarifa[2]!)||raiz(x.u)===raiz(tarifa[2]!)));if(van.length===1&&(van[0]!.p<1000||v>=1000)){van[0]!.p=v;mueve();return k;}return null;}
  if(k.ls.length&&solo.length===1&&!nueva&&(cambia||niega)&&!/\bson de \d/.test(t)&&(niega||palabrasDeMas(t)<4)&&!new RegExp(`${N} ?(?:${CADA}) (?!mes|semana)${PAL}`).test(t.replace(/\b(?:a|por) la semana\b|\ba week\b/g,''))){
   const v=solo[0]!,cual=k.ls.filter(x=>comparte(`${x.u} ${x.de}`,t)),una=cual.length===1?cual[0]!:cual.length?null:k.ls.length===1?k.ls[0]!:null;
   if(una){const chica=v<1000&&!d.altos.has(v)&&(!/ (?:a|at) \$? ?\d+(?:\.\d+)?$/.test(t)||/\b(?:cambi\w*|change|suba|baje|pong\w*)\b/.test(t)),deCantidad=!una.sola&&chica&&(una.p>=1000||una.u&&comparte(una.u,t)||false);
    if(deCantidad)una.q=v;else if(una.sola||una.p>=1000&&(v>=1000||d.altos.has(v))||Math.max(v,una.p)/Math.min(v,una.p)<3&&una.q!==v)una.p=v;else return null;mueve();return k;}
   // «Make it 6 hours»: of the only line counted that way.
   return null;
  }
  const a=lineas(t,k.ls.length>0);if(!a.ls.length||/\d/.test(a.resto))return null;
  // The first message has to multiply something: amounts alone are the other reader's.
  if(!k.ls.length&&(!a.ls.some(x=>!x.sola)||BUSCA.test(t)))return null;
  const grandes=[...k.ls,...a.ls].some(x=>x.p>=1000);
  const cada=/\b\d+ [a-z]+ (?:a la|por|al?|cada|per|every|each) (?:semana|week|dia|day|mes|month)\b/.test(t);
  for(const x of a.ls){x.cada=x.sola||!cada||/^(?:mes|month|semana|week|dia|day)/.test(x.u)?undefined:p;if(k.dol!==true&&grandes&&x.p<=250&&!d.altos.has(x.p)){if(x.p<5||x.q>=20||x.sola&&k.ls.length)return null;k.miles.push(x.p*1000);x.p*=1000;}}
  // Alone, on a sum that is open: only with its whole amount, and nothing in the message that changes or takes off.
  if(k.ls.length&&a.ls.every(x=>x.sola)&&(NO_SUMA.test(t)||a.ls.some(x=>x.p<1000&&k.dol!==true&&!d.altos.has(x.p))))return null;
  if(k.ls.length&&a.ls.some(x=>x.sola&&x.de&&k.ls.some(y=>comparte(`${y.u} ${y.de}`,x.de))))return null;
  if(a.ls.some(x=>x.sola&&!x.de)&&!/\b(?:mas|plus|\+)/.test(t))return null;
  if(k.dol===null&&grandes)k.dol=false;
  if(porSemana){if(a.ls.length!==1||a.ls[0]!.sola)return null;a.ls[0]!.q*=porSemana;a.ls[0]!.cada='semana';if(/\b(?:al mes|por mes|mensual\w*|a month|per month|monthly)\b/.test(t))k.cada='mes';}
  else if(!k.ls.length&&/\b(?:al mes|mensual\w*|monthly|a month)\b/.test(t)&&/\b(?:semana|week)\b/.test(t)&&a.ls.every(x=>!x.cada))return null;
  k.ls.push(...a.ls);mueve();
 }
 return k;
}
/** An amount that is taken off, given away or changed is never one more line. */
const NO_SUMA=/\b(?:desc\w*|quit\w*|rebaj\w*|menos|discount|off|less|waived?|free|gratis|regal\w*|adelant\w*|deposit|anticipo|lote|cambi(?:e|a|ar|emos)(?:l[eo]s?)?|no|not|perdon|mejor|actually|wrong|presupuesto|budget|tengo|have)\b/;
/** What they look for or rent has numbers that are not a sum. */
const BUSCA=/\b(?:busco|buscamos|buscando|alquil\w*|looking for|rent|cuartos|habitaciones|bedrooms?|presupuesto|budget)\b/;
const VACIA:Cuenta={ls:[],dol:null,miles:[],iva:false,desc:0,adel:0,cada:null,entre:0,movio:false,falta:null,descNo:'',ivaInc:false,dado:0,vuelto:false,cuotas:0,cambio:0,partes:null};
const PIDE_TOTAL=/\b(?:cuanto (?:es|seria|son|va|queda|da|sale|sale todo|sería|cobro|pido|llevo|me queda)|total|how much (?:is|now|does|would|in all)|whats (?:that|it|the total)|so whats|en cuanto queda)\b/;
const redondo=(v:number,dol:boolean)=>dol?Math.round(v*100+1e-6)/100:Math.round(v+1e-6);
/** The whole chat read as one sum. null = there is none, or a number has no sure place. */
export function cuentaCorrida(textos:readonly string[],l:L):string|null{
 const es=l==='es',ultimo=textos.at(-1)??'';if(!ultimo||ultimo.length>220||!textos.some(x=>numerosDichos(x).length)||noEsCuenta(ultimo))return null;
 // A change that was corrected: «ah no, eran 38700».
 const t=enDigitos(ultimo)?.t??'',previo=textos.at(-2)??'';
 if(previo&&/^(?:(?:ah|ay|no|perdon|sorry|digo|mentira|oh|wait|ups|oops|espere|actually|bueno)[ ,]+)*(?:eran?|son|fueron|es|it was|its|it is|they were|i mean|digo)? ?\$? ?\d+(?:\.\d+)?(?: (?:colones|dollars|dolares))?$/.test(t)&&!/^\$? ?\d+$/.test(t)){
  const v=numerosDichos(ultimo).at(-1)?.valores[0]??0,hay=numerosDichos(previo).filter(n=>n.valores.length===1&&n.valores[0]!>1),cerca=[...hay].sort((a,b)=>Math.abs(Math.log(a.valores[0]!/v))-Math.abs(Math.log(b.valores[0]!/v)))[0];
  if(v&&cerca&&hay.length===2&&Math.abs(Math.log(cerca.valores[0]!/v))<0.7){const r=vueltoDe(`${previo.slice(0,cerca.index)}${v}${previo.slice(cerca.end)}`,textos.slice(0,-2),l);if(r)return r;}
 }
 let c:Cuenta=VACIA,desde=-1;/** Something with an amount was said before and is not in this sum. */let falto=false;const conMonto=(x:string)=>/\$/.test(x)||numerosDichos(x).some(n=>n.monto);
 for(let i=Math.max(0,textos.length-8);i<textos.length;i++){
  // A phone or a date in between is of nothing here; two offers or a condition leave the sum in doubt (no-es-cuenta.ts).
  const que=noEsCuenta(textos[i]!);if(que==='ajeno')continue;if(que){c=VACIA;desde=-1;falto=true;continue;}
  const x=sigue(c,textos[i]!),fin=i===textos.length-1;
  if(x?.ls.length){if(desde<0)desde=i;c=x;if(fin&&!x.movio&&!PIDE_TOTAL.test(llano(textos[i]!)))return null;continue;}
  if(fin)return null;
  if(x?.falta){c={...VACIA,dol:x.dol,falta:x.falta};continue;}
  // Something was taken off or changed there, and it was not understood: the sum is no longer sure.
  if(c.ls.length&&/\b(?:quit\w*|sin|take|leave|remove|drop|off|descuento|rebaj\w*|cambi\w*|discount|waived)\b/.test(llano(textos[i]!))){c=VACIA;desde=-1;falto=true;continue;}
  // A message with numbers that did not fit: what came before is no longer sure.
  if(conMonto(textos[i]!))falto=true;if(c.ls.length&&/\d/.test(textos[i]!)){c=VACIA;desde=-1;falto=true;}
 }
 if(desde<0||!c.ls.some(x=>!x.sola)&&!c.ivaInc&&c.entre<2)return null;
 const dol=c.dol===true,sinMoneda=c.dol===null,m=(v:number)=>sinMoneda?String(redondo(v,true)).replace('.',es?',':'.'):enCifras(redondo(v,dol),dol,l),n=(v:number)=>es?String(v).replace('.',','):String(v);
 let T=c.ls.reduce((s,x)=>s+x.q*x.p,0);if(!(T>0)||!Number.isFinite(T))return null;
 const out=[`${c.ls.map(x=>x.sola?m(x.p):`${n(x.q)} × ${m(x.p)}`).join(' + ')}${c.ls.length===1&&c.ls[0]!.sola?'':` = ${m(T)}`}${c.ls.length===1&&c.ls[0]!.cada?{dia:es?' por día':' a day',semana:es?' por semana':' a week',mes:es?' por mes':' a month'}[c.ls[0]!.cada]:''}.`];
 if(c.desc){const base=c.descNo?c.ls.filter(x=>!comparte(`${x.u} ${x.de}`,c.descNo)).reduce((s,x)=>s+x.q*x.p,0):T,r=base*c.desc/100;T-=r;out.push(c.descNo?es?`Con ${n(c.desc)} % menos sobre ${m(base)} (${m(r)}): ${m(T)}.`:`With ${c.desc}% off ${m(base)} (${m(r)}): ${m(T)}.`:es?`Con ${n(c.desc)} % menos (${m(r)}): ${m(T)}.`:`With ${c.desc}% off (${m(r)}): ${m(T)}.`);}
 if(c.iva){const r=T*0.13;T+=r;out.push(es?`Con el 13 % de IVA (${m(r)}): ${m(T)}.`:`With the 13% VAT (${m(r)}): ${m(T)}.`);}
 if(c.ivaInc){const b=T/1.13;out.push(es?`El IVA ya va incluido: ${m(b)} del trabajo y ${m(T-b)} de IVA.`:`The VAT is already in it: ${m(b)} for the work and ${m(T-b)} of VAT.`);}
 if(c.cada){
  const u=c.ls[0]!.cada;if(!u||c.ls.some(x=>x.cada!==u))return null;
  if(u==='semana'){const v=T*(c.cada==='mes'?4:52);out.push(c.cada==='mes'?es?`Al mes, contando 4 semanas: ${m(v)}. Si el mes trae 5, son ${m(T*5)}.`:`A month, counting 4 weeks: ${m(v)}. If the month has 5, it is ${m(T*5)}.`:es?`Al año, con 52 semanas: ${m(v)}.`:`A year, with 52 weeks: ${m(v)}.`);T=v;}
  else if(u==='mes'&&c.cada==='ano'){T*=12;out.push(es?`Al año: ${m(T)}.`:`A year: ${m(T)}.`);}else return null;
 }
 if(c.adel){const a=T*c.adel/100;out.push(es?`El ${n(c.adel)} % de adelanto es ${m(a)}, y después quedan ${m(redondo(T,dol||sinMoneda)-redondo(a,dol||sinMoneda))}.`:`${c.adel}% up front is ${m(a)}, and then ${m(redondo(T,dol||sinMoneda)-redondo(a,dol||sinMoneda))} is left.`);}
 if(c.dado){const q=T-c.dado;if(c.vuelto){if(q>0)out.push(es?`Con ${m(c.dado)} no alcanza: faltan ${m(q)}.`:`${m(c.dado)} is not enough: ${m(q)} is missing.`);else out.push(es?`Vuelto: ${m(c.dado)} − ${m(T)} = ${m(-q)}.`:`Change: ${m(c.dado)} − ${m(T)} = ${m(-q)}.`);}else{if(q<=0)return null;out.push(es?`Menos ${m(c.dado)}: quedan ${m(q)}.`:`Less ${m(c.dado)}: ${m(q)} is left.`);if(c.cuotas>1)out.push(es?`En ${c.cuotas} pagos: ${m(q/c.cuotas)} cada uno.`:`In ${c.cuotas} payments: ${m(q/c.cuotas)} each.`);}}
 else if(c.cuotas>1)out.push(es?`En ${c.cuotas} pagos: ${m(T/c.cuotas)} cada uno.`:`In ${c.cuotas} payments: ${m(T/c.cuotas)} each.`);
 if(c.cambio&&dol)out.push(es?`A ${n(c.cambio)} por dólar, que es lo que usted me dijo, el total son ${enCifras(Math.round(redondo(T,true)*c.cambio),false,l)}.`:`At ${c.cambio} per dollar, the rate you gave me, the total is ${enCifras(Math.round(redondo(T,true)*c.cambio),false,l)}.`);
 if(c.cambio&&dol&&c.adel)out.push(es?`El adelanto, a ese cambio: ${enCifras(Math.round(redondo(T*c.adel/100,true)*c.cambio),false,l)}.`:`The advance, at that rate: ${enCifras(Math.round(redondo(T*c.adel/100,true)*c.cambio),false,l)}.`);
 if(c.entre>1)out.push(es?`Entre ${c.entre}: ${m((T-(c.vuelto?0:c.dado))/c.entre)} cada persona.`:`Split between ${c.entre}: ${m((T-(c.vuelto?0:c.dado))/c.entre)} each.`);
 if(c.partes){if(c.dado&&!c.vuelto||c.cuotas)return null;const [a,b]=c.partes;out.push(es?`Repartido ${a} y ${b}: el ${a} % son ${m(T*a/100)}, y el ${b} %, ${m(redondo(T,dol||sinMoneda)-redondo(T*a/100,dol||sinMoneda))}.`:`Split ${a} and ${b}: ${a}% is ${m(T*a/100)}, and ${b}% is ${m(redondo(T,dol||sinMoneda)-redondo(T*a/100,dol||sinMoneda))}.`);}
 for(const v of new Set(c.miles))out.push(es?`Tomé ${v/1000} como ${enCifras(v,false,l)}; si no es así, dígamelo.`:`I took ${v/1000} as ${enCifras(v,false,l)}; tell me if that is not right.`);
 if(falto)out.push(es?'Esto es solo de lo último: lo que dijo antes va aparte.':'This is only for the last part: what you said before goes separately.');
 if(sinMoneda)out.push(es?'¿Son colones o dólares?':'Is that in dollars or colones?');
 return out.join('\n');
}
