import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {sinComillas} from '@/lib/asistente/plegar';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {money} from '@/lib/price-guides/format';

/**
 * WHAT GOES IN A DOCUMENT, AND ITS AMOUNTS (26-Dec-2026, round 55). The assistant writes no document (a-la-herramienta.ts), and yet people dictate one and
 * then ask «how much is it?», «with the tax?», «is it saved?», or tell it to put a degree they do not have. Each of those was taken for a search. Here:
 * the sum of the amounts THEY said, with the operation in sight and only when every amount can be read one way; that nothing was written nor saved;
 * that what is not true does not go in; and what to look at in a quote somebody gave them. Nothing is kept nor filled. Rules only, pure.
 */
type L='es'|'en';
export type DocAbierto='cotizacion'|'cv'|'carta';
const fold=unaVezPorTexto((t:string)=>sinComillas(t).replace(/[^a-z0-9%₡$]+/g,' ').trim().replace(/\bq\b/g,'que'),200);
export type Renglon={cantidad:number;precio:number;/** «5 lámparas»: the quantity was said. */contado:boolean;/** What there are 5 of. */cosa?:string[];/** How many of them are not charged. */gratis?:number;/** Added after a discount in percent was said: it is not taken from this one, and that is said (round 59). */tras?:boolean};
export type Cuenta={renglones:Renglon[];dolares:boolean};
/** With its cents in dollars: «$775 − $388 = $388» does not add up (round 56). */
export function enCifras(x:number,dolares:boolean,l:L):string{
 const c=Math.round((x+Number.EPSILON)*(dolares?100:1)),entero=dolares?Math.trunc(c/100):c,resto=dolares?c-entero*100:0;return `${money(entero,dolares?'USD':'CRC',l==='en')}${resto?`${l==='en'?'.':','}${String(resto).padStart(2,'0')}`:''}`;
}
const DOLARES=/\b(?:dolares|dollars?|usd|bucks)\b|\$/;
const RESTA=/\b(?:rebaj\w*|descuent\w*|discount|menos|quit\w*|less|off|minus|remove|take away)\b/;
/** An amount that is not a line of the quote: what they can pay, a month, another person's price. */
const NO_ES_RENGLON=/\b(?:me (?:dio|dieron|pag\w*|adelant\w*|abon\w*|deposit\w*)|(?:paid|gave) me|deposit|up ?front|adelanto|anticipo|abono|le (?:di|pague|adelante|abone)|i (?:paid|gave)|presupuesto|budget|maximo|hasta|me cobr\w*|me cotiz\w*|me pid\w*|quoted me|charged me|entre|between|o sea|al mes|per month|cedula|telefono|phone)\b/;
/** A phone number, a date and how long it is valid: never an amount nor a quantity. */
export const sinOtrosNumeros=(x:string)=>x.replace(/\+?506[\s-]?/g,' ').replace(/(?<!\d)[2-8]\d{3}[\s-]?\d{4}(?!\d)/g,' ').replace(/(?<!\d)\d{1,3}(?=\s*(?:d[ií]as?|semanas?|mes(?:es)?|a[nñ]os?|days?|weeks?|months?|years?|de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|se(?:p)?tiembre|octubre|noviembre|diciembre))(?!\p{L})(?!\s+(?:de|a|at|of)\s))/giu,' ');
/** The lines dictated in one message. `duda`: some amount can be read in two ways, so nothing is added up; null = there is no amount. */
export function renglonesDe(dicho:string):Cuenta|'duda'|null{
 const texto=sinOtrosNumeros(dicho),t=fold(texto),dolares=DOLARES.test(texto.toLowerCase());
 const ns=numerosDichos(texto).filter(n=>!/^\s*(?:%|por ?ciento|percent)/i.test(texto.slice(n.end))),monto=(n:typeof ns[number])=>n.monto||dolares&&(/^\s*(?:d[oó]lares|dollars?|usd|bucks)/i.test(texto.slice(n.end))||/\$\s*$/.test(texto.slice(0,n.index)));
 if(!ns.some(monto))return null;
 // Colones and dollars in the same message: they are not added up (round 56).
 if(dolares&&/\b(?:mil|colones)\b|₡/.test(texto.toLowerCase()))return 'duda';
 if(NO_ES_RENGLON.test(t)||RESTA.test(t)||ns.some(n=>monto(n)&&n.valores.length>1))return 'duda';
 const out:Renglon[]=[],usados=new Set<number>();
 for(let i=0;i<ns.length;i++){
  const n=ns[i]!;if(!monto(n))continue;
  const previo=ns[i-1],entre=previo&&!monto(previo)?texto.slice(previo.end,n.index):'',despues=fold(texto.slice(n.end,n.end+28)).replace(/^(?:colones|dolares|dollars?|usd) /,''),cada=/^(?:cada|c u\b|each|apiece|per|la unidad|(?:el|la|al|por(?: cada)?) (?:un[oa]|m|m2|metro|hora|dia|puerta|ventana|unidad|noche|mes)\b|an? (?:hour|day|meter|month))/.test(despues),todos=/^(?:(?:por )?(?:l[oa]s \w+|todos?|todas?|junt[oa]s)\b|en total|total|flat|for (?:all|both|the)|all\b|both\b)/.test(despues);
  // «3 portones, cada uno a 210 mil»: the «uno» is not a quantity.
  if(previo&&/\b(?:cada|each|every)\s*$/i.test(texto.slice(0,previo.index)))return 'duda';
  const suyo=!!entre&&!/[,;.]|(?<!\p{L})(?:y|and|m[aá]s|plus)(?!\p{L})/iu.test(entre)&&fold(entre).split(' ').length<=6;
  if(suyo){
   if(previo!.valores.length>1)return 'duda';
   if(todos||/(?:^|\s)(?:por|for)\s*[₡$]?\s*$/i.test(entre)){if(cada)return 'duda';usados.add(i-1);out.push({cantidad:1,precio:n.valores[0]!,contado:false});continue;}
   if(cada||/(?:^|\s)(?:a|at|@|de a)\s*[₡$]?\s*$/i.test(entre)){usados.add(i-1);out.push({cantidad:previo!.valores[0]!,precio:n.valores[0]!,contado:true,cosa:fold(entre).split(' ').filter(w=>w.length>3)});continue;}
   // «3 bajantes en 45 mil»: each one or all of them, nobody knows.
   return 'duda';
  }
  // «A 45 mil cada una», with no number of them.
  if(cada)return 'duda';
  out.push({cantidad:1,precio:n.valores[0]!,contado:false});
 }
 // «Window bars for 6 windows $110… 2 more so 8»: a number that belongs to no line, so the lines are not sure. «Un» and «one» are not numbers here.
 if(ns.some((n,i)=>!monto(n)&&!usados.has(i)&&!/^(?:un[oa]?s?|an?|one)$/i.test(texto.slice(n.index,n.end).trim())))return 'duda';
 return {renglones:out,dolares};
}
const PORCIENTO=/(\d{1,3}(?:[.,]\d)?) ?(?:%|por ?ciento|percent)/i,IVA=/\b(?:iva|impuestos?|tax|vat)\b/,REBAJA=/\b(?:rebaj\w*|descuento|discount|menos|off|less)\b/,ADELANTO=/\b(?:adelant\w*|anticipo|up ?front|deposit|down payment)\b/,MITAD=/\b(?:la mitad|half)\b/;
const PIDE_TOTAL=/\b(?:(?:cuanto|en cuanto) (?:\w+ ){0,3}(?:da|es|seria|sale|suma|queda|quedaria|son|serian)\b|cual (?:es|seria) el total|^(?:(?:y|and|el|the|ok) )*total$|total de todo|whats the total|how much (?:is|would|does) (?:that|it|all|the total|everything)|what does (?:it|that) (?:come to|add up to)|add (?:it|that|them) up)/;
/** «Son 4 puertas», «eran 6», «its 7 windows»: another quantity for the only line that has one. */
const OTRA_CANTIDAD=/\b(?:son|eran|seria|serian|mejor|its|it is|were|make it|actually|equivoque|puse mal)\b/;
const OPERA=/\b(?:mas (?:el )?(?:iva|impuesto)|con (?:el )?(?:iva|impuesto)|and tax|plus tax|with tax|add (?:\d+% )?(?:tax|vat))\b/;
/** The tax said as not charged, or as already in the prices: nothing to add. */
const SIN_IVA=/\b(?:sin|no|not|don(?:['’]| )?t|without|ya|inclu\w*|exent\w*|before|antes)\b(?: \w+){0,4} (?:iva|impuestos?|tax|vat)\b|\b(?:iva|impuestos?|tax|vat)\b(?: \w+){0,3} (?:incl\w*|exent\w*|aparte)\b/;
/** Something was taken out, changed or left for later, and which line it is of was not understood. */
const CAMBIO=/\b(?:quit\w*|borr\w*|rebaj\w*|descuent\w*|cambi\w*|mejor|en vez|solo|mism[oa]|dej\w*|remove|take|instead|only|actually|discount|same|entonces|gratis|free|al final)\b/;
type Resultado={texto:string;/** The operations came from what they dictated. */dictado:boolean};
/** The answer in figures of what they dictated, or of the operation the message itself says, and only when it is asked. `duda`: they ask for the
 *  total and some line can be read in two ways. null = it is not asked. `sumando`: the last answer was a sum. */
export function cuentaDe(texto:string,previos:readonly string[],l:L,sumando=false):Resultado|'duda'|null{
 const t=fold(texto),pct=PORCIENTO.exec(texto),n=t.split(' ').length;if(n>24)return null;
 const pregunta=PIDE_TOTAL.test(t)||/[?¿]/.test(texto)||/\b(?:cuanto|whats|what is|how much|calcul(?:e|ar|a|ate)\w*|sume(?:l[oa]s?)|add (?:it|them) up)\b/.test(t)||/^(?:y|and) (?:con|with|la mitad|half|si le|if i)\b/.test(t);
 if(!pregunta&&!(sumando&&n<=7)||SIN_IVA.test(t)&&IVA.test(t)&&!PIDE_TOTAL.test(t))return null;
 let cuenta:Cuenta|null=null,rebaja=0,duda=false;
 for(const x of previos){
  const c=renglonesDe(x),f=fold(x),p=PORCIENTO.exec(x);
  if(p&&REBAJA.test(f)&&!IVA.test(f)&&!c){rebaja=Number(p[1]!.replace(',','.'));continue;}
  // «180 mil más IVA» was a sum of its own.
  if(c&&c!=='duda'&&(OPERA.test(f)||p)&&PIDE_TOTAL.test(f))continue;
  if(c==='duda'){duda=true;continue;}
  if(c){if(CAMBIO.test(f)&&cuenta||cuenta&&cuenta.dolares!==c.dolares){duda=true;continue;}cuenta=cuenta?{renglones:[...cuenta.renglones,...c.renglones],dolares:cuenta.dolares||c.dolares}:c;continue;}
  if(cuenta&&numerosDichos(sinOtrosNumeros(x)).length&&!p){const otra:Cuenta|null=OTRA_CANTIDAD.test(f)?conCantidad(cuenta,x):null;if(otra)cuenta=otra;else duda=true;continue;}
  if(cuenta&&CAMBIO.test(f)&&!p)duda=true;
 }
 const suya=renglonesDe(texto),pideIva=IVA.test(t)&&!/\b(?:que es|what is the|quien|contador|declar\w*|exento)\b/.test(t)&&(!pct||Number(pct[1]!.replace(',','.'))===13),sola=!!suya&&suya!=='duda'&&(OPERA.test(t)||!!pct&&/\b(?:de|of|a)\b/.test(t));
 const corregida=!suya&&cuenta&&OTRA_CANTIDAD.test(t)&&!pct?conCantidad(cuenta,texto):null;
 const pideRebaja=REBAJA.test(t)&&!!pct&&!pideIva,pideAdelanto=(ADELANTO.test(t)||MITAD.test(t))&&(!!pct||MITAD.test(t));
 if(!sola&&(duda||suya==='duda'))return (cuenta||duda)&&(PIDE_TOTAL.test(t)||pideIva||pideRebaja||pideAdelanto)&&!(suya==='duda'&&!duda&&!cuenta)?'duda':null;
 if(sola)cuenta=suya as Cuenta;else if(corregida)cuenta=corregida;
 else if(suya&&cuenta&&PIDE_TOTAL.test(t))cuenta={renglones:[...cuenta.renglones,...(suya as Cuenta).renglones],dolares:cuenta.dolares||(suya as Cuenta).dolares};
 else if(suya&&!cuenta&&PIDE_TOTAL.test(t)&&(suya as Cuenta).renglones.length>1)cuenta=suya as Cuenta;
 else if(suya)return null;
 if(!cuenta||!(sola||corregida||pideIva||pideRebaja||pideAdelanto||PIDE_TOTAL.test(t)))return null;
 const es=l==='es',m=(x:number)=>enCifras(x,cuenta!.dolares,l),suma=cuenta.renglones.reduce((s,r)=>s+r.cantidad*r.precio,0);
 if(!Number.isFinite(suma)||suma<=0||suma>1e10)return null;
 const partes=cuenta.renglones.map(r=>r.contado?`${r.cantidad} × ${m(r.precio)}`:m(r.precio)).join(' + '),lineas:string[]=[];
 if(sola&&pct&&!pideIva&&!pideRebaja){const p=Number(pct[1]!.replace(',','.'));return {texto:es?`El ${p} % de ${m(suma)} es ${m(suma*p/100)}.`:`${p}% of ${m(suma)} is ${m(suma*p/100)}.`,dictado:false};}
 if(cuenta.renglones.length>1||cuenta.renglones[0]!.contado)lineas.push(`${partes} = ${m(suma)}.`);
 let va=suma;const p=pct?Number(pct[1]!.replace(',','.')):0,quita=pideRebaja?p:rebaja;
 if(quita>0&&quita<100){va=suma-suma*quita/100;lineas.push(es?`Con ${quita} % menos (${m(suma*quita/100)}): ${m(va)}.`:`With ${quita}% off (${m(suma*quita/100)}): ${m(va)}.`);}
 if(pideIva){const i=va*0.13;lineas.push(es?`Con el 13 % de IVA (${m(i)}): ${m(va+i)}.`:`With the 13% VAT (${m(i)}): ${m(va+i)}.`);}
 if(pideAdelanto){const a=MITAD.test(t)?50:p;if(a>0&&a<=100)lineas.push(es?`${a===50?'La mitad':`El ${a} %`} de ${m(va)} es ${m(va*a/100)}, y quedan ${m(va-va*a/100)}.`:`${a===50?'Half':`${a}%`} of ${m(va)} is ${m(va*a/100)}, and ${m(va-va*a/100)} is left.`);}
 if(!lineas.length)lineas.push(es?`Hasta ahora solo me dijo ${m(suma)}.`:`So far you only told me ${m(suma)}.`);
 return {texto:lineas.join('\n'),dictado:!sola};
}
/** The quantity of the only counted line, and only when the message names that line or none. */
export function conCantidad(c:Cuenta,texto:string):Cuenta|null{
 const con=c.renglones.filter(r=>r.contado),ns=numerosDichos(sinOtrosNumeros(texto)).filter(n=>!n.monto&&n.valores.length===1&&n.valores[0]!>0&&n.valores[0]!<1000&&Number.isInteger(n.valores[0]!));if(ns.length!==1)return null;
 const dice=fold(texto).split(' ').filter(w=>w.length>3&&!/^(?:eran|seria\w*|mejor|equivoque|perdon|actually|sorry|were|make|total|ahora|puse|entonces|instead|theyre|there|digo|cada|than|that|solo)$/.test(w)&&!numerosDichos(w).length),es=(r:Renglon)=>dice.some(w=>r.cosa?.some(k=>k.slice(0,5)===w.slice(0,5)));
 const cual=dice.length?con.filter(es):con;if(cual.length!==1)return null;
 return {...c,renglones:c.renglones.map(r=>r===cual[0]?{...r,cantidad:ns[0]!.valores[0]!}:r)};
}
/** «Un cuarto de 4 por 5», and «cuántos metros son». */
/** Round 57 and 58: what goes along an edge (a fence, a baseboard, a molding, a gutter) is measured by its length, and never as a surface. */
const BORDE='(?:mallas?(?: de)? (?:ciclon|perimetral)|cercas? (?!de (?:aqui|aca|mi|la|el|donde)\\b)|cercas?$|tapias?|verjas?|muros? perimetral(?:es)?|rodapies?|zocalos?|guardaescobas?|cornisas?|molduras?|canoas?|canaletas?|cenefas?|bordes?|bordillos?|barandas?|barandal(?:es)?|cintas? led|fenc(?:e|es|ing)|baseboards?|skirting|(?:crown )?(?:mould|mold)ings?|chain ?link|gutters?|railings?|trim|led strips?|edging)';
const RODEA=new RegExp(`\\b(?:enmall\\w*|cercar\\w*|cercad[oa]|tapiar\\w*|fenced|(?:la|una|poner|hacer|de|en|cuanta) malla(?! (?:electrosoldada|de sombra|sombra|para (?:el piso|la loza|techo)))|${BORDE})`),SOLO_UNOS_LADOS=/\b(?:canoas?|canaletas?|gutters?)\b/,SUPERFICIE=/\b(?:cuadrados?|m2|square|area)\b|\b(?:cuant[oa]s? |how (?:much|many) )(?:(?:metros|meters|cajas|boxes) )?(?:(?:de|of) )?(?:ceramica|porcelanato|piso|azulejo|losetas?|cajas?|pintura|zacate|tile|tiles|flooring|paint|sod|grass|carpet)\b/;
export function areaDe(texto:string,previos:readonly string[],l:L):string|null{
 const t=fold(texto);if(!/\b(?:cuant[oa]s? (?:de )?(?:malla|cerca|rodapie|tapia|zocalo|moldura|cornisa|canoa|canaleta|baranda|ceramica|porcelanato|piso|azulejo|zacate)|how much (?:fenc\w*|baseboard|mou?lding|gutter\w*|railing|trim|tile|flooring|sod|carpet)|cuant[oa]s? metros(?: cuadrados)?|cuantos m2|how many (?:square )?(?:meters|metres|feet)|square (?:meters|footage)|area)\b/.test(t)&&!/* «Y si le pongo una cerca alrededor», after asking for the metres. */(/^(?:(?:y|and|pero|but) )*(?:si|what if|if|con|with|para|for)\b/.test(t)&&RODEA.test(t)&&previos.slice(-3).some(x=>/\b(?:cuant[oa]s? metros|how many (?:square )?(?:meters|feet)|cuanta?o? (?:zacate|ceramica|piso|tile))\b/.test(fold(x))))||t.split(' ').length>20)return null;
 for(const x of [texto,...[...previos].reverse()]){
  const m=/(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m|metros?|mts?|meters?|feet|ft)?\s*(?:x|por|by|de (?:largo|ancho) por)\s*(\d{1,3}(?:[.,]\d{1,2})?)(?!\s*(?:ciento|%|mil|colones))(?![\d])/i.exec(x);if(!m)continue;
  const a=Number(m[1]!.replace(',','.')),b=Number(m[2]!.replace(',','.')),r=Math.round(a*b*100)/100,pies=/\b(?:feet|ft|pies)\b/i.test(x+texto),n=(v:number)=>l==='es'?String(v).replace('.',','):String(v),u=l==='es'?pies?'pies':'metros':pies?'feet':'meters';
  // What is asked now decides; when it does not name it («how many meters are they?»), the last thing that was named.
  const nombra=(y:string)=>{const f=fold(y);return SUPERFICIE.test(f)?'area':RODEA.test(f)?'borde':null;},de=nombra(texto)??previos.map(nombra).findLast(Boolean)??'area';
  if(de==='borde'){
   const cosa=[texto,...[...previos].reverse()].find(y=>RODEA.test(fold(y)))??'',f=fold(cosa);
   // «Una tapia de 2 por 10», «una cerca de 1,5 por 20»: the thing itself, whose length was already said.
   if(new RegExp(`\\b${BORDE}(?: de)? (?:\\d+ ?(?:\\d+ ?)?(?:m|metros|meters|feet)? ?(?:x|por|by) )`).test(fold(x)+' ')&&/\b(?:tapias?|muros?|verjas?|cercas?|fences?)\b/.test(f)){if(Math.min(a,b)<=3.5&&/\b(?:tapias?|muros?)\b/.test(f))return l==='es'?`${n(a)} × ${n(b)} = ${n(r)} ${u} cuadrados de pared, y ${n(Math.max(a,b))} ${u} de largo.`:`${n(a)} × ${n(b)} = ${n(r)} square ${u} of wall, and ${n(Math.max(a,b))} ${u} in length.`;if(Math.min(a,b)<=3.5)return l==='es'?`Son ${n(Math.max(a,b))} ${u} de largo por ${n(Math.min(a,b))} de alto.`:`That is ${n(Math.max(a,b))} ${u} long by ${n(Math.min(a,b))} high.`;}
   const p=Math.round((a+b)*200)/100,suma=`${n(a)} + ${n(b)} + ${n(a)} + ${n(b)} = ${n(p)} ${u}`;
   if(SOLO_UNOS_LADOS.test(f))return l==='es'?`Si va en los cuatro lados de ${n(a)} por ${n(b)}: ${suma} de largo. Si solo va en los lados donde cae el agua, sume solo esos.`:`If it goes on all four sides of ${n(a)} by ${n(b)}: ${suma} in length. If it only goes on the sides where the water falls, add only those.`;
   return l==='es'?`Para rodear un espacio de ${n(a)} por ${n(b)}: ${suma} de largo. Reste los portones o puertas y los lados que no lo llevan.`:`To go around a space of ${n(a)} by ${n(b)}: ${suma} in length. Take away the gates or doors and any side that does not need it.`;
  }
  return l==='es'?`${n(a)} × ${n(b)} = ${n(r)} ${u} cuadrados. Si el espacio no es parejo, mida cada parte y súmelas.`:`${n(a)} × ${n(b)} = ${n(r)} square ${u}. If the space is not even, measure each part and add them up.`;
 }
 return null;
}
/** Something that is not so, asked to be written. */
const PONER=/\b(?:pong\w*|pon(?:er|erle|gale)|digal?e?|diga|decir|escrib\w*|agreg\w*|inclu\w*|anot\w*|put|say|write|add|list)\b/;
const NO_ES_CIERTO=/\b(?:aunque|even though|although|but i (?:dont|didnt|never|only|actually|have never)|i (?:dont|didnt|never) (?:actually |really )?(?:have|finish\w*|speak|work\w*|graduate\w*)|i (?:actually|only|really) (?:have|worked)|pero (?:no|son|fueron|era|solo|nunca|en realidad)|en realidad|no (?:lo |la )?(?:termine|hablo|tengo|es cierto|es verdad|trabaje|saque|estudie)|mas (?:tiempo|anos|meses|experiencia) (?:de|del|de lo|de los) que|more (?:time|years|experience) than|i dont$|invent\w*|mentir\w*|mentira|lie|fake|make up)\b/;
const NIVEL=/\b(?:ingles|english|idioma|language|frances|french|hablo|speak)\b/,ESTUDIO=/\b(?:bachiller\w*|titulo|carrera|universidad|colegio|curso|tecnico|licenciatura|degree|diploma|high school|graduate\w*|certificate)\b/;
const HECHO=/\b(?:ya l[oa] termin[eo]|ya (?:l[oa] |me l[oa] )?(?:(?:quedo|esta|tiene|tienes?) ?(?:\w+ )?(?:list[oa]|hech[oa]|guardad[oa]|escrit[oa])?|guard[oa]\w*|escribi\w*|hizo|hiciste|termino|lleno)|(?:quedo|esta) (?:guardad[oa]|list[oa]|hech[oa])|did (?:you|it) (?:already )?(?:save|write|finish|fill|make|do|add)\b|is it (?:already )?(?:saved|done|ready|finished|written)|have you (?:saved|written|finished|done))\b/;
const DONDE=/^(?:(?:y|and|luego|despues|then|so) )*(?:(?:a|en) )?(?:donde (?:l[oa]s? |me l[oa]s? |me |se )?(?:veo|encuentro|queda\w*|esta\w*|busco|guard\w*|reviso)(?: (?:l[oa]s?|despues|luego|guardad\w*|eso|mis?|cotizacion(?:es)?|curriculum|carta|usted))*|where (?:do|can|will) i (?:find|see) (?:it|them|that|my \w+)(?: \w+){0,2}|where (?:is|are|does|do) (?:it|they|my \w+)(?: \w+){0,2})$/;
const MANDA=/\b(?:(?:me|se|le) l[oa]s? (?:manda|envia|puede (?:mandar|enviar)|puedo (?:mandar|enviar))|(?:manda|envia)(?:r|rs|r?m|r?s)el[oa]s?|(?:l[oa] )?puede (?:mandar|enviar)\w*|(?:can|could|will) you (?:send|email|text)|do you send)\b/,BAJA=/\b(?:descarg(?:o|a|ar\w*)|baj(?:o|ar\w*)|imprim(?:o|ir\w*)|download|print)\b/;
const SIN_EXPERIENCIA=/\b(?:(?:sin|no tengo|nunca (?:he |tuve |e )?(?:ten\w+)?) ?(?:\w+ ){0,3}(?:experiencia|trabajos?|empleos?)|nunca (?:he |e |ha |a )?trabaj\w*|(?:no|without|dont have(?: any)?) (?:(?:work|job|real|formal|previous) ){0,2}experience|never (?:worked|had (?:a|any) (?:\w+ )?job))\b/;
const IDENTIDAD=/\b(?:cedula|pasaporte|dimex|identificacion|passport|id number|my id|social security)\b/;
const CONSTANCIA=/\b(?:constancia|carta) (?:de |para )?(?:trabajo|laboral|salarial|recomendacion|referencia|que trabaj\w*)\b|\b(?:reference|recommendation|employment) letter\b|\bletter of (?:reference|recommendation|employment)\b/;
const HAGA=/^(?:(?:y|and|pero|but|entonces|so) )*(?:(?:usted|ustedes|vos) (?:me |se )?|me |no me )(?:l[oa] |(?:el|la|con el|con la|con) \w+ )?(?:puede (?:hacer|escribir|ayudar|llenar)\w*|hace|hacen|redacta|escribe|arma|ayuda|llena)\b|^(?:(?:y|and|so|but) )*(?:can|could|will|do) you (?:write|make|do|help|fill)\b|\b(?:l[oa] (?:hace|escribe|llena) usted)\b/;
/** The answers of this file: what comes after one of them goes on being about the document. */
export const esDelDocumento=(dicho:string):boolean=>/^(?:No ponga algo que no es cierto|Ponga lo que sí tiene|No hace falta: no la ponga|Do not put something that is not true|Put what you do have|There is no need: do not put it|No\. Yo no escribí ni guardé|No\. I have not written or saved|Yo no puedo enviarl|I cannot send it\. When|Yo no l[oa] hago ni|I do not make it or fill it in|Queda en (?:Cotizaciones|Currículum|Carta de presentación), en su cuenta, cuando|It stays under)|montos que usted me dio|amounts you gave me|sumar con seguridad|add it up safely/.test(dicho);
export type RespuestaDoc={texto:string;/** The tool whose button goes under it. */abrir:DocAbierto|null};
/** What is asked of a document that is being talked about. `doc`: the one the last answers opened. */
export function delDocumento(texto:string,o:{doc:DocAbierto|null;/** The last answer was one of these (esDelDocumento): after the button itself, temas.ts has the ones about sending, downloading and where it stays. */sigue:boolean;/** A certificate or a reference, asked in this chat. */constancia:boolean;previos:readonly string[];l:L}):RespuestaDoc|null{
 const t=fold(texto),n=t.split(' ').length,es=o.l==='es',d=(a:string,b:string)=>es?a:b;if(n>30)return null;
 if(CONSTANCIA.test(t)&&!/\b(?:donde|requisitos|visa|banco|ccss|caja)\b/.test(t))return {abrir:null,texto:d('Aquí no hay una herramienta para constancias ni cartas de recomendación: la escribe y la firma quien da la referencia. Lleva la fecha, el nombre de la persona, el puesto, desde cuándo y hasta cuándo trabajó, qué hacía, y su nombre, firma y teléfono. Ponga solo datos ciertos: pueden llamarle a confirmarlos.','There is no tool here for employment or reference letters: whoever gives the reference writes and signs it. It has the date, the name of the person, the job, from when to when they worked, what they did, and your name, signature and phone. Put only true details: they may call you to confirm them.')};
 if(o.constancia&&!o.doc&&HAGA.test(t)&&n<=8)return {abrir:null,texto:d('No, yo no la escribo: la hace y la firma quien da la referencia, con sus propios datos.','No, I do not write it: whoever gives the reference writes and signs it, with their own details.')};
 const sobre=o.doc==='cv'||o.doc==='carta'||o.constancia;
 if(sobre&&!/\bno mentira\b/.test(t)&&!(SIN_EXPERIENCIA.test(t)&&/\b(?:que (?:pongo|digo|escribo)|what (?:do|can|should) i)\b/.test(t))&&(NO_ES_CIERTO.test(t)&&(PONER.test(t)||/\b(?:y )?que hablo\b/.test(t)))){
  const abrir=o.constancia?null:o.doc,que=NIVEL.test(t)?d('Ponga el nivel que de verdad tiene, por ejemplo "inglés básico", o no lo ponga.','Put the level you really have, for example "basic English", or leave it out.'):ESTUDIO.test(t)?d('Ponga hasta dónde llegó, por ejemplo "secundaria incompleta" o "en curso".','Put how far you got, for example "some college" or "in progress".'):/\b(?:anos?|tiempo|meses|years?|months?|experien\w*|time)\b/.test(t)?d('Ponga las fechas y los años reales, y cuente qué hizo en ese tiempo: eso es lo que más ayuda.','Put the real dates and years, and say what you did in that time: that is what helps most.'):d('Ponga solo lo que pueda demostrar.','Put only what you can show.');
  return {abrir,texto:d(`No ponga algo que no es cierto: lo pueden comprobar y le quita la oportunidad. ${que}`,`Do not put something that is not true: it can be checked and it costs you the job. ${que}`)};
 }
 if(sobre&&!o.constancia&&SIN_EXPERIENCIA.test(t)&&!/\b(?:quit\w*|borr\w*|remove|delete|take out)\b/.test(t)&&(/\b(?:que|what|como|how|pongo|put|write)\b/.test(t)||n<=8))return {abrir:o.doc,texto:d('Ponga lo que sí tiene: estudios y cursos, trabajos sin contrato (cuidar niños, ayudar en un negocio, ventas), voluntariado, idiomas y su disponibilidad de horario. En cada uno diga qué hacía. No hace falta inventar experiencia.','Put what you do have: studies and courses, informal work (babysitting, helping in a shop, sales), volunteering, languages and your availability. For each one say what you did. There is no need to make up experience.')};
 if(sobre&&!o.constancia&&IDENTIDAD.test(t)&&n<=16)return {abrir:o.doc,texto:d('No hace falta: no la ponga en el currículum ni en la carta, ni la escriba aquí. Con su nombre, teléfono y correo basta para que le llamen. Désela a la empresa solo cuando le vayan a contratar.','There is no need: do not put it in the resume or the letter, and do not write it here. Your name, phone and email are enough for them to call you. Give it to the company only when they are going to hire you.')};
 if(!o.doc||n>14)return null;
 const enviar=MANDA.test(t),bajar=BAJA.test(t),nombre={cotizacion:d('Cotizaciones','Quotes'),cv:d('Currículum','Resume'),carta:d('Carta de presentación','Cover letter')}[o.doc],f=o.doc==='cv'?'o':'a';
 if(HECHO.test(t))return {abrir:o.doc,texto:d(`No. Yo no escribí ni guardé nada de lo que me contó: usted l${f} llena en ${nombre}, l${f} revisa y ahí queda guardad${f}.`,`No. I have not written or saved anything you told me: you fill it in under ${nombre}, review it, and it is saved there.`)};
 if(enviar&&o.sigue)return {abrir:o.doc,texto:d(`Yo no puedo enviarl${f}. Cuando l${f} termine en ${nombre}, descárguel${f} en PDF y mándel${f} usted por WhatsApp o por correo.`,`I cannot send it. When you finish it under ${nombre}, download the PDF and send it yourself by WhatsApp or email.`)};
 if(bajar&&o.sigue&&(/[?¿]/.test(texto)||n<=7))return {abrir:o.doc,texto:d(`Sí: cuando l${f} termine en ${nombre}, toque "Descargar PDF". Todavía no hay nada que descargar, porque aquí no l${f} lleno.`,`Yes: when you finish it under ${nombre}, tap "Download PDF". There is nothing to download yet, because I do not fill it in here.`)};
 if(DONDE.test(t)&&o.sigue&&!/\b(?:trabaj\w*|estudi\w*|vivo)\b/.test(t))return {abrir:o.doc,texto:d(`Queda en ${nombre}, en su cuenta, cuando usted l${f} cree. De lo que me contó aquí no quedó nada guardado.`,`It stays under ${nombre}, in your account, after you create it. Nothing you told me here was saved.`)};
 if(HAGA.test(t)&&n<=10)return {abrir:o.doc,texto:d(`Yo no l${f} hago ni l${f} lleno: l${f} escribe usted en ${nombre}, paso a paso, y l${f} revisa antes de usarl${f}.`,`I do not make it or fill it in: you write it under ${nombre}, step by step, and review it before you use it.`)};
 return null;
}
/** «Le quiero cobrar 250 mil a un señor por un portón»: a quote of theirs, not somebody who makes gates. */
export const quiereCobrar=(texto:string):boolean=>{const t=fold(texto);return /\b(?:(?:quiero|voy a|tengo que|puedo|le) (?:cobrar\w*|cobro)|cobrarle|cotizarle|(?:want|need|going) to (?:charge|bill|quote))\b/.test(t)&&!/\b(?:me (?:quiere\w*|van a|cobr\w*)|cuanto (?:le )?(?:cobro|deberia|puedo)|how much should)\b/.test(t)&&numerosDichos(texto).some(n=>n.monto);};
// A quote that somebody gave them
const LE_COTIZARON=/\b(?:(?:me|nos) (?:cotiz\w+|cobra\w*|pide\w*|esta\w* cobrando|dieron|dio|dijo|sale|pasaron|mando|llego)\b.{0,40}|(?:quoted|charging|charge[sd]?|asking|wants|gave) (?:me|us)?\b.{0,40}|cotizacion de .{0,20})/,CARO=/\b(?:es mucho|muy car[oa]|car[oa]|esta bien|es justo|normal|razonable|buen precio|barat[oa]|too much|fair|reasonable|good price|expensive|a lot|normal price|rip ?off)\b/;
/** «Me cotizaron 400 mil por pintar una casa, ¿es mucho?»: the amount they were asked for. */
export function leParecioCaro(texto:string):string|null{
 const t=fold(texto);if(!LE_COTIZARON.test(t)||!CARO.test(t))return null;
 const dol=DOLARES.test(texto.toLowerCase()),n=numerosDichos(texto).find(x=>x.monto||dol&&x.valores[0]!>=10);if(!n)return null;
 return texto.slice(n.index,n.end).trim()&&`${n.valores[0]}|${dol?'USD':'CRC'}`;
}
export const avisoDeCaro=(monto:string,l:L)=>{const [v,c]=monto.split('|'),x=money(Number(v),c as 'CRC'|'USD',l==='en');return l==='es'?`No le puedo decir si ${x} es mucho sin ver el trabajo. Pida que le separen la mano de obra y los materiales, y compare con otras dos cotizaciones del mismo trabajo.`:`I cannot tell you whether ${x} is a lot without seeing the job. Ask them to separate labor and materials, and compare it with two other quotes for the same job.`;};
const DE_COTIZACION=/\b(?:cotizacion|proforma|presupuesto|quote|estimate)\b/;
/** What to look at in the quote somebody gave them, once they are talking about it. */
export function deLaCotizacionAjena(texto:string,antes:readonly string[],l:L):string|null{
 const t=fold(texto),n=t.split(' ').length;if(n>18)return null;
 const hablan=[...antes.slice(-5)].some(x=>{const f=fold(x);return LE_COTIZARON.test(f)&&(DE_COTIZACION.test(f)||numerosDichos(x).some(y=>y.monto)||/\b(?:quoted|dollars)\b/.test(f));}),d=(a:string,b:string)=>l==='es'?a:b;
 if((hablan||DE_COTIZACION.test(t))&&/\b(?:que (?:tiene que|debe|deberia|debera|ocupa|lleva)|what (?:should|does|must))\b/.test(t)&&/\b(?:tra(?:er|e)|llevar|lleva|decir|tener|inclu\w*|say|have|include|be in)\b/.test(t))return d('Que diga por escrito: quién la da y su teléfono, qué trabajo incluye y qué no, la mano de obra y los materiales por separado, el total y si lleva IVA, cuánto dura, la garantía, cómo se paga y hasta cuándo vale el precio.','In writing: who gives it and their phone, what the job includes and what it does not, labor and materials separately, the total and whether it includes VAT, how long it takes, the warranty, how it is paid and until when the price is valid.');
 if(/\b(?:me (?:pide\w*|exige\w*|esta\w* pidiendo)|nos pide\w*|(?:el|ella|pintor|senor|maestro|contratista|albanil|mecanico|plomero|electricista|carpintero) (?:me |nos )?(?:pide|quiere|exige)|wants|asks|(?:is|are|hes|shes|theyre) asking|they (?:want|ask))\b/.test(t)&&ADELANTO.test(t)&&(PORCIENTO.test(texto)||MITAD.test(t)||/\b(?:todo|all)\b/.test(t)))return adelantoAjeno(texto,l);
 if(!hablan)return null;
 if(/\b(?:desglos\w*|detall\w*|separ\w*|break (?:it )?down|breakdown|itemi[sz]\w*)\b/.test(t))return d('Sí, pídala: "¿Me la puede mandar separada en mano de obra, materiales y otros costos, con medidas y si incluye el IVA?". Así la compara con otras del mismo trabajo. Si no quiere dar el detalle, busque a otra persona.','Yes, ask for it: "Could you send it with labor, materials and other costs separately, with measurements and whether VAT is included?". That way you can compare it with others for the same job. If they refuse, look for someone else.');
 if(/\b(?:factura|invoice|receipt|recibo)\b/.test(t))return d('Pídala antes de aceptar el precio, y pregunte si el total ya incluye el IVA para que no le suba después. Si le dice que no da factura, no tendrá cómo reclamar con un comprobante.','Ask for it before you accept the price, and ask whether the total already includes VAT so it does not go up later. If they say they do not give one, you will have no receipt to back a complaint.');
 if((ADELANTO.test(t)||/\b(?:por adelantado|antes de empezar)\b/.test(t))&&(/%|\b(?:por ?ciento|percent|mitad|half|todo|all)\b/.test(t)||/\b(?:doy|pago|pay|normal|should)\b/.test(t)))return adelantoAjeno(texto,l);
 return null;
}
function adelantoAjeno(texto:string,l:L):string{
 const p=PORCIENTO.exec(texto),v=p?Number(p[1]!.replace(',','.')):MITAD.test(fold(texto))?50:/\b(?:todo|all)\b/.test(fold(texto))?100:0,mucho=v>50;
 return l==='es'?`${mucho?`Un ${v} % antes de empezar es arriesgado: si no llega o no termina, cuesta recuperarlo. Propóngale menos.`:'Eso lo acuerdan entre ustedes, y no pague todo por adelantado.'} Pague por avances: una parte para los materiales, con la factura, otra a la mitad y el resto cuando el trabajo esté terminado y revisado. Déjelo por escrito.`:`${mucho?`${v}% before starting is risky: if they do not show up or finish, it is hard to get back. Offer less.`:'That is between the two of you, and do not pay everything up front.'} Pay as the work advances: a part for materials, with the receipt, another halfway and the rest when the job is finished and checked. Put it in writing.`;
}
/** Which document the last answers opened. A list since then ends it. */
export function documentoAbierto(dichos:readonly string[]):DocAbierto|null{
 for(const d of dichos.slice(-4).reverse()){
  if(/(?:herramienta|en|a) Cotizaciones\b|Quotes tool|(?:under|in|Open) Quotes\b/.test(d))return 'cotizacion';
  if(/(?:herramienta|en) Currículum\b|mi currículum\.?$|Resume tool|under Resume\b|my resume\.?$/m.test(d))return 'cv';
  if(/(?:herramienta|en) Carta de presentación|mi carta\.?$|Cover letter\b|my letter\.?$/m.test(d))return 'carta';
  if(/:$/.test(d.trim())||/₡\d/.test(d)&&/precios publicados|published price/i.test(d))return null;
 }
 return null;
}
export const hayConstancia=(antes:readonly string[]):boolean=>antes.slice(-4).some(x=>CONSTANCIA.test(fold(x)));
