import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enCifras} from '@/lib/asistente/documento-y-montos';
/**
 * A SPLIT THAT IS NOT EQUAL, SAID WITH WORDS (27-Dec-2026, round 90). «Their house is twice as big» was split in halves, and «one of us used it two more
 * days for 60 more» took the 60 out of the total. Here each number needs its place: how much it is, how many they are, who has double or who had
 * something apart. With one of those not sure, one thing is asked and no figure is given. null = the split is an equal one, or there is none. Pure.
 */
type L='es'|'en';
export type Desigual={texto:string;/** One question, with its two answers. */chips?:string[];falta?:boolean};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const N:Record<string,number>={un:1,una:1,uno:1,one:1,a:1,an:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10},C='(\\d{1,2}|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten)',num=(w:string)=>N[w]??Number(w);
const GENTE='(?:casas?|houses?|homes?|famil\\w*|personas?|people|amig[oa]s|friends|vecin[oa]s|neighbou{0,1}rs|roommates|companer[oa]s|herman[oa]s|siblings|brothers|sisters|parejas|couples|apartamentos|apartments|households|adultos|adults)';
const REPARTE=new RegExp(`\\b(?:repart\\w*|divid\\w*|split\\w*|shar(?:e|ed|ing)|a medias|entre (?:los |las |nosotros )?(?:${C}|mi|ambos)|between (?:the |us )?(?:${C}|me|my|us|both)|somos ${C}|we are ${C}|were ${C}|${C} (?:of us|de nosotr[oa]s)|nos toca|me toca|le toca|cada (?:uno|quien) (?:pone|paga)|alquilamos .* entre)\\b`);
const CUANTOS=[new RegExp(`\\b(?:somos|eramos|fuimos|seremos|vamos|we are|we were|were|there are) (?:solo |only |como |just )?${C}\\b(?! (?:dias?|days?|noches?|nights?|horas?|hours?|mil|dol|col))`),new RegExp(`\\b${C} (?:of us|de nosotros somos)\\b`),new RegExp(`\\b(?:entre|between|among) (?:los |las |the |nosotros |us )?${C}\\b(?! (?:mil|dias?|days?|noches?|nights?|horas?|hours?|dol|col|dollars|bucks|meses|months|cuotas|pagos))`),new RegExp(`\\b${C} ${GENTE}\\b`),new RegExp(`\\b${C} ways\\b`)];
const DOS=/\b(?:(?:mi|my) \w+ (?:y yo|and i|and me)|(?:me|i|yo) (?:and|y) (?:my|mi) \w+|entre (?:mi \w+ y yo|yo y mi \w+|ambos|los dos)|con (?:mi|el|la) (?:vecin[oa]|herman[oa]|prim[oa]|amig[oa]|novi[oa]|espos[oa]|compa\w*|cunad[oa])|with my (?:neighbou{0,1}r|brother|sister|friend|roommate|cousin|partner|wife|husband|boyfriend|girlfriend)|the two of us|(?:nosotros|los) dos|both of us|us two)\b/;
/** Double, triple or half of a size, a use or a part. Never of a price, a bed or an advance. */
const VEZ='(doble|triple|mitad|twice|double|three times|tres veces|half)';
const PESO=new RegExp(`\\b(?:(?:es|son|mide|miden|tiene|tienen|tengo|tenemos|ocupa\\w*|usa\\w*|uso|gast\\w*|consum\\w*|com(?:e|o|en|io)|toma\\w*|lleva\\w*|pone|ponen|pongo|paga|pagan|pago|gana|ganan|gano) (?:como |casi )?(?:el |la )${VEZ}(?! (?:cama|precio))|(?:is|are|was|has|have|uses?|used|takes?|gets?|eats?|drinks?|earns?|makes?|pays?|consumes?|about|like) (?:about |like |almost )?(?:the )?${VEZ}(?: as (?:big|large|long|wide|much|many|tall|heavy)| (?:the|of|our|my|what|size)|(?= *(?:[.,;!?]|$)))|(?:el )${VEZ} de (?:grande|larg[oa]|anch[oa]|gente|personas|metros)|la ${VEZ} de (?:grande|larg[oa]|anch[oa])|${VEZ} as (?:big|large|long|wide|much|many)|${VEZ} the size)\\b`);
const DIA='(?:dias?|noches?|days?|nights?)',DIAS=new RegExp(`\\b(?:se quedo|me quede|se quedaron|estuvo|estuve|fue|fui|vino|vine|llego|uso|use|stayed|came|was there|used it|was here|slept)(?: \\w+){0,2} (?:(?:solo |only |just )?(?:for |por )?(?:la mitad de|half(?: of)?) (?:(?:los|las|the|del) )?(?:${DIA}|tiempo|time|semana|week|estadia|stay|trip|viaje)|${C}(?: ${DIA})? (?:de|of) (?:(?:los|las|the) )?${C}(?: ${DIA})?)\\b`);
const FRACCION=new RegExp(`(?<![\\p{L}\\d])${C}(?: \\p{L}+)? (?:de|of)(?: (?:los|las|the))? ${C}(?= ${DIA})`,'iu');
const NO_PESO=/\b(?:cuest\w*|cobr\w*|vale|valia|cost\w*|charg\w*|double (?:bed|room|check|door)|cama|cuarto doble|adelant\w*|up ?front|half (?:now|price|day)|medio dia|descuento|discount)\b/;
/** «Pone la mitad» is of the total or of a share: not known here. */const MITAD=/\b(?:mitad de (?:grande|larg[oa]|anch[oa]|gente|personas|metros)|(?:es|mide|son|miden) la mitad de (?:la|el|l[oa]s)|half (?:the size|as (?:big|large|long|wide|much|many)))\b/;
const COSA='(?:casa|cuarto|habitacion|lado|parte|lote|local|apartamento|apto|terreno|finca|pared|tapia|techo|house|home|side|part|half|room|bedroom|place|lot|yard|apartment|unit|roof|wall|property|piece|section)';
const YO=new RegExp(`\\b(?:la mia|el mio|lo mio|mine|ours|la nuestra|el nuestro|(?:mi|my|our|nuestr[oa]) ${COSA}|yo|i|we|nosotros|tengo|tenemos|gasto|uso|ocupo|pongo|gano|pago|como)\\b(?!s? de)`),OTRO=/\b(?:(?:el|la|lo) de (?:ell[oa]s?|el|mi|la|los|don|dona)|(?:el|la) del|(?:la|el) (?:otr[oa]|suy[oa]|vecin[oa])|ell[oa]s?|theirs|their|his|hers?|he|she|they|the other|(?:mi|my) (?!casa|cuarto|lado|parte|lote|local|apart|terreno|finca|house|home|side|part|half|room|bedroom|place|lot|yard|unit|roof|wall|property)\w+)\b/,PLURAL=/^\W*(?:(?:y|and|pero|but) )*(?:ell[oa]s|they|los otros|the others|dos de|two of)\b/;
type Quien='yo'|'otro'|'?';
type Peso={i:number;paga:boolean;k:number;q:Quien;plural:boolean;/** Fewer days than the others. */dias?:{de:number;en:number}};
const deQuien=(antes:string):Quien=>OTRO.test(antes)||/\bel\s*$/.test(antes)?'otro':YO.test(antes)?'yo':'?';
const PIDE=/\b(?:cuant[oa]s?|cual|total|how much|whats?|and (?:me|him|her|them|the (?:others?|rest))|y (?:yo|el|ella|ellos|los demas|el resto)|toca|cada (?:un[oa]|quien|cual)|each|the rest|everyone else|los demas|divid\w*|split|repart\w*)\b/;
const AJENO=/\b(?:cotiz\w*|quote|proforma|client[ea]s?|customers?|escrib\w*|mensaje|message|write|text (?:him|her|them)|dig(?:a|ale|anle)|tell (?:him|her|them)|curriculum|resume|busc\w*|looking for|recomiend\w*|recommend\w*|ley|law|legal|contrato|contract|sueldos?|salarios?|salary|wages?|aguinaldo|pension|herencia|inheritance|receta|recipe|porciones|servings|tazas?|cups?)\b/;
/** Something apart that only one of them had. */
const TUVO='(?:se (?:lo )?(?:quedo|llevo|tomo|comio)|(?:lo |la )?(?:uso|manejo|pidio|tomo|comio|llevo|consumio|ocupo|quiso|tuvo|dejo|alquilo)|me (?:quede|lleve|tome|comi)|use|maneje|pedi|tome|comi|lleve|consumi|ocupe|quise|tuve|stayed|used|drove|ordered|had|drank|ate|took|kept|wanted|rented|got|needed)';
const UNO=/\b(?:un[oa] de (?:nosotros|nosotras|ell[oa]s|los)|one of (?:us|them)|only one|sol[oa] un[oa]|^un[oa]|^one|(?:mi|my) (?:herman[oa]|prim[oa]|amig[oa]|cunad[oa]|suegr[oa]|ti[oa]|mama|papa|novi[oa]|espos[oa]|vecin[oa]|companer[oa]|sobrin[oa]|hij[oa]|brother|sister|cousin|friend|roommate|uncle|aunt|mom|dad|boyfriend|girlfriend|wife|husband|neighbou{0,1}r|son|daughter|buddy)|she|he|ella|el)\b/,VARIOS=new RegExp(`\\b${C} (?:of us|of them|de nosotros|de ellos|de nosotras|de ellas)\\b`);
const MAS='(?:mas|extra|adicional(?:es)?|aparte|more|additional|on top)',INCLUIDO=/\b(?:ya (?:van?|estan?|viene[n]?) (?:incluid\w*|dentro|ahi)|(?:ya )?incluid[oa]s?|included|already in|of (?:that|those|it) (?:was|were|is)|de es[oe]s?(?= #)|part of (?:it|that|the total))\b/,APARTE=/\b(?:aparte|on top|ademas|not included|no (?:esta[n]?|van?|viene[n]?) inclu\w*|separate)\b/;
const EL_TOTAL=/\b(?:en total|total|in all|in total|altogether|en todo|por todo)\b/;
/** No sure place for it: it is asked, once. */
export const PREGUNTAS={
 total:{es:'¿Cuánto es en total lo que van a repartir? Escríbamelo en un solo monto, por ejemplo "320 mil en total".',en:'How much is it in all, what you are splitting? Write it as one amount, for example "320 in total".'},
 cuantos:{es:'¿Entre cuántas personas o casas lo reparten?',en:'How many people or houses are splitting it?'},
 partes:{es:'¿Qué parte le toca a cada quien? Por ejemplo: "somos 3 y uno gasta el doble".',en:'What share does each one have? For example: "we are 3 and one uses twice as much".'},
} satisfies Record<string,Record<L,string>>;
export const EXTRA_APARTE:Record<L,string>={es:'Va aparte del total',en:'It is on top of the total'},EXTRA_DENTRO:Record<L,string>={es:'Ya va incluido en el total',en:'It is included in the total'};
/** «Two of us, 80 more»: between the two, or each. */
const ENTRE_ELLOS:Record<L,string>={es:'Es entre todos ellos',en:'It is between them'},CADA_UNO:Record<L,string>={es:'Es ese monto cada uno',en:'It is that much each'};
/** «Juan pays double»: of what each of the others pays, or of an equal part. */const SI_DOBLE:Record<L,string>={es:'Sí, comparado con cada uno de los otros',en:'Yes, compared with each of the others'},PAGA=/\b(?:pone[n]?|pongo|paga[n]?|pago|pays?)\b/;
type Monto={v:number;i:number;total:boolean;extra:boolean};
/** The message with each number as «#60», and the ones that are money. */
export function leer(x:string,i:number):{t:string;ms:Monto[];raro:boolean}{
 let r='',p=0;const ns=numerosDichos(x);for(const n of ns){r+=`${x.slice(p,n.index)} #${n.valores[0]} `;p=n.end;}
 const t=llano(r+x.slice(p)).replace(/[₡$]/g,' ').replace(/(#\d+(?:\.\d+)?) (?:colon(?:es)?|dolar(?:es)?|dollars?|bucks|usd|crc)\b/g,'$1').replace(/ +/g,' ').replace(/ ([,.;:!?%])/g,'$1').trim(),ms:Monto[]=[];let raro=false;
 for(const m of t.matchAll(/#(\d+(?:\.\d+)?)(%| ?por ?ciento| percent)?/g)){
  const v=Number(m[1]),tras=t.slice(m.index+m[0].length).trim(),antes=t.slice(0,m.index).trim(),dinero=ns.some(n=>(n.monto||/^ ?(?:colon(?:es)?|d[oó]lar(?:es)?|dollars?|bucks|usd|crc)\b/i.test(x.slice(n.end)))&&n.valores[0]===v);
  if(m[2]){raro=true;continue;}
  if(v===1||new RegExp(`^(?:(?:extra|mas|more|full|whole) )?(?:dias?|days?|noches?|nights?|horas?|hours?|semanas?|weeks?|meses|months?|anos?|years?|metros?|m2|meters?|cuartos?|rooms?|bedrooms?|veces|times|ways|of us|of them|de nosotr[oa]s|de ell[oa]s|${GENTE})\\b`).test(tras)||!dinero&&v<=60&&(/\b(?:somos|eramos|fuimos|we are|were|entre|between|among)(?: (?:los|las|the|us|nosotros|solo|only))?$/.test(antes)||!antes&&!tras))continue;
  if(!dinero&&v<20){raro=true;continue;}
  if(/^(?:(?:cada|each|per|por|a|an|la|el|al) (?:noche|night|dia|day|persona|person|hora|hour|mes|month|un[oa]|quien|casa)|each|cada)\b/.test(tras)){raro=true;continue;}
  ms.push({v,i,total:EL_TOTAL.test(t),extra:new RegExp(`^${MAS}\\b`).test(tras)||/\b(?:extra|adicional|additional|another|otr[oa]s|aparte)(?: (?:de|of))?$/.test(antes)});
 }
 return {t,ms,raro};
}
function cuantosSon(x:string):number|null{const t=llano(x);if(/^\d{1,2}$/.test(t)&&+t>1)return +t;const sin=t.replace(new RegExp(`\\b${C} (?:of (?:us|them)|de (?:nosotr|ell)[oa]s) (?=${TUVO})`),' ');for(const r of CUANTOS){const m=r.exec(sin);if(m){const v=num(m[1]!);if(v>1&&v<=60)return v;}}return cuantosNombrados(t)??(DOS.test(t)?2:null);}
/** «Mi hermano, mi prima y yo», «me, my sister and my cousin»: they are counted. */
function cuantosNombrados(t:string):number|null{
 const P='(?:mi|my) [a-z]+',m=new RegExp(`\\b${P}(?:, ${P})* (?:y|and) (?:yo|i|me)\\b|\\b(?:yo|i|me), ${P}(?:, ${P})*,? (?:y|and) ${P}\\b`).exec(t);return m?(m[0].match(/\b(?:mi|my) /g)??[]).length+1:null;
}
/** «Four of us rented a car»: who they all are, when nothing else says how many. */
const SUJETO=new RegExp(`\\b${C} (?:of us|de nosotros|de nosotras)\\b`);
export function repartoDesigual(todos:readonly string[],l:L):Desigual|null{
 const d=calcula(todos,l);if(!d?.dado)return d;const {dado,...r}=d;
 return r.falta?r:{...r,texto:`${r.texto}\n${l==='es'?`Falta restar los ${dado} que ya dieron: réstelos de la parte de quien los dio.`:`The ${dado} already given is not taken off yet: take it off the part of whoever gave it.`}`};
}
function calcula(todos:readonly string[],l:L):(Desigual&{dado?:string})|null{
 const es=l==='es',ventana=todos.slice(-8),ultimo=llano(ventana.at(-1)??'');if(!ultimo||ultimo.length>260)return null;
 // Where this split begins: the last message with an amount and how many they are, or the first one that speaks of splitting.
 const completa=ventana.findLastIndex((x,i)=>cuantosSon(x)!==null&&leer(x,i).ms.length>0&&!/^\d{1,2}$/.test(x.trim())),primera=ventana.findIndex(x=>REPARTE.test(llano(x)));
 let desde=completa>=0?completa:primera;if(desde<0)return null;
 if(completa>0&&PESO.test(llano(ventana[completa-1]!))&&!leer(ventana[completa-1]!,0).ms.length)desde--;
 const xs=ventana.slice(desde),ts=xs.map(llano),junto=ts.join(' . ');if(!REPARTE.test(junto)&&!DOS.test(junto)&&!cuantosSon(junto)||AJENO.test(junto))return null;
 const /* «2 of the 4 nights» is no money. */leidos=xs.map((x,i)=>leer(DIAS.test(ts[i]!)?x.replace(FRACCION,' '):x,i)),toca=(i:number)=>i===xs.length-1||PIDE.test(ultimo)&&ultimo.split(' ').length<=14;
 // WHO HAS DOUBLE, AND WHO HAD SOMETHING APART.
 const pesos:Peso[]=ts.flatMap((t,i)=>{const m=DIAS.test(t)?null:PESO.exec(t);if(!m||NO_PESO.test(t)||/\b(?:mitad|half)\b/.test(m[0])&&!MITAD.test(t))return [];const w=m.slice(1).find(Boolean)!,clausula=t.slice(0,m.index).split(/[,.;]| (?:y|and|pero|but|so) (?=(?:la|el|mi|my|his|her|their|our|one|un[oa]|yo|i|they|ellos|she|he|the)\b)/).at(-1)!,cabeza=`${clausula} ${/^(?:tengo|tenemos|gasto|uso|ocupo|pongo|gano|pago|como)\b/.exec(m[0])?.[0]??''}`;return [{i,paga:PAGA.test(m[0]),k:/^(?:doble|twice|double)$/.test(w)?2:/^(?:mitad|half)$/.test(w)?.5:3,q:deQuien(cabeza),plural:PLURAL.test(cabeza)}];});
 /* «Mi prima solo se quedó la mitad de los días», «she stayed 2 of the 4 nights». */const dias=ts.flatMap((t,i)=>{const m=DIAS.exec(t);if(!m)return [];const k=m[1]?num(m[1])/num(m[2]!):.5;return k>0&&k<1?[{i,k,de:m[1]?num(m[1]):0,en:m[1]?num(m[2]!):0,q:deQuien(t.slice(0,m.index).split(/[,.;]/).at(-1)!)}]:[];});
 for(const d of dias)if(!pesos.some(p=>p.i===d.i))pesos.push({i:d.i,dias:{de:d.de,en:d.en},paga:false,k:d.k,q:/\b(?:yo|i|me quede)\b/.test(ts[d.i]!)&&d.q!=='otro'?'yo':d.q,plural:PLURAL.test(ts[d.i]!)});
 /* «No, el triple», alone. */if(pesos.length)ts.forEach((t,i)=>{const m=/^(?:(?:no|perdon|sorry|digo|mejor|actually|wait|es|its|it is) )+(?:el |la )?(doble|triple|twice|double|three times)$/.exec(t.replace(/[.,!]/g,''));if(m&&i>pesos[0]!.i)pesos.push({i,paga:pesos.at(-1)!.paga,k:/^(?:doble|twice|double)$/.test(m[1]!)?2:3,q:'?',plural:false});});
 const extras=leidos.flatMap((r,i)=>{const m=r.ms.length===1||r.ms.some(y=>y.extra)?r.ms.find(y=>y.extra)??r.ms[0]!:null;if(!m||pesos.some(p=>p.i===i))return [];const t=r.t,uno=UNO.exec(t.replace(/#1\b/g,l==='es'?'uno':'one')),yo=/\b(?:yo|i|me (?:quede|lleve|tome|comi))\b/.test(t)&&!/\b(?:uno|one)\b/.test(t),nombre=/(?:^|[,.;]\s*|\s)(?!(?:Yo|Uno|Una|One|El|La|Los|Las|The|We|I|Somos|Son|It|Fue|Cena|Dinner|Total)\b)\p{Lu}\p{Ll}{2,}\s+(?=\p{Ll})/u.test(xs[i]!),hizo=new RegExp(`\\b${TUVO}\\b`).test(t);
  return hizo&&(uno||yo||nombre||VARIOS.test(ts[i]!))&&(m.extra||i>0||r.ms.length>1)&&!/\b(?:ya (?:puso|pago|dio)|already (?:paid|put|gave))\b/.test(t)?[{i,x:m,yo:yo&&!uno,varios:num(VARIOS.exec(ts[i]!)?.[1]??'1')}]:[];});
 /* «Ana already gave me 10000»: a payment, not another total. */const dados=leidos.flatMap((r,i)=>i>0&&r.ms.length===1&&/\b(?:ya (?:me |nos )?(?:puso|pago|dio|deposito)|already (?:paid|put|gave|sent))\b/.test(ts[i]!)?r.ms:[]);
 const T0=leidos.flatMap(r=>r.ms).filter(m=>!extras.some(e=>e.x===m)&&!dados.includes(m)),corrige=(i:number)=>i>0&&/^(?:(?:ah|ay|oh) )?(?:no\b|perdon|sorry|digo|mejor|actually|wait|mentira|en realidad|al final|son|its|it was|fueron)/.test(ts[i]!);
 const marcado=T0.findLast(m=>m.total)??(T0.length>1&&corrige(T0.at(-1)!.i)?T0.at(-1):undefined),T=marcado??(T0.length===1?T0[0]:undefined);
 const cs=xs.map((x,i)=>({v:cuantosSon(x),i})).filter(c=>c.v!==null);if(!cs.length){const i=ts.findIndex((t,j)=>SUJETO.test(t)&&!extras.some(e=>e.i===j)&&!dias.some(d=>d.i===j));if(i>=0)cs.push({v:num(SUJETO.exec(ts[i]!)![1]!),i});}
 const distintos=new Set(cs.map(c=>c.v)),n=distintos.size===1?cs[0]!.v!:distintos.size>1&&(corrige(cs.at(-1)!.i)||/^\d{1,2}$/.test(ts[cs.at(-1)!.i]!))?cs.at(-1)!.v!:null;
 const falta=(k:keyof typeof PREGUNTAS):Desigual=>({texto:PREGUNTAS[k][l],falta:true});
 if(!pesos.length&&!extras.length)return xs.length===1&&n&&!T0.length&&!/\d/.test(ultimo)&&/^(?:(?:hola|hi|hello|vamos a|queremos|tenemos que|we (?:want to|need to|are|will)|were|quiero|i want to) )*(?:repart|divid|split)\w*\b/.test(ultimo)&&/\b(?:costo|gasto|cuenta|recibo|precio|pago|cost|bill|price|expense|rent)\b/.test(ultimo)?falta('total'):null;
 const ultimoDato=Math.max(...pesos.map(p=>p.i),...extras.map(e=>e.i),...T0.map(m=>m.i),...cs.map(c=>c.i));if(!toca(ultimoDato)&&!INCLUIDO.test(ultimo)&&!APARTE.test(ultimo)&&ultimo!==llano(ENTRE_ELLOS[l])&&ultimo!==llano(CADA_UNO[l])&&ultimo!==llano(SI_DOBLE[l]))return null;
 if(pesos.length&&extras.length)return falta('partes');
 const crudo=llano(xs.join(' ')),usd=/\$|\b(?:dolar\w*|dollars?|bucks|usd)\b/.test(crudo),crc=/₡|\bcolon(?:es)?\b/.test(crudo);if(usd&&crc)return null;
 if(!n)return falta('cuantos');if(!T||leidos.some(r=>r.raro)&&!marcado)return falta('total');
 const M=(v:number)=>usd||crc||es&&T.v>=100?enCifras(usd?Math.round(v*100)/100:Math.round(v),usd,l):(Math.round(v*100)/100).toLocaleString('en-US',{maximumFractionDigits:2});
 const dado=dados.length===1?{dado:M(dados[0]!.v)}:{};
 if(pesos.length){
  /* «No, el triple»: of the same one. */const p=pesos.at(-1)!,conQuien=pesos.filter(y=>y.q!=='?'),q=conQuien.at(-1)?.q??'?';if(new Set(conQuien.map(y=>y.q)).size>1||pesos.length>1&&!corrige(p.i)&&new Set(pesos.map(y=>y.k)).size>1||p.plural&&n>2)return falta('partes');
  if(p.paga&&!ts.includes(llano(SI_DOBLE[l])))return {texto:es?`¿Pone ${p.k===2?'el doble':'el triple'} de lo que pone cada uno de los otros?`:`Is that ${p.k===2?'twice':'three times'} what each of the others pays?`,chips:[SI_DOBLE[l]],falta:true};
  if(p.dias){
   const {de,en:cuantos}=p.dias,igual=es?`Si reparten por igual, sin contar los días, son ${M(T.v/n)} cada uno.`:`Split equally, without counting the days, it is ${M(T.v/n)} each.`;
   /* «1 de las 3 noches»: by the nights of each one, so that no figure is rounded on the way. */if(de){const suma=[...Array(n-1).fill(cuantos),de] as number[],todas=suma.reduce((a,b)=>a+b,0),una=T.v/todas,A=M(una*de),B=M(una*cuantos);
    return {...dado,texto:es?`Si reparten por días: ${suma.join(' + ')} = ${todas} entre todos. ${M(T.v)} ÷ ${todas} = ${M(una)} por cada día de cada quien.\n${q==='yo'?'Usted pone':'Quien estuvo menos días pone'} ${A}. ${n===2?`La otra persona pone ${B}.`:`Cada uno de los otros ${n-1} pone ${B}.`}\n${igual}`:`If you split it by days: ${suma.join(' + ')} = ${todas} among everyone. ${M(T.v)} ÷ ${todas} = ${M(una)} for each day of each person.\n${q==='yo'?'You pay':'The one who was there fewer days pays'} ${A}. ${n===2?`The other person pays ${B}.`:`Each of the other ${n-1} pays ${B}.`}\n${igual}`};}
   const partes=p.k+n-1,una=T.v/partes,A=M(una*p.k),B=M(una),f=(v:number)=>{const y=String(Math.round(v*100)/100);return es?y.replace('.',','):y;},demas=n-1;
   return {...dado,texto:es?`Si reparten por días, son ${f(partes)} partes: ${demas} ${demas===1?'completa':'completas'} y ${f(p.k)} de quien estuvo menos. ${M(T.v)} ÷ ${f(partes)} = ${B} por parte.\n${q==='yo'?'Usted pone':'Quien estuvo menos días pone'} ${A}. ${demas===1?`La otra persona pone ${B}.`:`Cada uno de los otros ${demas} pone ${B}.`}\n${igual}`
    :`If you split it by days, it is ${f(partes)} shares: ${demas} full ${demas===1?'one':'ones'} and ${f(p.k)} for the one who was there less. ${M(T.v)} ÷ ${f(partes)} = ${B} a share.\n${q==='yo'?'You pay':'The one who was there fewer days pays'} ${A}. ${demas===1?`The other person pays ${B}.`:`Each of the other ${demas} pays ${B}.`}\n${igual}`};
  }
  const [suyo,resto]=p.k<1?[1,2]:[p.k,1],partes=suyo+resto*(n-1),una=T.v/partes,A=M(una*suyo),B=M(una*resto),nombre=es?p.k===2?'el doble':p.k===3?'el triple':'la mitad':p.k===2?'double':p.k===3?'triple':'half',cuenta=`${[suyo,...Array(n-1).fill(resto)].join(' + ')} = ${partes}`;
  const primeraLinea=es?`Repartido según esa diferencia, son ${partes} partes (${cuenta}): ${M(T.v)} ÷ ${partes} = ${M(una)} por parte.`:`Split by that difference, it is ${partes} shares (${cuenta}): ${M(T.v)} ÷ ${partes} = ${M(una)} a share.`;
  if(n===2&&q!=='?'){const mio=q==='yo'?A:B,otro=q==='yo'?B:A;return {...dado,texto:`${primeraLinea}\n${es?`A usted le tocan ${mio} y a la otra parte ${otro}.`:`Your part is ${mio} and the other side's is ${otro}.`}`};}
  const demas=n-1;return {...dado,texto:`${primeraLinea}\n${es?`${q==='yo'?`Usted, con ${nombre}, pone`:`Quien tiene ${nombre} pone`} ${A}. ${demas===1?`La otra parte pone ${B}.`:`Cada uno de los otros ${demas} pone ${B}.`}`:`${q==='yo'?`You, with ${nombre}, pay`:`The one with ${nombre} pays`} ${A}. ${demas===1?`The other side pays ${B}.`:`Each of the other ${demas} pays ${B}.`}`}`};
 }
 const e=extras.at(-1)!;if(extras.length>1&&!corrige(e.i))return falta('partes');if(e.x===T)return null;if(e.varios>=n)return falta('partes');
 const despues=leidos.slice(e.i).map(r=>r.t).join(' . '),dentro=INCLUIDO.test(despues)&&!/\b(?:no|not) (?:\w+ )?inclu/.test(despues),aparte=!dentro&&(e.x.extra||APARTE.test(despues));
 if(!dentro&&!aparte)return {texto:es?`¿Esos ${M(e.x.v)} van aparte de los ${M(T.v)}, o ya están incluidos?`:`Are those ${M(e.x.v)} on top of the ${M(T.v)}, or already included in it?`,chips:[EXTRA_APARTE[l],EXTRA_DENTRO[l]],falta:true};
 const k=e.varios,cu=llano(CADA_UNO[l]),en=llano(ENTRE_ELLOS[l]),dijo=ts.findLast((t,i)=>i>=e.i&&(t===cu||t===en))??(k>1&&/\b(?:cada un[oa]|each)\b/.test(ts[e.i]!)?cu:null);
 if(k>1&&!dijo)return {texto:es?`¿Esos ${M(e.x.v)} son entre los ${k}, o ${M(e.x.v)} cada uno?`:`Are those ${M(e.x.v)} between the ${k} of them, or ${M(e.x.v)} each?`,chips:[ENTRE_ELLOS[l],CADA_UNO[l]],falta:true};
 const suyo=dijo===cu?e.x.v:e.x.v/k,comun=dentro?T.v-suyo*k:T.v;if(comun<=0)return falta('total');
 const cada=comun/n,otros=n-k,previa=dentro?`${M(T.v)} − ${M(suyo*k)} = ${M(comun)}. `:'';
 return {texto:es?`Lo de todos: ${previa}${M(comun)} ÷ ${n} = ${M(cada)} cada uno.\n${e.yo?'Usted pone además lo que fue solo suyo':k>1?`Los ${k} del gasto aparte lo ponen además`:'Quien tuvo el gasto aparte lo pone además'}: ${M(cada)} + ${M(suyo)} = ${M(cada+suyo)}${k>1?es?' cada uno':' each':''}.\n${otros===1?`La otra persona pone ${M(cada)}.`:`Los otros ${otros} ponen ${M(cada)} cada uno.`}`:`What is of everyone: ${previa}${M(comun)} ÷ ${n} = ${M(cada)} each.\n${e.yo?'You also pay what was only yours':k>1?`The ${k} who had the extra also pay it`:'The one who had the extra also pays it'}: ${M(cada)} + ${M(suyo)} = ${M(cada+suyo)}${k>1?es?' cada uno':' each':''}.\n${otros===1?`The other person pays ${M(cada)}.`:`The other ${otros} pay ${M(cada)} each.`}`};
}
