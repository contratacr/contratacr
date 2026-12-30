import {soloPideElTexto,termino} from '@/lib/asistente/conserva-lo-dicho';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {pideCifra} from '@/lib/asistente/otra-carta';
import {conCantidadCorregida} from '@/lib/asistente/de-la-casa';
import type {TurnoDeCharla} from '@/lib/asistente/modelo-primero';

/**
 * NO ROOM IN THE MIDDLE OF A CHAT (27-Dec-2026, round 94). Without the first model (no room this minute, it was late or it failed) the way of before answers,
 * and it did not write what is on screen: after a letter it said «I did not get that», showed insurance brokers for «plus 60 insurance», or could give another
 * total. The answer of before stays, unless it goes against what was already said. Then: the same paper or the same figure again when that is what they ask
 * for, and if not, that it could not be done now and that what was said still holds. No figure is ever new here. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const SALUDA=/(?:^|\n|["“:] ?)(?:Estimad|Hola|Buen[oa]s|Dear|Hi\b|Hello|To whom|A quien)/,MONTO=/= ?[₡$]?\d|[₡$] ?\d/;
/** What is on screen, of the last answer: a paper, a sum, or neither. */
export function aLaVista(dicho:string):'papel'|'cuenta'|null{
 const lineas=dicho.split('\n').filter(x=>x.trim()).length;
 if(/\[[^\]]{3,}\]/.test(dicho)||SALUDA.test(dicho)&&dicho.length>80||lineas>=5&&!MONTO.test(dicho)&&!/^\s*1[.)]/m.test(dicho)&&!/:\s*$/.test(dicho))return 'papel';
 return MONTO.test(dicho)||/\b(?:cada un[oa]|each|total|queda\w*|debe|owes?|shares?|partes?|pays?|paga|pone|toca|falta|pagan|ponen|puts in)\b[^.\n]{0,40}\d/i.test(dicho)?'cuenta':null;
}
const PIDE_EL_PAPEL=/^(?:(?:ok|bueno|listo|si|y|entonces|ya|asi esta bien|perfecto|and|so|now) )*(?:(?:de|pase|mande)me(?:l[oa])? ?(?:(?:la|el|mi) (?:carta|curriculum|cv|texto|mensaje))?(?: ya| asi)?|(?:termine|terminemos|cierre|cerremos)(?:l[oa])? ?(?:(?:la|el|mi) (?:carta|curriculum|cv|texto|mensaje))?|(?:pong|hag|de|pase|mande)(?:a|e)?(?:me)?(?:l[oa])? (?:complet[oa]|entera|entero|final|list[oa]|en limpio|terminad[oa])|(?:(?:give|send|show)(?: me)? )?(?:the )?(?:final|finished|complete) (?:one|version|letter|resume|text|message)(?: please)?|(?:ya )?l[oa] ocupo(?: ya)?|ya esta(?: bien)?|(?:ya )?(?:terminado|cerrado|finalizado)|(?:la |el |mi )?(?:version |carta |curriculum |cv |texto |mensaje )?final(?: (?:letter|version|one))?|ya con eso|(?:finish|close|give me|send me) (?:it|the (?:letter|resume|text|message)))$/;
/** «Just make it already», «suficiente, ya», «that's it, show me», «imprímalo así»: done, in words no list had (round 111). */
/** «Pásamelo», «me lo pasa ya», «a ver cómo quedó», «lemme have it» (round 123): the text, in the ways people ask for it. */
const EL_TEXTO='(?:(?:el|la|mi|the|my|that|eso|todo|it|this)(?: (?:texto|curriculum|cv|carta|hoja de vida|documento|resume|letter|text|thing|doc|whole thing|final version))?|texto|curriculum|cv|resume)';
const PASELO=`(?:(?:pas|mand|muestr|ensen|entreg|escrib|suelt|regal|d|copi|pong|hag|arm)[ae](?:me)?(?:l[oa])|(?:me|se) l[oa] (?:pas|mand|muestr|ensen|entreg|escrib|d|copi|pong|hac|arm)[ae]|(?:pas|mand|muestr|ensen|entreg|escrib|d|regal)[ae]me ${EL_TEXTO}|(?:puede|podria|quiero que|ocupo que) (?:me l[oa] )?(?:pas|mand|muestr|ensen|entreg|escrib|d|hac)(?:ar|er|ir|e|a)(?:mel[oa]|l[oa])?|hazl[oa]|hazmel[oa]|(?:tir|ech|larg)[ae](?:me)?l[oa]|mandese(?:l[oa])?|whip (?:it|something|somethin|sumthin) up|(?:write|type|print|do|finish) (?:out |up )?(?:it all|the whole (?:thing|resume|cv|letter)|all of it|everything)|(?:just )?(?:put|throw) (?:it|something|somethin|that) together)`;
const DEJEME_VER=`(?:a ver(?: (?:como|que tal) (?:me |le |nos )?(?:qued\\w+|va|salio|esta))?|(?:como|que tal) (?:me |le |nos )?quedo|(?:quiero|puedo|dejeme|dejame) verl[oa]|(?:lemme|let me|can i|could i|i(?:ll| will)) (?:please )?(?:have|see|get|take) (?:${EL_TEXTO}|a look)|gimme(?: ${EL_TEXTO})?|hit me(?: with it)?|lets (?:see|have) (?:${EL_TEXTO}|what (?:we|you) (?:have|got))|(?:how does|hows) it look(?: like)?|(?:hand|pass|send|shoot|drop) (?:it|me ${EL_TEXTO})(?: over| here| to me)?)`;
export const YA_SIN_MAS=new RegExp(`^(?:(?:diay|di|mae|just|dele|ok|okay|bueno|listo|y|and|so|pues) )*(?:just (?:make|do|write|print|send|finish) it(?: already| now)?|(?:ya )?(?:es )?suficiente(?: ya)?|that(?:s| is) (?:it|all|enough) (?:show|send|give) (?:me(?: it)?|it(?: to me)?)|(?:imprima|imprimal[oa]|hagal[oa]|mandel[oa]) (?:asi|ya)(?: (?:nomas|como esta))?|imprima(?:l[oa])?|${PASELO}|${DEJEME_VER})(?: (?:ya|pues|entonces|otra vez|de nuevo|again|complet[oa]|enter[oa]|asi(?: (?:nomas|no mas|como (?:esta|este|sea)))?|(?:pa|para) ver(?:l[oa])?|(?:con|w|with) (?:eso|lo que hay|that|what (?:you|we|u) (?:have|got))|en limpio|now|then|already|so far|bro|mae))*(?: (?:please|porfa|por favor|gracias|thanks))?$`);
/** They ask for the paper as it is. */
const pideSolo=(x:string):boolean=>termino(x,false)||soloPideElTexto(x)||PIDE_EL_PAPEL.test(llano(x).replace(/[.!¡¿?]+/g,''))||YA_SIN_MAS.test(llano(x).replace(/[.,!¡¿?]+/g,''));
/** «No tengo más, póngalo completo»: two ways of saying it is done, in one message. */
const NADA_MAS=/^(?:(?:ya )?(?:no (?:tengo|hay|se me ocurre) (?:nada )?mas|nada mas|(?:ya )?eso (?:es|seria) todo|es todo|solo eso|con eso|ya con eso(?: (?:es suficiente|basta|estamos))?|asi esta bien)|(?:thats|that is) (?:all|it|everything)|(?:i have )?nothing (?:else|more)|no more)(?: gracias)?$/;
/**
 * «Así la mando», «make it final», «ya está, gracias» (round 98): a list of whole phrases never had the next one. A message is a closing when nothing in it
 * is a fact: every word is of leaving, sending or closing, of thanks or of agreeing, and one of them says that it is finished or that it stays so.
 */
