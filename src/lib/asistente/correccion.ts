import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {lugarSolo} from '@/lib/asistente/completar';
import {pidePrecio} from '@/lib/asistente/limites';
import {hayNegocio} from '@/lib/asistente/para-un-negocio';
import {lugarDe,lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {temaDeFicha} from '@/lib/asistente/tools/general/ver_ficha';
import type {Accion} from '@/lib/asistente/interpretar';
import {noQuiereVirtual} from '@/lib/asistente/a-distancia';
import type {Memoria} from '@/lib/asistente/memoria';

/**
 * THE SECOND MESSAGE TAKES SOMETHING BACK (25-Dec-2026): «no, digo plomero», «eso no era», «no importa dónde, virtual», and what is asked about
 * all of the list («¿son de confianza?», «do they speak English?»). Read by its parts, only with something said before. Rules only, pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/** Every expression here starts at the beginning and its parts do not overlap: a message that repeats itself is read at once. */
const CORTO=160;
const ANTES='(?:(?:no|nono|ay|ah|uy|mmm|hmm|mae|diay|pero|but|well|wait|espere|oops|ups|sorry|perdon|perdone|disculpe|es que|que va) )*';
const PEDI='(?:lo )?(?:que )?(?:yo )?(?:le )?(?:pedi|queria|quiero|dije|busco|buscaba|busque|ocupo|ocupaba|necesito|necesitaba|pregunte|preguntaba)',ASKED='(?:what )?(?:i )?(?:was |am |im )?(?:asked|asking|meant|mean|wanted|want|need|needed|said|looking|searched)(?: for)?';
/** That is not it, and nothing else. «Esa no» is one of the list: that one is «show me others». */
const NO_ES=`(?:eso no(?: (?:es|era|fue))?(?: ${PEDI}| eso| asi)?|no (?:es|era|fue) (?:eso(?: ${PEDI})?|${PEDI}|asi|por ahi)|(?:yo )?no (?:le )?(?:pedi|dije|queria|pregunte|buscaba) (?:eso|esto)|nada que ver(?: con (?:eso|lo que (?:pedi|dije|busco)))?|(?:me )?(?:entendio|entendiste|entendieron) mal|no me (?:entendio|entendiste|esta entendiendo)(?: (?:bien|nada))?|(?:eso )?esta (?:mal|equivocad[oa]|incorrecto)|(?:se )?equivoco|(?:esto |eso )?no (?:me )?sirve(?: (?:esto|eso|de nada|para nada))`
 +`|(?:thats|that is|that was|this is|this isnt|that isnt|that wasnt|its|it is) (?:not )?(?:it|right|that|wrong|incorrect|${ASKED})|(?:not|isnt|wasnt) (?:it|right|${ASKED})|(?:you )?(?:got (?:it|me|that) wrong|misunderstood(?: me)?)|i didnt (?:ask|say|mean|want)(?: for)? (?:that|this)|wrong(?: (?:one|answer|thing))?|not (?:that|this|those|these)|not (?:even )?close)`;
/** «That's it», «eso es»: the other way round. */
const SI_ES=/^(?:thats|that is|that was|this is|its|it is) (?:it|right|that|what|i|asked|meant|wanted)\b/;
const QUEJA=new RegExp(`^${ANTES}(${NO_ES})(?: (?:gracias|thanks|por favor|please|para nada|at all))?$`);
export function noEraEso(text:string):boolean{
 if(text.length>CORTO)return false;
 const x=QUEJA.exec(fold(text))?.[1];return !!x&&!SI_ES.test(x);
}

/** The rest replaces what was said before; the second ones say it only after a «no» or an «I was wrong». */
const DIGO=/^(?:digo|quise decir|queria decir|quiero decir|me refiero a|me referia a|mejor dicho|i (?:actually )?meant?(?: to say)?|i was (?:talking|asking) about) /,ERA=/^(?:(?:lo que )?(?:era|es|seria)|mas bien|mejor|its|it (?:was|is)|make (?:it|that)|rather|better) /;
/** «No sé inglés», «no tengo carro» say something about the person; the «no» takes nothing back. */
const NO=/^(?:no(?!\s+(?:s[eé]|tengo|tenemos|hay|puedo|podemos|hablo|conozco|trabajo|vivo|me|le|nos|se|llegan?|funcionan?|sirven?|prenden?|enciende|enfr[ií]a|calienta|carga|agarra|abre|cierra|baja|sube|sale|centrifuga|tienen?|cabe|alcanza)(?!\p{L}))|nono|ay|ah|uy|mmm|hmm|mae|wait|espere|oops|ups|sorry|perd[oó]n|perdone|disculpe|sino|es que|(?:me )?equivoqu[eé])(?!\p{L})[\s,]*/iu;
const NEGADO=/^(?:no|not|ni) (?:(?:es|era|quiero|ocupo|busco|para|a|an|un|una|the|el|la|de) )*/;
/** «No, digo plomero», «no era plomero, era pintor», «that's not it, I need a painter»: what they do want, as they wrote it. The same text when it
 *  takes nothing back, or when what is left names no need for certain. */
/** «En Nicoya centro, por la escuela»: where, and nobody looks for a school. */
const SENAS=/[\s,]+(?:por|cerca (?:de|del)|a la par (?:de|del)|al lado (?:de|del)|frente al?|detr[aá]s (?:de|del)|diagonal al?|by|near|next to|behind|across from)\s+(?:(?:el|la|the)\s+)?(?:escuela|colegio|iglesia|parque|plaza|cancha|estadio|hospital|cl[ií]nica|ebais|banco|mall|terminal|cementerio|puente|school|church|park|hospital|stadium|bank|bridge)(?:\s+(?:central|nuev[oa]|viej[oa]))?[\s.]*$/iu;
export function loQueQuiereDecir(text:string,l:'es'|'en',m:Memoria|null):string{
 const sinSenas=text.replace(SENAS,'').replace(/^(?:(?:s[ií]|se[ñn]or[a]?|ok|bueno|yes|ah)[\s,]+)+/iu,'');if(SENAS.test(text)&&lugarSolo(sinSenas,l))return sinSenas;
 if(text.length>CORTO||/\?\s*$/.test(text))return text;
 const actual=m?.tool==='buscar_opciones'?(objetivoDe(m.input.que??'','es')??objetivoDe(m.input.que??'','en'))?.etiqueta.es:undefined;
 const partes=text.split(/[,;.:!]+\s*|(?<!\bno)\s+(?=(?:sino|digo|quise decir|i meant?|era)\s)/i).map(p=>p.trim()).filter(Boolean);
 let retira=false,explicito=false,otroLugar=false;
 for(const [i,p] of partes.entries()){
  const t=fold(p);if(!t)continue;
  if(noEraEso(p)||/^(?:me )?equivoque$/.test(t)){retira=true;continue;}
  // «No plomero no», «not a plumber»: what is ruled out is what was looked for.
  const u=t.replace(/^(?:(?:ay|sorry|perdone?|disculpe|oops|ups|wait|mae|es que|but|pero) )+/,''),niega=NEGADO.exec(u)?.[0],de=niega&&actual?u.slice(niega.length).replace(/ no$/,''):'',suyo=de?p.trim().split(/\s+/).slice(-u.slice(niega!.length).split(' ').length).join(' ').replace(/ no$/i,''):'';
  // «No es refri de casa, es una cámara de una soda»: the same need, told better.
  if(de&&/ (?:de|from|of) /.test(de))return text;
  if(de&&certezaDe(suyo,l)&&objetivoDe(suyo,l)?.etiqueta.es===actual){retira=true;continue;}
  // «Not Heredia, Alajuela», «no era Heredia, era Alajuela»: the place is what changes.
  const fuera=de&&m?.input.lugar?lugarDe(de.replace(/^(?:en|in|at) /,'')):null;if(fuera&&fuera.etiqueta===lugarDe(m!.input.lugar!)?.etiqueta){retira=otroLugar=true;continue;}
  // The words at the start are taken off the text as it is written: the accents and the capitals of the rest stay.
  let x=p;
  for(let n=0;n<8&&x;n++){
   const w=NO.exec(x);if(w){retira=true;x=x.slice(w[0].length);continue;}
   const y=`${fold(x)} `,k=DIGO.exec(y)??(retira?ERA.exec(y):null);if(!k)break;
   if(DIGO.test(y))retira=explicito=true;
   x=x.split(/\s+/).slice(k[0].trim().split(' ').length).join(' ');
  }
  // «No de uñas, de cejas».
  if(retira)x=x.replace(/^de\s+(?=\p{L}{3})/iu,'');
  if(!x)continue;
  if(!retira)return text;
  const sitio=otroLugar?lugarDe(fold(x).replace(/^(?:en|in|at) /,'')):null;if(sitio)return `${l==='en'?'in':'en'} ${x.replace(/^(?:en|in|at) /i,'')}`;
  const c=certezaDe(x,l),o=c?objetivoDe(x,l):null;
  // Asking how much, or for one of the list, is not a need.
  if(!o||c!=='segura'&&!explicito||o.etiqueta.es===actual||fold(x).split(' ').length>9)return text;
  return [x,...partes.slice(i+1)].join(', ');
 }
 return text;
}

const LEJOS='(?:virtual(?:mente)?|en linea|online|a distancia|(?:por )?(?:video ?llamadas?|video|zoom)|(?:by |over )?(?:video ?calls?|video|zoom)|remot[oae]|remotely)';
const VIRTUAL=new RegExp(`^(?:(?:no|y|o|and|or|mejor|puede ser|podria ser|que sea|tambien|prefiero|quiero|ocupo|is fine|works|si|yes|ok|sea|donde sea|no importa (?:donde|la zona|el lugar)|en cualquier (?:lado|lugar|parte)|anywhere|it doesnt matter where|doesnt matter where|i prefer|prefer|maybe|rather|also|can (?:it|they) be|could (?:it|they) be|solo|only|alguien|someone|que atienda|por favor|please|de forma|modalidad|esta bien|me sirve) )*${LEJOS}(?: (?:is fine|works|esta bien|me sirve|mejor|entonces|then|tambien|por favor|please|too|instead|is ok|o presencial|gracias|thanks))*$`);
const DONDE_SEA=/^(?:(?:no|y|and|ok|mejor|bueno|busque|muestreme|deme|show me|search|pero|but) )*(?:(?:en )?(?:todo (?:el )?pais|toda costa rica|todo costa rica)|(?:en )?(?:cualquier (?:lado|lugar|parte|zona|provincia|canton)|donde sea)|(?:me da igual|no importa|da igual) (?:donde|la zona|el lugar|la provincia)(?: sea| este)?|anywhere(?: (?:in (?:the country|costa rica)|is fine|works))?|(?:in )?(?:the )?whole country|(?:in )?all of costa rica|(?:it )?doesnt matter where|any (?:area|place|province|town)(?: is fine)?)(?: (?:por favor|please|esta bien))?$/;
/** «No importa dónde, virtual», «en todo el país»: the same need, and the area no longer counts. */
export function sinZona(text:string,m:Memoria|null):Accion|null{
 if(m?.tool!=='buscar_opciones'||!m.input.que||text.length>CORTO)return null;
 const t=fold(text),lejos=VIRTUAL.test(t)&&!noQuiereVirtual(text);if(!lejos&&!DONDE_SEA.test(t))return null;
 const o=objetivoDe(m.input.que,'es')??objetivoDe(m.input.que,'en');
 // A restaurant does not work by video call.
 if(lejos&&!o?.servicio)return null;
 return {a:'buscar',servicio:o?.etiqueta.es??m.input.que,lugar:'',elegida:true,sola:true,pais:true};
}

const CONFIAR='(?:confianza|confiables?|fiar|seri[oa]s?|honrad[oa]s?|verificad[oa]s?|legit|legitimate|reliable|trustworthy|trusted|verified|safe|honest)';
const CONFIANZA=new RegExp(`^(?:(?:y|and|pero|but|ok|si|son|es|seran|sera|estan|esta|ellos|ellas|esos|esas|ese|esa|todos|todas|gente|personas|de|muy|are|is|they|he|she|it|those|these|all|people|can i trust) )+${CONFIAR}(?: (?:people|ones|gente|personas|todos|estos|esos|ellos|verdad|todas))*$|^(?:y |and )?(?:can i|puedo|se puede) (?:trust|confiar)(?: (?:them|him|her|en))?(?: (?:ellos|esos|ellas|el|ella|estos))?$`);
/** «¿Son de confianza?», after a list. */
export const preguntaConfianza=(text:string)=>text.length<=CORTO&&CONFIANZA.test(fold(text));

/** «¿Hablan inglés?», «do they take cards?»: about all of the ones on the list. What has its own answer (phone, price, hours, open now) is left out. */
const DE_TODOS=/^(?:y |and |pero |but |ok )?(?:(?:ellos|esos|ellas|todos|alguno|alguna) )?(?:(?:do|does|can|will|would|did) (?:they|he|she|any of them|anyone|those|either|one of them) (?!have (?:any )?(?:more|other|another)|cost|charge|open|close)|are they (?:available|licensed|insured|bilingual|local|able)|hablan? |aceptan? |reciben? (?:tarjeta|sinpe|dolares|pagos?)|dan (?:garantia|factura|recibo)|trabajan? (?:los |el |en |de noche|fines|feriados|con )|atienden? (?:los|el|en ingles|a domicilio|de noche|feriados|fines)|pueden? (?:venir|llegar|ir|hablar)|cobran? (?:la visita|por (?:ir|llegar|revisar|la visita|cotizar)))/;
export function preguntaDeTodos(text:string,m:Memoria|null):Accion|null{
 if(m?.tool!=='buscar_opciones'||m.items.length<2||m.foco||text.length>CORTO)return null;
 const t=fold(text);if(t.split(' ').length>9||!DE_TODOS.test(`${t} `))return null;
 return temaDeFicha(text)||/\b(?:telefono|phone|whatsapp|cuanto|how much|precio|price|donde|where|abiert\w*|open)\b/.test(t)?null:{a:'pregunta_a_todos'};
}

/** What they told before was a table or a room to book. */
const RESERVABA=/\b(?:reserv(?!a (?:natural|biologica|forestal|absoluta))\w*|book(?:ing)?|(?:apart\w*|separ\w*) (?:una )?mesa)\b/;
const LA='(?:la|lo|las|el|it|them|that|mi|my|the|esa)(?: (?:reserva(?:cion)?|booking|reservation))?';
const DE_ELLA=new RegExp(`^(?:(?:y|and|si|if|ok|pero|but|despues|luego|como|how|do i|can i|i|puedo|se puede|se|quiero|want to|need to|what|donde|where|que pasa) )*(?:(?:cancel|cambi|mov|muev|modific|revis|encuentr|ve[or]|see|check|find|change|move|edit|view|reschedul|anul)\\w* ${LA}|(?:la|lo) (?:cancel|anul|cambi|mov|muev|modific|revis|encuentr|ve|quiero (?:cancel|cambi|mov|anul))\\w*)(?: (?:despues|luego|later|after|afterwards|then|if i need to|por favor|please|yo|a ver|i need to|despues de hacerla))*$`);
/** «¿Y cómo la cancelo?», after booking a table: that reservation. */
/** «¿Dónde la cancelo si pasa algo?»: to undo it is always about it, with anything else said around. */
const DESHACE=/\b(?:(?:la|lo) (?:quiero |puedo |tengo que )?(?:cancel|anul)\w*|(?:cancel|anul)(?:ar|e|o)(?:la|lo)|(?:cancel|undo) (?:it|that))\b/;
export const sobreSuReserva=(text:string,antes:readonly string[])=>{const t=fold(text);return text.length<=CORTO&&antes.slice(-3).some(x=>RESERVABA.test(fold(x)))&&(DE_ELLA.test(t)||/* «Es de un restaurante», after «tengo una reserva y no puedo llegar». */ /^(?:es|era|fue|its|it is|it was) (?:de|en|para|at|in|for) /.test(t)&&/\b(?:tengo|hice|have|made)\b.*\breserv|\b(?:have|made)\b.*\bbooking/.test(fold(antes.at(-1)??''))||DESHACE.test(t)&&t.split(' ').length<=12&&!certezaDe(text));};

const DOC:[RegExp,string,string][]=[[/^carta|letter$/,'hacer una carta de presentación','make a cover letter'],[/^curric|^cv$|^resume$|^hoja/,'hacer un currículum','make a resume'],[/^cotiz|^quote$/,'hacer una cotización','make a quote']];
const UN_DOC=/^(?:(?:no|mejor|digo|perdon|ahora|y|and|now|also|tambien|sorry|i meant?|quise decir|ok|bueno|what about|how about|instead) )*(?:(?:una?|la|el|a|the|my|mi) )?(carta(?: de presentacion)?|cover letter|curriculum|hoja de vida|cv|resume|cotizacion|quote)(?: (?:mejor|instead|tambien|too|entonces|then|por favor|please))?$/;
/** Only the part that changes from the message before, written in full: «no, una carta» after a résumé, «¿y un plomero?» after the price of an
 *  electrician. The same text when it stands on its own. */
export function enVezDe(text:string,previo:string|null,l:'es'|'en',m:Memoria|null):string{
 if(!previo||text.length>CORTO)return text;
 const t=fold(text),doc=UN_DOC.exec(t)?.[1];
 if(doc&&/\b(?:carta|letter|curric\w*|cv|resume|hoja de vida|cotizacion|quote)\b/.test(fold(previo))){const d=DOC.find(([r])=>r.test(doc))!;return l==='en'?d[2]:d[1];}
 // «Soy cocinero», after looking for a job: of that; «como negocio», after «quiero registrarme».
 const soy=m?.tool==='buscar_empleos'||!m&&/\b(?:busco|ocupo|necesito|quiero|looking for|need|want|find) (?:un |una |a )?(?:trabajo|empleo|brete|job|work)\b/.test(fold(previo))?YO_SOY.exec(t)?.[1]:null;if(soy)return l==='en'?`job as a ${soy}`:`trabajo de ${soy}`;
 const como=/\b(?:registr\w*|crear (?:una |mi )?cuenta|sign up|register|create an account)\b/.test(fold(previo))?/^(?:(?:y|and|pero|no) )*(?:como|as) (?:un |una |a |an )?(negocio|empresa|profesional|cliente|business|company|professional|client|customer)$/.exec(t)?.[1]:null;
 if(como)return /^(?:negocio|empresa|business|company)$/.test(como)?l==='en'?'register my business':'quiero registrar mi negocio':l==='en'?`sign up as a ${como}`:`quiero registrarme como ${como}`;
 const otro=m||!pidePrecio(previo)||pidePrecio(text)?null:/^(?:(?:y|and|ok|pero|but) )+(?:(?:what about|how about|que tal|de|for) )?((?:un|una|el|la|a|an|the) [a-z ]{3,40})$|^(?:what about|how about) ((?:a |an |the )?[a-z ]{3,40})$/.exec(t),que=otro?.[1]??otro?.[2];
 return que&&certezaDe(que,l)==='segura'&&!lugarEnFrase(text)?l==='en'?`how much does ${que} charge?`:`¿cuánto cobra ${que}?`:text;
}

const YO_SOY=/^(?:(?:no|es que|hola|buenas|hello|hi|mae|bueno|pero|but|well|actually|sorry|perdon|yo|la verdad|disculpe) )*(?:soy|somos|trabajo (?:de|como)|trabajamos (?:de|como)|me dedico a|nos dedicamos a|hago trabajos de|im|i am|we are|i work as)(?: (?:un|una|uno|a|an|el|la|los|las))? ([a-z ]{3,40})$/;
const MIO=/^(?:(?:no|es que|hola|buenas|hello|hi|mae|bueno|pero|but|well|actually|sorry|perdon|yo|la verdad) )*(?:(?:soy|somos|im|i am|we are) (?:el |la |los |las |the )?(?:duen[oa]s?|propietari[oa]s?|owners?)(?: (?:de|del|of)(?: [a-z]+){1,5})?|(?:tengo|tenemos|i have|we have|i own|we own|i run|we run) (?:un|una|a|an|mi|my) ([a-z ]{3,40}))$/;
const CLIENTES=/^(?:(?:no|es que|hola|buenas|yo|pero|but|y|and|ok) )*(?:(?:quiero|quisiera|busco|ocupo|necesito|como (?:consigo|encuentro|hago para (?:conseguir|tener))|i want|i need|want|need|looking for|how (?:do|can) i (?:get|find)) )(?:(?:conseguir|encontrar|tener|to get|to find|get|find) )?(?:(?:mas|nuevos|more|new) )*(?:clientes|clientela|clients|customers)(?: (?:nuevos|para mi negocio|for my business|aqui|here|por aqui))*$/;
/** «Quiero que me lleguen trabajos de pintura», «how do I get more clients for my plumbing»: they do that work. */
const QUE_LLEGUEN=/^(?:(?:hola|buenas|yo|y|and|hi|hello) )*(?:(?:quiero|quisiera|ocupo|necesito|como hago para|me gustaria) que (?:me )?(?:lleguen|salgan|caigan|entren|busquen|contraten|escriban)|(?:como |quiero |quisiera |necesito |ocupo )+(?:consigo|conseguir|encuentro|encontrar|agarro|agarrar)|(?:how (?:do|can) i|i want to|i need to|id like to) (?:get|find|land)|i want(?= more))(?: (?:mas|nuevos|more|new|some))? (?:trabajos?|trabajitos|bretes?|chambas?|contratos?|client\w*|customers|jobs|work|gigs)(?: (?:de|en|para|for|in|as|with)(?: (?:mi|my|un|una|a|an))?(?: (?:negocio|trabajo|business) (?:de|of))?)? ([a-z ]{3,40})$/;
const PIDE=/\b(?:no|not|sin|y|and|pero|but|que|who|con|with|necesit\w*|ocup\w*|busc\w*|quier\w*|need|want|looking|contrat\w*|hir\w*|para|for)\b/;
/** «Soy pintor», «no, yo tengo una soda ahí», «quiero más clientes», and nothing else: who offers, not who looks for one. */
export function seOfrece(text:string,l:'es'|'en'):{tipo:'oficio';servicio:string}|{tipo:'negocio'|'clientes'}|null{
 if(text.length>CORTO||/\?\s*$/.test(text)&&!/^\W*(?:c[oó]mo|how)/i.test(text))return null;
 // «I am a massage therapist, I want to list my services»: what comes after says the same.
 const t=fold(text).replace(/ (?:(?:y|and) )?(?:quiero|quisiera|me gustaria|ocupo|necesito|i want to|i would like to|i need to|id like to) (?:ofrecer|anunciar|publicar|registrar|poner|list|offer|advertise|register|post) (?:mis?|my) (?:servicios?|trabajos?|services?|work)$/,'');if(CLIENTES.test(t))return {tipo:'clientes'};
 const z=lugarEnFrase(text),sin=(x:string)=>z?` ${x} `.replace(new RegExp(` (?:(?:en|de|in|from|at) )?${z.frase} `),' ').trim():x;
 const mio=MIO.exec(t);if(mio)return !mio[1]||hayNegocio(`una ${mio[1]}`)&&!PIDE.test(sin(mio[1]).replace(/ (?:ahi|aqui|alli|there|here)$/,''))?{tipo:'negocio'}:null;
 const deEso=QUE_LLEGUEN.exec(sin(t))?.[1]?.replace(/ (?:work|services?|business|jobs?|trabajos?|servicios?)$/,'');if(deEso&&!PIDE.test(deEso)&&certezaDe(deEso,l)==='segura'){const o=objetivoDe(deEso,l);if(o?.servicio)return {tipo:'oficio',servicio:o.etiqueta.es};}
 const que=YO_SOY.exec(t)?.[1];if(!que)return null;
 // «We are planning a baby shower», «we are painting our house», «we are moving to Escazu»: what they are doing, not a trade.
 if(/^[a-z]+ing (?:a|an|the|our|my|his|her|their|to|into|out|from|this|some)\b/.test(que))return null;
 const resto=sin(que).replace(/ (?:myself|tambien|too|de profesion|certificad[oa]|titulad[oa]|ahi|aqui|there|here)$/,'').trim();
 if(resto.split(' ').length>4||PIDE.test(resto)||hayNegocio(resto)||certezaDe(resto,l)!=='segura')return null;
 const o=objetivoDe(resto,l);return o?.servicio?{tipo:'oficio',servicio:o.etiqueta.es}:null;
}
