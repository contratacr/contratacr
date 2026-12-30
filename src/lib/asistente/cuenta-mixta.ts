/**
 * AN ACCOUNT IN TWO CURRENCIES, OR CHANGED AFTER IT WAS PUT IN COLONES (round 123). «Pintura $200 y mano de obra 80 000 colones, todo a 500»; «quite el
 * transporte», «hágale 10 % de descuento», «agregue $50 de cableado» after the conversion. Every message since the account began is read piece by piece
 * and the whole account is done again with the rate they said. One piece that is not understood = null, and the others answer: never a total that
 * leaves something out. Pure; nothing is saved.
 */
import {conTildes} from '@/lib/asistente/documento-en-curso';
type L='es'|'en';type Linea={que:string;n:number;v:number;usd:boolean};
type Estado={lineas:Linea[];tasa:number;pct:number;monto:{v:number;usd:boolean}|null;iva:boolean;adelanto:number;a:'crc'|'usd'|null;/** Something besides the first list and the conversion. */cambio:boolean;/** What the last message did. */hizo:boolean};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`"]/g,'').replace(/\s+/g,' ').trim();
const num=(x:string)=>Number(x.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'));
const N='\\d[\\d.,]*\\d|\\d',VERBO='(?:(?:y|and|ok|okay|bueno|ahora si|ahora|now|then|entonces|luego|diay|di|tambien|also|ah|oh|pero|but|mejor|actually|please|porfa|por favor) )*';
/** An amount, with its currency said. A bare number is of colones from ten thousand up, or from a thousand where the others are. */
const MONTO=`(?:\\$ ?(${N})( ?k)?(?: ?(?:usd|dolares|dollars))?|(${N})( ?k)? ?(?:usd|dolares|dolar|dollars?|bucks)|₡ ?(${N})( ?(?:mil|k|thousand))?(?: ?colones)?|(${N})( ?(?:mil|k|thousand))? ?(?:colones|colon|crc)|(${N})( ?mil)?)`;
const EN_MONTO=new RegExp(MONTO),TODO_MONTO=new RegExp(`^${MONTO}$`);
function monto(x:string,piso=10000):{v:number;usd:boolean}|null{
 const m=TODO_MONTO.exec(x.trim());if(!m)return null;
 if(m[1])return {v:num(m[1])*(m[2]?1000:1),usd:true};if(m[3])return {v:num(m[3])*(m[4]?1000:1),usd:true};
 if(m[5])return {v:num(m[5])*(m[6]?1000:1),usd:false};if(m[7])return {v:num(m[7])*(m[8]?1000:1),usd:false};
 const v=num(m[9]!)*(m[10]?1000:1);return v>=piso?{v,usd:false}:null;
}
const TASA='₡? ?(\\d{3}(?:[.,]\\d{1,2})?)(?![\\d%])(?: colones)?(?: (?:por|el|per|a|each|cada) (?:dolar|dollar))?';
/** «El tipo de cambio está a 505», «el dólar a 500», «at a rate of 510». */
const DICE_TASA=new RegExp(`(?:(?:con|al|a|at|using|use|usando|usa|use|with) )?(?:(?:un|el|the|an?|my banks?|mi) )*(?:tipo de cambio|cambio|exchange rate|rate|dolar|dollar)(?: (?:de cambio|del? (?:dia|hoy|banco)|today))?(?: (?:esta|es|is|at|de|of|a|en|son|pongalo|tomelo|cobrelo|calculelo|put it|to))*:? ${TASA}`);
const CONVIERTE=new RegExp(`(?:(?:pas[ea]\\w*|pong\\w*|convier\\w*|conviert\\w*|haga\\w*|dem\\w*|deme\\w*|muestr\\w*|quier\\w*|ocup\\w*|necesit\\w*|show|give|put|convert|make|turn|change|switch|do|i|need|want|can|could|you|puede|podria|me|lo|la|it|that|this|them|everything|todo|toda|eso|all|the|el|la|whole|thing|cotizacion|factura|quote|invoice|bill|cuenta|total|final|cuanto|cual|que|how|much|what|whats|is|es|seria|son|sale|queda|would|be|only|solo) )*(?:a|en|to|in|into) (colones|crc|dolares|dollars|usd)(?: (?:todo|total|all|please|porfa|por favor))*(?:,? (?:a|al|at|con|con el|using|use|usando|with|@) ${TASA})?`);
const SOLO_TASA=new RegExp(`^(?:(?:a|al|at|use|usa|con|es|its|it is|is|pongale|ponga|esta|esta a|digamos|say) )*${TASA}$`);
const IVA=/^(?:(?:add|agregu?\w*|sum\w*|pong\w*|con|with|include|incluy\w*|le|the|el|a|un|mas|plus|charge|cobr\w*|met\w*|tir\w*|ech\w*) )*(?:13 ?% )?(?:(?:de|del|of) )?(?:iva|vat|tax|sales tax|impuestos?)(?: (?:incluido|included))?(?: (?:del?|of|at|at the)? ?\(?13(?: ?%)?\)?)?$/,SIN_IVA=/^(?:sin|without|no|quit\w*|remove|take (?:off|out)) (?:(?:el|the) )?(?:iva|vat|tax|impuestos?)$/,TRECE=/^(?:(?:add|agregu?\w*|sum\w*|the|el) )*13 ?%$/;
const DESC_PCT=/^(?:(?:hag\w*|pong\w*|apli\w*|apply|give|de|deme|dele|un|una?|el|la|the|her|him|them|con|with|le|take|quit\w*|rebaj\w*|baj\w*|descuent\w*|descont\w*|menos|less|minus|discount|do) )*(\d{1,2}(?:[.,]\d)?) ?%(?: (?:de|del?|off|discount|descuento|rebaja|less|menos|total|the|al|a|on|whole thing|everything|all of it|a todo|it all))*$/,ES_DESC=/\b(?:descuent\w*|descont\w*|rebaj\w*|off|discount|menos|less|minus|quit\w*|baj\w*)\b/,DESC_TRAS=/^(?:(?:con|with|un|una|el|the|a|hag\w*|pong\w*|apli\w*|apply|give|le|de) )*(?:descuento|rebaja|discount) (?:(?:de|del|of) )?(?:un |el )?(\d{1,2}(?:[.,]\d)?) ?%$/;
const DESC_MONTO=new RegExp(`^(?:(?:con|with|un|una|el|the|a|hag\\w*|pong\\w*|apli\\w*|apply|give|le|de) )*(?:descuento|rebaja|discount) (?:(?:de|of) )?(?:un )?(${MONTO})$|^(?:(?:take|give|apply|with|a) )*(${MONTO}) (?:off|discount|de descuento|de rebaja)$`);
const ADELANTO=/^(?:(?:cuanto|cual|how|much|what|whats|seria|es|is|would|the|be|el|la|un|a|de|pide\w*|pid\w*|con|with|for) )*(?:(?:adelanto|anticipo|deposit|prima|advance)(?: (?:del?|of|es|seria|is|would be|a|un))* (\d{1,2}) ?%|(\d{1,2}) ?% (?:de )?(?:adelanto|anticipo|deposit|up ?front|advance|por adelantado|prima))$/;
const QUITA=/^(?:(?:me|le|can you|puede|please) )*(?:quit\w*|saqu\w*|elimin\w*|borr\w*|remov\w*|delet\w*|drop|take (?:out|off|away)|(?:deje|leave) (?:out|fuera|por fuera)|sin|without|minus|ya no va|no va|cancel\w*) (?:(?:el|la|los|las|the|lo|de|del|out|off|renglon|linea|line|item|for) )*([a-z][a-z ]{2,40}?)(?: (?:out|off|away|cost|line|porfa|por favor|please|ya no va|mejor))*$/;
const AGREGA=/^(?:(?:me|le|can you|puede|please|falto|olvide|i forgot|forgot) )*(?:agregu?\w*|anad\w*|sum\w*|pong\w*|incluy\w*|add|include|put|mas|plus|throw in|falta\w*)(?: (?:in|on))? (?:(?:el|la|los|las|the|una?|otr[oa]s?|also|tambien|another|an?) )*/;
/** The opening of the paper: nothing of the account. */
const ABRE=/^(?:(?:hola|hello|hi|hey|buenas|necesito|ocupo|quiero|haga\w*|hace|hacer|deme|make|need|i|a|an|me|una?|la|mi|my|the|can|could|you|puede|please|porfa|help|with|write|do|for|to|mae|con|esta|this|new|nueva) )*(?:cotizacion|cotiz\w*|proforma|presupuesto|factura|quote|estimate|invoice|bill|bid|cuenta)(?: (?:para|for) (?:(?:un|una|el|la|a|an|the|mi|my) )?(?:client[ea]?|customer|trabajo|job))?(?: (?:con|with|por|de|for|of|que|is|es|please|porfa))*$/,ABRE_Y=/^(?:(?:hola|hello|hi|hey|buenas|necesito|ocupo|quiero|haga\w*|deme|make|need|i|a|an|me|una?|la|mi|my|the|can|could|you|puede|please|porfa|help|with|write|hacer|por favor) )*(?:cotizacion|cotizar|coticeme|cotice|cotizame|proforma|presupuesto|factura|quote|estimate|invoice|bill|bid|cuenta)(?: (?:para|for) (?:(?:un|una|el|la|a|an|the|mi|my) )?(?:client[ea]?|customer))? ?(?:(?:con|with|por|de|for|of|que lleve|que tenga) )?/;
/** «…que al final no las quiso», «q lo hace el cliente»: why it goes. */
const POR_QUE=/(?<=\S) (?:(?:porque|xq|pq|ya que|because|cuz|cause|since) .*|(?:que|q) (?:al final|ya no|no l[oa]s?|l[oa]s? (?:hace|pone|compra|hago|bota|tiene)|eso l[oa]|el client[ea]).*|(?:he|she|they)(?:ll| will)? (?:do|does|did|has|have|dont|doesnt|didnt)\b.*)$/;
const NADA=/^(?:(?:ok|okay|gracias|thanks|thank you|please|porfa|por favor|listo|perfecto|perfect|great|bueno|ya|y|and|cuanto|cual|how much|what|whats|es|is|seria|would be|will|be|queda|quedaria|sale|da|it|that|the|el|la|new|nuevo|todo|all|total|final|en total|in total|now|ahora|entonces|then|so|eso|esa|son|me|al|her|him|de|give|deme|dame|with that|with|con eso|con|cotizacion|quote|factura|invoice|cuenta|again|otra vez|de nuevo|recalcul\w*|redo|everything|altogether|a) ?)*$/;
const RARO=/\b(?:mitad|half|entre|split|divid\w*|pag[oau]\w*|paid|abon\w*|debe\w*|owes?|cobr\w*|charge[sd]?|no|not|si|if|or|cada|each|per|hasta|about|como|casi|unos|unas|mas o menos|menos|antes|after|horas?|hours?|dias?|days?|mes|semana|week|month|adelant\w*|deposit|anticip\w*|descuent\w*|discount|iva|vat|tax|total|cambio|rate|cuanto|how|much|quit\w*|sin|without|ganancia|profit|costo|sobr\w*|vuelto)\b/;
const CADA='(?: (?:cada (?:un[oa]|una?)|cada|each|c/u|per (?:unit|piece)|apiece|la unidad|por (?:unidad|cada una?)))',POR_HORA='(?: (?:la|por|per|an|a|the|each|every|cada) (?:hora|hour|hr))';
const raices=(x:string)=>x.split(' ').filter(w=>w.length>2&&!/^(?:del?|los|las|the|for|una?|con|and|por|para)$/.test(w)).map(w=>w.replace(/(?:es|s)$/,'').slice(0,6));
const nombre=(x:string)=>x.replace(/^(?:(?:el|la|los|las|the|una?|por|for|de|del|of|y|and|an?|es|son|also|tambien) )+/,'').replace(/(?: (?:a|at|en|por|son|es|is|are|for|de|cuesta|vale|costs?|cost|sale|x|in|que))+$/,'').replace(/[:=-]+$/,'').trim();
const suyas=(k:Estado,x:string)=>{const r=raices(x);return r.length?k.lineas.filter(l=>{const y=raices(l.que);return r.every(w=>y.some(z=>z===w||w.length>3&&z.startsWith(w)||z.length>3&&w.startsWith(z)));}):[];};
function renglon(x0:string,piso:number):Linea|null{
 /* «Pintar 2 cuartos a 30000 cada uno»: the verb before the count. */const verbo=/^([a-z]{4,}(?:ar|er|ir|ing)) (?=\d{1,3} [a-z])/.exec(x0)?.[1]??'',x=verbo?x0.slice(verbo.length+1):x0;
 let m=new RegExp(`^(\\d{1,3}|una?|dos|tres|cuatro|cinco|seis|two|three|four|five|six) ([a-z][a-z ]{1,40}?),? (?:(a|at|de|x|for|por|en) )?(${MONTO})(${CADA}|${POR_HORA})?$`).exec(x);
 if(m){
  const n=Number(m[1])||({dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6} as Record<string,number>)[m[1]!]||1,v=monto(m[4]!,piso),que=nombre(m[2]!),cada=m.at(-1);
  /* «3 lámparas $75»: of each one, or of the three? Not known. */if(!v||RARO.test(que.replace(/\b(?:horas?|hours?)\b/,''))||n>1&&!cada&&!/^(?:a|at|x)$/.test(m[3]??''))return null;
  return {que:`${verbo?`${verbo} `:''}${n>1||verbo?`${n} ${que}`:que}`,n,v:v.v,usd:v.usd};
 }
 if(verbo)return null;
 m=new RegExp(`^([a-z][a-z /-]{1,45}?)[:=]? ?(${MONTO})$`).exec(x);
 if(m){const v=monto(m[2]!,piso),que=nombre(m[1]!);return v&&que.length>1&&!RARO.test(que)?{que,n:1,v:v.v,usd:v.usd}:null;}
 m=new RegExp(`^(${MONTO}) (?:(?:de|del|por|for|of|en|in|para|on) )?((?:(?:la|el|the) )?[a-z][a-z -]{1,40})$`).exec(x);
 if(m){const v=monto(m[1]!,piso),que=nombre(m.at(-1)!);return v&&que.length>1&&!RARO.test(que)?{que,n:1,v:v.v,usd:v.usd}:null;}
 return null;
}
function lee(k:Estado,texto:string,primero:boolean):boolean{
 let t=llano(texto).replace(/[¿?¡!]+/g,' ').replace(/(\d) ?(?:en|in) (?=colones|dolares|dollars|usd)/g,'$1 ').replace(/\bpor ?ciento\b|\bpercent\b/g,'%').replace(/\s+/g,' ').trim();
 k.hizo=false;
 const tasaDe=(x:string)=>{const v=num(x);if(v>=300&&v<=900){k.tasa=v;k.hizo=true;return true;}return false;};
 {const m=DICE_TASA.exec(t);if(m){if(!tasaDe(m[1]!))return false;t=`${t.slice(0,m.index)}, ${t.slice(m.index+m[0].length)}`;}}
 {const m=CONVIERTE.exec(t);if(m){k.a=/^(?:colones|crc)$/.test(m[1]!)?'crc':'usd';k.hizo=true;if(m[2]&&!tasaDe(m[2]))return false;t=`${t.slice(0,m.index)}, ${t.slice(m.index+m[0].length)}`;}}
 /* «Cotización: …», «invoice for design $250». */if(primero)t=t.replace(new RegExp(`${ABRE_Y.source}(?=[a-z\\d$₡:,])`),'').replace(/^ ?: ?/,'');
 const piezas=t.split(/,(?!\d{3}(?!\d))|[;\n:]|\.(?=\s|$)| (?:y|and|e|mas|plus|\+|&) (?=\S)/).map(x=>x.replace(new RegExp(`^${VERBO}`),'').replace(/(?: (?:please|porfa|por favor|gracias|thanks))+$/,'').replace(/^(?:mas|plus|\+) /,'').trim()).filter(Boolean);let quitando=false;
 for(const x of piezas){
  let m:RegExpExecArray|null;
  if(NADA.test(x)||primero&&ABRE.test(x)){if(!primero&&/\b(?:cuanto|how much|total)\b/.test(x))k.hizo=true;continue;}
  if((m=SOLO_TASA.exec(x))&&(piezas.length===1||k.a&&k.hizo)&&!primero){if(!tasaDe(m[1]!))return false;continue;}
  if(SIN_IVA.test(x)){k.iva=false;k.cambio=k.hizo=true;continue;}
  if(IVA.test(x)||TRECE.test(x)){k.iva=k.hizo=true;continue;}
  if((m=ADELANTO.exec(x))){k.adelanto=Number(m[1]??m[2]);k.cambio=k.hizo=true;continue;}
  if((m=DESC_TRAS.exec(x))||(m=DESC_PCT.exec(x))&&ES_DESC.test(x)){k.pct=num(m[1]!);k.monto=null;k.cambio=k.hizo=true;continue;}
  if((m=DESC_MONTO.exec(x))){const v=monto(EN_MONTO.exec(x)?.[0]??'');if(!v)return false;k.monto=v;k.pct=0;k.cambio=k.hizo=true;continue;}
  const fuera=primero?null:QUITA.exec(x.replace(POR_QUE,''))?.[1]??(quitando&&!/\d/.test(x)?nombre(x):null);
  if(fuera){if(/^(?:descuento|discount|rebaja)$/.test(fuera)){k.pct=0;k.monto=null;k.cambio=k.hizo=true;continue;}const s=suyas(k,fuera);if(s.length!==1||k.lineas.length<2)return false;k.lineas.splice(k.lineas.indexOf(s[0]!),1);k.cambio=k.hizo=quitando=true;continue;}
  quitando=false;
  /* «Agregue limpieza 7000», where the others are in colones and none in dollars is that big. */const piso=k.lineas.some(y=>!y.usd)&&!k.lineas.some(y=>y.usd&&y.v>=1000)?1000:10000,r=renglon(x.replace(AGREGA,''),piso)??renglon(x,piso);if(!r)return false;
  const que=r.que.replace(/^\d+ /,'').replace(/ (?:mejor|ahora|queda|now|instead)$/,''),toca=raices(que),cerca=k.lineas.filter(y=>raices(y.que).some(w=>toca.includes(w)));
  /* «La lavadora mejor en $350»: its price put right. «Agregue otra lavadora», or half a name: not known which. */
  if(!primero&&cerca.length&&!(/* «Add a fridge cleaning», with a window cleaning: another one. */AGREGA.test(x)&&!/\b(?:otr[oa]s?|another|more|extra)\b/.test(x)&&toca.some(w=>!k.lineas.some(y=>raices(y.que).includes(w))))){if(AGREGA.test(x)||cerca.length>1||r.n>1||cerca[0]!.n>1||suyas(k,que).length!==1)return false;Object.assign(cerca[0]!,{v:r.v,usd:r.usd});k.cambio=k.hizo=true;continue;}
  if(suyas(k,que).length)return false;
  k.lineas.push(r);if(!primero){k.cambio=true;k.hizo=true;}else k.hizo=true;
 }
 return true;
}
const cifra=(v:number,l:L)=>{const [e,d]=(Math.round(v*100)/100).toFixed(2).split('.') as [string,string];return `${e.replace(/\B(?=(\d{3})+$)/g,l==='es'?'.':',')}${d==='00'?'':`${l==='es'?',':'.'}${d}`}`;};
/** Whether it is worth reading: two amounts or a change, with dollars somewhere. Most messages stop here. */
const CON_DOLARES=/\$ ?\d|\d ?(?:usd|d[oó]lares|dollars?|bucks)\b/i,CON_MONTO=/[$₡] ?\d|\d ?(?:usd|d[oó]lares|dollars?|bucks|colones|crc|mil)\b/i;
export function cuentaMixta(texto:string,antes:readonly string[],l:L):string|null{
 if(texto.length>400)return null;const todo=[...antes,texto];if(!todo.some(x=>CON_DOLARES.test(x)))return null;
 const abre=todo.findLastIndex(x=>CON_MONTO.test(x)&&/\b(?:cotiz\w*|proforma|presupuesto|factura|quote|estimate|invoice|bid)\b/i.test(llano(x))),i=abre>=0?abre:todo.findIndex(x=>CON_MONTO.test(x));if(i<0||todo.length-i>12)return null;
 const k:Estado={lineas:[],tasa:0,pct:0,monto:null,iva:false,adelanto:0,a:null,cambio:false,hizo:false};
 for(const [j,x] of todo.slice(i).entries())if(x.length>400||!lee(k,x,!j)||!j&&!k.lineas.length)return null;
 if(!k.hizo||!k.lineas.length)return null;
 const es=l==='es',dos=k.lineas.some(x=>x.usd)&&k.lineas.some(x=>!x.usd),/* As they wrote it, with its accents. */plano=(x:string)=>[...x].map(c=>c.normalize('NFD')[0]!.toLowerCase()).join(''),escrito=todo.slice(i).join(' '),corrido=plano(escrito),may=(x:string)=>{const n=corrido.indexOf(x),y=conTildes(n<0?x:escrito.slice(n,n+x.length),l).replace(/([cs])ion(?!\p{L})/giu,(z,c:string)=>es?`${c}ión`:z);return y.charAt(0).toUpperCase()+y.slice(1);},en=(v:number,usd:boolean)=>`${usd?'$':'₡'}${cifra(usd?v:Math.round(v),l)}`;
 const detalle=(x:Linea)=>x.n>1?`${x.n} × ${en(x.v,x.usd)} = ${en(x.n*x.v,x.usd)}`:en(x.v,x.usd);
 /* Two currencies and no rate: each one apart, and the rate is asked. It is never put by us. */
 if(!k.tasa){
  if(!dos||k.pct||k.monto||k.iva||k.adelanto)return null;const s=(usd:boolean)=>en(k.lineas.filter(x=>x.usd===usd).reduce((a,x)=>a+x.n*x.v,0),usd);
  return [es?'Son dos monedas, así que las sumo aparte:':'There are two currencies, so I add them up apart:',...k.lineas.map(x=>`• ${may(x.que)}: ${detalle(x)}`),`Total: ${s(true)} + ${s(false)}`,es?'Para darle un solo total, ¿a cuánto quiere el tipo de cambio? Puede usar el de su banco.':'To give you one total, what exchange rate do you want to use? You can use your bank\'s.'].join('\n');
 }
 /* All in dollars, and only put in colones: a-colones.ts says it. */if(!dos&&!k.cambio)return null;
 if(!dos&&!k.a)return null;
 const aUsd=k.a==='usd',en1=(v:number,usd:boolean)=>usd===aUsd?v:aUsd?Math.round(v/k.tasa*100)/100:Math.round(v*k.tasa),m=(v:number)=>en(v,aUsd),r=(v:number)=>aUsd?Math.round(v*100)/100:Math.round(v);
 const suma=k.lineas.reduce((a,x)=>a+en1(x.n*x.v,x.usd),0),menos=k.pct?r(suma*k.pct/100):k.monto?en1(k.monto.v,k.monto.usd):0,base=suma-menos,iva=k.iva?r(base*.13):0,total=base+iva;if(!(base>0))return null;
 const varios=menos||iva,ade=k.adelanto?r(total*k.adelanto/100):0,pct=(x:number)=>`${cifra(x,l)}${es?' ':''}%`;
 return [`${es?aUsd?'Cuenta en dólares':'Cuenta en colones':aUsd?'The account in dollars':'The account in colones'}, ${es?'con el tipo de cambio de':'at the rate of'} ₡${cifra(k.tasa,l)}:`,
  ...k.lineas.map(x=>`• ${may(x.que)}: ${x.usd===aUsd?detalle(x):`${x.n>1?`${x.n} × `:''}${en(x.v,x.usd)} ${aUsd?'÷':'×'} ${cifra(k.tasa,l)} = ${m(en1(x.n*x.v,x.usd))}`}`),
  ...(varios?[`Subtotal: ${m(suma)}`]:[]),...(menos?[`${es?'Descuento':'Discount'}${k.pct?` (${pct(k.pct)})`:''}: −${m(menos)}`]:[]),...(iva?[`${es?'IVA':'VAT'} (${pct(13)}): ${m(iva)}`]:[]),
  `Total: ${m(total)}`,...(ade?[`${es?'Adelanto':'Deposit'} (${pct(k.adelanto)}): ${m(ade)}. ${es?'Queda':'Left'}: ${m(total-ade)}`]:[])].join('\n');
}
/** Their amounts are in the two currencies: no reader of one of them may convert the total. */
export const enDosMonedas=(dichos:readonly string[]):boolean=>{const t=dichos.map(llano).join(' . ');return CON_DOLARES.test(t)&&/₡ ?\d{1,3}(?:[.,]?\d{3})|\d{1,3}[.,]?\d{3} ?colones|\d ?(?:mil|k) colones|\b\d+ mil\b/.test(t);};