const DE_CIERRE=/^(?:ok|okay|vale|bueno|buenisimo|list[oa]|perfect[oa]?|excelente|excellent|great|nice|cool|super|genial|bien|good|fine|esta|estamos|queda|quede|quedo|quedamos|si|ya|yes|yeah|y|and|so|pues|entonces|gracias|muchas|mil|thanks|thank|you|please|porfa|por|favor|vez|una|de|creo|i|ill|think|just|lets|me|mi|la|lo|el|le|se|esa|ese|the|a|en|it|its|this|that|is|my|letter|resume|cv|text|message|carta|curriculum|texto|mensaje|hoja|vida|version|usted|asi|tal|cual|como|as|like|way|ahora|now|then|will|gust[ao]|love|definitiv[oa]|final|finalize|final version|terminad[oa]|complet[oa]|cerrad[oa]|done|finished|complete|(?:dej|hag|pong|mand|envi|entreg|cierr|cerr|termin|us|guard|imprim)(?:o|e|a|emos|amos|are|ar|ire)?(?:me|se|nos)?(?:l[oa])?|leave|keep|make|send|sending|use|using|print|take|go|with|call|close|stays?)$/;
const QUEDA=/\b(?:definitiv[oa]|final|finalize|terminad[oa]|complet[oa]|cerrad[oa]|done|finished|asi|tal cual|as is|as it is|like (?:that|this)|that way|(?:ya )?esta list[oa]|ya (?:esta|estamos)|(?:dej|hag|pong|mand)\w*l[oa] list[oa])\b/;
export function loDejaAsi(x:string):boolean{
 if(/\?/.test(x))return false;const t=llano(x).replace(/[^a-z0-9ñ ]+/g,' ').replace(/\b(?:como|tal como) (?:esta|quedo|queda)\b/g,'asi').replace(/\s+/g,' ').trim(),ws=t.split(' ');
 return ws.length>=2&&ws.length<=9&&QUEDA.test(t)&&ws.every(w=>DE_CIERRE.test(w));
}
export const pideElPapel=(x:string):boolean=>pideSolo(x)||loDejaAsi(x)||(ps=>ps.length===2&&ps.every(p=>NADA_MAS.test(llano(p))||pideSolo(p)))(x.split(/[,.;]+/).map(p=>p.trim()).filter(Boolean));
/** It changes the sum, or doubts it: the same figure is not the answer. */
const CAMBIA=/\b(?:iva|vat|tax|sin|without|menos|less|mas|more|plus|con|with|si|if|pero|but|mitad|half|descuento|discount|dolares|colones|dollars|porque|why|seguro|sure|no|mal|wrong)\b/;
const SIGUE=/\b(?:cada (?:un[oa]|quien)|each|rest of us|the rest|los demas|las demas|owes?|debe\w*|le toca|toca|pagan?|pay)\b/;
export const AHORA_NO:Record<L,{texto:string;otra:string}>={
 es:{texto:'Ahora mismo no pude agregar eso. Lo que le di arriba sigue valiendo; vuelva a mandármelo en un rato y sigo desde ahí.',otra:'Intentar de nuevo'},
 en:{texto:'I could not add that right now. What I gave you above still holds; send it to me again in a while and I will go on from there.',otra:'Try again'}};
