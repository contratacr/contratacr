import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';

/**
 * WHAT THEY PUT RIGHT IS THE ONLY ONE THAT COUNTS (28-Dec-2026, round 104). «2 years… actually it was 3», «the paint is 55», «mejor del 6 al 13», «era cocinera, no
 * salonera»: every figure of an answer was checked against what they had said, and the one they took back had been said too. So a letter with the old date or a
 * total with the old price was given as good. Here each correction is read with the thing it is about; in a paper the code writes the new one over the old one, and
 * a sum with the old one is made again. Only when there is one thing it can be about; if not, nothing is touched. Pure.
 */
type L='es'|'en';
type Clase='plata'|'hora'|'fecha'|'cosa';
type Dato={v:number;/** «A 38», with no «mil». */con?:true;clase:Clase;/** The thing that is counted: «ano», «metro». */u:string;ws:string[];turno:number;/** «del 5 al 12»: the other end. */hasta?:number};
export type Corregido={viejo:number;nuevo:number;clase:Clase;u:string;viejoHasta?:number;nuevoHasta?:number;/** The message that put it right. */turno:number};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\u00a0/g,' ');
const N:Record<string,number>={un:1,una:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10,once:11,eleven:11,doce:12,twelve:12},num=(x:string)=>N[x]??Number(x.replace(',','.'));
const NUMERO=`(?:\\d{1,2}|${Object.keys(N).join('|')})`;
/** «9 y media», «8:30», «7 y cuarto»: the hour with its part. */
const HORA=new RegExp(`\\b(?:a las|a la|las|at|around|tipo) (${NUMERO})(?:[:.](\\d{2})| y (media|cuarto)| (half))?(?![\\d%]|[.,]\\d| ?(?:mil|k|colones|dolar|dollar|horas|hours|cada|each|por|percent|an?|per|and|plus)\\b)`,'g');
const FECHAS=/\b(?:del?|from|el|the)(?: the)? (\d{1,2})(?: de [a-z]+)? (?:al?|to|hasta el|until)(?: the)? (\d{1,2})(?!\d| ?(?:mil|k|%|horas?|hours?|metros?|anos?|years?|colones|dol))/g;
const UNIDAD:Record<string,string>={year:'ano',anito:'ano',yr:'ano',month:'mes',mese:'mes',week:'semana',day:'dia',hour:'hora',hr:'hora',meter:'metro',mt:'metro',foot:'pie',feet:'pie'};
const raiz=(w:string)=>{const x=w.replace(/s$/,'');return (UNIDAD[x]??UNIDAD[x.replace(/e$/,'')]??x.replace(/e$/,'')).slice(0,7);};
const TIEMPO=/^(?:ano|mes|semana|dia|hora)$/,NO_COSA=/^(?:mil|colones|colon|dolare?s?|dollars?|bucks|usd|crc|por|percent|ciento|cada|each|and|para|for|the|los|las|del|con|with|que|menos|mas|more|less|ahora|now|solo|only|sorry|perdon|please|favor|todo|total|nada|mejor|instead)$/;
const VACIAS=new Set('para este esta esto eso esos esas that this with como pero cada each they were fueron eran seran seria serian actually sorry perdon mejor wait espere digo equivoque quise decir mean meant make cobro charge cuesta vale cost costs total ahora solo only bueno siga entonces tambien final hice hago trabaje worked work realidad'.split(' '));
const claves=(x:string)=>x.split(/[^a-z]+/).filter(w=>w.length>3&&!VACIAS.has(w)&&!NO_COSA.test(w)).map(w=>w.slice(0,5));
const trozos=(x:string)=>{const out:{x:string;i:number}[]=[];let i=0;for(const m of x.matchAll(/(?:[,.](?!\d)|[;:\n](?!\d))|(?<!\b(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|hundred))\s(?:y|and|mas|plus)\s(?!medi[oa]\b|cuarto\b|a half\b)/g)){out.push({x:x.slice(i,m.index),i});i=m.index!+m[0].length;}out.push({x:x.slice(i),i});return out;};
const NEGADO=/\b(?:no|not|y no|en vez de|instead of)(?: (?:eran|son|era))? $/,NIEGA=new RegExp(`\\b(?:no|not|en vez de|instead of)(?: (?:eran|son|era))? (${NUMERO}|\\d+)(?: mil)?(?![\\d.,]*\\d| (?!mil)[a-z]{3,})`);
/** What is counted in a message, with its thing and the words that go next to it. */
function datosDe(texto:string,turno:number):Dato[]{
 let t=llano(texto).replace(/(?<!\d)[2-8]\d{3}[ -]?\d{4}(?!\d)/g,x=>' '.repeat(x.length)).replace(new RegExp(`\\b(${NUMERO}) ((?:horas?|dias?|metros?|semanas?|anos?|hours?|days?|weeks?|years?) )?(?:y medi[oa]|and a half)(?![a-z])`,'g'),(todo,a:string,u:string|undefined,i:number,de:string)=>/\b(?:a las?|las|at) $/.test(de.slice(0,i))?todo:`${num(a)}.5 ${u??''}`);const out:Dato[]=[];
 const tapa=(m:RegExpMatchArray)=>{t=t.slice(0,m.index)+' '.repeat(m[0].length)+t.slice(m.index!+m[0].length);};
 for(const m of [...t.matchAll(FECHAS)]){out.push({v:Number(m[1]),hasta:Number(m[2]),clase:'fecha',u:'',ws:[],turno});tapa(m);}
 for(const m of [...t.matchAll(HORA)]){if(num(m[1]!)>24)continue;out.push({v:num(m[1]!)+(m[2]?Number(m[2])/60:m[3]==='media'||m[4]?.5:m[3]?.25:0),clase:'hora',u:'',ws:[],turno});tapa(m);}
 for(const p of trozos(t))for(const n of numerosDichos(p.x)){
  const v=n.valores[0]!,despues=p.x.slice(n.end),s=p.x.slice(n.index,n.end);if(/^(?:un[oa]?|an?|one)$/.test(s)||/^\s*(?:%|por ?ciento|percent)/.test(despues)||v>=2&&v<=31&&/^ de (?:ene|feb|mar|abr|may|jun|jul|ago|se[pt]|oct|nov|dic)/.test(despues))continue;
  const plata=n.monto||/[$₡]\s?$/.test(p.x.slice(0,n.index))||/^\s*(?:colones|dolar\w*|dollars?|bucks|usd)\b/.test(despues),w=/^ ?([a-z]{3,})/.exec(despues)?.[1],u=!plata&&w&&!NO_COSA.test(w)?raiz(w):'';
  /* «2021»: a year of the calendar is no money. */if(/^(?:19|20)\d{2}$/.test(s))continue;
  /* «No 14», «not two»: the one they take back, said again. */if(/\b(?:phone|telefono|celular|cedula|cel|whatsapp)\b/.test(p.x)||NEGADO.test(p.x.slice(0,n.index)))continue;
  out.push({v,...(!plata&&/\b(?:a|en|at|por|for) $/.test(p.x.slice(0,n.index))?{con:true as const}:{}),clase:plata?'plata':'cosa',u,ws:claves(p.x.replace(s,' ')).filter(k=>!u||!(w&&k===w.slice(0,5))),turno});}
 return out;
}
const CLARA=/^(?:(?:ah|ay|oh|ok|bueno|y) )?no\b(?! (?:se|tengo|hay|le|me|lo|la|es que)\b)|\b(?:perdon|disculpe|sorry|equivoque|equivocad[oa]|quise decir|(?<!le )digo(?! (?:al?|que)\b)|corrijo|correccion|corrige|actually|i mean|i meant|wait|espere|mentira|en realidad|mejor|make it|make that|al final|instead|en vez de)\b/;
const SE_REPITE=new RegExp(`^(?:[a-z]+ ){0,4}?(?:son|eran|fueron|seran|serian|somos|is|are|was|were|its)(?: (?:solo|solamente|only|just|ahora|now|a|en|at))* (?:[$₡]? ?\\d|${NUMERO} )`);
const SE_AGREGA=/(?<!nada )\bmas\b(?! bien)|\b(?:otr[oa]s?|tambien|ademas|also|another|other|extra|more|too|plus|luego|despues|antes|before|then|sum[ae]\w*|agreg\w*|add)\b/;
/** Everything they put right, in order: «20, no, 25, sorry 30» is one, from 20 to 30. */
export function losCorregidos(suyo:readonly string[]):{cs:Corregido[];/** What counts now. */vivos:readonly Dato[]}{
 const vivos:Dato[]=[],cs:Corregido[]=[];
 suyo.forEach((x,i)=>{
  const t=llano(x).replace(/[¿¡?!"]/g,' ').replace(/\s+/g,' ').trim(),ds=datosDe(x,i),clara=CLARA.test(t),repite=SE_REPITE.test(t.replace(/^.*?, ?(?=(?:son|somos|fueron) )/,''));
  for(const d of ds){
   const quien=((clara||repite)&&!SE_AGREGA.test(t)&&i&&ds.length<=2?(()=>{
    const antes=vivos.filter(o=>o.turno<i),uno=(ys:Dato[])=>ys.length===1?ys[0]!:null,comparte=(ys:Dato[])=>ys.filter(o=>o.ws.some(w=>d.ws.includes(w))),cerca=(ys:Dato[])=>ys.filter(o=>d.v<=o.v*3&&o.v<=d.v*3);
    /* «Three years, not two»: they say which one it was. */const dicho=NIEGA.exec(t),era=dicho?uno(antes.filter(o=>o.v===num(dicho[1]!)||o.clase==='plata'&&o.v===num(dicho[1]!)*1000)):null;if(era&&(era.clase===d.clase||!d.u))return era;
    if(d.clase==='fecha'||d.clase==='hora')return clara?uno(antes.filter(o=>o.clase===d.clase)):null;
    const plata=antes.filter(o=>o.clase==='plata');
    if(d.clase==='plata')return uno(comparte(cerca(plata)))??(clara&&!d.ws.length?uno(cerca(plata)):null);
    /* «Las llantas son 4», «the paint is 55», «el martes fueron 6»: the word says which one. A bare «a 38», of 35 mil, is thousands. */if(!d.u){const cosas=antes.filter(o=>o.u&&d.ws.some(w=>w.slice(0,4)===o.u.slice(0,4)));if(cosas.length&&!d.con)return uno(cosas);
     const enMiles=d.con?uno(comparte(plata.filter(o=>o.v>=1000&&d.v>=10&&d.v*1000<=o.v*3&&o.v<=d.v*3000))):null;if(enMiles){d.v*=1000;return enMiles;}
     return uno(comparte(antes.filter(o=>(o.clase==='cosa'&&!o.u||o.clase==='plata')&&d.v<=o.v*3&&o.v<=d.v*3)))??(clara&&!d.ws.length&&d.v<=12?uno(cerca(antes.filter(o=>o.clase==='cosa'))):null);}
    const iguales=antes.filter(o=>o.clase==='cosa'&&o.u===d.u);
    /* «Actually 2 years in a hotel»: another job, and not the years of the first one. */if((!clara||TIEMPO.test(d.u))&&d.ws.length&&!comparte(iguales).length)return null;
    return uno(comparte(iguales))??uno(iguales);})():null);
   if(quien){const k=cs.find(c=>c.nuevo===quien.v&&c.clase===quien.clase&&c.u===quien.u);
    if(quien.v!==d.v||quien.hasta!==d.hasta){if(k){k.nuevo=d.v;k.nuevoHasta=d.hasta;k.turno=i;}else cs.push({turno:i,viejo:quien.v,nuevo:d.v,clase:quien.clase,u:quien.u,viejoHasta:quien.hasta,nuevoHasta:d.hasta});}
    Object.assign(quien,{v:d.v,hasta:d.hasta,turno:i});}
   else vivos.push(d);
  }
 });
 /* Said of something else that still counts: it is not an old one. */return {cs:cs.filter(c=>(c.viejo!==c.nuevo||c.viejoHasta!==c.nuevoHasta)&&!vivos.some(o=>o.v===c.viejo&&o.clase===c.clase&&(o.clase!=='cosa'||o.u===c.u)&&o.hasta===c.viejoHasta)),vivos};
}
const hora=(v:number)=>`${Math.floor(v)}${v%1?`:${String(Math.round(v%1*60)).padStart(2,'0')}`:''}`;
/** A paper with the old one: the new one goes in its place. `quedan`: it could not be written over, and the model has to. */
export function conLoCorregido(papel:string,cs:readonly Corregido[],cifra:(v:number)=>string):{texto:string;quedan:Corregido[]}{
 let t=papel;const quedan:Corregido[]=[];
 for(const c of cs){
  const ll=llano(t);if(ll.length!==t.length){quedan.push(...(datosDe(t,0).some(d=>d.clase===c.clase&&d.v===c.viejo&&d.u===c.u)?[c]:[]));continue;}
  const donde:{i:number;f:number;v:number}[]=[];let hayNuevo=false;
  if(c.clase==='fecha'){for(const m of ll.matchAll(FECHAS)){const a=Number(m[1]),b=Number(m[2]);if(a===c.nuevo&&b===c.nuevoHasta)hayNuevo=true;else if(a===c.viejo&&b===c.viejoHasta){const i=m.index!+m[0].search(/\d/),j=m.index!+m[0].lastIndexOf(m[2]!);t=t.slice(0,i)+c.nuevo+t.slice(i+m[1]!.length,j)+c.nuevoHasta+t.slice(j+m[2]!.length);break;}}continue;}
  if(c.clase==='hora')for(const m of ll.matchAll(HORA)){const v=num(m[1]!)+(m[2]?Number(m[2])/60:m[3]==='media'||m[4]?.5:m[3]?.25:0),i=m.index!+m[0].search(new RegExp(`(?<= )${m[1]}`));if(v===c.nuevo)hayNuevo=true;else if(v===c.viejo)donde.push({i,f:m.index!+m[0].length,v});}
  else for(const n of numerosDichos(t)){const fin=n.end-(/[.,]+$/.exec(t.slice(n.index,n.end))?.[0].length??0),v=n.valores[0]!,w=/^ ?([a-z]{3,})/.exec(ll.slice(fin))?.[1],es=c.clase==='plata'||!c.u&&(!w||NO_COSA.test(w)||TIEMPO.test(raiz(w)))||!!w&&raiz(w)===c.u;if(!es)continue;if(v===c.nuevo)hayNuevo=true;else if(v===c.viejo)donde.push({i:n.index,f:fin,v});}
  if(hayNuevo||!donde.length)continue;
  if(donde.length>1||c.nuevo===1||c.viejo===1){quedan.push(c);continue;}
  const {i,f}=donde[0]!,nuevo=c.clase==='hora'?hora(c.nuevo):c.clase==='plata'?/\b(?:mil|k)$/i.test(t.slice(i,f))&&c.nuevo%1000===0?`${c.nuevo/1000}${t.slice(i,f).replace(/^[\d.,]+/,'')}`:cifra(c.nuevo):String(c.nuevo).replace('.',/[₡]|\b(?:de|la|el)\b/.test(ll)?',':'.');
  t=t.slice(0,i)+nuevo+t.slice(f);
 }
 return {texto:t,quedan};
}
/** What they told, with each correction in its place and without the message that made it: whoever adds up reads one figure for each thing. */
export function conCambiosPuestos(dichos:readonly string[]):string[]{
 const {cs}=losCorregidos(dichos),xs=[...dichos];
 for(const c of cs){const ys=xs.map((x,j)=>j<c.turno&&x?conLoCorregido(x,[c],String).texto:x);if(ys.filter((y,j)=>y!==xs[j]).length!==1)continue;ys.forEach((y,j)=>{xs[j]=y;});
  /* The rest of that message stays: «uno no vino, somos 2; ¿cuánto es?». */if(numerosDichos(dichos[c.turno]!).length<=2)xs[c.turno]=/\b(?:cuanto|total|how much|iva|tax|descuento|discount)\b/.test(llano(dichos[c.turno]!))?dichos[c.turno]!.replace(/[^,.;]*\d[^,.;]*[,.;]?/,' ').trim():'';}
 return xs;
}
/** A sum made with the one they took back, and without the new one. `usados`: the numbers of its operations. */
export const sumaConLoViejo=(usados:readonly number[],cs:readonly Corregido[]):Corregido|null=>cs.find(c=>(c.clase==='plata'||c.clase==='cosa')&&usados.includes(c.viejo)&&!usados.includes(c.nuevo))??null;
/** «4 por 5 y medio», worked out as 4 × 5: the half they said was left out. Not next to a 5 said by itself. */
export function sinSuMedio(usados:readonly number[],suyo:readonly string[]):number|null{
 const t=suyo.map(llano).join(' . '),ms=[...t.matchAll(new RegExp(`(?<!\\b(?:las?|at) )\\b(${NUMERO})(?: [a-z]+)? (?:y medi[oa]|and a half)(?! (?:millon|mil\\b))`,'g'))].filter(m=>!/ (?:mil|millon(?:es)?|thousand|million) /.test(m[0])).map(m=>num(m[1]!));
 return ms.find(v=>usados.includes(v)&&!usados.includes(v+.5)&&!usados.includes(.5)&&!usados.includes(1.5)&&(t.match(new RegExp(`(?<![\\d.,])${v}(?![\\d.,]*\\d)`,'g'))??[]).length<=1)??null;
}
/** «Cuánto es si son 2 sillones y un colchón», and the sum has one of each: how many they said just now, of a line that has its price. */
export function cantidadSinUsar(ops:readonly string[],suyo:readonly string[]):{n:number;que:string}|null{
 const u=llano(suyo.at(-1)??'');const nums=ops.map(o=>(o.match(/\d+(?:\.\d+)?/g)??[]).map(Number));if(suyo.length<2||!ops.length||!/\b(?:cuanto|total|how much|suma)\b/.test(u))return null;
 const antes=suyo.slice(0,-1).map(llano).filter(x=>/\d/.test(x)).join(' . ');
 for(const m of u.matchAll(new RegExp(`(?<![\\d.,$₡])\\b(${NUMERO}) ([a-z]{4,})`,'g'))){const n=num(m[1]!),r=raiz(m[2]!);if(n<2||NO_COSA.test(m[2]!)||TIEMPO.test(r)||/^(?:person|gente|peopl|vec|veces|time|pago|cuota)/.test(r)||!new RegExp(`\\b${r.slice(0,5)}`).test(antes))continue;
  if(!nums.some(ns=>ns.includes(n)||ns.some(v=>v>12&&ns.filter(y=>y===v).length>=n)))return {n,que:m[2]!};}
 return null;
}

/** What must not be in the paper: «no ponga el salario», «era cocinera, no salonera». */
const SIN=/\b(?:no|sin) (?:me |le |lo )?(?:ponga\w*|digan?|mencionen?|incluyan?|agreguen?|escriban?)(?: (?:nada de|lo de|lo del|el|la|los|las|mi|su|del?))* ([a-z]{4,})|\b(?:dont|do not) (?:put|say|mention|include|write|add)(?: (?:anything about|about|the|my|his|her|their|any))* ([a-z]{3,})|\b(?:leave out|take out|without) (?:the|my|his|her|their) ([a-z]{3,})/g;
const NO_ERA=/\b(?:era|eran|fui|soy|es|was|am|im|is|de|como|as)(?: an?| una?)? ([a-z]{5,}),? (?:y |and )?(?:no|not)(?: (?:de|como|era|as|an?|una?))* ([a-z]{5,})\b/g;
const PAGA=/^(?:salari|sueldo|salary|pago|wage|pay)/,VAGO=/^(?:motivo|razon|reason|nada|esto|eso|tanto|mucho|anything|that|this|name|nombre|mejor|cosas|todo|here|aqui|donde|when|cuando|porque|because|que|why|estoy|soy|tengo|ninguno|ninguna|termine|tax|taxes|vat|iva|mentira|which|where|trabajo|worked)$/;
export function loQueNoVa(suyo:readonly string[]):{que:string;re:RegExp}[]{
 const out:{que:string;re:RegExp;i:number}[]=[],ts=suyo.map(x=>llano(x));
 ts.forEach((t,i)=>{
  for(const m of t.matchAll(SIN)){const w=(m[1]??m[2]??m[3])!;if(VAGO.test(w)||/\b(?:actually no|keep|dejelo|mejor si)\b/.test(t.slice(m.index)))continue;const r=w.slice(0,Math.max(4,Math.min(6,w.length-1)));out.push({que:w,i,re:PAGA.test(w)?/\b(?:salari\w*|sueldo|salary|wages?|gana(?:ndo)?|earn\w*|devenga\w*)\b|[₡$] ?\d/:/^(?:edad|age)$/.test(w)?/\bedad\b|\bage\b|\b\d{2} years? old\b|\btengo \d{2} anos\b/:new RegExp(w.length<=4?`\\b${w}s?\\b`:`\\b${r}`)});}
  for(const m of t.matchAll(NO_ERA)){if(m[1]!.slice(0,5)!==m[2]!.slice(0,5)&&!/\d/.test(m[0])&&!VAGO.test(m[2]!)&&(/^(?:era|eran|fui|soy|es|was|am|im|is)\b/.test(m[0])||/,/.test(m[0])))out.push({que:m[2]!,i,re:new RegExp(`\\b${m[2]!.slice(0,Math.max(5,m[2]!.length-1))}`)});}
 });
 return out.filter(o=>!ts.slice(o.i+1).some(t=>o.re.test(t)&&/\b(?:si|mejor|ponga\w*|agregue\w*|yes|put|add|include)\b/.test(t)&&!/\b(?:no|sin|dont|not|without)\b/.test(t))).map(({que,re})=>({que,re}));
}
/** The sentences of the paper that have it. */
export const conLoQueNoVa=(ps:readonly string[],suyo:readonly string[]):{que:string;trozos:string[]}[]=>loQueNoVa(suyo).map(o=>({que:o.que,trozos:ps.filter(x=>o.re.test(llano(x)))})).filter(o=>o.trozos.length>0);
/** For the request to the model, only in the chats that have one. */
export function reglaDeCorregidos(suyo:readonly string[],l:L):string{
 const {cs}=losCorregidos(suyo),de=(c:Corregido,v:number,h?:number)=>c.clase==='hora'?hora(v):h!==undefined?`${v}-${h}`:String(v),xs=cs.slice(0,4).map(c=>`${de(c,c.viejo,c.viejoHasta)} -> ${de(c,c.nuevo,c.nuevoHasta)}`),no=loQueNoVa(suyo).slice(0,4).map(o=>`"${o.que}"`);
 return `${xs.length?l==='es'?`\n- La persona corrigió estos datos: ${xs.join('; ')}. Use solo el nuevo, en el texto y en las cuentas.`:`\n- They corrected these: ${xs.join('; ')}. Use only the new one, in the text and in the sums.`:''}${no.length?l==='es'?`\n- Pidió que esto no vaya en el texto: ${no.join(', ')}.`:`\n- They asked to leave this out of the text: ${no.join(', ')}.`:''}`;
}
/** «Era cocinera, no salonera»: what they were not says nothing of a job they lacked. */
export const sinLoQueNoEra=(x:string):string=>x.replace(/(?<=(?<!\p{L})(?:era|fui|soy|de|como|was|am|i'm|as)(?: \p{L}+){1,4}),? (?:y |and )?(?:no|not)(?: (?:de|como|an?|as|una?))? \p{L}{5,}(?=\s*(?:[.,;!]|$))/giu,(m)=>/,/.test(m)?'':m);
