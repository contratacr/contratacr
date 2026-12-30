import {sinComillas} from '@/lib/asistente/plegar';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {unaVezLeido,unaVezConTodo,unaVezPorTexto} from '@/lib/asistente/una-vez';

/**
 * WHAT THEY PUT RIGHT IS THE ONLY ONE THAT COUNTS (28-Dec-2026, round 104). «2 years… actually it was 3», «the paint is 55», «mejor del 6 al 13», «era cocinera, no
 * salonera»: every figure of an answer was checked against what they had said, and the one they took back had been said too. So a letter with the old date or a
 * total with the old price was given as good. Here each correction is read with the thing it is about; in a paper the code writes the new one over the old one, and
 * a sum with the old one is made again. Only when there is one thing it can be about; if not, nothing is touched. Pure.
 */
type L='es'|'en';
type Clase='plata'|'hora'|'fecha'|'cosa';
type Dato={/** What tells it from another number that is the same: its coin, morning or afternoon, the word before it, its month. */d?:string;v:number;/** «A 38», with no «mil». */con?:true;clase:Clase;/** The thing that is counted: «ano», «metro». */u:string;ws:string[];turno:number;/** «del 5 al 12»: the other end. */hasta?:number};
export type Corregido={/** `Dato.d` of the old one and of the new one. */d?:string;dn?:string;/** The old number was said more than once: never written over by the code. */doble?:true;viejo:number;nuevo:number;clase:Clase;u:string;viejoHasta?:number;nuevoHasta?:number;/** The message that put it right. */turno:number};
const llano=unaVezPorTexto((x:string)=>sinComillas(x).replace(/\u00a0/g,' '),200);
const N:Record<string,number>={un:1,una:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10,once:11,eleven:11,doce:12,twelve:12},num=(x:string)=>N[x]??Number(x.replace(',','.'));
const NUMERO=`(?:\\d{1,2}|${Object.keys(N).join('|')})`;
/** «9 y media», «8:30», «7 y cuarto»: the hour with its part. */
const HORA=new RegExp(`\\b(?:(?:a las|a la|las|at|around|tipo) |(?=\\d{1,2}(?::\\d{2})? ?[ap]\\.? ?m\\b))(${NUMERO})(?:[:.](\\d{2})| y (media|cuarto)| (half))?(?![\\d%]|[.,]\\d| ?(?:mil|k|colones|dolar|dollar|horas|hours|cada|each|por|percent|an?(?!\\. ?m)|per|and|plus)\\b)`,'g');
/** Morning or afternoon, right after an hour. */const parteDelDia=(x:string)=>/^ ?(?:a\. ?m|am\b|de la manana|in the morning)/.test(x)?'am':/^ ?(?:p\. ?m|pm\b|de la (?:tarde|noche)|in the (?:afternoon|evening)|at night)/.test(x)?'pm':'';
const MES_ES='enero|febrero|marzo|abril|mayo|junio|julio|agosto|se(?:p|)tiembre|octubre|noviembre|diciembre',MES_EN='january|february|march|april|may|june|july|august|september|october|november|december',MES=`${MES_ES}|${MES_EN}`,DIAS='lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const susMeses=(x:string)=>(x.match(new RegExp(`\\b(?:${MES})\\b`,'g'))??[]).join(' ');
const moneda=(antes:string,despues:string)=>/\$\s?$/.test(antes)||/^\s*(?:dolar\w*|dollars?|bucks|usd)\b/.test(despues)?'$':/₡\s?$/.test(antes)||/^\s*(?:mil )?(?:colones|crc)\b/.test(despues)?'₡':'';
const palabraDeAntes=(x:string)=>/([a-z]{3,}) $/.exec(x)?.[1]??'';
const FECHAS=/\b(?:del?|from|el|the)(?: the)? (\d{1,2})(?: de [a-z]+)? (?:al?|to|hasta el|until)(?: the)? (\d{1,2})(?!\d| ?(?:mil|k|%|horas?|hours?|metros?|anos?|years?|colones|dol))/g;
const UNIDAD:Record<string,string>={year:'ano',anito:'ano',yr:'ano',month:'mes',mese:'mes',week:'semana',day:'dia',hour:'hora',hr:'hora',meter:'metro',mt:'metro',foot:'pie',feet:'pie'};
const raiz=(w:string)=>{const x=w.replace(/s$/,'');return (UNIDAD[x]??UNIDAD[x.replace(/e$/,'')]??x.replace(/e$/,'')).slice(0,7);};
const TIEMPO=/^(?:ano|mes|semana|dia|hora)$/,NO_COSA=/^(?:mil|colones|colon|dolare?s?|dollars?|bucks|usd|crc|por|percent|ciento|cada|each|and|para|for|the|los|las|del|con|with|que|menos|mas|more|less|ahora|now|solo|only|sorry|perdon|please|favor|todo|total|nada|mejor|instead)$/;
const VACIAS=new Set('para este esta esto eso esos esas that this with como pero cada each they were fueron eran seran seria serian actually sorry perdon mejor wait olvido pongale ponga espere digo equivoque quise decir mean meant make cobro charge cuesta vale cost costs total ahora solo only bueno siga entonces tambien final somos seremos hice hago trabaje worked work realidad'.split(' '));
const claves=(x:string)=>x.split(/[^a-z]+/).filter(w=>w.length>3&&!VACIAS.has(w)&&!NO_COSA.test(w)).map(w=>w.slice(0,5));
const trozos=(x:string)=>{const out:{x:string;i:number}[]=[];let i=0;for(const m of x.matchAll(/(?:[,.](?!\d)|[;:\n](?!\d))|(?<!\b(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|hundred))\s(?:y|and|mas|plus)\s(?!medi[oa]\b|cuarto\b|a half\b)/g)){out.push({x:x.slice(i,m.index),i});i=m.index!+m[0].length;}out.push({x:x.slice(i),i});return out;};
const NEGADO=/\b(?:no|not|y no|en vez de|instead of)(?: (?:eran|son|era))? [$₡]?$/,NIEGA=new RegExp(`\\b(?:no|not|en vez de|instead of)(?: (?:eran|son|era))? [$₡]?(${NUMERO}|\\d+)(?: mil)?(?![\\d.,]*\\d| (?!mil)[a-z]{3,})`);
/** What is counted in a message, with its thing and the words that go next to it. */
const datosDe=(texto:string,turno:number):Dato[]=>datosLeidos(texto).map(d=>({...d,turno}));
const datosLeidos=unaVezLeido((texto:string):Dato[]=>{const turno=0;
 let t=llano(texto).replace(/(?<!\d)[2-8]\d{3}[ -]?\d{4}(?!\d)/g,x=>' '.repeat(x.length)).replace(new RegExp(`\\b(${NUMERO}) ((?:horas?|dias?|metros?|semanas?|anos?|hours?|days?|weeks?|years?) )?(?:y medi[oa]|and a half)(?![a-z])`,'g'),(todo,a:string,u:string|undefined,i:number,de:string)=>/\b(?:a las?|las|at) $/.test(de.slice(0,i))?todo:`${num(a)}.5 ${u??''}`);const out:Dato[]=[];
 const tapa=(m:RegExpMatchArray)=>{t=t.slice(0,m.index)+' '.repeat(m[0].length)+t.slice(m.index!+m[0].length);};
 for(const m of [...t.matchAll(FECHAS)]){out.push({d:susMeses(m[0]+/^ de [a-z]+/.exec(t.slice(m.index!+m[0].length))?.[0]),v:Number(m[1]),hasta:Number(m[2]),clase:'fecha',u:'',ws:[],turno});tapa(m);}
 for(const m of [...t.matchAll(HORA)]){if(num(m[1]!)>24)continue;out.push({d:parteDelDia(t.slice(m.index!+m[0].length)),v:num(m[1]!)+(m[2]?Number(m[2])/60:m[3]==='media'||m[4]?.5:m[3]?.25:0),clase:'hora',u:'',ws:[],turno});tapa(m);}
 for(const p of trozos(t))for(const n of numerosDichos(p.x)){
  const v=n.valores[0]!,despues=p.x.slice(n.end),s=p.x.slice(n.index,n.end);if(/^(?:un[oa]?|an?|one)$/.test(s)||/^\s*(?:%|por ?ciento|percent)/.test(despues)||v>=2&&v<=31&&/^ de (?:ene|feb|mar|abr|may|jun|jul|ago|se[pt]|oct|nov|dic)/.test(despues)||new RegExp(`\\b(?:${MES_EN})(?: the)? $`).test(p.x.slice(0,n.index)))continue;
  const plata=n.monto||/[$₡]\s?$/.test(p.x.slice(0,n.index))||/^\s*(?:colones|dolar\w*|dollars?|bucks|usd)\b/.test(despues),w=/^ ?([a-z]{3,})/.exec(despues)?.[1],u=!plata&&w&&!NO_COSA.test(w)?raiz(w):'';
  /* «Es el 12»: a day, and not how many. */if(!plata&&!u&&/\b(?:el|the) $/.test(p.x.slice(0,n.index)))continue;
  /* «2021»: a year of the calendar is no money. */if(/^(?:19|20)\d{2}$/.test(s))continue;
  /* «No 14», «not two»: the one they take back, said again. */if(/\b(?:phone|telefono|celular|cedula|cel|whatsapp)\b/.test(p.x)||NEGADO.test(p.x.slice(0,n.index)))continue;
  out.push({d:plata?moneda(p.x.slice(0,n.index),despues):u?'':palabraDeAntes(p.x.slice(0,n.index)),v,...(!plata&&/\b(?:a|en|at|por|for) $/.test(p.x.slice(0,n.index))?{con:true as const}:{}),clase:plata?'plata':'cosa',u,ws:claves(p.x.replace(s,' ')).filter(k=>!u||!(w&&k===w.slice(0,5))),turno});}
 return out;
},200);
const CLARA=/^(?:(?:ah|ay|oh|ok|bueno|y) )?no\b(?! (?:se|tengo|hay|le|me|lo|la|es que)\b)|\b(?:perdon|disculpe|sorry|equivoque|equivocad[oa]|quise decir|(?<!le )digo(?! (?:al?|que)\b)|corrijo|correccion|corrige|actually|i mean|i meant|wait|espere|mentira|en realidad|mejor|cambi(?:el[oa]|e)|make it|make that|al final|instead|en vez de)\b/;
const SE_REPITE=new RegExp(`^(?:[a-z]+ ){0,4}?(?:ser|be|es|era|fue|son|eran|fueron|seran|serian|somos|is|are|was|were|its)(?: (?:solo|solamente|only|just|ahora|now|a|en|at))* (?:[$₡]? ?\\d|${NUMERO} )`);
const SE_AGREGA=/(?<!nada )\bmas\b(?! bien)|\b(?:otr[oa]s?|tambien|ademas|also|another|other|extra|more|too|plus|luego|despues|antes|before|then|sum[ae]\w*|agreg\w*|add)\b/;
/**
 * ROUND 105: the rule above took «el turno de Luis son 8 horas» for the turn of Ana, «mi vecino cobra 70 mil» for a price of theirs, and went on with a correction they had
 * taken back. A wrong change is worse than none, so: a word never said before is of another thing; an example or a question changes nothing; and «déjelo como estaba» undoes it.
 */