/** «What does each one pay» brings no number. */
export const traeNumeros=(x:string):boolean=>numerosDichos(x.replace(/\b(?:cada un[oa]|(?:each|every|which) one|una?\b|uno\b|one\b)/gi,' ')).length>0;
/** The chat without those notices, and what they told that was left out with each one. */
function sinAvisos(charla:readonly TurnoDeCharla[]):{charla:TurnoDeCharla[];pendiente:string[]}{
 const out:TurnoDeCharla[]=[],pendiente:string[]=[];
 for(const c of charla){if(c.role==='assistant'&&(c.content.startsWith(AHORA_NO.es.texto)||c.content.startsWith(AHORA_NO.en.texto))){const u=out.at(-1);if(u?.role==='user'){out.pop();pendiente.push(u.content);}continue;}
  /* It was answered after that: it already counts. */if(c.role==='assistant')pendiente.length=0;out.push(c);}
 return {charla:out,pendiente};
}
/** What they ask for is already on screen, whole: it is said again. null = it is another thing, or it came cut. */
export function loYaDicho(todo:readonly TurnoDeCharla[],l:L):string|null{
 const {charla,pendiente}=sinAvisos(todo),suyo=charla.at(-1),antes=charla.at(-2);if(suyo?.role!=='user'||antes?.role!=='assistant'||antes.content.length>=895)return null;
 const x=llano(suyo.content).replace(/[.!¡¿?]+/g,''),que=aLaVista(antes.content);if(!que)return null;
 /* What is noted so far is no paper: «así está bien» after it asks for the text, which the rules write (round 107). */if(/(?:dígame "escríbalo"|tell me "write it")\.$/.test(antes.content.trim()))return null;
 if(que==='papel')return pideElPapel(suyo.content)?`${antes.content.replace(/\n+[^\n]*\?\s*$/,'').trim()}${pendiente.length?`\n\n${l==='es'?'Todavía falta agregarle':'Still to be added'}: ${[...new Set(pendiente)].map(p=>`"${p.replace(/"/g,'').slice(0,160)}"`).join(', ')}.`:''}`:null;
 return !pendiente.length&&x.split(' ').length<=9&&!traeNumeros(suyo.content)&&!CAMBIA.test(x)&&(pideCifra(suyo.content)||SIGUE.test(x))?antes.content:null;
}
const DE_PAPEL=/curr[ií]culum|carta|letter|resume|\btexto?\b|mensaje|message|experien|puede copiar|you can copy|9-1-1/i;
const figuras=(t:string):number[]=>[...t.matchAll(/(?:= ?[₡$]?|[₡$] ?|\btotal\b[^\d\n]{0,20})(\d[\d.,]*)/gi)].map(m=>{const x=m[1]!.replace(/[.,]$/,'');return Number(/[.,]\d{3}(?!\d)/.test(x)?x.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'):x.replace(',','.'));}).filter(Number.isFinite);
/** The answer of before, next to what is on screen: it stays, it adds up differently, or it is of another thing. */
export function frenteALoDicho(todo:readonly TurnoDeCharla[],respuesta:string,/** A list, or «I did not get that». */perdida:boolean):'sigue'|'otra_cifra'|'perdida'{
 const {charla,pendiente}=sinAvisos(todo),antes=charla.at(-2),suyo=charla.at(-1);if(antes?.role!=='assistant'||suyo?.role!=='user'||/9-1-1/.test(respuesta))return 'sigue';
 const que=aLaVista(antes.content);if(!que)return 'sigue';
 if(que==='papel')return perdida||!DE_PAPEL.test(respuesta)?'perdida':'sigue';
 const dan=figuras(respuesta);if(!dan.length)return perdida?'perdida':'sigue';
 /* «Fueron 7 horas, no 6»: the same sum with the amount put right, which the code just did (round 126). */if(pendiente.length===0){const xs=charla.flatMap(c=>c.role==='user'?[c.content]:[]);if(xs.length>1&&conCantidadCorregida(xs).length<xs.length&&conCantidadCorregida(xs.slice(0,-1)).length===xs.length-1)return 'sigue';}
 /* One step from what was said, with the numbers of this message: «me dio 20 mil», «más el IVA», «entre 4». Any other figure is another sum. */
 const dichas=charla.slice(0,-1).flatMap(c=>[...numerosDichos(c.content).flatMap(n=>n.valores),...figuras(c.content)]),nuevas=[suyo.content,...pendiente].flatMap(x=>numerosDichos(x).flatMap(n=>n.valores)),total=figuras(antes.content),iva=/\b(?:iva|vat|tax)\b/.test(llano(suyo.content));
 const vale=new Set([...dichas,...nuevas]);for(const p of total){if(iva)for(const v of [p*1.13,p*0.13])vale.add(v);for(const n of nuevas)for(const v of [p+n,p-n,p*n,p/n,p*n/100,p*(1-n/100),p*(1+n/100)])vale.add(v);}
 return dan.every(d=>[...vale].some(v=>Math.abs(v-d)<=Math.max(0.011,Math.abs(d)*1e-6)))?'sigue':'otra_cifra';
}
