import {unaVezConTodo,unaVezPorTexto} from '@/lib/asistente/una-vez';
import {sinComillas} from '@/lib/asistente/plegar';
import {conCantidades} from '@/lib/asistente/cantidad-que-cambia';
/**
 * THEY CHANGE THEIR MIND IN THE MIDDLE OF A QUOTE (27-Dec-2026, round 83). «Mejor cobro 35 mil», «solo va un ayudante», «forget the deck», «no es para
 * don Luis, es para doña Marta» were one more line of the job, or a doubt, and the first figure stayed. What changes is written over what was told, so
 * that the text and the sum read the same thing. Only when there is a single place for it; if not, nothing is touched and the others ask. Pure.
 */
const plano=unaVezPorTexto((t:string)=>sinComillas(t).replace(/[^a-z0-9%₡$.,]+/g,' ').replace(/[.,]+(?=\s|$)/g,'').trim(),200);
const N:Record<string,number>={un:1,una:1,uno:1,one:1,a:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10};
const NUM='(?:\\d{1,3}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten)',UNO=`(?:${NUM}|un|una|one)`,num=(w:string)=>N[w]??Number(w);
const DUDA_ANTES='(?:(?:no|ah|ay|oh|ok|bueno|perdon|sorry|wait|y|and|pero|but|mejor|actually|al final|ya|then) )*';
/** An amount: with its sign, its unit, or of four figures. `solo`: also a bare number, where only a price fits. */
const MONEDA='(?:mil|k|rojos?|colones|dolares|dollars?|bucks|usd)',MONTO=new RegExp(`[₡$]\\s?\\d[\\d.,]*(?:\\s?(?:mil|k)\\b)?|(?<![\\d.,])\\d[\\d.,]*\\s?${MONEDA}(?!\\p{L})(?:\\s(?:colones|d[oó]lares))?|(?<![\\d.,])\\d{1,3}(?:[.,]\\d{3})+(?!\\d)|(?<![\\d.,])\\d{4,}(?!\\d)`,'giu');
const montos=(x:string)=>x.match(MONTO)??[],solo=(x:string)=>/^\D{0,24}\d{2,3}\D{0,12}$/.test(x);
const VACIAS=new Set('the los las una uno del por para con que eso esa ese esto that this lo la el de part parte cosa thing item extra tambien also'.split(' '));
const claves=(x:string)=>plano(x).split(' ').filter(w=>w.length>2&&!/\d/.test(w)&&!VACIAS.has(w)).map(w=>w.slice(0,Math.max(4,Math.min(6,w.length-1))));
const tiene=(x:string,ks:readonly string[])=>{const ws=plano(x).split(' ');return ks.length>0&&ks.every(k=>ws.some(w=>w.startsWith(k)));};
/** The pieces of a message, with what joins them. */
const trozos=(x:string)=>x.split(/(?<!\d),(?!\d)\s*|,\s+|;\s*|\s+(?:y|and|más|mas|plus)\s+(?=\p{L}|\d)/iu).filter(y=>y.trim());
const PRECIO=new RegExp(`^${DUDA_ANTES}(?:(?:(?:se |le |les |lo |la |los |las )*(?:cobro|cobremos|cobrele|dej(?:elo|ela|emoslo)(?: en)?|pong(?:ale|a|amosle)|baj(?:elo|ela) a|sub(?:alo|ala) a)|(?:make|call) (?:it|that|them)|(?:ill |lets |i )?(?:charge|do|say)(?: (?:it|him|her|them))?|(?:it )?should be|son|es|its) )?(?:a |en |at |for )?([₡$]?\\d[\\d.,]* ?(?:${MONEDA})?)( (?:cada un[oa]|each|por (?:cada )?un[oa]))?$`);
const MARCA=/\b(?:mejor|actually|al final|perdon|sorry|wait|(?:make|call) (?:it|that|them)|dej(?:elo|ela|emoslo)|baj(?:elo|ela)|sub(?:alo|ala)|should be|no)\b/;
const JUNTO=new RegExp(`\\b(?:todo junto|por todo|todo en|all together|for (?:everything|all of it|the whole thing))\\b`);
const CANT=new RegExp(`^${DUDA_ANTES}(?:(?:que )?(?:son|sean|van|va|es|hay|ocupo|make (?:it|that)|its|its only|there are|theres|they are) )?(?:(?:solo|solamente|only|just|nada mas) )?(?:(?:son|van|va|es|hay|ocupo|need) )?(${UNO}) ([a-z]{4,})$`),CANT_MARCA=/\b(?:solo|solamente|only|just|nada mas|mejor|make (?:it|that)|actually|perdon|sorry|al final|no|son|its|they are|there are)\b/;
const UNO_MAS=new RegExp(`^${DUDA_ANTES}(?:(?:una?|one|otr[oa]|another)(?: (?:mas|more))?) (?:o sea |so )?(?:son|its|thats|they are|it is|makes) (${NUM})$`);
const FUERA=new RegExp(`^${DUDA_ANTES}(?:olvid\\w*|forget(?: about)?|skip|quit(?:e|ele|emos)|saqu(?:e|ele|emos)|elimin(?:e|ar)|remove|drop|take out|leave out|ya no va|sin) (?:lo de |lo del |el |la |los |las |the |del |de )*([a-z]{4,}(?: [a-z]{4,})?)$`),FUERA_2=new RegExp(`^${DUDA_ANTES}(?:el |la |los |las |the )?([a-z]{4,}) (?:ya )?(?:no va|no van|is out|is off)$`);
const LO_PONE=/^(?:y |and |pero |but )?(?:(she|he|they|the (?:client|customer)|el client[ea]|la client[ea]|el|ella|ellos)) (?:(?:will|is going to|already|ya|va a|wants to) )*(?:buys?|bring(?:s|ing)?|provides?|suppl(?:y|ies)|has|have|got|bought|pays? for|compra(?:r|n)?|pone[nr]?|trae[nr]?|tienen?|compro|da|dar) (?:the |el |la |los |las |su |his |her |their )?([a-z]{4,}(?: (?!herself|himself|themselves)[a-z]{4,})?)(?: (?:herself|himself|themselves|por su cuenta|el mismo|ella misma))?$/;
/** «I'll throw in the edging for free». */
export const REGALO=/^(?:(?:y|and|pero|but) )*(?:(?:ill|i will|well|le|les|yo) )?(?:throw(?:ing)? in|include|regalo|incluyo|hago|pongo) (?:the |el |la |los |las )?([a-z ]{3,40}?) (?:for free|at no charge|gratis|sin costo)$/;
const SIN_REBAJA=new RegExp(`^${DUDA_ANTES}(?:sin (?:el |la )?(?:descuento|rebaja)|(?:no|forget the|skip the|without the) discount|no (?:le |les )?(?:hago|doy) (?:descuento|rebaja))$`),DOY=/\b(?:(?:les?|yo) (?:doy|hago)|con|with|ill give|give (?:him|her|them)|i give|menos)\b.*(?:\d ?%|por ?ciento|percent)/;
const OTRO_CLIENTE=/^\W*(?:(?:ah|y|and|no|pero|but|sorry|perd[oó]n|oh|wait|actually)[\s,]+)*(?:no es|it'?s not|not)(?: (?:para|for))? (.{2,40}?)[,;]?\s+(?:es|sino|it'?s|but|but it'?s)(?: (?:para|for))? (.{2,50}?)[.!]*$/iu,SOLO_NOMBRE=/^\W*(?:(?:ah|no|sorry|perd[oó]n|oh|wait|digo|i mean|actually)[\s,]+)+(\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+){0,2})[.!]*$/u;
const NOMBRE=/(?:(?:se llama|client[ea]|customer|name)(?:'s name)?(?: (?:es|is|se llama))?|para|for|a nombre de)\s+((?:don|do[nñ]a|mrs?\.?|ms\.?)?\s*\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+){0,2})/u;
export type Cambios={xs:string[];/** What the last message changed, as it is left; '' when something went out. */ultimo:string|null;/** One of them was read here. */hubo:boolean};
function leerConCambiosDeIdea(dichos:readonly string[]):Cambios{
 const doble=conDobleCambio(dichos),xs=[...doble.xs];let ultimo:string|null=null,hubo=doble.ultimo>=0;if(hubo&&doble.ultimo===dichos.length-1)ultimo=xs.findLast((y,j)=>y!==dichos[j]&&!!y)?.trim()||xs[doble.ultimo-1]?.trim()||null;
 doble.xs.forEach((x,i)=>{
  const t=plano(x);if(!i||!t||t.split(' ').length>14||/\?\s*$/.test(x))return;const antes=xs.map((y,j)=>({y,j})).filter(o=>o.j<i&&o.y.trim());
  const pone=(j:number,y:string,queda='')=>{xs[j]=y;xs[i]=queda;hubo=true;if(i===dichos.length-1)ultimo=y.trim();};
  const conMonto=antes.filter(o=>montos(o.y).length>0);
  // «Mejor sin descuento», after one that they gave themselves.
  if(SIN_REBAJA.test(t)){const d=antes.filter(o=>DOY.test(plano(o.y))&&/%|ciento|percent/i.test(o.y)&&!montos(o.y).length);if(d.length===1)pone(d[0]!.j,'');return;}
  // «Mejor lo cobro todo junto en 45 mil»: the prices told before, one by one, are not the ones.
  if(JUNTO.test(t)&&montos(x).length===1&&MARCA.test(t)){if(conMonto.length&&conMonto.every(o=>trozos(o.y).every(p=>montos(p).length>0&&claves(p.replace(MONTO,' ')).filter(k=>!/^(?:cada|each)/.test(k)).length===0))){const todo=/\b(?:all|for)\b/.test(t)?'for everything':'por todo',y=`${montos(x)[0]} ${todo}`;for(const o of conMonto)xs[o.j]='';pone(conMonto.at(-1)!.j,y);}return;}
  {const m=PRECIO.exec(t);if(m&&MARCA.test(t)&&(montos(x).length===1||solo(x))){
   const nuevo=montos(x)[0]??/\d[\d.,]*/.exec(x)![0],u=conMonto.at(-1);if(!u||montos(u.y).length!==1||conMonto.length>1&&u.j!==antes.at(-1)!.j)return;const viejo=montos(u.y)[0]!;
   if(!montos(x).length&&!new RegExp(`(?:${MONEDA}|\\$)`,'i').test(viejo))return;
   const unidad=montos(x).length?'':/^\$/.test(viejo)?'':viejo.replace(/^[\d.,\s]+/,' ');pone(u.j,u.y.replace(viejo,`${!montos(x).length&&/^[$₡]/.test(viejo)?viejo[0]:''}${nuevo.trim()}${unidad}`));return;}}
  {const m=UNO_MAS.exec(t);if(m){const re=new RegExp(`(?<![\\d.,])(?:\\d{1,3}|${NUM.slice(3)}(?= (?!${MONEDA}\\b)\\p{L}{4,})`,'giu'),c=antes.filter(o=>(o.y.match(re)??[]).length===1);if(c.length===1)pone(c[0]!.j,c[0]!.y.replace(re,String(num(m[1]!))));return;}}
  {const m=CANT.exec(t);if(m&&CANT_MARCA.test(t)&&!new RegExp(`^${MONEDA}$`).test(m[2]!)&&!/^(?:dias?|horas?|days?|hours?|personas?|vez|veces|times?)$/.test(m[2]!)){const raiz=m[2]!.replace(/(?:es|s)$/,'').slice(0,6),re=new RegExp(`(?<![\\d.,\\p{L}])${UNO} (?=${raiz}\\p{L}*)\\p{L}+`,'giu'),c=antes.filter(o=>(plano(o.y).match(new RegExp(`(?<![\\d.,])\\b${UNO} ${raiz}[a-z]*`,'g'))??[]).length===1&&(o.y.match(re)??[]).length===1);if(c.length===1)pone(c[0]!.j,c[0]!.y.replace(re,`${num(m[1]!)} ${m[2]}`));return;}}
  {/* What goes free has no price either. */const r=REGALO.exec(t),m=r?[t,'',r[1]!]:LO_PONE.exec(t);if(m){const ks=claves(m[2]!),c=antes.filter(o=>tiene(o.y,ks)&&/\d/.test(o.y));if(c.length===1){const o=c[0]!,ps=trozos(o.y),q=ps.filter(p=>!tiene(p,ks));if(q.length<ps.length&&(q.length||ps.length===1)){xs[o.j]=q.join(', ');hubo=true;if(i===dichos.length-1)ultimo=xs[o.j]!;}}return;}}
  {const m=FUERA.exec(t)??FUERA_2.exec(t);if(m&&!/^(?:iva|vat|tax|nombre|name|fecha|date|total|descuento|rebaja|discount)/.test(m[1]!)){const ks=claves(m[1]!),c=antes.filter(o=>tiene(o.y,ks)&&(montos(o.y).length>0||/\d/.test(o.y)));if(c.length!==1)return;const o=c[0]!,ps=trozos(o.y),q=ps.filter(p=>!tiene(p,ks)),otros=q.filter(p=>!/^\W*[₡$]?\d[\d.,]*\W*(?:mil|k|dollars?|bucks|d[oó]lares|colones)?\W*$/i.test(p));if(/\b(?:cotiz\w*|quote|estimate|proforma|presupuesto)\b/i.test(o.y))return;pone(o.j,otros.length?q.join(', '):'');return;}}
  // Who it is for, and what it is.
  {const m=OTRO_CLIENTE.exec(x.trim());if(m&&!/\d/.test(x)){const a=m[1]!.trim(),b=m[2]!.trim(),j=antes.findLast(o=>plano(o.y).includes(plano(a)));
   if(j){const p=j.y.normalize('NFC').toLowerCase().indexOf(a.toLowerCase());if(p>=0)pone(j.j,`${j.y.slice(0,p)}${b}${j.y.slice(p+a.length)}`);return;}
   if(/^\p{Ll}+(?:ar|er|ir)$/u.test(a.split(' ')[0]!)){const r=plano(a).slice(0,4),c=antes.filter(o=>/\b(?:cotiz\w*|quote|estimate|proforma)\b/i.test(o.y)&&plano(o.y).split(' ').some(w=>w.startsWith(r)));if(c.length===1){const y=c[0]!.y,re=new RegExp(`(?<!\\p{L})${r}\\p{L}*.*?(?=\\s+(?:para|for)\\s+(?:don|do[nñ]a|el|la|un|una|\\p{Lu})|,|$)`,'iu');pone(c[0]!.j,y.replace(re,b));}}return;}}
  {const m=SOLO_NOMBRE.exec(x.trim()),u=antes.at(-1),n=u?NOMBRE.exec(u.y)?.[1]:null;if(m&&u&&n)pone(u.j,u.y.replace(n,m[1]!));}
 });
 return {xs,ultimo,hubo};
}
export const conCambiosDeIdea=unaVezConTodo(leerConCambiosDeIdea,40);

/** «Perdón, 6 puertas y a 30 mil», «no sorry, 4 rooms at 95»: how many and at what price, both over the line that was told (round 89). */
const DOBLE=/^(?:(?:no|ah|ay|oh|perdon|sorry|wait|mejor|actually|digo|mentira|espere|i mean) )+(?:(?:son|eran|its|it is|make it|serian) )?(\d{1,3}) ([a-z]{4,})(?: (?:[a-z]+ )?)?(?:y )?(?:a|at|de) ([₡$]?\d[\d.,]*(?: ?(?:mil|k|colones|dolares|dollars?|bucks))?)(?: (?:cada un[oa]|each))?$/;
function leerConDobleCambio(dichos:readonly string[],pelada=false):{xs:string[];/** The last message of that kind; -1, none. */ultimo:number}{
 /* «Day 3 is only half a day», «una ventana menos»: how many there are. */const cantidad=conCantidades(dichos,pelada),xs=[...cantidad.xs];let ultimo=cantidad.ultimo;
 dichos.forEach((x,i)=>{
  const m=DOBLE.exec(plano(x));if(!m||!i||/^(?:mil|colones|dolares|dollars|bucks)$/.test(m[2]!))return;const raiz=m[2]!.replace(/(?:es|s)$/,'').slice(0,6),c=xs.map((y,j)=>({y,j})).filter(o=>o.j<i&&new RegExp(`\\d[\\d.,]* ${raiz}[a-z]*\\b.*\\d`).test(plano(o.y)));if(c.length!==1)return;
  /* The price of that noun: the first after it, whatever other line the message has. */const o=c[0]!,re=new RegExp(`(?<![\\d.,\\p{L}])\\d{1,3} (${raiz}\\p{L}*(?: (?!(?:y|and|más|mas|plus)\\s)\\p{L}+){0,4} )((?:[₡$]\\s?)?\\d[\\d.,]*\\d|(?:[₡$]\\s?)?\\d)((?:\\s?(?:mil|k)\\b)?(?:\\s?(?:colones|d[oó]lares|dollars?|bucks)\\b)?)`,'giu'),ms=[...o.y.matchAll(re)];if(ms.length!==1)return;
  const h=ms[0]!,nuevo=m[3]!.trim(),conUnidad=/[₡$a-z]/.test(nuevo)?nuevo:`${/^[₡$]/.test(h[2]!)?h[2]![0]:''}${nuevo}${h[3]}`;
  xs[o.j]=`${o.y.slice(0,h.index)}${m[1]} ${h[1]!.replace(/^\p{L}+/u,m[2]!)}${conUnidad}${o.y.slice(h.index+h[0].length)}`;for(let j=o.j+1;j<=i;j++)if(j===i||CANT.test(plano(xs[j]!))&&plano(xs[j]!).includes(raiz))xs[j]='';ultimo=Math.max(ultimo,i);
 });
 return {xs,ultimo};
}
export const conDobleCambio=unaVezConTodo(leerConDobleCambio,40);