const SUPUESTO=/\b(?:si (?:fuera\w*|son|es|eran|le|les|me|hago|pongo|cobro)|ejemplo|(?:what )?if|say|suppose|example|cuant[oa]s?|how (?:much|many)|seria[n]?|would)\b/;
const VUELVE=/\b(?:como (?:estaba|antes)|como (?:le |se )?(?:lo )?(?:dije|puse) (?:primero|antes|al principio)|siempre no|estaba bien|olvide (?:lo ultimo|eso)|no (?:cambie|le cambie) nada|las? primer[oa]s?(?: (?:fechas?|hora|vez))?$|lo primero|(?:as|the way) it was|never ?mind|forget (?:that|it|the last)|the first (?:one|time|dates?)$|keep the (?:first|old|original)|was (?:right|fine)|mejor no$)/;
/** It can be that they want the one of before, said in another way: from there the code neither writes nor insists. */
const QUIZA_VUELVE=/\b(?:primer\w*|antes|original\w*|volv\w*|vuelv\w*|anterior|igual|olvid\w*|first|before|previous|back|keep|leave|forget|undo|arrepent\w*|arrepiento|regres\w*|estaba|was|scratch|otro|otra|other)\b|^(?:(?:ay|hmm+|mmm+|ah|uy|oh|sorry|perdon) )*(?:no|espere|wait|mentira)\b(?! (?:ponga|diga|mencione|incluya|tengo|dont|put|gracias|thanks))/;
const DE_CORREGIR=new Set('una uno unos unas las los del con por que esa ese son era fue ser hay muy sin sobre the was are its it for and you him not from is on in at hasta desde until since equivoque equivocado equivocada confundi confundida confundido error correccion corrijo corrige corregir cambie cambielo cambiela cambia cambio change disculpe perdone mentira dato numero monto precio fecha dia cifra hora horas date day amount number price time bien favor hey ups oops sino tipo manana tarde noche morning afternoon evening night somos serian salio dije puse decia era eran llama gracias thanks years pero'.split(' '));
const cortas=(x:string)=>x.split(/[^a-z]+/).filter(w=>w.length>2);
/** A word, up to the end of what they put right, that they had not said: it can be another thing. */
const deOtraCosa=(hastaAqui:string,antes:ReadonlySet<string>,u:string)=>cortas(hastaAqui).some(w=>!(w in N)&&!DE_CORREGIR.has(w)&&!VACIAS.has(w)&&!NO_COSA.test(w)&&!new RegExp(`^(?:${MES}|perd|corr|equiv|confund)`).test(w)&&!(u&&raiz(w)===u)&&!numerosDichos(w).length&&!antes.has(w.slice(0,4)));
/** Everything they put right, in order: «20, no, 25, sorry 30» is one, from 20 to 30. `enCuenta`: a sum answers the example of the last message too. */
function leerLosCorregidos(suyo:readonly string[],enCuenta=false):{cs:Corregido[];/** What counts now. */vivos:readonly Dato[];/** Messages undone later. */anulados:number[]}{
 let vivos:Dato[]=[],cs:Corregido[]=[],antesDe:{vivos:Dato[];cs:Corregido[];turno:number}|null=null;const dichas=new Set<string>(),anulados:number[]=[];
 suyo.forEach((x,i)=>{
  const t=llano(x).replace(/[¿¡?!"]/g,' ').replace(/\s+/g,' ').trim(),ds=datosDe(x,i),clara=CLARA.test(t),repite=SE_REPITE.test(t.replace(/^.*?, ?(?=(?:son|somos|fueron) )/,''));
  if(i&&!ds.length&&VUELVE.test(t)){if(antesDe){anulados.push(antesDe.turno,i);({vivos,cs}=antesDe);antesDe=null;}return;}
  if(cs.length&&!ds.length&&QUIZA_VUELVE.test(t))cs=[];
  const foto={vivos:vivos.map(d=>({...d})),cs:cs.map(c=>({...c})),turno:i};let cambio=false;const ts=trozos(llano(x));
  for(const d of ds){
   /* The piece of the message that has it, and what leads to it. */const k=ts.findIndex(p=>datosDe(p.x,i).some(o=>o.v===d.v&&o.clase===d.clase&&o.u===d.u)),pieza=k<0?t:ts[k]!.x,supuesto=!!i&&SUPUESTO.test(k>0&&/\b(?:ejemplo|example|si|if)\b/.test(ts[k-1]!.x)?`${ts[k-1]!.x} ${pieza}`:pieza)&&!(enCuenta&&i===suyo.length-1)&&!(/(?<!\p{L})s(?:í|i(?= eran))(?!\p{L})/iu.test(x)&&cs.some(c=>c.viejo===d.v)&&!/cuant|how/.test(pieza));if(supuesto)continue;
   const quien=((clara||repite)&&!SE_AGREGA.test(t)&&i&&ds.length<=2&&!deOtraCosa(k<0?t:ts.slice(0,k+1).map(p=>p.x).join(' '),dichas,d.u)?(()=>{
    const antes=vivos.filter(o=>o.turno<i&&!(o.clase==='plata'&&d.clase==='plata'&&o.d&&d.d&&o.d!==d.d)),uno=(ys:Dato[])=>ys.length===1?ys[0]!:null,comparte=(ys:Dato[])=>ys.filter(o=>o.ws.some(w=>d.ws.includes(w))),cerca=(ys:Dato[])=>ys.filter(o=>d.v<=o.v*3&&o.v<=d.v*3);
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
    if(quien.v!==d.v||quien.hasta!==d.hasta){cambio=true;if(k){k.nuevo=d.v;k.nuevoHasta=d.hasta;k.turno=i;k.dn=d.d;}else cs.push({turno:i,viejo:quien.v,nuevo:d.v,clase:quien.clase,u:quien.u,viejoHasta:quien.hasta,nuevoHasta:d.hasta,d:quien.d,dn:d.d,
     ...(suyo.slice(0,i).flatMap(y=>numerosDichos(y)).filter(n=>n.valores[0]===quien.v).length>1?{doble:true as const}:{})});}
    Object.assign(quien,{v:d.v,hasta:d.hasta,turno:i,d:d.d||quien.d});}
   else vivos.push(d);
  }
  if(cambio)antesDe=foto;for(const w of cortas(t))dichas.add(w.slice(0,4));
 });
 /* Said of something else that still counts: it is not an old one. */return {cs:cs.filter(c=>(c.viejo!==c.nuevo||c.viejoHasta!==c.nuevoHasta)&&!vivos.some(o=>o.v===c.viejo&&o.clase===c.clase&&(o.clase!=='cosa'||o.u===c.u)&&o.hasta===c.viejoHasta)),vivos,anulados};
}
export const losCorregidos=unaVezConTodo(leerLosCorregidos,40);
/**
 * A day with its month, a year of the calendar, or a word they swapped («Solano, no Solís», «fue el martes, no el lunes»). `escribe`: it is such a precise text that the
 * code may write it; a name or a day of the week is only told to the model. Round 105: these went out with the old one and nobody said so.
 */
export type Frase={viejo:string;nuevo:string;escribe:boolean;turno:number};
type Fecha={x:string;d:number;m:string;fin:boolean};
const DIA_MES=new RegExp(`(?<![\\d/.-])(\\d{1,2}) de (${MES_ES})\\b|\\b(${MES_EN}) (\\d{1,2})(?:st|nd|rd|th)?(?![\\d:]| ?[ap]\\.?m\\b)`,'g'),ANO=/(?<![\d.,$₡-]|\d )((?:19|20)\d{2})(?![\d-]|[.,]\d| \d| ?(?:colones|mil|metros|dolar|dollar))/g;
const REPITE_FECHA=new RegExp(`\\b(?:es|era|fue|sera|seria|is|was|its|will be|meant)(?: (?:en|hasta|desde|el|on|in|until|since|del?))* (?:\\d|(?:${MES})\\b)`);
export function lasFrases(suyo:readonly string[]):Frase[]{
 let out:Frase[]=[];const dichas=new Set<string>();let dias:Fecha[]=[],anos:Fecha[]=[],previo:{out:Frase[];dias:Fecha[];anos:Fecha[]}|null=null;const todo:string[]=[];
 suyo.forEach((x,i)=>{
  const t=llano(x).replace(/[¿¡?!"]/g,' ').replace(/\s+/g,' ').trim(),rango=[...t.matchAll(FECHAS)].length>0,foto={out:out.map(f=>({...f})),dias:[...dias],anos:[...anos]};let cambio=false;
  const fin=(k:number)=>/(?:\b(?:al?|hasta(?: el)?|to|until)|-) ?$/.test(t.slice(0,k)),limpia=(re:RegExp)=>[...t.matchAll(re)].filter(m=>!/\b(?:no|not)(?: (?:el|en|era|es|on|in|the))* $/.test(t.slice(0,m.index)));
  const ds:Fecha[]=rango?[]:limpia(DIA_MES).map(m=>({x:m[1]?`${m[1]} de ${m[2]}`:`${m[3]} ${m[4]}`,d:Number(m[1]??m[4]),m:(m[2]??m[3])!,fin:false})),as:Fecha[]=limpia(ANO).map(m=>({x:m[1]!,d:Number(m[1]),m:'',fin:fin(m.index!)}));
  if(i&&!ds.length&&!as.length&&!/\d/.test(t)&&VUELVE.test(t)){if(previo)({out,dias,anos}=previo);previo=null;todo.push(t);return;}
  if(out.length&&!/\d/.test(t)&&QUIZA_VUELVE.test(t)&&!/[a-z]{3,},? (?:y |and )?(?:no|not) (?:[a-z]+ ){0,2}[a-z]{3,}$/.test(t))out=[];
  const bien=!!i&&!SUPUESTO.test(t)&&!SE_AGREGA.test(t)&&!deOtraCosa(CLARA.test(t)?t.replace(new RegExp(`\\b(?:${DIAS}),? (?=\\d|(?:${MES_EN})\\b)`,'g'),''):t,dichas,''),anota=(v:Fecha|string,n:Fecha|string,escribe:boolean)=>{const a=typeof v==='string'?v:v.x,b=typeof n==='string'?n:n.x,k=out.find(f=>f.nuevo===a);cambio=true;if(k){k.nuevo=b;k.turno=i;}else out.push({viejo:a,nuevo:b,turno:i,escribe:escribe&&todo.join(' . ').split(a).length===2});};
  if(bien&&(CLARA.test(t)||REPITE_FECHA.test(t))){
   /* «Perdón, es el 22»: the same month. */if(!ds.length&&!rango&&dias.length===1&&CLARA.test(t)){const m=/\b(?:el|the) (\d{1,2})(?:st|nd|rd|th)?$/.exec(t),v=dias[0]!;if(m&&Number(m[1])<=31)ds.push({...v,d:Number(m[1]),x:/^\d/.test(v.x)?`${m[1]} de ${v.m}`:`${v.m} ${m[1]}`});}
   if(ds.length===1&&dias.length===1&&ds[0]!.x!==dias[0]!.x){anota(dias[0]!,ds[0]!,true);dias=[];}
   if(as.length===1&&!ds.length){const f=as[0]!.fin||/\b(?:hasta|until)\b/.test(t),ini=/\b(?:desde|since|from)\b/.test(t),ys=anos.length===1?anos:f?anos.filter(a=>a.fin):ini?anos.filter(a=>!a.fin):[];if(ys.length===1&&ys[0]!.x!==as[0]!.x){anota(ys[0]!,as[0]!,true);as[0]!.fin=ys[0]!.fin;anos=anos.filter(a=>a!==ys[0]);}}
  }
  dias=[...dias,...ds];anos=[...anos,...as];
  if(i&&!SUPUESTO.test(t)){const ya=todo.join(' . '),veces=(w:string)=>(ya.match(new RegExp(`\\b${w}\\b`,'g'))??[]).length,tal=(w:string)=>[x,...suyo].flatMap(y=>y.match(/[\p{L}\p{M}]+/gu)??[]).find(y=>llano(y)===w)??w,clase=(w:string)=>new RegExp(`^(?:${DIAS})$`).test(w)?'dia':new RegExp(`^(?:${MES})$`).test(w)?'mes':'';
   for(const m of t.matchAll(/\b([a-z]{3,}),? (?:y |and )?(?:no|not)(?: (?:el|la|de|del|era|es|on|in|for|the|don|dona))* ([a-z]{3,})(?= ?(?:[.,;]|$))/g)){const [,n,v]=m as unknown as [string,string,string];
    if(veces(v)!==1||veces(n)||clase(v)!==clase(n)||!clase(v)&&!(/\b(?:llam\w*|name|nombre|apellido)\b/.test(t)))continue;anota(tal(v),tal(n),false);}
   /* «No es don Álvaro, es don Alonso». */{const m=/\b(?:no|not) (?:(?:es|era|se llama|its|is) )?(don|dona|mr|mrs|ms)\.? ([a-z]{3,}),? (?:(?:sino|es|era|se llama|its|but) )+(?:don|dona|mr|mrs|ms)\.? ([a-z]{3,})$/.exec(t);if(m&&!cambio&&veces(m[2]!)===1&&!veces(m[3]!))anota(tal(m[2]!),tal(m[3]!),false);}
   if(CLARA.test(t)&&!cambio){const T=/\b(don|dona|mr|mrs|ms)\.? ([a-z]{3,})\b/g,a=[...ya.matchAll(T)],b=[...t.matchAll(T)];if(a.length===1&&b.length===1&&a[0]![1]===b[0]![1]&&a[0]![2]!==b[0]![2]&&cortas(t).every(w=>w===b[0]![2]||w===b[0]![1]||!deOtraCosa(w,dichas,'')))anota(tal(a[0]![2]!),tal(b[0]![2]!),false);}}
  /* They say the old one again: it can be the good one. */out=out.filter(f=>f.turno===i||!new RegExp(`(?<![a-z\\d])${llano(f.viejo)}(?![a-z\\d])`).test(t));
  if(cambio)previo=foto;todo.push(t);for(const w of cortas(t))dichas.add(w.slice(0,4));
 });
 return out.filter(f=>f.viejo!==f.nuevo);
}
/** As conLoCorregido, for a phrase: written only when it is once in the paper, with no day of the week next to it. */
export function conSusFrases(papel:string,fs:readonly Frase[],ultimo:number):{texto:string;quedan:Frase[]}{
 let t=papel;const quedan:Frase[]=[];
 for(const f of fs){const ll=llano(t),busca=(x:string)=>[...ll.matchAll(new RegExp(`(?<![a-z\\d])${x}(?![a-z]|\\d|[.,]\\d)`,'g'))],vs=busca(/ \d+$/.test(f.viejo)?`${f.viejo}(?:st|nd|rd|th)?`:llano(f.viejo));if(!vs.length||busca(llano(f.nuevo)).length)continue;
  const i=vs[0]!.index!,m=vs[0]![0];if(!f.escribe||f.turno<ultimo||vs.length>1||ll.length!==t.length||new RegExp(`\\b(?:${DIAS}),? (?:the )?$`).test(ll.slice(0,i))){quedan.push(f);continue;}
  t=t.slice(0,i)+(/^[A-Z]/.test(t.slice(i))?f.nuevo.replace(/^[a-z]/,c=>c.toUpperCase()):f.nuevo)+t.slice(i+m.length);}
 return {texto:t,quedan};
}
const hora=(v:number)=>`${Math.floor(v)}${v%1?`:${String(Math.round(v%1*60)).padStart(2,'0')}`:''}`;
/** A paper with the old one: the new one goes in its place. `quedan`: it could not be written over, and the model has to. */
export function conLoCorregido(papel:string,cs:readonly Corregido[],cifra:(v:number)=>string,/** The last message of theirs: only what was put right there is written over. Whatever they said later can have taken it back. */ultimo?:number):{texto:string;quedan:Corregido[]}{
 let t=papel;const quedan:Corregido[]=[];
 for(const c of cs){
  const ll=llano(t);if(ll.length!==t.length){quedan.push(...(datosDe(t,0).some(d=>d.clase===c.clase&&d.v===c.viejo&&d.u===c.u)?[c]:[]));continue;}
  const donde:{i:number;f:number;v:number}[]=[];let hayNuevo=false,otro=!!c.doble||ultimo!==undefined&&c.turno<ultimo;
  if(c.clase==='fecha'){for(const m of ll.matchAll(FECHAS)){const a=Number(m[1]),b=Number(m[2]);if(a===c.nuevo&&b===c.nuevoHasta)hayNuevo=true;else if(a===c.viejo&&b===c.viejoHasta){/* «Del 5 al 12 de marzo», over «del 3 al 10 de febrero»: the month changes too. */if(otro||c.dn&&c.dn!==susMeses(m[0]+/^ de [a-z]+/.exec(ll.slice(m.index!+m[0].length))?.[0])){quedan.push(c);break;}const i=m.index!+m[0].search(/\d/),j=m.index!+m[0].lastIndexOf(m[2]!);t=t.slice(0,i)+c.nuevo+t.slice(i+m[1]!.length,j)+c.nuevoHasta+t.slice(j+m[2]!.length);break;}}continue;}
  if(c.clase==='hora')for(const m of ll.matchAll(HORA)){const v=num(m[1]!)+(m[2]?Number(m[2])/60:m[3]==='media'||m[4]?.5:m[3]?.25:0),i=m.index!+m[0].search(new RegExp(`(?:^|(?<= ))${m[1]}`));if(v===c.nuevo)hayNuevo=true;else if(v===c.viejo){/* «A las 2 de la tarde», over «a las 9 de la mañana». */if(parteDelDia(ll.slice(m.index!+m[0].length))!==(c.dn??''))otro=true;donde.push({i,f:m.index!+m[0].length,v});}}
  else for(const n of numerosDichos(t)){const fin=n.end-(/[.,]+$/.exec(t.slice(n.index,n.end))?.[0].length??0),v=n.valores[0]!,w=/^ ?([a-z]{3,})/.exec(ll.slice(fin))?.[1],es=c.clase==='plata'?n.monto||!!moneda(ll.slice(0,n.index),ll.slice(fin)):!c.u&&(!w||NO_COSA.test(w)||TIEMPO.test(raiz(w)))||!!w&&raiz(w)===c.u;if(!es)continue;if(c.clase==='cosa'&&!c.u&&v===c.viejo&&palabraDeAntes(ll.slice(0,n.index))!==c.d)otro=true;if(v===c.nuevo)hayNuevo=true;else if(v===c.viejo)donde.push({i:n.index,f:fin,v});}
  if(hayNuevo||!donde.length)continue;
  if(otro||donde.length>1||c.nuevo===1||c.viejo===1){quedan.push(c);continue;}
  const {i,f}=donde[0]!,nuevo=c.clase==='hora'?hora(c.nuevo):c.clase==='plata'?/\b(?:mil|k)$/i.test(t.slice(i,f))&&c.nuevo%1000===0?`${c.nuevo/1000}${t.slice(i,f).replace(/^[\d.,]+/,'')}`:cifra(c.nuevo):String(c.nuevo).replace('.',/[₡]|\b(?:de|la|el)\b/.test(ll)?',':'.');
  t=t.slice(0,i)+nuevo+t.slice(f);
 }
 return {texto:t,quedan};
}
/** What they told, with each correction in its place and without the message that made it: whoever adds up reads one figure for each thing. */
function leerConCambiosPuestos(dichos:readonly string[]):string[]{
 const {cs,anulados}=losCorregidos(dichos,true),xs=dichos.map((x,i)=>anulados.includes(i)?'':x);
 for(const c of cs){const ys=xs.map((x,j)=>j<c.turno&&x?conLoCorregido(x,[c],String).texto:x);if(ys.filter((y,j)=>y!==xs[j]).length!==1)continue;ys.forEach((y,j)=>{xs[j]=y;});
  /* The rest of that message stays: «uno no vino, somos 2; ¿cuánto es?». */if(numerosDichos(dichos[c.turno]!).length<=2)xs[c.turno]=/\b(?:cuanto|total|how much|iva|tax|descuento|discount)\b/.test(llano(dichos[c.turno]!))?dichos[c.turno]!.replace(/[^,.;]*\d[^,.;]*[,.;]?/,' ').trim():'';}
 return xs;
}
export const conCambiosPuestos=unaVezConTodo(leerConCambiosPuestos,40);
/** The two of them as they are told to the model: with its other end, its month, or the part of the day. */
export const deCual=(c:Corregido,es:boolean):[string,string]=>{const f=(v:number,h:number|undefined,d:string|undefined)=>c.clase==='fecha'?`${es?'del':'from'} ${v} ${es?'al':'to'} ${h}${d?` (${d})`:''}`:c.clase==='hora'?`${es?'las':'at'} ${hora(v)}${d?` ${d}`:''}`:String(v);return [f(c.viejo,c.viejoHasta,c.d),f(c.nuevo,c.nuevoHasta,c.dn)];};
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
 const {cs}=losCorregidos(suyo),xs=cs.slice(0,4).map(c=>deCual(c,l==='es').join(' -> ')).concat(lasFrases(suyo).slice(0,4).map(f=>`"${f.viejo}" -> "${f.nuevo}"`)),no=loQueNoVa(suyo).slice(0,4).map(o=>`"${o.que}"`);
 return `${xs.length?l==='es'?`\n- La persona corrigió estos datos: ${xs.join('; ')}. Use solo el nuevo, en el texto y en las cuentas, salvo que después haya vuelto al anterior.`:`\n- They corrected these: ${xs.join('; ')}. Use only the new one, in the text and in the sums, unless they went back to the old one later.`:''}${no.length?l==='es'?`\n- Pidió que esto no vaya en el texto: ${no.join(', ')}.`:`\n- They asked to leave this out of the text: ${no.join(', ')}.`:''}`;
}
/** «Era cocinera, no salonera»: what they were not says nothing of a job they lacked. */
export const sinLoQueNoEra=(x:string):string=>x.replace(/(?=,? (?:y |and )?not? )(?<=(?<!\p{L})(?:era|fui|soy|de|como|was|am|i'm|as)(?: \p{L}+){1,4}),? (?:y |and )?(?:no|not)(?: (?:de|como|an?|as|una?))? \p{L}{5,}(?=\s*(?:[.,;!]|$))/giu,(m)=>/,/.test(m)?'':m);
