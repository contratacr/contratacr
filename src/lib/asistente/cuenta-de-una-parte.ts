import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {renglonesDe} from '@/lib/asistente/cuenta-de-la-charla';

/**
 * A FIGURE OF ONE PART OF THE SUM (26-Dec-2026, round 67). «Solo de la mano de obra quiero el 40 %» was taken out of the whole total, «10 % off but only
 * on the mowing» had no answer, «those 95 already have the tax in them» was added again, and «two bills of 10 thousand» were two thousand. Each of
 * these says which amount it is of, so it is read before the readers that add everything up. Rules only, pure; when the part is not found, it is asked.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const plata=(n:number,l:L,dol:boolean)=>{const r=Math.round(n*100)/100,s=r.toLocaleString(l==='es'?'de-DE':'en-US',{minimumFractionDigits:Number.isInteger(r)?0:2,maximumFractionDigits:2});return `${dol?'$':'₡'}${s}`;};
const PORC=/(\d{1,2}(?:[.,]\d)?) ?(?:%|por ?ciento|percent|pct)/;
/** «Solo de la mano de obra», «but only on the mowing»: the words of the part. */
const ALCANCE=/\b(?:(?:solo|solamente|nada mas|unicamente|only|just)(?: es| seria)? (?:de|del|en|sobre|a|al|on|off|for|of)|sobre)\s+(?:(?:la|el|los|las|lo|the)\s+)?([a-z]+(?: (?:de )?[a-z]+){0,2})/;
const NO_PARTE=/^(?:total|todo|eso|esto|that|it|this|everything|subtotal|una?|a|vez|momento|iva|vat|tax|ver|saber)\b/;
const raices=(x:string)=>x.split(' ').filter(w=>w.length>3&&!/^(?:para|quiero|pedir|cobr\w*|adelant\w*|want|before)$/.test(w)).map(w=>w.slice(0,4));
const PIDE=/\b(?:cuant[oa]|total|how much|whats|what is|bill|sum\w*|queda\w*|left|pending)\b/;
export function deUnaParte(dichos:readonly string[],l:L):string|null{
 const ts=dichos.map(llano),t=ts.at(-1)??'',es=l==='es',dol=ts.some(x=>/\$|\b(?:dolar(?:es)?|dollars?|bucks|usd)\b/.test(x))&&!ts.some(x=>/₡|\bcolones\b/.test(x)),P=(n:number)=>plata(n,l,dol);
 // The tax is already inside. «Cuánto queda con IVA incluido», of a price without it, is the opposite.
 if(!/\b(?:mas|plus|sin|without|agreg\w*|add) (?:el |the )?(?:iva|vat|tax|impuesto)\b/.test(ts.join(' , '))&&!/\b(?:queda|total|sale|seria|would be|comes to)\b.*\b(?:con (?:el )?(?:iva|impuesto)|with (?:the )?(?:tax|vat))\b/.test(t)&&/\b(?:iva|vat|tax|impuesto)\b/.test(ts.slice(-3).join(' '))&&/\b(?:(?:ya )?(?:l[oa]s? )?(?:lleva\w*|trae\w*|tiene\w*|incluye\w*|incluid[oa]s?)(?: (?:ya|adentro|dentro|incluido|el iva))+|iva (?:ya )?(?:incluido|adentro)|(?:tax|vat) (?:is )?(?:already )?(?:included|inside|in it)|already (?:has|have|includes?|with) (?:the )?(?:tax|vat))\b/.test(ts.slice(-3).join(' , '))&&PIDE.test(t)&&/\b(?:iva|vat|tax|impuesto)\b/.test(t)){
  const ns=ts.flatMap((x,i)=>i<ts.length-1?numerosDichos(x).filter(n=>n.monto||n.valores[0]!>=1000).map(n=>n.valores[0]!):[]),aqui=numerosDichos(t.replace(PORC,' ')).map(n=>n.valores[0]!),v=aqui.length?ns.find(n=>aqui.some(a=>n===a||n===a*1000))??aqui.find(a=>a>=100):ns.length===1?ns[0]:undefined;
  if(v){const b=v/1.13;return es?`${P(v)} con el IVA de 13 % ya incluido: ${P(v)} ÷ 1,13 = ${P(b)} sin IVA.\nEl IVA que lleva adentro es ${P(v-b)}. Si debe cobrarlo, confírmelo con su contador.`:`${P(v)} with the 13% VAT already inside: ${P(v)} ÷ 1.13 = ${P(b)} without VAT.\nThe VAT inside is ${P(v-b)}. Whether you must charge it, confirm it with your accountant.`;}
 }
 // «4200 an hour; monday 6 and a half hrs, tuesday 4, wed 7 hours 15 min; he gave me 20 thousand already».
 {const tarifa=/\b(?:hora|horas|hour|hourly|hr)\b/.test(ts.join(' , '))?dichos.findIndex((x,i)=>/\b(?:por|la|cada|per|an|by the|the) (?:hora|hour|hr)\b|\bhourly\b/.test(ts[i]!)&&numerosDichos(x).some(n=>n.valores[0]!>=500)):-1;
  if(tarifa>=0&&/\b(?:cuanto|total|how much|owes?|debe\w*|what does)\b/.test(t)){
   const R=numerosDichos(dichos[tarifa]!).filter(n=>n.valores[0]!>=500);let H=0,dado=0,mal=R.length!==1||dichos.some(x=>/%/.test(x)),partes=0;const ve:string[]=[];
   for(const [i,x] of dichos.entries()){if(i===tarifa||i===dichos.length-1&&!/\d/.test(x))continue;const u=ts[i]!;if(!/\d/.test(u))continue;
    const m=numerosDichos(x).filter(n=>n.valores[0]!>=500);if(m.length){if(m.length===1&&/\b(?:ya me|adelant\w*|gave me|already|paid|abon\w*)\b/.test(u))dado+=m[0]!.valores[0]!;else mal=true;continue;}
    let r=u.replace(/\bmedia hora\b|\bhalf an hour\b/g,'0h 30m');let hubo=false;
    r=r.replace(/\b(\d{1,2})(?:[.,](5|25|75))?(?: (?:horas?|hours?|hrs?|h))?(?:(?: y| and) (media|a half|cuarto|a quarter)(?: (?:horas?|hours?|hrs?))?|(?: (?:y|and))? (\d{1,2}) ?(?:min\w*|m)\b)?/g,(_,h:string,d:string|undefined,f:string|undefined,mi:string|undefined)=>{const v=+h+(d?+`0.${d}`:0)+(f?/medi|half/.test(f)?.5:.25:0)+(mi?+mi/60:0);if(v>16)mal=true;H+=v;partes++;hubo=true;ve.push(String(Math.round(v*100)/100));return ' ';});
    if(!hubo||/\b(?:no|perdon|sorry|digo|mean|noches?|personas?|people|semanas?|weeks?|dias|days)\b/.test(u))mal=true;}
   if(!mal&&partes>1){const T=Math.round(H*R[0]!.valores[0]!);const h=Math.round(H*100)/100;return `${ve.join(' + ')} = ${h} ${es?'horas':'hours'}.\n${h} × ${P(R[0]!.valores[0]!)} = ${P(T)}.${dado&&dado<T?es?`\nYa le dieron ${P(dado)}: faltan ${P(T-dado)}.`:`\nYou already got ${P(dado)}: ${P(T-dado)} is left.`:''}`;}}}
 // «Me va a pagar con billetes, creo que trae 40 mil», «dice que trae 50 mil mejor, cuánto le devuelvo»: what they bring is not one more line.
 if(/\b(?:devuelvo|devolver\w*|vuelto|change|give back|hand back)\b/.test(t)){
  const trae=(x:string)=>/\b(?:trae|tiene|anda|paga con|va a pagar con|pago con|me dio|brings?|has|will pay with|paid with|gave me)\b/.test(x)&&numerosDichos(x).filter(n=>n.valores[0]!>=1000).length===1,i=ts.findLastIndex(trae);
  if(i>=0&&i>=ts.length-2&&/\btrae|brings?\b/.test(ts[i]!)){const D=numerosDichos(dichos[i]!).find(n=>n.valores[0]!>=1000)!.valores[0]!,otros=dichos.filter((x,j)=>!trae(ts[j]!)&&/\d/.test(x)&&j!==ts.length-1),ls=renglonesDe(otros);
   if(ls?.length){const C=ls.reduce((a,y)=>a+y.q*y.p,0);if(D>=C){const f=ls.map(y=>y.q===1?P(y.p):`${y.q} × ${P(y.p)}`).join(' + ');return es?`${f}${ls.length>1||ls[0]!.q>1?` = ${P(C)}`:''}.\nVuelto: ${P(D)} − ${P(C)} = ${P(D-C)}.`:`${f}${ls.length>1||ls[0]!.q>1?` = ${P(C)}`:''}.\nChange: ${P(D)} − ${P(C)} = ${P(D-C)}.`;}}}}
 // «The small ones get 15% off», of two or more lines: which amount it is of has to be asked, not taken from all.
 {const m=/\b(?:the|a|las|los|solo|only)\b(?: \w+){1,4} (?:get|gets|have|has|llevan?|tienen?|van con) (\d{1,2}) ?(?:%|percent|por ciento)/.exec(t),cual=m?/\b(?:the|a|las|los|solo|only) ((?:\w+ ){1,4}?)(?:get|gets|have|has|llevan?|tienen?|van con) \d/.exec(t)?.[1]:null;
  if(m&&cual&&!/\b(?:all|whole|total|todo|todos|todas|everything|client\w*|customer\w*)\b/.test(cual)){const ls=renglonesDe(dichos.slice(0,-1).map(x=>x.replace(/^.*?\b(?:this|last|next) (?:week|month)\b:?|^.*?\b(?:esta|la) semana\b:?/i,' ')));if(ls&&ls.length>1){const ws=cual.trim().split(' ').filter(w=>w.length>3&&w!=='ones').map(w=>w.slice(0,5)),suyos=ls.filter(y=>ws.some(w=>llano(y.de).includes(w)));
   if(suyos.length===1){const y=suyos[0]!,b=y.q*y.p,d=b*+m[1]!/100,T=ls.reduce((a,z)=>a+z.q*z.p,0);return es?`${m[1]} % de ${P(b)} = ${P(d)}: quedan en ${P(b-d)}.\nCon lo demás: ${P(T-d)}.`:`${m[1]}% of ${P(b)} = ${P(d)}: they come to ${P(b-d)}.\nWith the rest: ${P(T-d)}.`;}
   return es?`No sé a cuál renglón va el ${m[1]} %. Escríbame el monto al que se lo rebaja.`:`I am not sure which line the ${m[1]}% is for. Write me the amount it comes off.`;}}}
 // «Entre tres»; «son 187500»; «mi primo ya puso 25 mil»; «cuánto le falta a él».
 if(/\b(?:cuanto (?:le )?falta|cuanto (?:me |nos )?debe|how much (?:does|do) (?:he|she) (?:still )?owe|what does (?:he|she) (?:still )?owe)\b/.test(t)){
  const n0=dichos.flatMap((x,i)=>i===dichos.length-1?[]:numerosDichos(x).filter(n=>n.valores[0]!>=1000).map(n=>({v:n.valores[0]!,i}))),en=/\b(?:entre|between|split|among)(?: (?:los|las|the|it|us|nosotros|in))* (dos|tres|cuatro|cinco|seis|two|three|four|five|six|\d)\b/.exec(ts.join(' , '))?.[1];
  const N=en?+en||({dos:2,tres:3,cuatro:4,cinco:5,seis:6,two:2,three:3,four:4,five:5,six:6} as Record<string,number>)[en]!:0,puso=n0.filter(n=>/\b(?:ya (?:me )?(?:puso|pago|dio)|already (?:put|paid|gave)|puso|chipped|(?:put|paid) (?:in )?)\b/.test(ts[n.i]!));
  if(N>1&&n0.length===2&&puso.length===1&&puso[0]!.i===n0[1]!.i&&n0[0]!.i!==n0[1]!.i){const c=Math.round(n0[0]!.v/N),f=c-puso[0]!.v;if(f>0)return es?`${P(n0[0]!.v)} ÷ ${N} = ${P(c)} por persona.\nYa puso ${P(puso[0]!.v)}: le faltan ${P(f)}.`:`${P(n0[0]!.v)} ÷ ${N} = ${P(c)} each.\nAlready paid ${P(puso[0]!.v)}: ${P(f)} is left.`;}}
 // «Dad paid with 25,000 and told me keep a thousand as tip»: the tip goes out of the change.
 {const x=ts.slice(-2).join(' , '),con=/\b(?:pag\w*|paid|dio|gave(?: me)?) (?:me )?(?:con|with|in)? ?(?:un billete de |a )?[₡$]?(\d[\d.,]*(?: ?mil| ?k| thousand)?)/.exec(x),prop=/\b(?:keep|deje\w*|quedese|quede\w*)\b[^\d]{0,20}?((?:a |un |one )?(?:thousand|mil)\b|\d[\d.,]*(?: ?mil| ?k)?)|((?:\d[\d.,]*(?: ?mil| ?k)?)|(?:a |un |one )?(?:thousand|mil)) (?:de propina|as (?:a )?tip|para usted|for (?:the |a )?tip)/.exec(x);
  if(con&&prop&&/\b(?:vuelto|change|hand back|give back|devuelvo|devolver|le doy|tip|propina)\b/.test(x)&&/\b(?:tip|propina|keep|quede\w*|para usted)\b/.test(x)){const D=numerosDichos(con[1]!)[0]?.valores[0],pr=(prop[1]??prop[2])!,T=/^\D*$/.test(pr)?1000:numerosDichos(pr)[0]?.valores[0],ls=renglonesDe(dichos.filter((_,i)=>!/\b(?:tip|propina|keep|quede\w*)\b/.test(ts[i]!)&&/\d/.test(ts[i]!)));
   if(D&&T&&ls){const C=ls.reduce((a,y)=>a+y.q*y.p,0);if(D>=C+T)return es?`${ls.map(y=>y.q===1?P(y.p):`${y.q} × ${P(y.p)}`).join(' + ')} = ${P(C)}.\nVuelto: ${P(D)} − ${P(C)} − ${P(T)} de propina = ${P(D-C-T)}.`:`${ls.map(y=>y.q===1?P(y.p):`${y.q} × ${P(y.p)}`).join(' + ')} = ${P(C)}.\nChange: ${P(D)} − ${P(C)} − ${P(T)} tip = ${P(D-C-T)}.`;}}}
 // What they were given in bills, what it cost and what went back.
 const B=ts.findLastIndex(x=>/\b(?:[a-z]+|\d) (?:billetes?|bills?) de? ?(?:of )?[\d₡$]/.test(x));
 if(B>=ts.length-4&&B>=0){const m=/\b([a-z]+|\d+) (?:billetes?|bills?) (?:de|of) [₡$]?([\d.,]+(?: ?mil| ?k| thousand)?)/.exec(ts[B]!),/* «Y uno de 5 mil»: the other bills. */mas=[...ts[B]!.matchAll(/\b(?:y|and|mas|plus|,) (un[oa]?|one|[a-z]+|\d+) (?:billetes? |bills? )?(?:de|of) [₡$]?([\d.,]+(?: ?mil| ?k| thousand)?)/g)].map(z=>({z:z[0],q:/^un[oa]?$|^one$/.test(z[1]!)?1:numerosDichos(z[1]!)[0]?.valores[0]??0,c:numerosDichos(z[2]!)[0]?.valores[0]??0})).filter(z=>z.q&&z.c),q=m?/^una?$|^one$/.test(m[1]!)?1:numerosDichos(m[1]!)[0]?.valores[0]:undefined,c=m?numerosDichos(m[2]!)[0]?.valores[0]:undefined;
  if(q&&c&&q<20){const partes=[{q,c},...mas],dado=partes.reduce((a,z)=>a+z.q*z.c,0),bruto=partes.map(z=>z.q===1&&partes.length>1?P(z.c):`${z.q} × ${P(z.c)}`).join(' + '),sin=ts.slice(B).map((x,i)=>i?x:mas.reduce((a,z)=>a.replace(z.z,' '),x.replace(m![0],' '))),dev=sin.map(x=>/\b(?:devolvi|di de vuelto|vuelto de|gave (?:back|her back|him back)|returned)\b[^\d]{0,12}([\d.,]+(?: ?mil| ?k)?)/.exec(x)?.[1]).filter(Boolean).map(x=>numerosDichos(x!)[0]?.valores[0]).at(-1),precios=sin.flatMap(x=>numerosDichos(x.replace(/\b(?:devolvi|di de vuelto|vuelto de|returned|gave (?:back|her back|him back))\b[^\d]{0,12}[\d.,]+(?: ?mil| ?k)?/,' ')).filter(n=>n.valores[0]!>=100).map(n=>n.valores[0]!));
   /* «El destaqueo salió en 18.400», told before the bills; with a multiplication, the reader of sums has it. */if(!precios.length&&B>0){const an=ts.slice(Math.max(0,B-3),B).flatMap(x=>numerosDichos(x).filter(n=>n.monto||n.valores[0]!>=500).map(n=>n.valores[0]!));if(an.length===1&&!/\d.*(?:\ba\b|\bat\b|x|cada|each).*\d/.test(ts.slice(Math.max(0,B-3),B).join(' ')))precios.push(an[0]!);}
   if(!precios.length&&B===ts.length-1&&!ts.slice(0,-1).some(x=>numerosDichos(x).some(n=>n.monto||n.valores[0]!>=500)))return es?`${bruto} = ${P(dado)} es lo que le dieron. ¿Cuánto costaba en total? Con eso le digo el vuelto.`:`${bruto} = ${P(dado)} is what they gave you. How much was it in total? With that I tell you the change.`;
   if(precios.length===1&&precios[0]!<=dado){const v=dado-precios[0]!,base=`${P(dado)} − ${P(precios[0]!)} = ${P(v)}`;
    if(dev===undefined)return es?`El vuelto es ${base}.`:`The change is ${base}.`;
    if(dev===v)return es?`Está bien: el vuelto era ${base}, lo mismo que devolvió.`:`It is right: the change was ${base}, the same you gave back.`;
    return es?`El vuelto era ${base}. Devolvió ${P(dev)}: ${P(Math.abs(dev-v))} ${dev>v?'de más':'de menos'}.${dev>v?' Puede escribirle: "Buenas. Revisé la cuenta y le di '+P(dev-v)+' de más en el vuelto. ¿Me lo puede devolver cuando pueda? Gracias."':' Avísele y devuélvale lo que falta.'}`:`The change was ${base}. You gave back ${P(dev)}: ${P(Math.abs(dev-v))} too ${dev>v?'much':'little'}.${dev>v?' You can write: "Hello. I checked the sum and gave you '+P(dev-v)+' too much change. Could you give it back when you can? Thank you."':' Let them know and give them the rest.'}`;}
  }}
 // A percent of one line.
 const j=ts.findLastIndex(x=>PORC.test(x)&&ALCANCE.test(x));if(j<0||j<ts.length-3||j<ts.length-1&&!PIDE.test(t))return null;
 const parte=ALCANCE.exec(ts[j]!)![1]!;if(NO_PARTE.test(parte))return null;const pct=Number(PORC.exec(ts[j]!)![1]!.replace(',','.')),ws=raices(parte.replace(/ (?:quiero|pido|i|le|me|and|y|cuanto|para)\b.*/,'')),ls=renglonesDe(dichos.filter((_,i)=>i!==j&&(i<j||i<ts.length-1||/\d/.test(t))));
 if(!ls||!ws.length)return null;let suyos=ls.filter(x=>llano(x.de).split(/[^a-z]+/).some(w=>ws.includes(w.slice(0,4))));
 // «On the mowing», after «I mow a yard, 18000 a visit, did 3 visits»: what was told in that message.
 if(!suyos.length){const m=ts.findIndex((x,i)=>i!==j&&/\d/.test(x)&&x.split(/[^a-z]+/).some(w=>ws.some(y=>w.startsWith(y.slice(0,3)))));if(m>=0){const de=renglonesDe([dichos[m]!]);if(de?.length)suyos=ls.filter(x=>de.some(y=>y.q===x.q&&y.p===x.p));}}
 if(!suyos.length||suyos.length===ls.length&&ls.length>1)return null;
 const base=suyos.reduce((a,x)=>a+x.q*x.p,0),x=base*pct/100,total=ls.reduce((a,y)=>a+y.q*y.p,0),nombre=parte.replace(/ (?:quiero|pido|i|le|me|and|y|cuanto|para)\b.*/,''),p=es?`${String(pct).replace('.',',')} %`:`${pct}%`,suma=ls.map(y=>y.q===1?P(y.p):`${y.q} × ${P(y.p)}`).join(' + ');
 const rebaja=/\b(?:descuent\w*|rebaj\w*|off|discount|menos)\b/.test(ts[j]!);
 // With the tax or an advance told too, this total would not be the last one.
 if(rebaja&&(/\b(?:iva|vat|tax|impuesto|adelant\w*|deposit\w*|anticipo)\b/.test(ts.join(' , '))||ts.filter(x=>PORC.test(x)).length>1))return null;
 if(rebaja)return es?`${suma} = ${P(total)}.\nEl ${p} de descuento va solo sobre ${nombre}: ${p} de ${P(base)} = ${P(x)}.\nTotal: ${P(total)} − ${P(x)} = ${P(total-x)}.`:`${suma} = ${P(total)}.\nThe ${p} off is only on the ${nombre}: ${p} of ${P(base)} = ${P(x)}.\nTotal: ${P(total)} − ${P(x)} = ${P(total-x)}.`;
 return es?`El ${p} solo de ${nombre}: ${p} de ${P(base)} = ${P(x)}.${total>base?`\nEl total de todo es ${P(total)}; con ese adelanto quedan ${P(total-x)}.`:`\nQuedan ${P(total-x)}.`}`:`${p} only of the ${nombre}: ${p} of ${P(base)} = ${P(x)}.${total>base?`\nThe total of everything is ${P(total)}; after that advance, ${P(total-x)} is left.`:`\n${P(total-x)} is left.`}`;
}
