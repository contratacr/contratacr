import {cifra,plegado} from '@/lib/asistente/plegar';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
/**
 * THE ONLY SUMS THE ASSISTANT DOES (round 130, owner's decision of 25-Dec-2026: it guides, the tools add up). One message, whole, that is one of a short
 * closed list: so many at a price; a percent of an amount, tax and discount too; a few amounts added or taken off with no names on them; an amount split
 * in equal parts. The message has to BE one of these shapes from the first word to the last. One word more, one number more or a number that can be read
 * in two ways, and there is no result: the tool takes it (cuenta-o-herramienta.ts). Who charges or what it is for may go before (QUIEN, DE_QUE), with no word in
 * it that could change the sum. A wrong amount is worse than none. Pure.
 */
type L='es'|'en';type N={v:number;/** ₡, $ or not said. */m:''|'₡'|'$';/** A percent. */p:boolean;/** Said with «mil», «millón» or a currency. */plata:boolean};
const SOLO_UNO=/^(?:un|una|uno|one)$/;
/** «3 metros y medio de verja»: 3,5. */
export const conMedio=(x:string):string=>x.replace(/(?<![\d.,])(\d{1,3}) (metros?|horas?|kilos?|d[ií]as?) y medi[oa](?![\p{L}])/giu,'$1.5 $2');
export type Pieza=N&{/** Where it is in the message. */i:number;f:number};
/** The message with each number as «#0», and what each one is. null = one of them can be read in two ways. `mitad`: «la mitad» is 50 %. */
export function piezas(texto:string,mitad=false):{y:string;ns:Pieza[]}|null{
 const ns:Pieza[]=[];let y='',i=0;
 const dichos=numerosDichos(texto).map(n=>({...n,p:false}));if(mitad)for(const m of texto.matchAll(/\b(?:la mitad|half)\b(?! (?:de precio|price|off|an?|hour|hora))/gi))dichos.push({valores:[50],monto:false,index:m.index,end:m.index+m[0].length,p:true});
 for(const n of dichos.sort((a,b)=>a.index-b.index)){
  /* «36.800,»: the comma is of the sentence. */if(mitad)n.end-=/[.,\s]*$/.exec(texto.slice(n.index,n.end))![0].length;const s=texto.slice(n.index,n.end);if(SOLO_UNO.test(plegado(s).trim())||n.index<i)continue;
  /* «Hora y media» and «1.5 o 2»: two readings. «28 mil 500» is one. */if(n.valores.length>1&&!/mil[ .]+\d{3}$/i.test(plegado(s).trim()))return null;
  /* «50 rojos» is read up to «roj». */const fin=n.end+(/roj$/i.test(s)?/^os?(?!\p{L})/iu.exec(texto.slice(n.end))?.[0].length??0:0);
  const antes=/([₡¢$])\s?$/.exec(texto.slice(i,n.index)),tras=/^\s?(?:(%|por ?ciento\b|percent\b)|(colones\b|crc\b)|(d[oó]lares\b|dollars?\b|usd\b|bucks\b)|(₡|¢)|(\$))/i.exec(texto.slice(fin)),m=antes?antes[1]==='$'?'$':'₡':tras?.[2]||tras?.[4]?'₡':tras?.[3]||tras?.[5]?'$':'';
  if(antes&&(tras?.[1]||m==='$'&&tras?.[2]||m==='₡'&&tras?.[3]))return null;
  y+=`${texto.slice(i,antes?n.index-antes[0].length:n.index)} #${ns.length} `;i=fin+(tras?.[0].length??0);
  ns.push({v:n.valores[0]!,m,p:n.p||!!tras?.[1],plata:!!m||fin>n.end||/(?:mil|k|thousand|mill\w*)[ .]*(?:\d{3})?$/.test(plegado(s).trim()),i:n.index,f:fin});
 }
 return {y:y+texto.slice(i),ns};
}
/** The same for a message that is, whole, one of the short list: null = it cannot be one sum. */
function leer(dicho:string):{t:string;ns:N[]}|null{
 const texto=conMedio(dicho);if(texto.length>160||/\n.*\S/.test(texto.trim()))return null;
 const x=piezas(texto);if(!x?.ns.length||x.ns.length>5)return null;const {y,ns}=x;
 const t=plegado(y).replace(/['’´`"]/g,'').replace(/(?<=[a-z] ?)\/(?= ?u\b)/g,'').replace(/[^a-z0-9#+*×÷/,%=-]+/g,' ').replace(/ ?([+*×÷/,=-]) ?/g,' $1 ').replace(/\s+/g,' ').trim();
 /* A digit that no number took. */return /(?<!#)\d/.test(t.replace(/#\d/g,'#'))||t.includes('%')?null:{t,ns};
}
const CORTES='(?:(?:hola|buenas|buenos|dias|tardes|noches|hello|hi|hey|mae|disculpe|una pregunta|me ayuda\\w*(?: con (?:una cuenta|esto))?|quick question|por favor|porfa|porfavor|please|pls|gracias|thanks|thank you|pura vida|ok|oiga|y|and|so|entonces),? )*';
/** «Cuánto es», «how much is», «calcule»: they ask for the figure. */
const PIDE='(?:(?:me )?(?:cuantos?|cuanta plata)(?: (?:es|son|da|dan|seria|serian|sale|salen|me sale|queda|me queda|cobro|le cobro|debo cobrar|tengo que cobrar|gano|me deben?|me tienen (?:que|q) pagar|debo pagar|tengo que pagar|pago|toca pagar))(?: en total)?(?: (?:por|de|si son|si cobro|si hago|si compro))?|(?:cual|que) (?:es|seria|da) (?:el total|total|la suma)(?: de)?|cual es|how much (?:is|are|would|will|do|should)(?: (?:it|that|i))?(?: (?:be|charge|cost|owe|pay|get))?(?: (?:for|in total(?: for)?|if its))?|what(?:s| is| are)(?: the total(?: (?:of|for))?)?|(?:me )?(?:puede |podria |can you |could you )?(?:calcul\\w+|saqu\\w+(?: la cuenta(?: de)?)?|sacar\\w*(?: la cuenta(?: de)?)?|hag\\w+ la cuenta(?: de)?|calculate|work out|figure out|do the math(?: (?:on|for))?)(?: (?:me|cuanto es|how much is))?)';
const FIN='(?:(?: ,)?(?: =)?(?: (?:cuanto(?: (?:es|son|da|dan|seria|serian|sale|queda|cobro|le cobro|me deben?|me tienen (?:que|q) pagar|tengo que pagar|pago|debo))?(?: (?:en total|todo|al final|con (?:el )?iva))?|how much(?: (?:is|would) (?:it|that)(?: be)?)?(?: (?:total|in total))?|whats (?:that|the total)(?: (?:i|we) (?:should |have to |need to )?(?:pay|owe|hand|give)(?: (?:him|her|them))?)?|how much do i (?:owe|pay)(?: (?:him|her|them))?|(?:cual|que) es el total|por favor|porfa|please|pls|gracias|thanks|thank you))*)?';
/** Words that may change the sum: none of them goes in what is not looked at. */
const SIN='(?!(?:docenas?|dozens?|par|pares|pairs?|couple|twice|both|amb[oa]s|dos|two|tres|three|except\\w*|salvo|aparte|apart|mes|month\\w*|semana\\w*|week\\w*|quincena\\w*|diari\\w*|daily|dia|dias|days?|before|after|antes|despues|debo|debe|owes?|falta\\w*|resto|rest|quedo?|vuelto|change|tip|propina|y|e|o|u|a|and|or|at|mas|menos|plus|less|minus|sin|con|without|with|para|for|por|per|cada|each|every|de lun\\w*|otr[oa]s?|another|other|extra|gratis|free|client\\w*|customers?|descuento\\w*|discount|adelanto|deposito?|abono|half|mitad|medi[oa]|doble|double|primer\\w*|first|ultim\\w*|last|no|not|ya|already|entre|between|menores|mayores|total|todo|all|mil|vs|solo|only|son|is|are) )';
/** A count of things: what they are is not looked at, but none of its words may change the sum. */
const COSA=`(?:${SIN}[a-z]{2,} ){1,4}`;
/** «My plumber says it's», «el dj cobra»; and «la refri me la arreglaron por». */
const QUIEN='(?:(?:my|the|el|la|mi|un|una) [a-z]{2,} (?:me |nos |us )?(?:says? (?:its|it is|that its)|charges|charged|wants|quoted(?: me)?|cobra|cobro|dice que (?:es|son)|pide) )?',DE_QUE=`(?:(?:${SIN}[a-z]{2,} ){1,7}(?:por |en |a |for |at )?)?`,DAN='(?:me |nos |le |they |he |she |theres |there is |hay |tiene )?(?:hacen|hace|hago|dan|da|doy|give me|gives me|gave me|give us)?(?: un| el| a)?';
const CADA='(?: (?:cada un[oa]|cu|c u|por cada un[oa]|por unidad|each(?: one)?|apiece|(la|el|por|per|an?|each|cada|x) ([a-z]{2,})))?',IVA='(?:iva|impuestos?(?: de ventas?)?|vat|tax|sales tax)',DENTRO='(?:cuanto (?:es|son|seria|queda) (?:de |el |la )?(?:sin (?:el )?(?:iva|impuesto)|iva|impuesto|parte del iva)|(?:how much (?:of (?:that|it) )?is (?:the )?|whats (?:the )?)(?:tax|vat|iva|price (?:without|before) (?:the )?(?:tax|vat|iva)))',REBAJA='(?:descuentos?|rebaja|discount|off)';
const FORMAS:[string,RegExp][]=([
 ['veces',`(?:(?:son|vendi|hice|compre|vendimos|compramos|i sold|i bought|i made|we sold|we bought) )?#(\\d) (${COSA})(?:a|at|x|@|de a|son a|cuestan) #(\\d)${CADA}`],['veces_puras',`#(\\d) (?:x|por|\\*|×|times|multiplicado por|multiplied by) #(\\d)`],
 ['parte',`(?:el |un |la )?#(\\d) (?:de|of|sobre|on) #(\\d)`],['mitad',`(?:la mitad de|half(?: of)?) #(\\d)`],
 ['iva_de',`(?:el |the )?(?:#(\\d) )?(?:de |of )?(?:el |the )?${IVA} (?:de|a|sobre|of|on|for|para) (?:(?:un|una|a|an) (?:trabajo|servicio|factura|job|bill|invoice) (?:de |of )?)?#(\\d)`],['iva_de_al',`(?:el |the )?${IVA} (?:del? |al )?#(\\d) (?:de|a|sobre|of|on) #(\\d)`],
 ['con_iva_pide',`#(\\d) (?:con|with) (?:el |the )?(?:#(\\d) (?:de |of )?)?${IVA}`],
 ['con_iva',`${QUIEN}(?:(?:${COSA})(?:en|por|for) )?(?:(?:sum|agreg|pong|anad)\\w* )?#(\\d) (?:mas|\\+|plus) (?:el |the )?(?:#(\\d) (?:de |of )?)?${IVA}`],['con_iva_al',`#(\\d) (?:mas|\\+|plus) (?:el |the )?${IVA} (?:del? |al |at )?#(\\d)`],
 ['iva_dentro',`(?:(?:sum\\w*|son|pague|pago|me cobraron|i paid|the (?:quote|total|price|bill) is|el (?:total|precio) es(?: de)?) )?#(\\d) (?:(?:ya )?(?:con|with|lleva|trae|tiene|has)? ?(?:el |the )?)(?:#(\\d) (?:de |of )?)?${IVA} (?:ya )?(?:incluidos?|included)(?: ,)? (?:${DENTRO})`],
 /* «Cuánto es el IVA de un trabajo de 226 mil si ya va incluido» (ronda 134). The empty group keeps the places of the other form. */['iva_dentro',`(?:el |the )?${IVA} (?:de|en|on|of|in) (?:(?:un|una|el|la|a|an|the) (?:trabajo|servicio|factura|job|bill|invoice) (?:de |of )?)?(?:a |the )?#(\\d)()(?: colones)?(?: (?:job|bill|invoice))? (?:(?:si|if|que|that) )?(?:(?:ya|it|is|its|it s) )*(?:(?:va|viene|esta|lo trae) )?(?:ya |already )*(?:incluid[oa]|included)`],
 ['horas_dias',`(?:(?:trabaje|trabajo|hago|hice|i worked|i work|we worked|son) )?#(\\d) (?:horas?|hours?|hrs?) (?:al dia|por dia|diarias|cada dia|a day|per day|daily|each day)(?: ,)?(?: (?:por|durante|for|x|y|and|,))? #(\\d) (?:dias|days)(?: ,)? (?:a|at|x|,) #(\\d)(?: (?:cada hora|la hora|por hora|an hour|per hour|each hour|the hour))`],
 ['horas_dias',`(?:(?:trabaje|trabajo|hice|i worked|son) )?#(\\d) (?:dias|days) (?:de|of) #(\\d) (?:horas|hours|hrs)(?: ,)? (?:a|at|x|,) #(\\d)(?: (?:cada hora|la hora|por hora|an hour|per hour|each hour|the hour))`],
 ['add_iva',`add (?:the )?#(\\d)(?: ${IVA})? to #(\\d)`],
 ['mas_parte',`#(\\d) (?:mas|\\+|plus) (?:el |un |a )?#(\\d)(?: (?:de |of |for )?(?:servicio|propina|service|tip))?`],
 ['rebaja_de',`#(\\d) off #(\\d)`],['rebaja_de',`(?:el |un |a )?#(\\d) (?:de )?${REBAJA} (?:de|a|en|sobre|of|on|for) #(\\d)`],['rebaja_de',`(?:el |un |a )?${REBAJA} (?:del?|of) #(\\d) (?:de|a|en|sobre|on|to) #(\\d)`],
 ['menos_parte',`(?:a )?#(\\d) (?:menos|-|minus|less|con|with)(?: el| un| a)? #(\\d)(?: (?:de )?${REBAJA})?`],['menos_parte',`#(\\d) (?:con|with)(?: el| un| a)? ${REBAJA} (?:del?|of) #(\\d)`],
 ['suma',`(?:(?:sum[ae]\\w*|add(?: up)?|la suma de|the sum of) )?#\\d(?:(?: ,| \\+| mas| y| and| plus)+ #\\d){1,4}`],['resta',`#(\\d) (?:menos|-|minus|less) #(\\d)`],
 ['entre',`(?:(?:divid\\w*|repart\\w*|split|divide) )?#(\\d) (?:entre|dividid[oa] (?:entre|por|en)|÷|/|divided by|split (?:between|among|by)|between|among|para repartir entre) #(\\d)(?: (?:of us|personas?|people|amig[oa]s|friends|herman[oa]s|compan\\w+|partes(?: iguales)?|equal parts|ways|cuotas|pagos))?(?: en partes iguales| equally| evenly)?(?: ,)?(?: (?:cuanto (?:es|le toca|toca|paga|pone|pagamos|ponemos|nos toca)(?: a)?(?: por)? (?:cada un[oa]|persona|cada persona)|how much (?:is it |does |is )?(?:each|per person|each (?:one|person))(?: pays?)?|cada un[oa]|each))?`],
 ['paga_entre',`${QUIEN}#(\\d)(?: ,)? (?:y|and) (?:lo |la )?(?:vamos a (?:pagar|dividir|repartir)(?:lo|la)?|pagamos|dividimos|we are (?:splitting|paying) it|were (?:splitting|paying) it) (?:entre|between|among)(?: los| las| the)? #(\\d)(?: of us| amig[oa]s| friends)?(?: ,)?(?: (?:cuanto (?:me toca|nos toca|pago|paga cada uno|pone cada uno)|how much (?:do i (?:owe|pay)|is it each|each)|whats my share))?`],
 ['rebaja_dan',`${DE_QUE}#(\\d)(?: ,)? (?:pero |y |but |and )?${DAN} #(\\d) (?:menos|de descuento|de rebaja|off|discount)(?: (?:por (?:ser )?client[ea] (?:frecuente|fiel)|por pagar en efectivo|for paying cash|if i pay cash))?`],
 ['somos',`#(\\d) (?:of us|people|friends) (?:split|are splitting|shared?) #(\\d)(?: ,)?(?: how much (?:is it |does |is )?(?:each|per person)(?: pays?)?)?`],['somos',`(?:somos|we are|were|there are) #(\\d)(?: (?:personas?|people|amig[oa]s|friends|of us))?(?: ,)?(?: (?:y|and))? (?:la cuenta(?: del? (?:la )?[a-z]+)? (?:es|son|fue|fueron|salio|sale|salio en|sale en)(?: de)?|the (?:[a-z]+ )?bill (?:is|was|came to)) #(\\d)(?: ,)?(?: (?:cuanto (?:le toca a|paga|pone|es por) (?:cada un[oa]|persona)|how much (?:is it |does |is )?(?:each|per person|each (?:one|person))(?: pays?)?))?`],
] as const).map(([k,r])=>[k,new RegExp(`^${CORTES}(?:(${PIDE})[ ,]*)?${r}(${FIN})$`)]);
export type CuentaSimple={texto:string;/** They ask how much it is, or write the operation, and not only tell a line with its price. */pide:boolean;/** Every figure that is a result. */resultados:number[]};
/** A price that already has the tax in it: what it is without it, and the tax. The two always add up to the price. */
export function ivaDentro(v:number,p:number,m:(v:number)=>string,n:(v:number)=>string,l:L):{texto:string;resultados:number[]}{
 const r=m(1)[0]==='₡'?1:100,sin=Math.round(v/(1+p/100)*r)/r,iva=Math.round((v-sin)*100)/100;
 return {texto:l==='es'?`${m(v)} con ${n(p)} % de IVA incluido = ${m(sin)} sin IVA + ${m(iva)} de IVA.`:`${m(v)} with ${n(p)}% VAT included = ${m(sin)} without VAT + ${m(iva)} of VAT.`,resultados:[sin,iva]};
}
export const raiz=(w:string)=>w.replace(/s$/,'').replace(/e$/,'').slice(0,5);
/** The result of a message that is, whole, one of the short list. null = it is not: nobody says a total. */
export function cuentaSimple(dicho:string,l:L):CuentaSimple|null{
 /* «Necesito saber el 30% de 215000 para el adelanto del mueble»: what it is for changes nothing. */const texto=/^\s*(?:(?:necesito|ocupo|quiero|i need|i want) (?:saber |to know )?(?:cu[aá]nto es )?)?((?:el )?\d[\d.,]* ?(?:%|por ciento|percent) (?:de|of) [₡$]?\d[\d.,]*(?: ?(?:mil|k)\b)?)(?: (?:para|for) (?:el |la |un |the |a |my )?(?:\p{L}+ ){0,2}?(?:adelanto|anticipo|abono|prima|deposit|advance|down payment)(?: (?:del?|for|on)(?: \p{L}+){1,3})?)?\s*[.?]?\s*$/iu.exec(dicho)?.[1]??dicho;
 const x=leer(texto);if(!x)return null;const {t,ns}=x,es=l==='es';
 for(const [k,r] of FORMAS){
  const g=r.exec(t);if(!g)continue;const usados=[...g[0].matchAll(/#(\d)/g)];if(usados.length!==ns.length)return null;
  const pide=!!g[1]||!!g.at(-1)?.trim()||/ (?:cuanto|how much|whats)\b/.test(t),de=(i:number)=>ns[Number(g[i])]!,monedas=[...new Set(ns.filter(n=>!n.p).map(n=>n.m).filter(Boolean))];
  /* Dollars and colones, or a small number next to thousands («45 mil más 20»). */if(monedas.length>1)return null;
  const entero=(n:N)=>Number.isInteger(n.v)&&!n.plata,precio=(n:N)=>!n.p&&n.v>0&&(n.plata||n.v>=100),grandes=(xs:N[])=>{const c=xs.filter(n=>!n.m&&!n.plata&&n.v<1000);return xs.every(n=>!n.p&&n.v>0)&&(!c.length||c.length===xs.length);};
  const signo=monedas[0]??(es&&ns.some(n=>!n.p&&(n.plata||n.v>=1000))?'₡':''),m=(v:number)=>`${signo}${cifra(v,l)}`,n=(v:number)=>cifra(v,l).replace(/([.,]\d)0$/,'$1'),sale=(z:string,...resultados:number[])=>({texto:z,pide:pide||!/^(?:veces|con_iva|add_iva)/.test(k)||k==='veces_puras',resultados:resultados.map(v=>Math.round(v*100)/100)}),c2=(v:number)=>signo==='$'||!signo?Math.round(v*100)/100:Math.round(v);
  const parte=(p:N,b:N):number|null=>p.p&&p.v>0&&p.v<=100&&!b.p&&b.v>=(b.m?1:100)?c2(b.v*p.v/100):null,rebaja=(p:N,b:N)=>{const v=parte(p,b);return v===null?null:sale(`${m(b.v)} − ${n(p.v)} % (${m(v)}) = ${m(b.v-v)}.`,v,b.v-v);},masIva=(b:N,p:N|null)=>{const pct=p??{v:13,m:'',p:true,plata:false} as N,v=parte(pct,b);return v===null?null:sale(es?`${m(b.v)} + ${n(pct.v)} % de IVA (${m(v)}) = ${m(b.v+v)}.`:`${m(b.v)} + ${n(pct.v)}% VAT (${m(v)}) = ${m(b.v+v)}.`,v,b.v+v);};
  switch(k){
   case 'veces':{const c=de(2),p=de(4);/* «3 días a 2500 la hora», «3 sillas a 40 mil la docena»: something is missing. */if(c.p||c.plata||c.v<=0||c.v>1000||!precio(p)||g[6]&&!g[3]!.split(' ').some(w=>w&&raiz(w)===raiz(g[6]!)))return null;const v=c2(c.v*p.v);return sale(`${n(c.v)} × ${m(p.v)} = ${m(v)}.`,v);}
   case 'veces_puras':{const a=de(2),b=de(3);if(a.p||b.p||a.plata&&b.plata||/* «2 por 1» is an offer. */!pide&&!a.plata&&!b.plata&&a.v<100&&b.v<100)return null;const v=c2(a.v*b.v),z=(q:N)=>q.plata||!a.plata&&!b.plata&&q===b&&q.v>=1000?m(q.v):n(q.v);return sale(`${z(a)} × ${z(b)} = ${a.plata||b.plata||b.v>=1000?m(v):n(v)}.`,v);}
   case 'parte':{const v=parte(de(2),de(3));return v===null?null:texto!==dicho?sale(es?`El ${n(de(2).v)} % de ${m(de(3).v)} es ${m(v)}.`:`${n(de(2).v)}% of ${m(de(3).v)} is ${m(v)}.`,v):sale(es?`El ${n(de(2).v)} % de ${m(de(3).v)} es ${m(v)}. Sumado, da ${m(de(3).v+v)}.`:`${n(de(2).v)}% of ${m(de(3).v)} is ${m(v)}. Added on, that makes ${m(de(3).v+v)}.`,v,de(3).v+v);}
   case 'mitad':{const a=de(2);if(a.p||!precio(a))return null;const v=c2(a.v/2);return sale(`${m(a.v)} ÷ 2 = ${m(v)}.`,v);}
   case 'iva_de':case 'iva_de_al':{const p=g[2]?de(2):{v:13,m:'',p:true,plata:false} as N,v=parte(p,de(3));return v===null?null:sale(es?`El ${n(p.v)} % de IVA de ${m(de(3).v)} es ${m(v)}. Con ese IVA sumado son ${m(de(3).v+v)}.`:`${n(p.v)}% VAT on ${m(de(3).v)} is ${m(v)}. With that VAT added it is ${m(de(3).v+v)}.`,v,de(3).v+v);}
   case 'con_iva_pide':return g[1]?masIva(de(2),g[3]?de(3):null):null;
   case 'con_iva':case 'con_iva_al':return masIva(de(2),g[3]?de(3):null);
   case 'iva_dentro':{const p=g[3]?de(3).p?de(3).v:0:13,b=de(2);if(!p||p>30||b.p||b.v<(b.m?1:100))return null;const x=ivaDentro(b.v,p,m,n,l);return {...sale(x.texto,...x.resultados),pide:true};}
   case 'horas_dias':{const a=de(2),b=de(3),c=de(4);if(a.p||b.p||a.plata||b.plata||!precio(c)||(/^\S+ (?:dias|days)/.test(t.slice(t.indexOf('#')))?b.v:a.v)>24||Math.max(a.v,b.v)>31)return null;const v=c2(a.v*b.v*c.v);return {...sale(`${n(a.v)} × ${n(b.v)} × ${m(c.v)} = ${m(v)}.`,v),pide:true};}
   case 'add_iva':return de(2).p&&!de(3).p?masIva(de(3),de(2)):null;
   case 'mas_parte':{if(!de(3).p)break;const v=parte(de(3),de(2));return v===null?null:sale(`${m(de(2).v)} + ${n(de(3).v)} % (${m(v)}) = ${m(de(2).v+v)}.`,v,de(2).v+v);}
   case 'rebaja_de':return rebaja(de(2),de(3));
   case 'rebaja_dan':return de(3).p&&pide?rebaja(de(3),de(2)):null;
   case 'menos_parte':if(!de(3).p)break;/* «80 mil con 10 %»: more or less? */if(/ (?:con|with) (?:el |un |a )?#\d$/.test(g[0]))return null;return rebaja(de(3),de(2));
   case 'suma':{if(!grandes(ns)||!pide&&!/[+]|\bmas\b|\bplus\b|\bsum|\badd\b/.test(t))return null;const v=c2(ns.reduce((a,q)=>a+q.v,0));return sale(`${ns.map(q=>m(q.v)).join(' + ')} = ${m(v)}.`,v);}
   /* «30 mil - 40 mil», alone, is a range. */case 'resta':{const a=de(2),b=de(3);if(!grandes(ns)||a.v<b.v||!pide&&/ - /.test(t))return null;const v=c2(a.v-b.v);return sale(`${m(a.v)} − ${m(b.v)} = ${m(v)}.`,v);}
   case 'entre':case 'somos':case 'paga_entre':{const a=k!=='somos'?de(2):de(3),b=k!=='somos'?de(3):de(2);if(a.p||b.p||!entero(b)||b.v<2||b.v>100||a.v<=b.v)return null;const v=Math.round(a.v/b.v*100)/100,justo=Math.abs(v*b.v-a.v)<.001;return sale(`${m(a.v)} ÷ ${n(b.v)} = ${m(v)}${justo?'':es?', redondeado':', rounded'}.`,v);}
  }
 }
 return null;
}
