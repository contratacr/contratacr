import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {vueltoDe} from '@/lib/asistente/cuentas-claras';

/**
 * A SUM THAT GOES ON (26-Dec-2026, round 64). «35 metros a 6500 el metro», «y si le meto el iva», «ahora con 40 % de adelanto»: the first one was
 * taken for a trade, and what followed had nothing to follow. Here all their messages are read again every time, as one sum: lines, what changes,
 * what is taken out, and what is asked of it. Every number needs ONE place, or nothing is said. It only answers what the other readers do not.
 * Rules only, pure: the operation always goes in sight, and no exchange rate or price is made up.
 */
type L='es'|'en';
type Linea={q:number;/** What is counted: «metro», «hour». */u:string;p:number;/** All the words of the line. */de:string;sola:boolean;/** Per week, per day. */cada?:'dia'|'semana'|'mes'};
type Cuenta={ls:Linea[];dol:boolean|null;miles:number[];iva:boolean;desc:number;adel:number;cada:'mes'|'ano'|null;entre:number;movio:boolean;/** «A 8000 la hora», still without how many; or how many, still without the price. */falta:{p?:number;q?:number;u:string}|null};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
/** The numbers in digits, with «28 mil» already as 28000. null = one of them can be read in two ways. */
function enDigitos(x:string):{t:string;altos:Set<number>}|null{
 let y='',i=0;const altos=new Set<number>();
 for(const n of numerosDichos(x)){
  const s=x.slice(n.index,n.end);if(/^(?:un[oa]?|an?|one)$/i.test(s.trim()))continue;
  if(n.valores.length>1&&!/\d \d{3}$/.test(s))return null;
  y+=x.slice(i,n.index)+String(n.valores[0]);i=n.end;if(n.monto)altos.add(n.valores[0]!);
 }
 return {t:llano(y+x.slice(i)).replace(/₡/g,' ').replace(/(\d)([a-z])/g,'$1 $2').replace(/(\d)\.(?=\s|$)/g,'$1').replace(/[¿?¡!;:()"]/g,' ').replace(/\s+/g,' ').trim(),altos};
}
const N='(\\d+(?:\\.\\d+)?)',CADA='(?:el|la|cada|por|per|an?|each|x|/|al|the)',PAL='[a-zñ]+';
const raiz=(w:string)=>w.replace(/(?:es|s)$/,'').slice(0,6);
const VACIAS=/^(?:de|del|la|el|los|las|y|and|con|en|a|the|of|for|por|para|un|una|son|es|mas|plus|me|le|se|lo|que|at|cada|each|to|in|it|is|are|also|tambien|otro|otra|others?|eso|ese|esos|its|cu|uno|hago|hice|cobro|charge|i|my|mi|ahi|ahora|now)$/;
const comparte=(a:string,b:string)=>{const x=new Set(a.split(' ').filter(w=>w.length>2&&!VACIAS.test(w)).map(raiz));return b.split(' ').some(w=>w.length>2&&!VACIAS.test(w)&&x.has(raiz(w)));};
const PERIODO=(x:string):Linea['cada']=>/\b(?:a la semana|por semana|semanales|cada semana|a week|per week|every week|weekly|la semana)\b/.test(x)?'semana':/\b(?:al dia|por dia|diari[oa]s?|a day|per day|daily)\b/.test(x)?'dia':/\b(?:al mes|por mes|mensual\w*|a month|per month|monthly)\b/.test(x)?'mes':undefined;
/** The lines of a message, and what was left without a place. */
function lineas(t:string):{ls:Linea[];resto:string}{
 const ls:Linea[]=[];let r=` ${t} `;
 const toma=(re:RegExp,f:(m:RegExpExecArray)=>Linea|null)=>{for(let m=re.exec(r);m;m=re.exec(r)){const l=f(m);if(!l)return;ls.push(l);r=`${r.slice(0,m.index)} | ${r.slice(m.index+m[0].length)}`;}};
 // «18000 per visit, 2 visits a week», «1200 el metro lineal de cerca, son 80 metros».
 toma(new RegExp(`\\$? ?${N}(?: colones| dollars| dolares| bucks)? ?${CADA} (${PAL})((?: (?!\\d|y |and |mas |plus )${PAL}){0,4})[ ,.y]*(?:(?:son|para|for|its|it is|fueron|hice|hago|and|y|i did|necesito|ocupo|quiere|quieren|por|x|serian|como) )*${N} \\2?(${PAL})`),m=>{
  const u=m[2]!;if(raiz(u)!==raiz(`${m[2]&&r.slice(m.index).includes(`${m[4]} ${m[2]}`)?m[2]:''}${m[5]}`)&&raiz(u)!==raiz(m[5]!))return null;return {q:Number(m[4]),u,p:Number(m[1]),de:`${u} ${m[3]??''}`,sola:false};});
 // «35 metros de cerámica a 6500 el metro», «4 hours of cleaning at $15 an hour», «6 x 800».
 toma(new RegExp(`(?<![\\d%]) ${N}((?: (?!\\d|y |and |mas |plus )${PAL}){0,6}),? (?:a|at|(?:por|for)(?=[^|,]{0,24} (?:cada|each|c ?\\/ ?u|apiece)\\b)|x|@|son a|cada un[oa] (?:a|en)|como a) ?\\$? ?${N}(?! ?%)(?: ?(?:colones|dollars|dolares|bucks))?(?: (?:${CADA} (?!mes\\b|month\\b|semana\\b|week\\b)${PAL}|c ?/ ?u|cada uno|each|apiece))?`),m=>{
  const q=Number(m[1]),p=Number(m[3]),de=(m[2]??'').trim(),palabras=de.split(' ').filter(w=>w&&!VACIAS.test(w));if(/ x /.test(m[0])&&!/\$/.test(m[0])&&p<500)return null;if(q>5000||!palabras.length&&!/ x /.test(m[0]))return null;if(p<=q&&!/\$|cada|each|hora|hour|el |la |an? |c ?\/ ?u/.test(m[0]))return null;return {q,u:palabras[0]??'',p,de,sola:false};});
 toma(/ (\d+) ?x ?\$? ?(\d+(?:\.\d+)?)(?! ?%)/,m=>Number(m[2])>=500||/\$/.test(m[0])?{q:Number(m[1]),u:'',p:Number(m[2]),de:'',sola:false}:null);
 // «Mas 45 mil de materiales», «plus 20 for supplies», «materiales 45 mil».
 toma(new RegExp(`(?:^| )(?:mas|plus|y|and|\\+|,|\\|) (?:(?:otros?|unos|like|como|another|add|agregue(?:le)?|sume(?:le)?) )*\\$? ?${N}(?! ?%)(?: ?(?:colones|dollars|dolares|bucks))?(?: (?:de|del|for|in|por|en|of|para) ((?:(?:el|la|los|las|the) )?${PAL}(?: (?!y |and |mas |plus )${PAL}){0,2}))?`),m=>{
  const de=(m[2]??'').trim();if(!de&&/^\s*(?:dias?|horas?|metros?|days?|hours?|visit\w*|personas?|people)/.test(r.slice(m.index+m[0].length)))return null;return {q:1,u:'',p:Number(m[1]),de,sola:true};});
 toma(new RegExp(`(?:^| )((?:(?:los|las|el|la|the) )?(?!a |y |and |son |de |mas |plus )${PAL}(?: (?!\\d|y |and |mas |plus )${PAL}){0,3})(?: (?:son|es|is|are|sale|salen|cuesta|vale))? \\$? ?${N}(?! ?(?:%|dias?\\b|horas?\\b|metros?\\b|days?\\b|hours?\\b|m2\\b|personas?\\b|people\\b))(?: ?(?:colones|dollars|dolares|bucks))?(?= [|,y]| and| mas| plus|,| $|$)`),m=>ls.length&&Number(m[2])>0&&!/\b(?:en|del|desde|at|in|son|eran?)$/.test(m[1]!)?{q:1,u:'',p:Number(m[2]),de:m[1]!,sola:true}:null);
 return {ls,resto:r};
}
const DOL=/\$|\b(?:dolares|dollars?|usd|bucks)\b/,COL=/\b(?:colones|crc)\b/,PCT=/(\d+(?:\.\d+)?) ?(?:%|por ?ciento|percent)/;
const EMPIEZA=/^(?:(?:y|and|pero|but|ok|okay|ah|oh|no|perdon|sorry|digo|mejor|actually|bueno|well|wait|espere|mentira|ay|si|yes|yeah|ahora|now|entonces|so|then) |, ?)*/;
/** One more message on the sum. null = something in it has no place. */
function sigue(c:Cuenta,texto:string):Cuenta|null{
 const d=enDigitos(texto);if(!d||/\d/.test(d.t)&&/\b(?:regal\w*|free|gratis|on me|cortesia|total|todo el|for all|for 5|yrs?|years?|anos|cm|pulgadas|inches)\b/.test(d.t)&&!/\b(?:cuanto es el total|total\?)/.test(d.t)&&lineas(d.t).ls.length)return null;
 const k:Cuenta={...c,ls:c.ls.map(x=>({...x})),miles:[...c.miles],movio:false};let t=d.t;
 const mueve=()=>{k.movio=true;};
 if(DOL.test(t)&&!/\bno (?:son )?(?:en )?dolares\b|\bnot dollars\b/.test(t)){if(c.dol===false&&c.ls.length)return null;k.dol=true;mueve();}else if(COL.test(t)||/\bno (?:son )?(?:en )?dolares\b|\bnot dollars\b/.test(t)){k.dol=false;mueve();}
 // «85 mil, no dólares», after taking 85 as 85 000.
 const nums=()=>[...t.matchAll(/\d+(?:\.\d+)?/g)].map(m=>Number(m[0]));
 if(nums().length===1&&c.miles.includes(nums()[0]!)&&!/%/.test(t)){k.miles=k.miles.filter(x=>x!==nums()[0]);mueve();return k;}
 const pct=PCT.exec(t);
 if(pct){const v=Number(pct[1]);if(v<=0||v>100)return null;
  if(/\b(?:iva|tax|vat)\b/.test(t)&&v===13)k.iva=true;
  else if(/\b(?:adelant\w*|anticipo|up ?front|deposit|down|prima|sena|por adelantado|in advance)\b/.test(t))k.adel=v;
  else if(/\b(?:descuent\w*|menos|rebaj\w*|discount|off|less)\b/.test(t))k.desc=v;
  else return null;
  mueve();t=t.replace(PCT,' ');
 }else if(/\b(?:mitad|half)\b/.test(t)&&/\b(?:adelant\w*|anticipo|up ?front|deposit|in advance)\b/.test(t)){k.adel=50;mueve();}
 if(/\b(?:iva|vat|sales tax|tax)\b/.test(t)){k.iva=!/\b(?:sin|without|no|quit\w*|minus|remove)\b (?:el |the )?(?:iva|vat|tax|sales tax)\b/.test(t);mueve();t=t.replace(/\b(?:sin|con|mas|plus|without|with|y|and)? ?(?:el |the )?(?:iva|vat|sales tax|tax)\b/g,' ');}
 // Among how many it is split.
 const parte=/\b(?:entre|dividid[oa] (?:entre|en)|split (?:\w+ )?(?:between|by|in|among)|divided by|among) (?:los |las |the |nosotros |us )*(\d+)\b/.exec(t);
 if(parte){k.entre=Number(parte[1]);mueve();t=t.replace(parte[0],' ');}
 else if(/\b(?:a medias|entre (?:los |las )?dos|mitad y mitad|half each|50 ?\/ ?50|split (?:it |that )?with (?:my|a|the|one) \w+|(?:divid\w*|part\w*|compart\w*) (?:\w+ )?con (?:mi|el|la|un|una) \w+)\b/.test(t)){k.entre=2;mueve();}
 const p=PERIODO(t);
 if(c.ls.length&&!nums().length&&/\b(?:al mes|por mes|mensual\w*|a month|per month|monthly|al ano|a year|per year)\b/.test(t)&&c.ls.some(x=>x.cada)){k.cada=/\b(?:ano|year)\b/.test(t)?'ano':'mes';mueve();return k;}
 // Taken out: «sin los materiales», «quite el transporte».
 const fuera=/\b(?:sin|quit\w*|saqu\w*|without|drop|remove|take out|take off|skip|minus|no pong\w*|elimin\w*)\b(?: (?:el|la|los|las|lo de|the|de))* ([a-zñ]+(?: [a-zñ]+)?)/.exec(t);
 if(fuera&&!nums().length&&k.ls.length){const van=k.ls.filter(x=>comparte(`${x.u} ${x.de}`,fuera[1]!));if(van.length!==1||k.ls.length<2)return null;k.ls=k.ls.filter(x=>x!==van[0]);mueve();return k;}
 if(!k.ls.length&&nums().length===1){
  const v=nums()[0]!,tar=new RegExp(`${N}(?: colones| dollars| dolares)? ?${CADA} (${PAL})`).exec(t),can=new RegExp(`${N} (${PAL})`).exec(t),con=(q:number,p:number,u:string)=>{k.ls.push({q,u,p,de:u,sola:false});if(k.dol===null&&p>=1000)k.dol=false;k.falta=null;mueve();return k;};
  if(tar){if(c.falta?.q&&raiz(c.falta.u)===raiz(tar[2]!))return con(c.falta.q,v,tar[2]!);k.falta={p:v,u:tar[2]!};return k;}
  if(can&&v<=5000&&!d.altos.has(v)){if(c.falta?.p&&raiz(c.falta.u)===raiz(can[2]!))return con(v,c.falta.p,can[2]!);if(!lineas(t).ls.length&&/^(?:hora|dia|metro|hour|day|visit|m$|persona|pieza|meter|feet|foot)/.test(raiz(can[2]!))){k.falta={q:v,u:can[2]!};return k;}}
 }
 if(nums().length){
  const cambia=/\b(?:cambi\w*|make (?:it|that)|mejor|eran?|son|fueron|digo|perdon|sorry|actually|change|pong\w*|suba\w*|baje\w*|it was|they were|i meant?|instead|en vez de|en lugar de|no eran|wait)\b/.test(t)&&!/\b(?:mas|plus|tambien|also|agreg\w*|add|sum\w*)\b/.test(t),ns=nums();
  // «No eran 4, eran 6»: the one denied goes away.
  const niega=/\b(?:no (?:eran?|son|fueron)?|not|en vez de|en lugar de|instead of) (\d+(?:\.\d+)?)\b/.exec(t);if(niega&&ns.length===2)t=t.replace(niega[0],' ');
  const solo=nums();
  if(k.ls.length&&solo.length===1&&(cambia||niega)&&!new RegExp(`${N} ?(?:${CADA}) (?!mes|semana)${PAL}`).test(t.replace(/\b(?:a|por) la semana\b|\ba week\b/g,''))){
   const v=solo[0]!,cual=k.ls.filter(x=>comparte(`${x.u} ${x.de}`,t)),una=cual.length===1?cual[0]!:cual.length?null:k.ls.length===1?k.ls[0]!:null;
   if(una){const chica=v<1000&&!d.altos.has(v),deCantidad=!una.sola&&chica&&(una.p>=1000||una.u&&comparte(una.u,t)||false);
    if(deCantidad)una.q=v;else if(una.sola||una.p>=1000&&(v>=1000||d.altos.has(v))||Math.max(v,una.p)/Math.min(v,una.p)<3&&una.q!==v)una.p=v;else return null;mueve();return k;}
   // «Make it 6 hours»: of the only line counted that way.
   return null;
  }
  const a=lineas(t);if(!a.ls.length||/\d/.test(a.resto))return null;
  // The first message has to multiply something: amounts alone are the other reader's.
  if(!k.ls.length&&(!a.ls.some(x=>!x.sola)||BUSCA.test(t)))return null;
  const grandes=[...k.ls,...a.ls].some(x=>x.p>=1000);
  const cada=/\b\d+ [a-z]+ (?:a la|por|al?|cada|per|every|each) (?:semana|week|dia|day|mes|month)\b/.test(t);
  for(const x of a.ls){x.cada=x.sola||!cada||/^(?:mes|month|semana|week|dia|day)/.test(x.u)?undefined:p;if(k.dol!==true&&grandes&&x.p<=250&&!d.altos.has(x.p)){if(x.p<5||x.q>=20)return null;k.miles.push(x.p*1000);x.p*=1000;}}
  if(a.ls.some(x=>x.sola&&!x.de)&&!/\b(?:mas|plus|\+)/.test(t))return null;
  if(k.dol===null&&grandes)k.dol=false;
  k.ls.push(...a.ls);mueve();
 }
 return k;
}
/** What they look for or rent has numbers that are not a sum. */
const BUSCA=/\b(?:busco|buscamos|buscando|alquil\w*|looking for|rent|cuartos|habitaciones|bedrooms?|presupuesto|budget)\b/;
const VACIA:Cuenta={ls:[],dol:null,miles:[],iva:false,desc:0,adel:0,cada:null,entre:0,movio:false,falta:null};
const PIDE_TOTAL=/\b(?:cuanto (?:es|seria|son|va|queda|da|sale|sale todo|sería|cobro|pido|llevo|me queda)|total|how much (?:is|now|does|would|in all)|whats (?:that|it|the total)|so whats|en cuanto queda)\b/;
const redondo=(v:number,dol:boolean)=>dol?Math.round(v*100)/100:Math.round(v);
/** The whole chat read as one sum. null = there is none, or a number has no sure place. */
export function cuentaCorrida(textos:readonly string[],l:L):string|null{
 const es=l==='es',ultimo=textos.at(-1)??'';if(!ultimo||ultimo.length>220)return null;
 // A change that was corrected: «ah no, eran 38700».
 const t=enDigitos(ultimo)?.t??'',previo=textos.at(-2)??'';
 if(previo&&/^(?:(?:ah|ay|no|perdon|sorry|digo|mentira|oh|wait|ups|oops|espere|actually|bueno)[ ,]+)*(?:eran?|son|fueron|es|it was|its|it is|they were|i mean|digo)? ?\$? ?\d+(?:\.\d+)?(?: (?:colones|dollars|dolares))?$/.test(t)&&!/^\$? ?\d+$/.test(t)){
  const v=numerosDichos(ultimo).at(-1)?.valores[0]??0,hay=numerosDichos(previo).filter(n=>n.valores.length===1&&n.valores[0]!>1),cerca=[...hay].sort((a,b)=>Math.abs(Math.log(a.valores[0]!/v))-Math.abs(Math.log(b.valores[0]!/v)))[0];
  if(v&&cerca&&hay.length===2&&Math.abs(Math.log(cerca.valores[0]!/v))<0.7){const r=vueltoDe(`${previo.slice(0,cerca.index)}${v}${previo.slice(cerca.end)}`,textos.slice(0,-2),l);if(r)return r;}
 }
 let c:Cuenta=VACIA,desde=-1;/** Something with an amount was said before and is not in this sum. */let falto=false;const conMonto=(x:string)=>/\$/.test(x)||numerosDichos(x).some(n=>n.monto);
 for(let i=Math.max(0,textos.length-8);i<textos.length;i++){
  const x=sigue(c,textos[i]!),fin=i===textos.length-1;
  if(x?.ls.length){if(desde<0)desde=i;c=x;if(fin&&!x.movio&&!PIDE_TOTAL.test(llano(textos[i]!)))return null;continue;}
  if(fin)return null;
  if(x?.falta){c={...VACIA,dol:x.dol,falta:x.falta};continue;}
  // A message with numbers that did not fit: what came before is no longer sure.
  if(conMonto(textos[i]!))falto=true;if(c.ls.length&&/\d/.test(textos[i]!)){c=VACIA;desde=-1;falto=true;}
 }
 if(desde<0||!c.ls.some(x=>!x.sola))return null;
 const dol=c.dol===true,sinMoneda=c.dol===null,m=(v:number)=>sinMoneda?String(redondo(v,true)).replace('.',es?',':'.'):enCifras(redondo(v,dol),dol,l),n=(v:number)=>es?String(v).replace('.',','):String(v);
 let T=c.ls.reduce((s,x)=>s+x.q*x.p,0);if(!(T>0)||!Number.isFinite(T))return null;
 const out=[`${c.ls.map(x=>x.sola?m(x.p):`${n(x.q)} × ${m(x.p)}`).join(' + ')}${c.ls.length===1&&c.ls[0]!.sola?'':` = ${m(T)}`}${c.ls.length===1&&c.ls[0]!.cada?{dia:es?' por día':' a day',semana:es?' por semana':' a week',mes:es?' por mes':' a month'}[c.ls[0]!.cada]:''}.`];
 if(c.desc){const r=T*c.desc/100;T-=r;out.push(es?`Con ${n(c.desc)} % menos (${m(r)}): ${m(T)}.`:`With ${c.desc}% off (${m(r)}): ${m(T)}.`);}
 if(c.iva){const r=T*0.13;T+=r;out.push(es?`Con el 13 % de IVA (${m(r)}): ${m(T)}.`:`With the 13% VAT (${m(r)}): ${m(T)}.`);}
 if(c.cada){
  const u=c.ls[0]!.cada;if(!u||c.ls.some(x=>x.cada!==u))return null;
  if(u==='semana'){const v=T*(c.cada==='mes'?4:52);out.push(c.cada==='mes'?es?`Al mes, contando 4 semanas: ${m(v)}. Si el mes trae 5, son ${m(T*5)}.`:`A month, counting 4 weeks: ${m(v)}. If the month has 5, it is ${m(T*5)}.`:es?`Al año, con 52 semanas: ${m(v)}.`:`A year, with 52 weeks: ${m(v)}.`);T=v;}
  else if(u==='mes'&&c.cada==='ano'){T*=12;out.push(es?`Al año: ${m(T)}.`:`A year: ${m(T)}.`);}else return null;
 }
 if(c.adel){const a=T*c.adel/100;out.push(es?`El ${n(c.adel)} % de adelanto es ${m(a)}, y después quedan ${m(T-a)}.`:`${c.adel}% up front is ${m(a)}, and then ${m(T-a)} is left.`);}
 if(c.entre>1)out.push(es?`Entre ${c.entre}: ${m(T/c.entre)} cada persona.`:`Split between ${c.entre}: ${m(T/c.entre)} each.`);
 for(const v of new Set(c.miles))out.push(es?`Tomé ${v/1000} como ${enCifras(v,false,l)}; si no es así, dígamelo.`:`I took ${v/1000} as ${enCifras(v,false,l)}; tell me if that is not right.`);
 if(falto)out.push(es?'Esto es solo de lo último: lo que dijo antes va aparte.':'This is only for the last part: what you said before goes separately.');
 if(sinMoneda)out.push(es?'¿Son colones o dólares?':'Is that in dollars or colones?');
 return out.join('\n');
}
