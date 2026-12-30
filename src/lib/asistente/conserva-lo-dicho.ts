import {CIERRELO,SALTA,TERMINO,QUITA} from '@/lib/asistente/documento-por-partes';
import {esDePila} from '@/lib/asistente/nombres-de-pila';
/**
 * WHAT IS IN THE TEXT STAYS IN THE TEXT (27-Dec-2026, round 90). The resume was read whole by the model with each message, and one sentence or another was
 * gone from one answer to the next: «Saqué noveno», the books of the shop, Saturdays. Here the new text is compared with the one of before and with the
 * facts the rules took: a sentence that is missing comes back, unless the person took it out or changed it, and only if it still holds on their words.
 * And who it is: the name and the phone go on top, are asked for once, and one thing at a time. Rules only, pure.
 */
type L='es'|'en';
type Turno={role:string;content:string};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const solo=(x:string)=>llano(x).replace(/[^a-z0-9ñ]+/g,' ').trim();
const CIFRA:Record<string,string>={uno:'1',una:'1',un:'1',one:'1',dos:'2',two:'2',tres:'3',three:'3',cuatro:'4',four:'4',cinco:'5',five:'5',seis:'6',six:'6',siete:'7',seven:'7',ocho:'8',eight:'8',nueve:'9',nine:'9',diez:'10',ten:'10'};
/** Words that say nothing of the fact. */
const VACIA=/^(?:tambien|ademas|tengo|tenia|tuve|puedo|podria|quiero|trabaj\w*|para|pero|como|desde|hasta|donde|cuando|porque|entonces|ahora|este|esta|esto|unos|unas|toda|todo|todos|todas|solo|algo|anos?|mes|meses|work\w*|also|have|had|with|that|this|then|just|some|from|been|years?|yrs?|months?|there|they|them|about|would|could|like|did|does|doing|done|the|and|los|las|del|una|con|por|que|for|mis|tener|experiencia|experience|hice|hago|hacer|hacia|haciendo|estoy|estuve|estaba|sido|since|total|actualmente|currently|ive|im|ill|soy|sigo|ahi|era|fui|antes|before|despues|luego|after|was|were|are|being|use|uses|used|using|usar|uso|can|se|like|una|muy|very|mas|more|its|his|her|our|you)$/;
/** Without its ending: «lavé», «lavando», «lavar» → «lav»; «walked», «walking» → «walk». */
const raiz=(w:string)=>{const r=w.replace(/(?:s)$/,'').replace(/(?:ando|iendo|yendo|aban?|ados?|adas?|idos?|idas?|ing|ed|[aei]r|ia|io|[aeio])$/,'');return r.length>2?r:w;};
/** What a sentence says, word by word, by its roots. */
const palabras=(x:string):string[]=>[...new Set(solo(x.replace(/(\d),(\d{3})(?!\d)/g,'$1$2')).split(' ').flatMap(w=>/^\d+$/.test(w)?[w]:CIFRA[w]&&!/^(?:un|una|uno|one)$/.test(w)?[CIFRA[w]!]:w.length>2&&!VACIA.test(w)?[raiz(w).slice(0,7)]:[]))];
const misma=(a:string,b:string)=>a===b||!/^\d+$/.test(a)&&!/^\d+$/.test(b)&&a.length>3&&b.length>3&&(a.startsWith(b.slice(0,5))||b.startsWith(a.slice(0,5)));
const lasQueFaltan=(de:readonly string[],en:readonly string[])=>de.filter(w=>!en.some(y=>misma(w,y)));
const ES=/\b(?:el|la|los|las|de|del|en|y|con|mi|mis|para|una?|que|por|se|soy|ayudaba|cuando|desde|años?|tengo|trabaj[eo]\w*|al|como|hablo|ayudo|cuid\w*|hago)\b/g,EN=/\b(?:the|and|i|am|of|with|my|in|for|at|to|on|was|have|worked?|an|can|as|years?|from|some|used)\b/g;
/** 'es', 'en', or null: it cannot be told. */
export const idiomaDe=(x:string):L|null=>{const t=solo(x),a=(t.match(ES)??[]).length,b=(t.match(EN)??[]).length;return a>b?'es':b>a?'en':null;};
const EN_OTRO=/\b(?:en|al|in|into|to) (?:ingles|english|espanol|spanish)\b/,PIDE_OTRO=/\b(?:hag\w*|escrib\w*|pong\w*|pas\w*|traduz\w*|traduc\w*|quiero|ocupo|necesito|write|make|put|translat\w*|need|want|resume|cv|curriculum|carta|letter|texto?|version|now|ahora)\b/;
/** The language of what they write; null when they asked for the text in the other one. */
export function idiomaDelTexto(dichos:readonly string[],l:L):L|null{
 if(dichos.some(d=>{const t=solo(d);return EN_OTRO.test(t)&&(PIDE_OTRO.test(t)||t.split(' ').length<=3)&&!/\b(?:hablo|speak|curso|clases|classes|poco|little)\b/.test(t);}))return null;
 let a=0,b=0;for(const d of dichos){const i=idiomaDe(d);if(i==='es')a++;else if(i==='en')b++;}return a>b?'es':b>a?'en':l;
}
export const enOraciones=(x:string):string[]=>x.replace(/\b(Sra?|Dra?|Mrs?|Ms|Lic|Ing)\. /g,'$1.\u00a0').split(/(?<=[.!?])\s+|\n+/).map(y=>y.replace(/\u00a0/g,' ').trim()).filter(y=>/\p{L}{2}/u.test(y));
const punto=(x:string)=>/[.!?:,\]]$/.test(x)?x:`${x}.`;
// ---- Who it is.
/** «2019-2021» are years, and a number of the cédula is not a phone. */const NO_TELEFONO=/(?<!\d)(?:19|20)\d\d ?[-–] ?(?:19|20)\d\d(?!\d)|\b(?:c[eé]dula|pasaporte|passport|id number|dimex)\b[^,;\n]{0,40}/giu;
const TELEFONO=/(?<![\d₡$])(?:\+?506[ -]?)?[2-8]\d{3}[ -]?\d{4}(?![\d%])|(?<![\d₡$])(?:\+?1[ -]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/g;
/** The part of an answer that asks, without the text to copy. */
const sinTexto=(d:string)=>d.replace(/:\n"[^"]*(?:"|$)/,':\n'),cortado=(d:string)=>/:\n"[^"]*$/.test(d);
const PIDIO={nombre:/\b(?:su nombre|qu[eé] nombre va|your name|what name goes)\b/i,telefono:/\b(?:su tel[eé]fono|tel[eé]fono y correo|your phone|phone and email)\b/i};
export const pidio=(que:keyof typeof PIDIO,d:string):boolean=>PIDIO[que].test(sinTexto(d))||cortado(d);
const NO_ES_NOMBRE=/^(?:receptionists?|recepcionistas?|cashiers?|cajer[oa]s?|waiters?|waitress(?:es)?|saloner[oa]s?|drivers?|chofer(?:es)?|cooks?|cociner[oa]s?|cleaners?|nann(?:y|ies)|niner[oa]s?|nurses?|enfermer[oa]s?|baristas?|bartenders?|mechanics?|guards?|guardas?|vendedor\w*|asistentes?|assistants?|secretari[oa]s?|typing|no|si|yes|yep|nope|ok|okay|listo|ya|nada|nadie|ningun[oa]?|none|nothing|skip|next|siguiente|paso|omitir|despues|luego|ahorita|later|now|ahora|manana|tomorrow|gracias|thanks|done|dele|dale|claro|sure|hola|hello|hi|hey|buenas|bueno|perfecto|great|good|cool|espere|wait|todavia|aun|eso|esto|asi|escribal[oa]|write|texto|text|excel|word|office|canva|photoshop|quickbooks|sap|autocad|powerpoint|outlook|ingles|english|espanol|spanish|frances|french|portugues|portuguese|licencia|license|colegio|escuela|school|college|universidad|university|bachiller\w*|bachillerato|noveno|octavo|setimo|septimo|sexto|decimo|undecimo|quinto|cuarto|tercero|segundo|primero|primaria|secundaria|tecnico|diploma|degree|full|part|medio|tiempo|weekends?|weekdays|nights|mornings|evenings|sabados?|domingos?|noches|tardes|mananas|lunes|martes|miercoles|jueves|viernes|solo|only|also|tambien|varios|several|many|muchos|pocos|mis?|my|el|la|los|las|un|una|the|a|an|en|in|at|on|con|with|de|for|para|por|years?|anos?|meses|months?|about|como|y|and|i|yo|se|soy|im|tengo|have|responsable|puntual|honest\w*|hard|team|trabajador\w*|amable|friendly|costa|rica|san|santa|soltero|soltera|casado|casada|latte|food|customer|sales|ventas|caja|cash|dog|cats?|kids|ninos|house|casa|hotel|bar|carta|curriculum|resume|cv|letter|maybe|quizas?|creo|idk|dunno|pues|diay|mae|actually|mejor|otro|otra|remote|remoto|foto|photo|privado|private|anonimo|anonymous|every|each|cada|todos?|todas?|always|siempre|sometimes|veces|often|daily|summers?|winters?|spring|season|verano|semana|semanas|weeks?|month|day|days|dia|dias|hour|hours|horas?|night|noche|mornings?|cousins?|primos?|aunt|uncle|tio|tia|vecin[oa]s?|neighbors?|free|gratis|paid|cleaning|cooking|driving|math|music|guitar|dishes|platos|cocina|kitchen|garden|jardin|farm|finca|church|iglesia|truck|bus|carro|car|moto|bike|cloud|tools|animals?|perros?|gatos?|horses?|college|some|few|little|poco|mucho|bien|well|fast|rapido|seguridad|security|salon|soda|restaurante?|taller|shop|studio|estudio|clinica|super|tienda|store|company|empresa|\w+[mt]el[oa]|(?:haga|escriba|pase|ponga|mande)l[oa])$/;
/** The most common last names, for «yeslin mora». */
const APELLIDO=new Set('abarca acosta aguero aguilar alfaro alpizar alvarado alvarez araya arce arias arguedas arroyo astua avila badilla barboza barquero barrantes blanco bolanos bonilla brenes cabezas calderon calvo camacho campos canales cardenas carranza carrillo carvajal cascante castillo castro cerdas cespedes chacon chaves chavarria chavez chinchilla cordero cordoba corrales cortes cruz cubillo cubero delgado diaz duarte duran elizondo escalante espinoza esquivel fallas fernandez flores fonseca fuentes gamboa garcia garita garro gomez gonzalez granados guerrero guevara gutierrez guzman hernandez herrera hidalgo jara jimenez jirón leiton leon lizano lobo lopez loria madrigal madriz marin martinez masis mata matarrita medina mejia mena mendez mendoza meza miranda molina monge montero montoya mora morales moreno munoz murillo naranjo navarro nunez obando ocampo ordonez orozco ortega ortiz pacheco padilla palma paniagua parra perez picado pineda porras portuguez prado quesada quiros ramirez ramos retana reyes rivas rivera robles rodriguez rojas roman romero ruiz salas salazar salguero sanabria sanchez sandi sandoval segura sequeira serrano sibaja sirias solano solis solorzano soto suarez tenorio torres trejos ulate umana urena valerio valverde vargas vasquez vega vegas velasquez venegas villalobos villegas vindas viquez zamora zeledon zuniga brooks brown cole davis dunn johnson jones miller smith taylor thomas williams wilson bell'.split(' '));
const VERBAL=/(?:ando|iendo|ing|aba|cion|tion|ments?|mente|ista|ero|era|eros|eras|tor|dor|dora|ness|ship|ware)$/;
const M=(w:string)=>/^(?:de|del|la|las|los|y)$/i.test(w)?w.toLowerCase():w.charAt(0).toLocaleUpperCase('es')+w.slice(1);
/** «Yendry», «rosa elena», «Marta Solis»: a name, or null. `recien`: it was what the last answer asked for. `ajeno`: a place or a trade. */
function nombreEn(parte:string,recien:boolean,ajeno:(x:string)=>boolean):string|null{
 const x=parte.trim().replace(/^(?:(?:es|soy|it'?s|its|i'?m|i am|nombre|name|me llamo|mi nombre es|my name is)\s*:?\s+)+/i,'').replace(/[.!]+$/,'').trim(),ws=x.split(/\s+/);
 if(!/^\p{L}[\p{L}'’-]*(?: \p{L}[\p{L}'’.-]*){0,4}$/u.test(x)||x.length>50)return null;
 const plano=ws.map(solo),dePila=esDePila(plano[0]!),mayus=ws.every(w=>/^\p{Lu}/u.test(w)||/^(?:de|del|la|las|los|y)$/i.test(w));
 if(plano.some(w=>w!=='de'&&w!=='la'&&w!=='del'&&w!=='los'&&w!=='las'&&w!=='y'&&NO_ES_NOMBRE.test(w)))return null;
 if(!dePila&&(plano.some(w=>w.length>4&&VERBAL.test(w))||plano[0]!.length<3||ajeno(x)))return null;
 /* Two small words that nobody is called: «latte art», «every summer». */if(!dePila&&!mayus&&ws.length>1&&!plano.slice(1).some(w=>APELLIDO.has(w)))return null;
 /* Not asked just now: with its capitals, or a known name alone. */
 if(recien?ws.length>2&&!mayus&&!dePila:!(dePila&&(ws.length<=2||mayus)||mayus&&ws.length>1))return null;
 return ws.map(M).join(' ');
}
const NO_TIENE_TEL=/\b(?:no tengo|sin|dont have an?y?|no) (?:\w+ ){0,2}(?:telefono|celular|cel|phone|cell)\b/,DE_OTRO=/\b(?:jef[ea]|boss|referencia\w*|references?|supervisor\w*|patron\w*|manager|vecin[oa]|mama|mom|papa|dad)\b/,NIEGA=/\b(?:no es mi nombre|ese no es|no me llamo|not my name|thats not my name)\b/;
export type Persona={nombre:string|null;telefono:string|null;/** What of it was asked in this chat. */pedidos:{nombre:boolean;telefono:boolean};/** They said they have none. */sinTelefono:boolean;/** The last message was only this. */ultimo:boolean};
/** `turnos`: the chat before the last message. */
export function quienEs(turnos:readonly Turno[],crudo:string,/** The one that the rules took. */deReglas:string|null,ajeno:(x:string)=>boolean):Persona{
 let nombre:string|null=null,telefono:string|null=null,sinTelefono=false,ultimo=false,pidioNombre=false,pidioTel=false,recien={nombre:false,telefono:false};
 for(const t of [...turnos,{role:'user',content:sinCierre(crudo)??crudo}]){
  if(t.role==='assistant'){recien={nombre:pidio('nombre',t.content),telefono:pidio('telefono',t.content)};pidioNombre||=recien.nombre;pidioTel||=recien.telefono;continue;}
  const s=solo(t.content);ultimo=false;if(NIEGA.test(s)){nombre=null;continue;}
  const deOtro=DE_OTRO.test(s),tels=deOtro?[]:t.content.replace(NO_TELEFONO,' ').match(TELEFONO)??[];if(tels.length)telefono=tels.at(-1)!.trim();else if(NO_TIENE_TEL.test(s))sinTelefono=true;
  const trasDecirlo=/(?:me llamo|mi nombre es|my name'?s?(?: is)?|^\s*(?:(?:nombre|name)\s*:|nombre es|name is))\s+(\p{L}[^,;.\n]*)/iu.exec(t.content)?.[1]?.split(/\s+/)??[];let fin=1;while(fin<Math.min(trasDecirlo.length,5)&&/* «My name is Tessa Brandt I was a teacher». */trasDecirlo[fin]!=='I'&&(/^\p{Lu}/u.test(trasDecirlo[fin]!)||APELLIDO.has(solo(trasDecirlo[fin]!))||esDePila(solo(trasDecirlo[fin]!))||/^(?:de|del|la|los)$/.test(trasDecirlo[fin]!)&&/^\p{Lu}/u.test(trasDecirlo[fin+1]??'')))fin++;
  const dicho=trasDecirlo.length?trasDecirlo.slice(0,fin).join(' '):null;
  const partes=t.content.replace(TELEFONO,',').split(/[,;\n]+|\s(?:y|and)\s(?=(?:mi|my|el|the|tel|cel|phone))/i).map(x=>x.replace(/^\s*(?:(?:y|and)\s+)?(?:(?:mi|my|el|the)\s+)?(?:tel[eé]fono|tel|cel(?:ular)?|phone|n[uú]mero|number)(?:\s+(?:es|is))?[\s:.]*$/i,'').trim()).filter(Boolean);
  const n:string|null=dicho&&!NO_ES_NOMBRE.test(solo(dicho).split(' ')[0]!)?dicho.split(/\s+/).map(M).join(' '):!pidioNombre?partes.length===1&&!nombre&&esDePila(solo(partes[0]!).split(' ')[0]!)&&!ajeno(partes[0]!)?nombreEn(partes[0]!,false,ajeno):null:(!nombre||recien.nombre||!esDePila(solo(nombre).split(' ')[0]!)||partes[0]&&solo(partes[0]).startsWith(`${solo(nombre)} `))&&partes.length&&partes.length<=2?nombreEn(partes[0]!,recien.nombre,ajeno):null;
  if(n)nombre=n;ultimo=(!!n&&!dicho||tels.length>0||NO_TIENE_TEL.test(s))&&partes.length<=(n?1:0)+(NO_TIENE_TEL.test(s)&&!n?partes.length:0);
 }
 /* What the rules took for a name: not a place, a trade, nor «Tessa Brandt I». */const suyo=deReglas?.replace(/ I$/,'').trim();
 return {nombre:nombre??(suyo&&nombreEn(suyo,false,ajeno)?suyo:null),telefono,pedidos:{nombre:pidioNombre,telefono:pidioTel},sinTelefono:sinTelefono&&!telefono,ultimo};
}
// ---- What comes back.
const CORRIGE=/^(?:(?:ah|ay|oh|uy|y|and|pero|but|no) )*(?:perdon|sorry|digo|mejor|actually|en realidad|mentira|wait|corrijo|correction|me equivoque|i mean|al final)\b|\b(?:me equivoque|my mistake|no \d+|not \d+|cambi[ea]\w*|change)\b/;
const SACA=/\b(?:quit\w*|borr(?:e|ele|eme|ar)|saqu(?:e|ele|eme) (?!(?:el |la )?(?:bachi|sexto|noveno|titulo|octavo|setimo|decimo|tecnico|mi|un))|elimin\w*|remove|delete|drop|take (?:out|off|it|that)|leave (?:out|it|that)|no (?:ponga|mencione|incluya|diga)|dont (?:put|mention|include|say)|no l[oa] (?:quiero|ponga)|skip that|sin l[oa] de|ya no va)\b/;
export const saca=(x:string):boolean=>QUITA.test(solo(x))||SACA.test(solo(x));
const CIERRE=/^(?:gracias|thank|atentamente|saludos|sincerely|best|regards|kind|cordial|me gustaria (?:conversar|hablar)|i would (?:like|love) to (?:talk|discuss)|i look forward|quedo|espero|\[(?:su|your|nombre|telefono|phone))/,SALUDO=/^(?:estimad|dear|hello|hola|buen[oa]s|to whom|a quien)/;
const PLANTILLA=/\b(?:me interesa|interested in|express(?:ing)? my interest|would like to apply|quiero postular|apply for|conversar con ustedes|talk with you|su tiempo|your time)\b/;
export type Fuentes={/** The text of the answer before. */antes:readonly string[];/** The facts that the rules took, in their words. */reglas:readonly string[];/** Read by a rule that needs no other check: «I can use Excel». */seguras?:readonly string[]};
/** `texto` with what it lost. `vale`: the sentence still holds on what they said. */
export function conLoQueTenia(texto:readonly string[],f:Fuentes,o:{dichos:readonly string[];l:L|null;vale:(x:string)=>boolean;nombre:string|null}):string[]{
 const out=[...texto],ultimo=o.dichos.at(-1)??'',u=solo(ultimo),quita=saca(ultimo),cambia=CORRIGE.test(u),suyas=palabras(ultimo),reglas=f.reglas.flatMap(palabras);
 const suNombre=new Set(o.nombre?palabras(o.nombre):[]),corregidas=o.dichos.some((d,i)=>i>0&&CORRIGE.test(solo(d))&&/\d/.test(solo(d).split(' ').map(w=>CIFRA[w]??w).join(' ')));
 const pone=(c0:string,deReglas:boolean,segura=false,/** What went before it in the old text. */previas:readonly string[]|null=null)=>{
  const c=c0.replace(/\s*\[[^\]]*\]/g,'').trim(),ws=palabras(c).filter(w=>!suNombre.has(w));if(!ws.length||SALUDO.test(llano(c))||CIERRE.test(llano(c))||PLANTILLA.test(llano(c)))return;
  if(o.l){const i=idiomaDe(c);if(i&&i!==o.l&&!o.dichos.some(d=>solo(d).includes(solo(c))))return;}
  const falta=lasQueFaltan(ws,out.flatMap(palabras));if(!falta.length)return;
  /* They took it out, or put another thing in its place. */if(!deReglas&&quita&&(!f.reglas.length||falta.some(w=>!reglas.some(y=>misma(w,y)))))return;
  if(!deReglas&&(cambia||corregidas)&&falta.every(w=>/^\d+$/.test(w)))return;if(cambia&&falta.some(w=>/^\d+$/.test(w))&&/\d/.test(suyas.join(' ')))return;
  if(deReglas&&corregidas&&falta.some(w=>/^\d+$/.test(w)))return;
  if(!segura&&!o.vale(punto(c)))return;
  /* «Chapeaba patios en Liberia», and they had said «soy de Liberia». */if(!deReglas&&falta.length<ws.length&&f.reglas.some(r=>{const rs=palabras(r);return falta.every(w=>rs.some(y=>misma(w,y)))&&rs.length<=falta.length&&o.vale(punto(r));}))return;
  /* Only a piece of it is missing: it goes with the sentence that has the rest. */
  const trozos=c.replace(/[.!]+$/,'').split(/,\s+/),j=trozos.length>1?out.findIndex(x=>!PLANTILLA.test(llano(x))&&!lasQueFaltan(palabras(trozos[0]!),palabras(x)).length&&palabras(trozos[0]!).length>0):-1;
  if(j>=0){const mas=trozos.slice(1).filter(t=>lasQueFaltan(palabras(t),out.flatMap(palabras)).length),y=`${out[j]!.replace(/[.!]+$/,'')}${mas.map(t=>`, ${/^\p{Lu}\p{Ll}/u.test(t)&&!/^I\b/.test(t)?t.charAt(0).toLowerCase()+t.slice(1):t}`).join('')}.`;if(mas.length&&o.vale(y)){out[j]=y;return;}}
  /* A sentence of the new text that says less of the same. */const i=out.findIndex(x=>{const xs=palabras(x);return xs.length>0&&!PLANTILLA.test(llano(x))&&!lasQueFaltan(xs,ws).length;});if(i>=0){out[i]=punto(c);/* And another that is in it now. */for(let y=out.length-1;y>=0;y--)if(y!==i){const ys=palabras(out[y]!);if(ys.length&&!lasQueFaltan(ys,ws).length)out.splice(y,1);}return;}
  const fin=out.findIndex(x=>CIERRE.test(llano(x))),tope=fin>0?fin:out.length;
  /* It goes back to its place: after the one it followed. */let donde=tope;if(previas){const tras=previas.toReversed().map(p=>{const ps=palabras(p);return ps.length?out.findIndex(x=>!lasQueFaltan(ps,palabras(x)).length):-1;}).find(i=>i>=0);donde=tras===undefined?out.findIndex(x=>!SALUDO.test(llano(x))&&!PLANTILLA.test(llano(x))):tras+1;if(donde<0||donde>tope)donde=tope;}
  out.splice(donde,0,punto(c.charAt(0).toUpperCase()+c.slice(1)));
 };
 f.antes.forEach((c,i)=>pone(c,false,false,f.antes.slice(0,i)));for(const c of f.reglas)pone(c,true);for(const c of f.seguras??[])pone(c,true,true);
 return out;
}
const PROGRAMA='(excel|word|power ?point|office|canva|photoshop|quickbooks|quick books|autocad|outlook|sap|google (?:docs|sheets))';
const ESCRITO:Record<string,string>={excel:'Excel',word:'Word',powerpoint:'PowerPoint','power point':'PowerPoint',office:'Office',canva:'Canva',photoshop:'Photoshop',quickbooks:'QuickBooks','quick books':'QuickBooks',autocad:'AutoCAD',outlook:'Outlook',sap:'SAP','google docs':'Google Docs','google sheets':'Google Sheets'};
/** «Excel yes, sap no», «quickbooks»: a program they said they can use. */
export function programasDichos(dichos:readonly string[],l:L):string[]{
 const si=new Set<string>();for(const d of dichos)for(const p of d.split(/[,;.\n]+|\s(?:y|and|pero|but)\s/i)){const t=solo(p),m=new RegExp(`^(?:(?:se usar|uso|manejo|i (?:can )?use|i know) )?${PROGRAMA}(?: (si|yes|no|not))?$`).exec(t)??new RegExp(`^(si|yes|no|not) ${PROGRAMA}$`).exec(t);if(!m)continue;const [a,b]=m.slice(1),prog=ESCRITO[a!]??ESCRITO[b!],no=/^(?:no|not)$/.test(ESCRITO[a!]?b??'':a!);if(!prog)continue;if(no)si.delete(prog);else si.add(prog);}
 const xs=[...si];return xs.length?[l==='es'?`Sé usar ${xs.length>1?`${xs.slice(0,-1).join(', ')} y ${xs.at(-1)}`:xs[0]}.`:`I can use ${xs.length>1?`${xs.slice(0,-1).join(', ')} and ${xs.at(-1)}`:xs[0]}.`]:[];
}
/** «About 60 trips», «8 años», after one thing: how much of it. Goes with the last sentence of what they had told. */
const CUANTO=/^(?:(?:y|and|pues|eran?|fueron|it was|como|unos|unas|about|like|around|casi|almost|mas de|more than|over) )*(?:\d{1,4}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten) [a-z]{3,}(?: [a-z]{3,}){0,2}$/;
export const soloCuanto=(x:string):boolean=>CUANTO.test(solo(x))&&!/[?¿@]/.test(x);
export function conCuanto(texto:readonly string[],antes:string,ultimo:string,vale:(x:string)=>boolean):string[]{
 if(!soloCuanto(ultimo)||!lasQueFaltan(palabras(ultimo),texto.flatMap(palabras)).length)return [...texto];
 const de=palabras(antes);let mejor=-1,n=0;texto.forEach((x,i)=>{const k=de.filter(w=>palabras(x).some(y=>misma(w,y))).length;if(k>n){n=k;mejor=i;}});if(mejor<0)return [...texto];
 const y=`${texto[mejor]!.replace(/[.!]+$/,'')}, ${ultimo.trim().replace(/[.!]+$/,'').replace(/^(?:(?:y|and|pues)\s+)+/i,'').replace(/^\p{Lu}/u,c=>c.toLowerCase())}.`;return vale(y)?texto.map((x,i)=>i===mejor?y:x):[...texto];
}
// ---- «I do payroll from 2018 to 2023».
const PASADO_EN:Record<string,string>={do:'did',take:'took',teach:'taught',drive:'drove',sell:'sold',run:'ran',make:'made',write:'wrote',keep:'kept',lead:'led',build:'built',speak:'spoke',go:'went',feed:'fed',cut:'cut',set:'set',put:'put',get:'got',give:'gave',ride:'rode',am:'was',have:'had',grow:'grew',catch:'caught',buy:'bought',hold:'held',sew:'sewed'},PARTICIPIO:Record<string,string>={do:'done',take:'taken',drive:'driven',run:'run',write:'written',speak:'spoken',go:'gone',give:'given',ride:'ridden',grow:'grown',am:'been',get:'gotten'};
const enEd=(v:string)=>/e$/.test(v)?`${v}d`:/[^aeiou]y$/.test(v)?v.replace(/y$/,'ied'):/^[^aeiou]*[aeiou][bdgklmnprt]$/.test(v)?`${v}${v.at(-1)}ed`:`${v}ed`;
const PASADO_ES:Record<string,string>={hago:'hice',soy:'fui',atiendo:'atendí',vendo:'vendí',conduzco:'conduje',sirvo:'serví',coso:'cosí',barro:'barrí',reparto:'repartí',juego:'jugué'};
const HECHO=/\b(?:did|was|used to|left|until|quit|stopped|worked|before|ended)\b/,CERRADO=/\b(?:from|between|de|desde|entre) (?:el )?(?:19|20)\d\d (?:to|until|and|through|a|al|hasta|y) (?:el )?(?:19|20)\d\d\b/;
/** A time that is over is in the past; and a time that goes on, in English, is «I have groomed for 5 years». */
export function tiempoCerrado(x:string,dichos:readonly string[],l:L):string{
 const t=llano(x);
 if(l==='es'){const m=/^(Hago|Soy|Atiendo|Vendo|Conduzco|Sirvo|Coso|Barro|Reparto|Juego|Trabajo|Cuido|Limpio|Cocino|Manejo|Ayudo|Llevo|Pinto|Cargo|Lavo|Reparo|Instalo|Entrego)(?= )/.exec(x);if(!m||!CERRADO.test(t))return x;const v=m[1]!.toLowerCase(),y=PASADO_ES[v]??`${v.slice(0,-1).replace(/c$/,'qu').replace(/g$/,'gu')}é`;return `${y.charAt(0).toUpperCase()}${y.slice(1)}${x.slice(v.length)}`;}
 const m=/^I ([a-z]+)(?= )/.exec(x);if(!m||/(?:ed|did|was|ran|sold|made|took|taught|drove|have|had|can|will|would|could|am|know|speak|live|want|like)$/.test(m[1]!))return x;
 const v=m[1]!,cerrado=CERRADO.test(t),dura=/\bfor (?:about |over |almost |more than |the last )?(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten) (?:years?|months?|yrs?)\b/.exec(t);if(!cerrado&&!dura||Object.values(PASADO_EN).includes(v))return x;
 const n=dura?/\d+|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/.exec(dura[0].slice(4))?.[0]:null,suya=n?dichos.map(solo).find(d=>new RegExp(`\\b(?:${n}|${Object.entries(CIFRA).filter(([,c])=>c===n).map(([w])=>w).join('|')||n})\\b`).test(d)):null;
 const pasado=cerrado||!!suya&&HECHO.test(suya);return `I ${pasado?PASADO_EN[v]??enEd(v):`have ${PARTICIPIO[v]??PASADO_EN[v]??enEd(v)}`}${x.slice(m[0].length)}`;
}
/** «Perdón, 2 años», taken by the rules with no new text between: the text of before says it too. */
export function conLaCifraDeAhora(texto:readonly string[],reglas:readonly string[],dichos:readonly string[]):string[]{
 if(!dichos.some((d,i)=>i>0&&CORRIGE.test(solo(d))&&/\d/.test(d)))return [...texto];const N=/(?<![\d.,])(\d{1,4})(?= (?:años?|mes(?:es)?|years?|yrs?|months?|summers?|veranos?)(?!\p{L}))/iu;
 return texto.map(x=>{const n=N.exec(x)?.[1],ws=palabras(x).filter(w=>!/^\d+$/.test(w));if(!n)return x;const r=reglas.find(y=>{const ys=palabras(y).filter(w=>!/^\d+$/.test(w));return N.test(y)&&ys.length>0&&!lasQueFaltan(ys,ws).length;}),m=r?N.exec(r)![1]!:n;return m===n||reglas.some(y=>N.exec(y)?.[1]===n)?x:x.replace(N,m);});
}
// ---- What is asked, one at a time and once.
const ASK:Record<'nombre'|'telefono',Record<L,string>>={nombre:{es:'su nombre',en:'your name'},telefono:{es:'su teléfono',en:'your phone number'}};
const CONTACTO=/\b(?:nombre|name|apellidos?|surname|direccion|address|telefono|celular|phone|contact\w*|correo|e ?mail)\b/;
/** `dichos`: what the assistant has said. */
export function loQueFalta(leido:readonly string[],p:Persona,o:{dichos:readonly string[];final:boolean;l:L;conPuesto:boolean}):string[]{
 const antes=solo(o.dichos.map(sinTexto).join(' . ')),no=(k:'nombre'|'telefono')=>k==='nombre'?!!p.nombre:!!p.telefono||p.sinTelefono;
 /* With the final text what is missing is said again, one thing. */if(o.final){const k=(['nombre','telefono'] as const).find(y=>!no(y));return k?[ASK[k][o.l]]:[];}
 if(!no('nombre')&&!p.pedidos.nombre)return [ASK.nombre[o.l]];
 const otra=leido.find(x=>!CONTACTO.test(solo(x))&&!palabras(x).every(w=>palabras(antes).some(y=>misma(w,y))));if(otra)return [otra];
 return !no('telefono')&&!p.pedidos.telefono?[ASK.telefono[o.l]]:[];
}
const ES_DE_QUIEN=/^(?:me llamo|mi nombre es|soy|my name is|i am|im|nombre|name)\b/;
/** The text with who it is: on top in a resume, at the end in a letter. */
export function conQuienEs(texto:readonly string[],p:Persona,doc:'cv'|'carta'):string{
 const n=p.nombre?solo(p.nombre):null,xs=texto.flatMap(x=>{if(!n)return [x];const t=solo(x);if(t===n||ES_DE_QUIEN.test(t)&&t.replace(ES_DE_QUIEN,'').trim()===n)return [];/* «I am Sam and I walk dogs». */const m=new RegExp(`^(?:Me llamo|Mi nombre es|Soy|My name is|I am|I'm) ${p.nombre!.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:,| y| and) (.{8,})$`,'iu').exec(x);/* «Soy Rodolfo Camacho soldador, empecé…», with no comma after it: the name is on top already. */const y=m?.[1]??(doc==='cv'?new RegExp(`^(?:Me llamo|Mi nombre es|Soy|My name is|I am|I'm) ${p.nombre!.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')} (.{8,})$`,'iu').exec(x)?.[1]:undefined);return [y?y.charAt(0).toUpperCase()+y.slice(1):x];});
 const cuerpo=xs.join(' ');
 if(doc==='cv')return `${[p.nombre,p.telefono].filter(Boolean).join('\n')}${p.nombre||p.telefono?'\n':''}${cuerpo}`;
 const puso={n:!p.nombre,t:!p.telefono};let y=cuerpo;
 y=y.replace(/\[(?:su |mi )?(?:nombre(?: completo)?|your name|name|full name)\]/giu,m=>p.nombre&&!puso.n?(puso.n=true,p.nombre):m).replace(/\[(?:su |mi )?(?:tel[eé]fono|n[uú]mero de tel[eé]fono|(?:your )?phone(?: number)?)\]/giu,m=>p.telefono&&!puso.t?(puso.t=true,p.telefono):m);
 if(n&&solo(y).includes(n))puso.n=true;if(p.telefono&&y.includes(p.telefono))puso.t=true;
 const fin=[puso.n?'':p.nombre,puso.t?'':p.telefono].filter(Boolean).join(', ');return fin?`${y}${/[.!?,]$/.test(y)?'':'.'} ${fin}`:y;
}
// ---- «Done», «thats all», «ya».
const CIERRA=/^(?:(?:ok|okay|bueno|listo|y|and|no|pues|gracias|thanks|well|alright|perfecto|great) )*(?:ya estuvo|(?:ya )?eso seria(?: todo)?|no mas|es todo|(?:ya )?(?:termine|terminamos|acabe)|(?:im |i am |all )?(?:finished|set|good)|finish|thats (?:it|all|everything|about it)|that will be all|nothing(?: else| more)?|nada(?: mas)?|no hay mas|(?:pase|pasem)[el]\w*(?: (?:a|en) limpio)?)(?: (?:gracias|thanks|please|porfa|por favor|then|for now|por ahora|creo|i think|pase\w* (?:a|en) limpio))*$/;
/** «Tobias Renner. finish it»: who it is, and that they are done. The part before the closing words, or null. Round 93. */
export function sinCierre(x:string):string|null{
 const m=/^(\s*[^.,;\n]{3,45}(?:[.,;]?\s*\+?\d[\d -]{6,14})?)[.,;\n]+\s*([^.,;\n]{2,40})[.!\s]*$/u.exec(x);if(!m)return null;const t=solo(m[2]!);
 return (CIERRELO.test(t)||TERMINO.test(t))&&/^\s*(?:(?:me llamo|soy|my name is|i am|i'm) )?\p{Lu}\p{Ll}+(?:\s\p{Lu}\p{Ll}+){0,3}(?:[.,;]?\s*\+?\d[\d -]{6,14})?$/u.test(m[1]!)?m[1]!:null;
}
/** They have no more to tell: the final text. «Nada», «nothing», alone, after a question, only pass it. */
export const termino=(x:string,/** The answer before asked something. */pregunto:boolean):boolean=>{const t=solo(sinCierre(x)===null?x:x.replace(sinCierre(x)!,'').replace(/^[\s.,;]+/,''));return TERMINO.test(t)||CIERRELO.test(t)||CIERRA.test(t)&&!(pregunto&&/^(?:nada|nothing|no mas|im good|good|set)$/.test(t));};
export const pasa=(x:string):boolean=>SALTA.test(solo(x))||/^(?:no|despues|luego|later|ahora no|not now|ahorita no|mas tarde|ningun[oa]?|none|nope|(?:despues|luego) (?:le |se )?(?:lo |la )?(?:doy|digo|mando|pongo)(?: \w+){0,3}|(?:ill|i will) (?:tell|give) (?:you )?(?:it )?later)$/.test(solo(x));
/** «Escríbalo», «give me the text»: nothing new in it. «Más formal», «más corto» are for the reading. */
export const soloPideElTexto=(x:string):boolean=>/^(?:(?:ok|okay|bueno|listo|ya|dele|si|yes|and|y|entonces|ahora|now|please|porfa|por favor|can you|could you|puede|podria|me) )*(?:(?:escriba|haga|pase|de|mande|ponga|muestre)(?:me|se)?l[oa]|(?:escriba|haga|de|pase|muestre|mande)me (?:el|la|mi|ese|esa) (?:texto|curriculum|cv|carta)(?: final| completo| completa)?|el texto(?: final)?|write (?:it|the (?:text|resume|letter))(?: (?:up|out))?|(?:give|show|send) me (?:the|my) (?:(?:final|full|whole|complete) )?(?:text|resume|cv|letter|version)|(?:give|show) (?:it to me|me)|the (?:final )?text)(?: (?:ya|porfa|por favor|please|now|then|gracias|thanks))*$/.test(solo(x));
/** «Stayed at home mom»: that is what they are, not what they did. */
export const amaDeCasa=(x:string):string=>x.replace(/^(I was a |I )?stay(?:ed)?[ -]at[ -]home (mom|dad|mother|father|parent)\b/i,(_m,a:string|undefined,b:string)=>a&&/was/.test(a)?`I was a stay-at-home ${b}`:`Stay-at-home ${b}`);
