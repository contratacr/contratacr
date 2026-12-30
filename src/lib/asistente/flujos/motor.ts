import {z} from 'zod';
import {defineTool,params} from '@/lib/asistente/define';
import {allowsAuth} from '@/lib/asistente/permiso';
import {cuentaUnDespido,soloCortesia,temaFijo} from '@/lib/asistente/limites';
import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {cantonesDe,extraerValor,fold,formaValida,leerOpcion,leerOpciones,leerValor,mostrarValor,noEntendi,noEntendiEsto,partesDeZona} from '@/lib/asistente/flujos/leer';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {Accion,FlujoAbierto} from '@/lib/asistente/interpretar';
import type {Campo,Datos,Fila,Flujo,Hecho,Opcion,Texto2,Valor} from '@/lib/asistente/flujos/tipos';
import type {AssistantTool,CardField,Chip,EstadoDeFlujo,ToolContext,ToolResult} from '@/lib/asistente/types';

/**
 * The engine of the guided flows. Pure: no state on the server. Each turn receives the state the browser kept, checks it again,
 * reads the message and answers with the next question, or with the summary card when nothing is missing.
 */
/** Reads open text with the model: receives the fields that are still empty and returns what it found, as text. */
export type ExtraerConModelo=(texto:string,campos:readonly Campo[])=>Promise<Record<string,unknown>|null>;
/** `duda`: the message is not an answer (a question, an emergency). The caller answers it and then repeats `pregunta`. */
export type Turno={via:'flujo';result:ToolResult}|{via:'cancelado';result:ToolResult}|{via:'duda';pregunta:ToolResult;/** What the message meant, when it was already read. */accion?:Accion}|{via:'libre'};
/** Reads with the model a message the rules cannot place: an answer, a change, a way out or something else. */
export type Interpretar=(texto:string,abierto:FlujoAbierto)=>Promise<Accion|null>;
/** An answer given by a control of the chat instead of by text (uploaded photos). */
export type RespuestaDirecta={campo:string;valor:string[]};

const di=(ctx:Pick<ToolContext,'locale'>,t:Texto2)=>t[ctx.locale];
const SI=/^(?:si|claro|correcto|ok|dale|yes|yep|sure|y)(?: (?:si|claro|por favor|porfa|please|agregar|agregue|quiero|otr[oa]|mas|add|one|more|another|senor|gracias))*$/,NO=/^(?:no|ninguna?|nada mas|solo es[eoa]s?|(?:just|only) (?:that|this) one|eso es todo|eso nada mas|ya no|ya esta|ya estuvo|ya|listo|asi esta bien|nope|none|that is all|that ?s all|no more|done)(?: (?:eso|es|todo|nada|mas|muchas gracias|mil gracias|gracias|solo|ya|esta|asi|bien|that|s|is|all|thanks|more|hay|tengo|tuve|solo es[eoa]s?|solo (?:tuve|tengo) es[eoa]s?|solo uno|ese es el unico|fue el unico|ningun[oa]? ?(?:otr[oa]|mas)|he tenido (?:otr[oa]|mas)|(?:just|only) (?:that|this) one|only one|just one))*$/;
const CANCELAR=/^(cancelar|cancele|cancelelo|cancelar todo|salir|olvidelo|dejelo asi|ya no quiero|no quiero seguir|(?:actually )?(?:mejor|better) (?:no|not)|(?:ya no )?mejor (?:lo|la) dejo(?: asi| ahi| para despues)?|ya no (?:lo |la )?(?:ocupo|necesito|publico|publique)|(?:actually )?(?:dont|do not) post it|cancel|cancel it|stop|quit|exit|nvm|never mind|nevermind|forget it|(?:mejor (?:no )?)?(?:despues|luego|mas tarde|otro dia|manana) (?:lo|la) (?:hago|sigo|termino|veo)|mejor (?:no )?(?:despues|luego|mas tarde|otro dia)|maybe later|i ?ll (?:do|finish) it later|i (?:dont|do not) want (?:to continue|it anymore|this anymore))(?: (?:muchas )?gracias| thanks| thank you| por favor| please)?$/;
const LUEGO=/^(?:(?:mejor|bueno|ok|gracias|better|ahora no|ahorita no|no puedo ahora) )*(?:(?:despues|luego|mas tarde|otro dia|manana|al rato) (?:lo |la )?(?:termino|sigo|continuo|seguimos|completo)|(?:lo |la )?(?:termino|sigo|continuo|completo) (?:despues|luego|mas tarde|otro dia|manana|al rato)|(?:not now |maybe )?i ?ll (?:finish|continue|do) (?:it |this )?(?:later|tomorrow))(?: (?:gracias|thanks))?$/;
/** Words that can call a document off. A bare «no», the answer to «¿agrega otro?», is not one: the model took it for one and the quote was lost. */
const PIDE_SALIR=/\b(?:ya no|no (?:lo |la )?(?:quiero|ocupo|necesito|voy|haga\w*|siga)|dej\w*|cancel\w*|olvid\w*|borr\w*|elimin\w*|descart\w*|anul\w*|salir|despues|luego|otro dia|mejor no|dont|do not|stop|forget|never ?mind|later|quit|scrap|drop|discard|delete)\b/;
/** «Ya no, mejor déjelo así», «no, olvídelo», «ok cancel that»: the way out with other words around it. */
const YA_NO=/^(?:(?:no|ya|gracias|thanks|mejor|bueno|ok|sabe que|ay|es que|pensandolo bien|actually|sorry|perdon|disculpe|you know what) )*(?:(?:dejelo|dejemoslo|dejela|dejemosla|olvidelo|olvidemoslo|olvidese|cancelelo|cancele|cancelar|cancel|forget)(?: (?:it|that|this|eso|todo|asi|ahi|no mas|nomas|por ahora|for now|about|la solicitud|el curriculum|la carta|la cotizacion|la publicacion))*|(?:ya no|no) (?:lo |la )?(?:quiero|ocupo|necesito)(?: (?:nada|hacerl[oa]|seguir|publicar(?:l[oa])?|la solicitud|continuar))?)(?: (?:gracias|por favor|porfa|thanks|please))*$/;
/** The person calls it off in their own words, with a reason before or after: «ya consiguió mi hermano, cancele», «olvídelo, ya lo arreglé». */
const DEJA='(?:cancel(?:ar|e|en|emos|o|elo|ela|emoslo|emosla)?|olvid(?:elo|ela|ese|emoslo|emosla)|(?:dejelo|dejela|dejemoslo|dejemosla)(?: (?:asi|ahi|no mas|nomas|por ahora|quedito))?|never ?mind|forget (?:it|about it|that)|call it off|scrap (?:it|that)|drop it)';
const TODO='(?: (?:it|that|this|eso|esto|todo|asi|ahi|no mas|nomas|por ahora|for now|mejor|please|por favor|porfa|gracias|muchas gracias|thanks|thank you|entonces|then|(?:la|el|esa|ese|esta|este|mi|the|my) (?:solicitud|curriculum|cv|carta|cotizacion|publicacion|pedido|formulario|request|resume|letter|cover letter|quote|post|whole thing)))*';
const RAZON='(?: (?:ya (?!no\\b)|que ya|porque|es que|pues|mi |me |lo |la |no |i |my |we |because|its |it ).*)?';
const DEJARLO=[new RegExp(`^(?:(?:no|ya|mejor|bueno|ok|ay|sabe que|disculpe|perdon|sorry|actually|please|por favor|quiero|quisiera|puede|i want to|can you|lets) )*${DEJA}${TODO}${RAZON}$`),new RegExp(`^(?!.*\\b(?:no|dont|do not) (?:lo |la )?(?:cancel|olvid|forget)).{3,120} (?:asi que |entonces |mejor |so |please )*${DEJA}${TODO}$`),
 /^(?:(?:no|mejor|bueno|ok|disculpe|perdon|gracias) )*ya no(?: (?:lo |la )?(?:quiero|ocupo|necesito|hace falta|voy a (?:hacer|publicar|seguir)\w*|me interesa))?(?: (?:nada|hacerl[oa]|seguir|continuar|publicarl[oa]|(?:publicar|hacer|seguir con|terminar)(?: nada)?|mas|gracias|muchas gracias|la solicitud|el curriculum|la carta|eso|esto))*(?: (?:ya (?!no\b)|porque|es que|mi |me ).*)?$/,
 /^(?:(?:no|actually|sorry|ok) )*i (?:dont|do not|no longer) (?:need|want) (?:it|this|that|the (?:request|letter|resume)|to (?:do|post|continue|make)(?: (?:it|this))?)(?: (?:anymore|any more|now|thanks))*$/];
/** «Ya no», where more was offered («¿Tuvo otro trabajo?»), means there is no more; it does not call the whole thing off. */
const NO_HAY_MAS=/^(?:no )?ya no(?: (?:gracias|mas|nada mas))?$/;
/** An order not to do the very thing the form is for: «no publique nada, …», «don't post it». */
const NO_LO_HAGA=/^(?:(?:no|ya no|mejor|ok|bueno|deje|dejelo|sorry|actually|perdon|disculpe|please|por favor) )*(?:no|dont|do not) (?:lo |la |me )?(?:publi\w*|haga\w*|mande\w*|envie\w*|guarde\w*|siga\w*|post|send|publish|save|continue)(?: (?:nada|eso|esto|it|that|anything|(?:la|el|the|my|mi) (?:solicitud|curriculum|cv|carta|publicacion|request|resume|letter|post)))(?! (?:todavia|aun|yet)\b).*$/;
/** «Ok, luego lo hago», «después», «maybe later»: not now. «Después lo termino» keeps it on hold (LUEGO). */
const OTRO_DIA=/^(?:(?:ok|bueno|si|mejor|gracias|no|ahorita no|then|well|thanks|dale|esta bien) )*(?:(?:lo |la )?(?:hago|veo|hacemos|vemos) (?:luego|despues|mas tarde|otro dia|manana|al rato)|(?:luego|despues|mas tarde|otro dia|manana|al rato)(?: (?:lo|la) (?:hago|veo|hacemos|vemos))?|(?:maybe |perhaps )?later|another (?:day|time)|not (?:now|today)|i ?ll do it (?:later|tomorrow|another day))(?: (?:gracias|thanks|mejor|entonces|then))*$/;
export const loDeja=(texto:string,opcional=false):boolean=>{const t=fold(texto);if(t.split(' ').length<=24&&(NO_LO_HAGA.test(t)||OTRO_DIA.test(t)))return true;return t.split(' ').length<=24&&!/^\s*(?:no|don['’]?t|do not)\s+(?:lo |la |me )?cancel/i.test(texto)&&(CANCELAR.test(t)||YA_NO.test(t)||DEJARLO.some(r=>r.test(t)))&&!(opcional&&NO_HAY_MAS.test(t));};
/** What comes after leaving, when it asks for something else; null when it only gives the reason. */
export function dejaYPregunta(texto:string):string|null{
 const m=/^\s*([^.;!?]{2,60}?)\s*[,.;!]+\s*(?:y |pero |and |but )?([\s\S]{6,})$/u.exec(texto);if(!m||!loDeja(m[1]!))return null;
 const t=fold(m[2]!);return /\?\s*$/.test(m[2]!)||/^(?:yo )?(?:hay|busco|ocupo|necesito|quiero|donde|quien|cuanto|como|cual|que|tienen|digame|muestreme|mejor busque|is there|are there|do you|i need|looking for|find|where|who|how|what|which|show me)\b/.test(t)?m[2]!.trim():null;
}
/** «Actually just looking for a babysitter for one night in Tamarindo», in the middle of a vacancy: the need, to look for it. */
export function mejorBusca(texto:string,locale:'es'|'en'):string|null{
 const m=/^(?:(?:actually|sorry|no|wait|mejor|perdon|en realidad|pensandolo bien|solo|just|never ?mind|im|i m|i am|ya) )+(?=(?:looking for|i need|i want|need|busco|ocupo|necesito|quiero) )/.exec(fold(texto));
 if(!m||/\b(?:contrat\w*|hir(?:e|ing)|emplead\w*|employees?|vacante|vacancy|tiempo completo|medio tiempo|full time|part time|salario|salary|al mes|per month|experiencia|experience)\b/.test(fold(texto))||certezaDe(texto,locale)!=='segura')return null;
 return fold(texto).slice(m[0].length);
}
/** «No sé», where an answer was asked: not a name nor a value. */
const NO_SABE=/^(?:(?:pues|ay|la verdad|bueno|mmm|es que|todavia|aun|eso|well|honestly) )*(?:no (?:lo |la )?se(?: (?:todavia|aun|la verdad|eso|bien|cual))?|ni idea|no tengo idea|no estoy segur[oa]|no sabria(?: decirle)?|no (?:lo )?recuerdo(?: (?:bien|exactamente|(?:de )?(?:el|la|los|las) \w+))?|no me acuerdo(?: (?:bien|exactamente|(?:de|del) (?:(?:el|la|los|las) )?\w+))?|no idea|i (?:dont|don t|do not) (?:really )?know(?: yet)?|not sure(?: yet)?|idk|i (?:dont|don t|cant|can t) (?:remember|recall)(?: (?:the |what |which )?\w+)?)(?: (?:todavia|aun|gracias))?$/;
/** Openings that are seldom the answer to an open question: another fact, an order, a doubt. */
const SOSPECHA=/^(?:(?:y|pero|no|bueno|ok|espere|perdon|ah|and|but|wait|oh) )*(?:me llamo|mi nombre|soy|vivo|tengo|no|ya|mejor|quit\w*|elimin\w*|borr\w*|pong\w*|agreg\w*|anad\w*|cambi\w*|corrij\w*|sin|mas|menos|ocupo|busco|necesito|si|ok|listo|perdon|i m|im|i am|my name|i live|i have|i need|add|remove|change|dont|put|make|shorter|longer|actually|instead)\b/;
/** An order about what is already there. */
const ES_ORDEN=/^(?:(?:y|no|mejor|por favor|porfa|ah|please|and|tambien|also) )*(?:quit|elimin|borr|saqu|pong|agreg|anad|sum|cambi|corrij|hag|mas |menos |sin |con |remov|delet|add|put|change|make|shorter|longer|without|with )\w*/;
/** «Ya le dije», «ya lo puse arriba»: it is somewhere above. With the answer after it, the answer counts. */
const YA_DIJE=/^\s*(?:(?:pero|eso|si|sí|no|ay|but)[\s,]+)*(?:(?:eso\s+)?ya\s+(?:se\s+)?(?:lo\s+|la\s+|le\s+|les\s+|los\s+|las\s+)*(?:dije|di|puse|mencion[eé]|escrib[ií]|contest[eé]|respond[ií]|hab[ií]a\s+dicho)|(?:i\s+)?(?:already|just)\s+(?:told|said|gave|wrote|answered|mentioned))(?![\p{L}])(?:\s+(?:eso|esto|antes|arriba|todo|you|that|it|this|before|above|so|en\s+el\s+(?:primer\s+)?mensaje|al\s+(?:principio|inicio)))*[\s,.:;!]*/iu;
const NO_LO_VEO:Texto2={es:'Disculpe, no encuentro ese dato en lo que me escribió.',en:'Sorry, I cannot find that in what you wrote.'},OTRA_VEZ:Texto2={es:'Disculpe, todavía me falta ese dato.',en:'Sorry, I am still missing that.'};
/** A part of a row the person has nothing for. */
const SIN_DATO=(t:string)=>NO_SABE.test(t)||OMITIR.test(t)||SIN_ESO.test(t)||/^(?:no|nada|ningun[oa]?|nop|nope|none|n a|prefiero no decir\w*|no (?:lo |la )?(?:pongo|ponga)|dejel[oa] (?:sin eso|en blanco)|leave it (?:out|blank))$/.test(t);
/** The row being asked for one of its parts. */
function parteAbierta(c:Campo|null,e:EstadoDeFlujo,ctx:ToolContext):{x:Campo;fila:Fila}|null{
 if(c?.tipo!=='grupo'||e.cual||!e.fila||!Object.keys(e.fila).length)return null;
 const fila=e.fila,x=(c.campos??[]).find(y=>aplica(y,fila,ctx)&&fila[y.clave]===undefined);
 return x?{x,fila}:null;
}
const conFila=(c:Campo,e:EstadoDeFlujo,datos:Datos,fila:Fila):Datos=>{const l=(datos[c.clave] as Fila[]|undefined)??[];return {...datos,[c.clave]:e.indice!==undefined&&l[e.indice]?l.map((y,n)=>n===e.indice?fila:y):[...l,fila]};};
/** What the rows still miss stays empty: the person has finished. */
async function cerrarFilas(campos:readonly Campo[],datos:Datos,ctx:ToolContext):Promise<Datos>{
 const d={...datos};
 for(const c of campos){const l=c.tipo==='grupo'?d[c.clave] as Fila[]|undefined:undefined;if(!l?.some(y=>validarFila(c,y,ctx)))continue;
  const nuevas:Fila[]=[];
  for(const y of l){const z:Fila={...y};for(const x of c.campos??[])if(aplica(x,z,ctx)&&z[x.clave]===undefined&&await x.leer?.('omitir',ctx,z)==='-')z[x.clave]='-';nuevas.push(z);}
  d[c.clave]=nuevas;}
 return d;
}
const VECES=2;
const OMITIR=/^(omitir|omitala|omitalo|saltar|sin eso|no tengo|no aplica|ninguno|ninguna|no por ahora|skip|skip it|none|not now|i dont have one|i don t have one)$/;
/** The same said with its name: «no tengo el anuncio», «I don't have the ad», «nunca he trabajado». Only where a question can be skipped. */
const SIN_ESO=/^(?:(?:no|aun no|todavia no) (?:lo |la |los |las )?tengo(?: \w+){0,3}|i (?:dont|don t|do not) have(?: \w+){0,3}|mejor no|(?:no|nunca) (?:he )?(?:trabajado|trabaje|estudiado|estudie)|i (?:have )?never worked(?: before)?|(?:i (?:have|ve got) )?no (?:work |job |previous )?experience(?: yet)?|sin experiencia)$/;
/** «No, eso es todo» in the middle of a row: the row stays as it is and there are no more. */
/** «Enséñeme cómo va», «ya hágalo así»: the document with what there is, without the optional questions left. */
const VERLO=/^(?:(?:ok|bueno|ya|si|y|a ver|please|and|so|well|can you|can i|puede|puedo|podria|quiero|me) )*(?:(?:ensene|muestre|deje|dejeme|let me|show)(?:me|melo|mela|lo|la)?|verl[oa]|ver|see|hagal[oa]|termine(?:l[oa])?|finish|asi dejel[oa]|dejel[oa] asi)(?: (?:me|it|lo|la|ver|see|como|how|va|quedando|quedo|quedaria|esta|it|is|looks?|going|ya|now|asi|el|the|my|mi|curriculum|cv|resume|carta|letter|documento|document|que|lleva|hasta|ahora|so|far|por|favor|please|like|that|this|de|una|vez))*$/;
/** «Póngalo bonito para que no se vea tan pobre» is about the look of the paper, never a fact to keep. */
const DE_FORMA=/\b(?:bonit[oa]|que (?:no )?se (?:vea|oiga|lea)|make it (?:look|sound))\b/;
const TERMINA=/^(?:no )?(?:eso es todo|nada mas|solo eso|asi esta bien|that ?s all|that is all|nothing else|no more|asi dejel[oa]|dejel[oa] asi|(?:ya )?no quiero poner (?:nada )?mas|that ?s fine|thats fine|nah)$/;
const NO_ENTIENDE=/^(?:no se que (?:poner|decir|escribir)|i (?:dont|don t|do not) know what to (?:put|say|write)|no (?:le )?entiendo|no entendi|(?:y )?que (?:significa|quiere decir|es)(?: eso| esto)?|what does (?:that|this|it) mean|what is that|i (?:dont|don t|do not) (?:get it|understand))(?: (?:eso|esto|la pregunta|that|this))?$|^(?:y )?(?:que (?:me recomienda\w*|me aconseja\w*|le pongo|pongo|puedo poner|debo poner|deberia poner)|what (?:should|do|can) i (?:put|write|say))\b.{0,20}$/;
/** Back to what was being done: the same question again. */
const VOLVER=/^(?:(?:ok|bueno|listo|ahora si|now) )*(?:sigamos|seguimos|sigo|continuemos|continuar|volvamos|volver|volviendo|back to|lets continue|let s continue|continue)\b.{0,40}$/;
/** Another need said in the middle of an open answer: «espere, antes busque un dentista en Liberia». A person who looks for a job is
 *  answering, and in a flow about a service, «busco alguien que…» is its description. */
const ANTES_DE=/^(?:(?:ok|pero|but) )*(?:espere|espereme|un momento|antes|primero|wait|hold on|first)\b/,PIDE_BUSCAR=/\b(?:busco|busque(?:me)?|buscar|buscame|ocupo|necesito|donde (?:hay|queda)|hay (?:algun|una?)|find(?: me)?|look for|looking for|i need|where)\b/;
function esOtraNecesidad(texto:string,t:string,datos:Datos,ctx:ToolContext):boolean{
 if(datos.servicio!==undefined||!PIDE_BUSCAR.test(t)||/\b(?:trabajo|empleo|puesto|brete|job|work|position)\b/.test(t)||!objetivoDe(texto,ctx.locale))return false;
 return ANTES_DE.test(t)||/^(?:busco|busque(?:me)?|donde|find|where)\b/.test(t)&&!!lugarEnFrase(texto);
}
/** «Hay trabajos de cocinera en Heredia», in the middle of a résumé: a search, never the job they had. */
const HAY_TRABAJO=/^(?:(?:y|pero|ah|and|but|ok) )*(?:(?:hay|habra|is there|are there|any) (?:(?:algun\w*|any|un) )?|(?:busque(?:me)?|find(?: me)?|show me|muestreme|ensename|enseneme) (?:(?:unos|algunos|some) )?)(?:[a-z]+ ){0,2}(?:trabajos?|empleos?|vacantes?|bretes?|jobs?|work|openings?|vacanc(?:y|ies))\b/;
const CAMBIAR=/^(?:quiero |deseo |i want to |please )?(?:cambiar|cambie|corregir|corrija|editar|modificar|change|edit|fix)\b ?(?:algo|something|la respuesta|the answer)?(?: ?(.*))?$/;
/** «Espere, se me quema el arroz», «sorry, my phone is ringing»: the person stops for a moment and answers nothing. */
const UN_MOMENTO=/^(?:(?:ay|uy|ok|no|perdon|disculpe|sorry|oh) )*(?:espere(?:me|se)?|aguante|(?:deme )?un (?:momento|momentito|segundo|minuto|toque)|ya (?:vuelvo|vengo|regreso)|hold on|(?:give me )?(?:one|a) (?:second|moment|minute|sec)|just a (?:second|sec|minute|moment)|wait|be right back|brb)\b ?/,LO_INTERRUMPE=/^(?:(?:ay|uy|perdon|disculpe|sorry|oh|que) )*(?:(?:es )?que )?(?:(?:mi|el|la|un|una|my|the|a) )?(?:\w+ ){0,3}(?:(?:me|nos) (?:esta|estan) (?:llamando|hablando|buscando)|se (?:me )?(?:esta )?(?:quem|cay|reg|derram)\w*|(?:is|are) (?:ringing|barking|crying|calling|burning|knocking))\b/;
/** «Ya volví», «ok back»: the same question again. */
const AQUI_ESTOY=/^(?:(?:ok|listo|bueno|ay|perdon|disculpe|sorry|alright|now) )*(?:ya (?:volvi|regrese|llegue|estoy(?: aqui| de vuelta)?)|(?:i ?m )?back(?: now)?|aqui estoy|de vuelta|volvi)(?: (?:gracias|thanks))?$/;
const interrumpe=(texto:string,t:string,documento:boolean)=>{const m=UN_MOMENTO.exec(t),resto=m?t.slice(m[0].length):t;return !/\?\s*$/.test(texto)&&t.split(' ').length<=14&&(!!m&&(!resto||/^(?:por favor|porfa|please|gracias)$/.test(resto))||(!!m||documento)&&LO_INTERRUMPE.test(resto));};
const CORRIGE=/^(?:no,? |wait,? |espere,? |oops,? perdon,? |mejor |en realidad |disculpe,? |sorry,? |actually,? )/;
const PREGUNTA=/^(¿|(?:(?:wait|hold on|hey|espere|una pregunta) )*(que(?! (?:tenga|sea|sepa|pueda|este|hable|viva|maneje|trabaje|venga|traiga|incluya|lleve|cocine|cuide|limpie|no)n?\b)|cual|cuales|como|cuando|cuanto|cuanta|cuantos|por que|para que|quien|donde|se puede|puedo|es gratis|hay que|tengo que|what|which|how|when|why|who|where|can i|do i|is it|does|should i)\b)/;

const camposDe=async(f:Flujo,datos:Datos,ctx:ToolContext)=>typeof f.campos==='function'?f.campos(datos,ctx):f.campos;
const opcionesDe=async(c:Campo,datos:Datos,ctx:ToolContext):Promise<readonly Opcion[]>=>typeof c.opciones==='function'?c.opciones(datos,ctx):c.opciones??[];
const preguntaDe=(c:Campo,datos:Datos,ctx:ToolContext)=>di(ctx,typeof c.pregunta==='function'?c.pregunta(datos,ctx):c.pregunta);
const aplica=(c:Campo,datos:Datos,ctx:ToolContext)=>!c.aplica||c.aplica(datos,ctx);

export const estadoVacio=(id:string):EstadoDeFlujo=>({id,datos:{},campo:null,omitidos:[],clave:crypto.randomUUID()});
/** Same data, same text, whatever the order of the keys. */
const huella=(d:Datos,sin:readonly string[])=>JSON.stringify(Object.keys(d).filter(k=>!sin.includes(k)).sort().map(k=>[k,d[k]]));
/** Shape of what the browser sends back; its content is checked field by field in `limpiar`. */
const valor=z.union([z.string().max(5000),z.array(z.string().max(2000)).max(40),z.array(z.record(z.string().max(40),z.string().max(5000))).max(40)]);
export const esquemaDeEstado=z.object({id:z.string().regex(/^[a-z][a-z0-9_]{2,40}$/),datos:z.record(z.string().max(60),valor),campo:z.string().max(60).nullable().default(null),omitidos:z.array(z.string().max(60)).max(60).default([]),fila:z.record(z.string().max(40),z.string().max(5000)).nullable().optional(),otra:z.boolean().optional(),cual:z.boolean().optional(),veces:z.record(z.string().max(130),z.number().int().min(0).max(20)).optional(),despues:z.array(z.string().max(60)).max(60).optional(),pausa:z.boolean().optional(),idioma:z.enum(['es','en']).optional().catch(undefined),indice:z.number().int().min(0).max(100).optional(),clave:z.string().max(60).optional(),hecho:z.boolean().optional(),preparado:z.object({huella:z.string().max(30000),claves:z.array(z.string().max(60)).max(20)}).optional(),anterior:z.record(z.string().max(60),valor).optional().catch(undefined)});

function validarFila(c:Campo,fila:Fila,ctx:ToolContext):Campo|null{
 for(const x of c.campos??[]){
  if(!aplica(x,fila,ctx))continue;
  const v=fila[x.clave];
  if(!v){if(x.obligatorio!==false)return x;continue;}
  if(!formaValida(x,v,ctx,Array.isArray(x.opciones)?x.opciones:[])||x.validar?.(v,fila,ctx))return x;
 }
 return null;
}
async function problemaDe(c:Campo,v:Valor,datos:Datos,ctx:ToolContext):Promise<Texto2|null>{
 if(!formaValida(c,v,ctx,await opcionesDe(c,datos,ctx)))return noEntendi(c);
 if(c.tipo==='texto'&&c.min&&(v as string).trim().length<c.min)return {es:`Cuénteme un poco más (al menos ${c.min} caracteres).`,en:`Tell me a bit more (at least ${c.min} characters).`};
 if(c.tipo==='zona'&&c.precision==='canton'&&!partesDeZona(v)?.cantonId)return {es:'¿En qué cantón?',en:'In which canton?'};
 if(c.tipo==='grupo'){
  const filas=v as Fila[];
  if(filas.length<(c.min??(c.obligatorio===false?0:1)))return {es:'Falta agregar al menos una línea.',en:'Add at least one line.'};
  if(filas.some(f=>validarFila(c,f,ctx)))return {es:'Una de las líneas está incompleta.',en:'One of the lines is incomplete.'};
 }
 return c.validar?.(v,datos,ctx)??null;
}

/** Drops what is not a field of this flow, does not apply or is no longer valid, and fills what the account already has. */
async function limpiar(f:Flujo,e:EstadoDeFlujo,ctx:ToolContext):Promise<{campos:readonly Campo[];datos:Datos}>{
 let datos:Datos={};let campos=await camposDe(f,e.datos,ctx);
 // Twice: the fields may depend on the answers (the questions of a service).
 for(let i=0;i<2;i++){
  datos={};
  for(const c of campos){
   const v=e.datos[c.clave];
   if(v!==undefined&&aplica(c,datos,ctx)&&(c.tipo==='grupo'?formaValida(c,v,ctx,[]):!await problemaDe(c,v,datos,ctx)||(c.tipo==='zona'&&!!partesDeZona(v))))datos[c.clave]=v;
   else if(v===undefined&&c.deLaCuenta&&(ctx.user||c.deLaPagina)&&e.campo!==c.clave&&!e.omitidos.includes(c.clave)&&aplica(c,datos,ctx)){
    const suyo=await c.deLaCuenta(ctx,datos).catch(()=>null);
    if(suyo&&!await problemaDe(c,suyo,datos,ctx))datos[c.clave]=suyo;
   }
  }
  campos=await camposDe(f,datos,ctx);
 }
 const doc=f.documento,id=doc?e.datos[doc.campo]:null;
 if(doc&&typeof id==='string'&&id&&ctx.user&&await doc.esSuyo(id,ctx).catch(()=>false))datos[doc.campo]=id;
 return {campos,datos};
}

/** The next thing missing; what was left for the end goes last. */
async function falta(campos:readonly Campo[],datos:Datos,e:EstadoDeFlujo,ctx:ToolContext):Promise<Campo|null>{
 const fin=e.despues??[];
 return await faltaDe(fin.length?campos.filter(c=>!fin.includes(c.clave)):campos,datos,e,ctx)??(fin.length?faltaDe(campos.filter(c=>fin.includes(c.clave)),datos,e,ctx):null);
}
async function faltaDe(campos:readonly Campo[],datos:Datos,e:EstadoDeFlujo,ctx:ToolContext):Promise<Campo|null>{
 for(const c of campos){
  if(c.generado||c.callado&&datos[c.clave]===undefined||!aplica(c,datos,ctx)||(c.conSesion&&!ctx.user))continue;
  const v=datos[c.clave];
  if(v===undefined){if(c.obligatorio!==false||!e.omitidos.includes(c.clave))return c;continue;}
  if(await problemaDe(c,v,datos,ctx))return c;
 }
 return null;
}

const LEYENDO:Texto2={es:'Leyendo su respuesta...',en:'Reading your answer...'};
/** One row of a group, in one line: the same words as the summary. */
function nombreDeFila(c:Campo,fila:Fila,datos:Datos,ctx:ToolContext):string{
 const t=c.mostrar?c.mostrar([fila],ctx,{...datos,[c.clave]:[fila]}):Object.values(fila).filter(Boolean).slice(0,2).join(', ');
 return t.split('\n')[0]!.trim()||Object.values(fila)[0]||'';
}
const AGREGAR:Texto2={es:'Agregar otra',en:'Add another'},QUITAR:Texto2={es:'Quitar',en:'Remove'};
const ES_AGREGAR=/^(agreg|sum|anad|add|otr[ao]\b|another)/,ES_QUITAR=/^(quit|elimin|borr|remov|delet)/;
const filasComoOpciones=(c:Campo,filas:readonly Fila[],datos:Datos,ctx:ToolContext):Opcion[]=>filas.map((f,i)=>{const n=nombreDeFila(c,f,datos,ctx);return {id:String(i),es:n,en:n};});
const partesDeFila=(c:Campo,fila:Fila,ctx:ToolContext):Opcion[]=>(c.campos??[]).filter(x=>fila[x.clave]!==undefined&&aplica(x,fila,ctx)).map(x=>({id:x.clave,...x.etiqueta}));
/** «Cambiar experiencia»: which row, then what of it; the other rows and the rest of that one stay. */
function preguntaCual(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,ctx:ToolContext,antes=''):ToolResult{
 const filas=datos[c.clave] as Fila[],fila=e.indice===undefined?undefined:filas[e.indice];
 const chips:Chip[]=[...(fila?partesDeFila(c,fila,ctx):filasComoOpciones(c,filas,datos,ctx)),fila?QUITAR:AGREGAR].map(o=>({label:di(ctx,o),text:di(ctx,o)}));
 const texto=fila?di(ctx,{es:`¿Qué cambia de "${nombreDeFila(c,fila,datos,ctx)}"?`,en:`What do you want to change in "${nombreDeFila(c,fila,datos,ctx)}"?`}):di(ctx,{es:'¿Cuál cambia?',en:'Which one do you want to change?'});
 return {kind:'question',text:[antes,texto].filter(Boolean).join('\n'),chips,flujo:{estado:{id:f.id,datos,campo:c.clave,omitidos:e.omitidos,clave:e.clave,preparado:e.preparado,veces:e.veces,despues:e.despues,cual:true,...(fila?{indice:e.indice}:{})},trabajando:di(ctx,LEYENDO)}};
}
/** A row was chosen. With a single field there is nothing to choose inside it: it is said again. */
function elegirFila(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,i:number,ctx:ToolContext):ToolResult|Promise<ToolResult>{
 const s={...e,campo:c.clave,fila:null,otra:undefined,cual:true,indice:i};
 return (c.campos??[]).length>1?preguntaCual(f,c,s,datos,ctx):pregunta(f,c,{...s,fila:{}},datos,ctx);
}

/** `antes` says that the answer was not understood: it does not go with the next question. */
const esDuda=(c:Campo,antes:string,ctx:ToolContext)=>[noEntendi(c),...(c.campos??[]).map(noEntendi)].some(x=>antes===di(ctx,x))||/^(?:No hay problema|No problem|No veo eso|I do not see|Disculpe, |Sorry, )/.test(antes);
const enFrase=(t:string)=>/^\p{Lu}{2}/u.test(t)?t:t.charAt(0).toLowerCase()+t.slice(1);
const SALTAR:Texto2={es:'Omitir',en:'Skip'};
/** `intento`: the person did answer and `antes` says what to correct: that text goes alone the second time. */
async function pregunta(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,ctx:ToolContext,antes='',intento=false):Promise<ToolResult>{
 const chips:Chip[]=[];const chip=(t:Texto2)=>chips.push({label:di(ctx,t),text:di(ctx,t)});
 if(c.tipo==='grupo'&&e.cual&&!e.fila&&(datos[c.clave] as Fila[]|undefined)?.length)return preguntaCual(f,c,e,datos,ctx,antes);
 let texto=preguntaDe(c,datos,ctx),fila=e.fila?{...e.fila}:null,otra=false,indice:number|undefined;
 let actual=c;
 if(c.tipo==='grupo'){
  const filas=(datos[c.clave] as Fila[]|undefined)??[];
  // Rows that came incomplete: one by one, only what each is missing.
  let i=fila?e.indice:undefined;
  if(!fila){const j=filas.findIndex(x=>validarFila(c,x,ctx));if(j>=0){i=j;fila={...filas[j]};}}
  const vieja=e.cual&&i!==undefined?filas[i]:undefined;
  const pendiente=vieja&&fila?campoDeLaFila(c,fila,vieja,ctx):i!==undefined&&fila?validarFila(c,fila,ctx):null;
  if(pendiente&&fila){delete fila[pendiente.clave];indice=i;}
  const siguiente=pendiente??(fila||!filas.length||e.otra===false?(c.campos??[]).find(x=>aplica(x,fila??{},ctx)&&fila?.[x.clave]===undefined):undefined);
  if(siguiente){fila??={};actual=siguiente;texto=preguntaDe(siguiente,fila,ctx);const cual=indice===undefined||vieja?'':(c.campos??[]).filter(x=>x.clave!=='fechas').map(x=>fila![x.clave]).find(x=>x&&x!=='-')??'';if(cual)texto=`${cual.length>60?`${cual.slice(0,60).replace(/\s+\S*$/,'')}…`:cual}: ${texto}`;
   if(vieja){const v=vieja[siguiente.clave]??'';antes=[antes,di(ctx,{es:'Ahora dice: ',en:'Now it says: '})+(siguiente.mostrar?.(v,ctx,vieja)||((c.campos??[]).length>1?v:nombreDeFila(c,vieja,datos,ctx)))].filter(Boolean).join('\n');chip(QUITAR);}}
  else{fila=null;otra=true;texto=di(ctx,c.otra??{es:'¿Agrega otra?',en:'Add another one?'});chip({es:'Sí, agregar',en:'Yes, add'});chip({es:'No, eso es todo',en:'No, that is all'});}
 }
 if(!otra){
  const opciones=await opcionesDe(actual,datos,ctx),zona=actual.tipo==='zona'?partesDeZona(datos[c.clave]):null;
  if(actual.tipo==='zona'&&zona&&!zona.cantonId&&actual.precision==='canton'){
   texto=di(ctx,{es:`¿En qué cantón de ${zona.provincia}?`,en:`In which canton of ${zona.provincia}?`});
   for(const o of cantonesDe(zona.provinciaId))chip(o);
  }else if(actual.tipo==='zona'&&!opciones.length)for(const p of ['San José','Alajuela','Cartago','Heredia','Guanacaste','Puntarenas','Limón'])chip({es:p,en:p});
  else for(const o of opciones.slice(0,24))chip(o);
  for(const s of typeof actual.sugerencias==='function'?actual.sugerencias(fila??datos):actual.sugerencias??[])chip(s);
  if(actual.obligatorio===false)chips.push({label:di(ctx,actual.saltar??SALTAR),text:di(ctx,actual.saltar??SALTAR)});
 }
 // Never the same question more than twice: without it if it can be, at the end, or waiting for the person.
 const filasHay=((c.tipo==='grupo'?datos[c.clave]:undefined) as Fila[]|undefined)??[];
 const cual=otra?`${c.clave}+${filasHay.length}`:actual!==c?`${c.clave}.${actual.clave}.${indice??filasHay.length}${fila&&Object.keys(fila).length&&actual===c.campos?.[0]?'+':''}`:c.tipo==='zona'&&partesDeZona(datos[c.clave])?`${c.clave}:canton`:c.clave,van=e.veces?.[cual]??0;
 if(van===1&&actual!==c&&fila&&f.entero&&!antes)antes=di(ctx,OTRA_VEZ);
 // In a document read whole, what has a safe reading of its own is asked once: the summary shows it to be changed.
 const tope=f.entero&&ctx.ia&&c.tipo==='opcion'&&c.porDefecto?1:VECES;
 if(intento&&antes&&van>=tope&&van<tope+2&&tope===VECES)texto='';
 else if(van>=tope&&!e.cual){
  const base:EstadoDeFlujo={...e,datos,campo:null,fila:null,otra:undefined,indice:undefined},nota=antes&&!esDuda(c,antes,ctx)?`${antes.split('\n')[0]} `:'';
  // A part of a row that can stay empty («¿qué hacía ahí?») is left empty.
  if(actual!==c&&fila){
   const vacio=actual.obligatorio===false?'':await actual.leer?.('omitir',ctx,fila);
   if(typeof vacio==='string'&&(!vacio||!actual.validar?.(vacio,fila,ctx))){
    const llena:Fila={...fila,[actual.clave]:vacio};
    // Not one row told: there is none, and «¿tuvo otro?» makes no sense.
    if(c.obligatorio===false&&!filasHay.length&&Object.values(llena).every(x=>!x||x==='-'))return seguir(f,{...base,omitidos:[...new Set([...e.omitidos,c.clave])]},ctx,nota.trim());
    if(f.entero&&ctx.ia)return seguir(f,{...base,datos:conFila(c,{...e,indice},datos,llena)},ctx,nota.trim());
    return indice===undefined?pregunta(f,c,{...e,fila:llena},datos,ctx,nota.trim()):pregunta(f,c,{...e,fila:null,indice:undefined,otra:true},{...datos,[c.clave]:filasHay.map((y,n)=>n===indice?llena:y)},ctx,nota.trim());
   }
  }
  // «No sé» is one of its answers: it stands, and the summary shows it to be changed.
  const supuesto=c.porDefecto?.(datos,ctx)??(c.tipo==='opcion'?(await opcionesDe(c,datos,ctx)).find(x=>/^(?:unknown|not_sure|unsure|any)$/.test(x.id))?.id:undefined);if(supuesto&&!await problemaDe(c,supuesto,datos,ctx))return seguir(f,{...base,datos:{...datos,[c.clave]:supuesto}},ctx,nota.trim());
  // Closed for good: without rows it would be asked again from the start, forever.
  if(otra)return seguir(f,filasHay.length||c.obligatorio!==false?base:{...base,omitidos:[...new Set([...e.omitidos,c.clave])]},ctx,antes);
  if(c.obligatorio===false&&(c.tipo!=='grupo'||!fila||!Object.keys(fila).length))return seguir(f,{...base,omitidos:[...new Set([...e.omitidos,c.clave])]},ctx,nota.trim()||di(ctx,{es:'Sigo sin ese dato.',en:'I will go on without that.'}));
  if(c.tipo!=='grupo'&&!e.despues?.includes(c.clave)){
   const despues=[...(e.despues??[]),c.clave];
   if(await faltaDe((await camposDe(f,datos,ctx)).filter(x=>!despues.includes(x.clave)),datos,e,ctx))return seguir(f,{...base,despues},ctx,nota.trim()||[c.alPausar?di(ctx,c.alPausar):'',di(ctx,{es:'Lo otro lo vemos al final.',en:'We will come back to the rest at the end.'})].filter(Boolean).join(' '));
  }
  return pausar(f,c,{...e,fila,indice},datos,ctx,nota+(c.alPausar?`${di(ctx,c.alPausar)} `:'')+di(ctx,{es:`Lo demás ya está anotado. Solo falta esto: ${enFrase(di(ctx,c.etiqueta))}. Cuando quiera terminar, escriba "sigamos". Mientras tanto, puede preguntarme otra cosa.`,en:`I have the rest noted. Only this is missing: ${enFrase(di(ctx,c.etiqueta))}. To finish it, type "continue". Meanwhile, you can ask me something else.`}),c.tipo==='opcion'?await opcionesDe(c,datos,ctx):[]);
 }
 if(actual.varias&&!van&&texto)texto=`${texto} ${di(ctx,{es:'Puede decir más de una.',en:'You can give more than one.'})}`;
 return {kind:'question',text:[antes,texto].filter(Boolean).join('\n'),chips,
  flujo:{estado:{id:f.id,datos,campo:c.clave,omitidos:e.omitidos,clave:e.clave,preparado:e.preparado,veces:{...e.veces,[cual]:van+1},...(e.despues?.length?{despues:e.despues}:{}),...(fila?{fila}:{}),...(indice!==undefined?{indice}:{}),...(otra?{otra:true}:{}),...(e.cual&&fila?{cual:true}:{})},trabajando:di(ctx,await loQueHace(f,c,e,datos,ctx,actual.tipo==='grupo'||!!fila)),
   ...(actual.tipo==='archivo'&&actual.subida&&ctx.user?{subida:{campo:c.clave,tipo:actual.subida,max:actual.maxArchivos??1}}:{})}};
}

/** The field of the row being changed: the one taken out of it. */
const campoDeLaFila=(c:Campo,fila:Fila,vieja:Fila,ctx:ToolContext):Campo|null=>(c.campos??[]).find(x=>aplica(x,fila,ctx)&&fila[x.clave]===undefined&&((c.campos??[]).length===1||vieja[x.clave]!==undefined))??null;
/** What will take the time after this answer: writing, only if nothing else is left to ask. */
async function loQueHace(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,ctx:ToolContext,enFila:boolean):Promise<Texto2>{
 if(!f.preparar||!f.trabajando||enFila)return LEYENDO;
 const quedan=(await camposDe(f,datos,ctx)).some(x=>x.clave!==c.clave&&!x.generado&&!x.callado&&datos[x.clave]===undefined&&!e.omitidos.includes(x.clave)&&aplica(x,datos,ctx)&&!(x.conSesion&&!ctx.user)&&!!di(ctx,x.etiqueta));
 return quedan?LEYENDO:f.trabajando;
}

/** The summary card. Nothing is saved: applyConfirmed() is the only door. */
async function resumen(f:Flujo,campos:readonly Campo[],datos:Datos,e:EstadoDeFlujo,ctx:ToolContext):Promise<ToolResult>{
 const fields:CardField[]=[...(await f.encabezado?.(datos,ctx)??[])];
 for(const c of campos)if(datos[c.clave]!==undefined&&aplica(c,datos,ctx)){
  const value=c.mostrar?c.mostrar(datos[c.clave]!,ctx,datos):mostrarValor(c,datos[c.clave]!,ctx,await opcionesDe(c,datos,ctx));
  if(value)fields.push({label:di(ctx,c.etiqueta),value});
 }
 fields.push(...(await f.review?.(datos,ctx)??[]));
 const estado:EstadoDeFlujo={id:f.id,datos,campo:null,omitidos:e.omitidos,clave:e.clave??crypto.randomUUID(),preparado:e.preparado};
 return {kind:'confirm',card:{tool:f.id,title:di(ctx,f.titulo),fields,input:{datos,omitidos:e.omitidos,clave:estado.clave},confirmLabel:di(ctx,typeof f.confirmar==='function'?f.confirmar(datos,ctx):f.confirmar),flujo:estado,trabajando:di(ctx,f.trabajando??LEYENDO),...(f.chipsDeResumen?{chips:f.chipsDeResumen(datos,ctx).map(x=>({label:di(ctx,x),text:di(ctx,x)}))}:{}),...(!allowsAuth(f.auth,ctx.user)&&!ctx.user?{pideSesion:true}:{})}};
}

/** The next question or the summary, from a state. */
export async function seguir(f:Flujo,e:EstadoDeFlujo,ctx:ToolContext,antes=''):Promise<ToolResult>{
 const {campos,datos}=await limpiar(f,e,ctx);
 const no=await f.impide?.(datos,ctx);
 if(no)return {kind:'answer',text:no.text,href:no.href??null,ctaLabel:no.ctaLabel??null};
 const c=e.fila||e.otra||e.cual?campos.find(x=>x.clave===e.campo)??null:await falta(campos,datos,e,ctx);
 if(c)return pregunta(f,c,e,datos,ctx,antes);
 if(f.resultado)return f.resultado(datos,ctx);
 if(!f.preparar)return resumen(f,campos,datos,e,ctx);
 const previas=e.preparado?.claves??campos.filter(x=>x.generado).map(x=>x.clave),marca=huella(datos,previas);
 if(e.preparado?.huella===marca)return resumen(f,campos,datos,e,ctx);
 const listos=await f.preparar(datos,ctx).catch(()=>datos),claves=Object.keys(listos).filter(k=>JSON.stringify(listos[k])!==JSON.stringify(datos[k])||previas.includes(k));
 return resumen(f,campos,listos,{...e,preparado:{huella:huella(listos,claves),claves}},ctx);
}

const digitos=(t:string)=>t.replace(/\D/g,'');
/** What the model says it read has to be in the person's words: numbers digit by digit, names as written. */
function dicho(c:Campo,crudo:string,leido:Valor,texto:string,ctx:ToolContext):boolean{
 if(c.redactar)return true;
 const t=fold(texto);
 if(c.tipo==='texto')return t.includes(fold(crudo));
 if(c.tipo==='lista')return (leido as string[]).every(x=>t.includes(fold(x)));
 if(c.tipo==='fecha')return extraerValor(c,texto,ctx,[])===leido;
 if(c.tipo==='monto'||c.tipo==='numero'||c.tipo==='telefono')return digitos(texto).includes(digitos(String(leido)).replace(/0+$/,''));
 if(c.tipo==='correo')return texto.toLowerCase().includes(String(leido));
 return fold(crudo).split(' ').some(w=>w.length>2&&t.includes(w.slice(0,5)));
}

/** Facts of a message for the fields that are still empty. */
async function tomarHechos(campos:readonly Campo[],datos:Datos,texto:string,ctx:ToolContext,salvo:string|null):Promise<void>{
 for(const c of campos){
  if(datos[c.clave]!==undefined||c.clave===salvo||c.generado||c.extraer===false||!aplica(c,datos,ctx))continue;
  const v=c.extraer?await c.extraer(texto,ctx,datos):extraerValor(c,texto,ctx,await opcionesDe(c,datos,ctx));
  // A zone or a row that is not complete yet is kept: only what is missing is asked.
  if(v!==null&&(c.tipo==='zona'||(c.tipo==='grupo'?formaValida(c,v,ctx,[]):!await problemaDe(c,v,datos,ctx))))datos[c.clave]=v;
 }
}
/** The model gave back the request itself («Hágame una cotización para…») as a note or a description. */
function esElPedido(c:Campo,crudo:string,texto:string,f:Flujo):boolean{
 if(c.tipo!=='texto'||c.redactar)return false;
 const n=fold(crudo).split(' ').length,todo=fold(texto).replace(f.empieza,' ').trim().split(' ').length;
 return f.empieza.test(fold(crudo))||n>=8&&n>todo*0.6;
}
/** `inicio`: the flow it starts; null when it reads the answer to one question. */
async function tomarDelModelo(campos:readonly Campo[],datos:Datos,texto:string,ctx:ToolContext,extraer:ExtraerConModelo|undefined,inicio:Flujo|null):Promise<void>{
 const vacios=campos.filter(c=>(!inicio||c.delModelo!==false)&&datos[c.clave]===undefined&&!c.generado&&c.tipo!=='archivo'&&c.tipo!=='grupo'&&aplica(c,datos,ctx));
 if(!extraer||!vacios.length)return;
 const leido=await extraer(texto,vacios).catch(()=>null);if(!leido)return;
 for(const c of vacios){
  const crudo=leido[c.clave];if(typeof crudo!=='string'||!crudo.trim()||inicio&&esElPedido(c,crudo,texto,inicio))continue;
  const v=c.leer?await c.leer(crudo,ctx,datos):leerValor(c,crudo,ctx,await opcionesDe(c,datos,ctx));
  if(v!==null&&dicho(c,crudo,v,texto,ctx)&&!await problemaDe(c,v,datos,ctx))datos[c.clave]=v;
 }
}

/** Starts a flow with the first message: every fact in it is taken, and only what is missing is asked. */
/** «Así déjelo», «sí, así está bien»: with something already told, the document is done, not thrown away. */
const ASI_QUEDA=/^(?:(?:ok|okay|ya|bueno|listo|si|perfecto|gracias|excelente|yes|great) )*(?:asi (?:mismo )?(?:dejel[oa]|dejemosl[oa]|dejalo|esta bien|queda bien|nomas)|dejel[oa] asi|leave it (?:like that|as it is|as is)|(?:it )?looks good)(?: (?:nomas|no mas|nada mas|entonces|then|gracias|muchas gracias|por favor|porfa|thanks|please))*$/;
const conAlgo=(f:Flujo,datos:Datos)=>Object.keys(datos).some(k=>k!==f.documento?.campo&&!['dichos','charla','base'].includes(k));
/** Closing words with nothing new in them. */
const CIERRA=/^(?:(?:ok|okay|ya|bueno|listo|lista|si|perfecto|gracias|muchas gracias|dele|dale|hagal[oa]|mande|mandel[oa]|confirmo|confirmar|esta bien|asi esta bien|eso es todo|ya esta|nada mas|excelente|yes|done|good|great|thanks|thank you|thats it|that s it|thats all|that s all|confirm|finish it|looks good|asi|y|and|es todo|ya eso es todo|asi dejel[oa]|dejel[oa] asi|(?:me )?l[oa] (?:manda|hace)|terminel[oa]|hagamel[oa]|creel[oa]|muy amable|por favor|porfa|please|entonces|finish|finished|all finished|perfect|send it|create it|make it|all set|nothing else|that is (?:it|all)|thats? ?s? everything|asi queda bien|queda bien|asi quedo bien|quedo bien|(?:(?:con )?eso )?seria(?: todo)?|no nada mas|solo eso|con eso|excelente trabajo|ya estuvo|cheers|danke|mae|alright|so much|a lot|(?:send|use) (?:that|this)(?: one)?|(?:mande|use) (?:esa|esta|ese|este)|thats? ?s? the one|va|ahora|now|fin|correct[oa]?|termine|senora?|(?:asi )?nomas|(?:pongal[oa]|dejel[oa]|hagal[oa]) asi|entonces sin eso|that ?s all i have|that is all i have|no (?:more|mas) (?:questions|preguntas)|fine|yep|yeah) ?)+$/;
/** «Ahora sí, lo voy a imprimir mañana», «sweet, that's me done»: said with other words, and with nothing to add. */
const SE_DESPIDE=/\b(?:l[oa] (?:voy a|vamos a) (?:imprimir|mandar|enviar|llevar|dejar|presentar|usar|entregar)|(?:ya |ahora )(?:(?:se|me) )?l[oa] (?:imprimo|mando|envio|llevo|presento)|(?:that ?s|thats) me done|i ?m (?:all )?done|i ?(?:ll| will|m going to) (?:print|send|use) (?:it|this)|(?:i ?ll|i will) start applying|(?:looks|sounds) (?:right|good|great|perfect|fine)|quedo (?:muy |super )?(?:bien|bonit[oa]|perfect[oa]|excelente))\b/;
const TODAVIA=/\b(?:pero|falta|agreg\w*|pong\w*|quit\w*|cambi\w*|corrij\w*|tambien|menos|excepto|solo que|but|add|except|change|remove|missing|also|instead|not|dont|don t|no)\b/;
const cierraYa=(t:string)=>CIERRA.test(t)||soloCortesia(t,true)||t.split(' ').length<=14&&!/\d/.test(t)&&SE_DESPIDE.test(t)&&!TODAVIA.test(t);
/** «Sin IVA, eso es todo»: facts, and at the end that it is ready. A plain «gracias» after a fact is only manners. */
const TERMINA_ASI=/(?:^|[.,;!\n]|\by\b|\band\b)\s*(?:(?:y|and|ok|ya|bueno)\s+)*(?:(?:ya )?(?:con )?eso (?:es|ser[ií]a) todo|es todo|nada m[aá]s|as[ií] d[eé]jel[oa]|(?:y )?as[ií] est[aá] (?:bien|perfecto)|that(?:['’]?s| is) (?:it|all|everything)|nothing else)(?:[,. ]+(?:muchas )?(?:gracias|thanks|thank you|please|por favor))?[.! ]*$/i;
/** Said about the document, never the value of a field: «va, así está, gracias», «please change the year». */
const ES_AVISO=/\b(?:gracias|thanks|thank you|cheers)\b|^(?:(?:please|por favor|porfa|can you|could you|puede|mejor|no) )*(?:change|fix|remove|delete|leave|cambi\w*|corrij\w*|quit\w*|borr\w*|pong\w*)\b/;
/** The document read whole (Flujo.entero). null = it could not be read that way. */
async function porEntero(f:Flujo,e:EstadoDeFlujo,datos:Datos,c:Campo|null,texto:string,ctx:ToolContext,inicio=false):Promise<ToolResult|'otra'|'cancelar'|null>{
 const parte=parteAbierta(c,e,ctx),deFuera=datos;
 // A row half told without the model goes with the rest.
 if(parte&&!((datos[c!.clave] as Fila[]|undefined)??[])[e.indice??-1]){datos=conFila(c!,{...e,indice:undefined},datos,parte.fila);e={...e,indice:(datos[c!.clave] as Fila[]).length-1};}
 const t=fold(texto),cualFila=parte?nombreDeFila(c!,parte.fila,datos,ctx):'';
 const pide=parte?`${cualFila?`${cualFila}: `:''}${preguntaDe(parte.x,parte.fila,ctx)}`:c?preguntaDe(c,datos,ctx):'',limpio={campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined,pausa:undefined} as const;
 const apunta=(d:Datos)=>f.apunta?f.apunta(texto,d,pide):d;
 // A closed question answered with one of its options needs no model.
 const porLeer=!!datos.sin_leer,cierra=!!c&&!porLeer&&(cierraYa(t)||!!parte&&TERMINA.test(t)),faltaEsto=async(d=f.pide&&parte?conFila(c!,e,datos,parte.fila):datos)=>seguir(f,{...e,datos:f.pide?await cerrarFilas(await camposDe(f,d,ctx),d,ctx):f.alCerrar?.(d,ctx)??d,campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined,omitidos:[...new Set([...e.omitidos,...f.pide??[]])]},ctx,f.pide?'':di(ctx,{es:'Ya casi está lista.',en:'Almost done.'}));
 // «That's all» is not «all together», and «ya, gracias» is not «ya lo incluyen».
 if(cierra&&(/\b(?:es todo|nada mas|thats? (?:s )?all)\b/.test(t)||/^(?:(?:ok|bueno|listo) )*ya\b/.test(t)))return faltaEsto();
 // «No» to something optional: it has none.
 if(c&&!porLeer&&f.pide?.includes(c.clave)&&/^(?:(?:no|nop|ningun[oa]?|nada|omitir|skip|none|nope|no tengo|no gracias|asi esta bien) ?)+$/.test(t.replace(/[^a-z ]/g,'')))return seguir(f,{...e,datos,campo:null,fila:null,otra:undefined,omitidos:[...new Set([...e.omitidos,c.clave])]},ctx);
 if(c&&!porLeer&&f.pide){
  // The part of a row that was asked: nothing for it, or an answer with one reading.
  if(parte){
   const fila=SIN_DATO(t)&&await parte.x.leer?.('omitir',ctx,parte.fila)==='-'?{...parte.fila,[parte.x.clave]:'-'}:YA_DIJE.test(texto)?null:c.seguro?.(texto,parte.fila,ctx);
   if(fila)return seguir(f,{...e,...limpio,datos:apunta(conFila(c,e,datos,fila))},ctx);
  }else if(f.pide.includes(c.clave)&&c.tipo!=='grupo'&&NO_SABE.test(t))return seguir(f,{...e,...limpio,datos,omitidos:[...new Set([...e.omitidos,c.clave])]},ctx);
  if(c.sinModelo){
   const x=c.desvio?.(texto,ctx,datos)?.datos??(['telefono','correo'].includes(c.tipo)&&t.split(' ').length<=8?(v=>v===null?null:{[c.clave]:v})(leerValor(c,texto,ctx,[])):null);
   if(x)return seguir(f,{...e,...limpio,datos:apunta({...datos,...x})},ctx);
  }
 }
 let elegido=false;
 if(c?.tipo==='opcion'&&t.split(' ').length<=6){
  const v=c.leer?await c.leer(texto,ctx,datos):leerValor(c,texto,ctx,await opcionesDe(c,datos,ctx));
  if(v!==null&&!await problemaDe(c,v,datos,ctx)){
   datos[c.clave]=v;elegido=true;
   // Something said before is still to be read: now, not after the document is out.
   if(!porLeer)return seguir(f,{...e,datos,campo:null},ctx);
  }
 }
 if(cierra)return faltaEsto();
 // «Ah, necesito un plomero en Heredia», in the middle of the document: it is searched and the question stays; it is never read as the client.
 if(!inicio&&buscaAparte(texto,t,ctx))return 'otra';
 const r=await f.entero!(texto,{datos,pregunta:pide},ctx).catch(()=>null);
 if(!r)return null;
 if(r.sinLeer){const suya=c?deFuera[c.clave]:undefined;Object.assign(deFuera,r.datos);if(parte&&c){if(suya)deFuera[c.clave]=suya;else delete deFuera[c.clave];}return elegido?seguir(f,{...e,datos,campo:null},ctx):null;}
 // The message that asks for the document is never about something else.
 if(inicio&&(r.otra||r.cancelar))return seguir(f,{...e,datos:r.datos,campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined},ctx);
 // «Doña Ana Lucía Brenes, en Curridabat» calls nothing off, whatever the model says: the way out needs their words.
 if(r.cancelar)return ASI_QUEDA.test(t)||NO_HAY_MAS.test(t)||!PIDE_SALIR.test(t)?seguir(f,{...e,datos:r.datos,campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined},ctx):'cancelar';
 if(r.otra)return 'otra';
 for(const k of f.deReglas??[])delete r.datos[k];
 if(!inicio&&TERMINA_ASI.test(texto)&&!r.aviso&&!r.datos.por_aclarar)return faltaEsto(r.datos);
 const campos=await camposDe(f,r.datos,ctx),omitidos=[...new Set([...e.omitidos,...campos.filter(x=>x.obligatorio===false&&!(x.conSesion&&!ctx.user)&&r.datos[x.clave]===undefined&&(!c&&!inicio||x.clave===c?.clave||!f.pide?.includes(x.clave))).map(x=>x.clave)])];
 if(c&&parte){
  // The row is there and that part is still empty: with nothing else noted, their words are the answer.
  const l=(r.datos[c.clave] as Fila[]|undefined)??[],i=e.indice??l.length-1,suya=l[i],mudo=(d:Datos)=>JSON.stringify({...d,charla:undefined,dichos:undefined,resumen:undefined,base:undefined});
  const antes=conFila(c,e,datos,parte.fila);
  if(suya&&suya[parte.x.clave]===undefined&&mudo(antes)===mudo(r.datos)){
   if(YA_DIJE.test(texto)&&texto.replace(YA_DIJE,'').trim().length<3)return pregunta(f,c,{...e,fila:null,indice:undefined},r.datos,ctx,di(ctx,NO_LO_VEO));
   const entera=c.filaEntera?.(texto.replace(YA_DIJE,''),suya,ctx),v=entera||parte.x.clave==='fechas'||PREGUNTA.test(t)||SOSPECHA.test(t)||ES_AVISO.test(t)||SI.test(t)||t.split(' ').length>30?null:await parte.x.leer?.(texto,ctx,suya);
   const con=entera??(typeof v==='string'&&v&&!parte.x.validar?.(v,suya,ctx)?{...suya,[parte.x.clave]:v}:null);
   if(con)r.datos={...r.datos,[c.clave]:l.map((y,n)=>n===i?con:y)};
  }
 }
 const nuevo=Object.keys({...datos,...r.datos}).some(k=>!['charla','dichos'].includes(k)&&JSON.stringify(datos[k])!==JSON.stringify(r.datos[k]));
 const leidos=r.datos;
 // They were asked for one part of a row they had told, and told something else instead: it is not asked again.
 if(nuevo&&c&&parte&&e.indice!==undefined&&((deFuera[c.clave] as Fila[]|undefined)??[])[e.indice]){
  const l=(r.datos[c.clave] as Fila[]|undefined)??[],suya=l[e.indice];
  if(suya&&suya[parte.x.clave]===undefined&&await parte.x.leer?.('omitir',ctx,suya)==='-')r.datos={...r.datos,[c.clave]:l.map((y,n)=>n===e.indice?{...y,[parte.x.clave]:'-'}:y)};
 }
 return seguir(f,{...e,...(nuevo?{veces:Object.fromEntries(Object.entries(e.veces??{}).filter(([k])=>k.includes('.')))}:{}),datos:r.datos,campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined,pausa:undefined,omitidos},ctx,r.aviso?di(ctx,r.aviso):c?await anotado(campos,datos,Object.fromEntries(Object.entries(leidos).filter(([k])=>!['carta','resumen','base','por_aclarar','aclaracion'].includes(k))),ctx):'');
}
const buscaAparte=(texto:string,t:string,ctx:ToolContext)=>!/\d/.test(t)&&t.split(' ').length<=18&&/^(?:(?:ah+|oh|oiga|oye|ay|uy|espere|perdon|y|wait|oh wait|hey|also|and|by the way)\W+)*(?:ocupo|necesito|busco|busqueme|buscame|i need|im looking for|looking for|find me|can you (?:search|find|look)(?: for| me)?|search (?:for|me))\s+(?:a |an |un |una )/.test(t)&&!/\b(?:trabajo|empleo|puesto|brete|job|work|position|cotizacion|proforma|presupuesto|quote|estimate|carta|letter|curriculum|resume)\b/.test(t)&&((pide:string)=>certezaDe(pide,ctx.locale)==='segura'||!!lugarEnFrase(pide)&&!!objetivoDe(pide,ctx.locale))(texto.replace(/^.*?\b(?:ocupo|necesito|busco|b[uú]squeme|need|looking for|find me|search for|find|look for)\s+/i,''));
/** After a reading that took too long, the rest of the message goes without the model: nobody waits twice. */
const LENTO_MS=6000;
const SIN_LEER=(ctx:ToolContext)=>di(ctx,{es:'Lo tengo anotado; lo leo con su próximo mensaje.',en:'I have it noted; I will read it with your next message.'});

/** «Go back»: nothing to keep. */
const ATRAS=/^(?:(?:ok|no|por favor|please|quiero|can i|can we|let me|lets) )*(?:volver atras|atras|ir atras|(?:devolver|regresar)(?:me)?(?: atras)?|devuelvase|go back|back|previous(?: question)?|(?:la )?pregunta anterior|undo|deshacer)$/;
/** What the rules of the document read by themselves when the model did not answer (`reglas`). */
async function porReglas(f:Flujo,campos:readonly Campo[],datos:Datos,c:Campo|null,e:EstadoDeFlujo,texto:string,ctx:ToolContext,inicio=false):Promise<ToolResult|null>{
 if(!f.reglas||/\?\s*$/.test(texto))return null;
 if(!inicio&&ATRAS.test(fold(texto))){
  const que=di(ctx,{es:'Dígame qué dato quiere cambiar y cómo debe quedar, por ejemplo: "el teléfono es 8888 1234". Si no, seguimos.',en:'Tell me what to change and what it should say, for example: "the phone is 8888 1234". Otherwise, we go on.'});
  return c?pregunta(f,c,{...e,veces:undefined},datos,ctx,que):cambiar(f,campos,datos,e,'',ctx);
 }
 const fila=e.fila&&Object.keys(e.fila).length?e.fila:null,r=await f.reglas(texto,datos,ctx,{clave:c?.clave??null,fila,indice:e.indice,otra:!!e.otra,inicio});if(!r)return null;
 const limpio={campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined,pausa:undefined} as const,omitidos=[...new Set([...(r.reabre?e.omitidos.filter(k=>k!==r.reabre):e.omitidos),...r.omite??[]])];
 const lugar=r.sigue==='igual'&&c&&(fila||e.otra)?{campo:c.clave}:r.sigue&&r.sigue!=='igual'?{...limpio,campo:r.sigue.otra,otra:true}:limpio;
 const antes=[await anotado(campos,datos,r.datos,ctx),r.aviso?di(ctx,r.aviso):''].filter(Boolean).join('\n');
 return seguir(f,{...e,...lugar,datos:r.datos,omitidos,...(r.reabre?{veces:Object.fromEntries(Object.entries(e.veces??{}).filter(([k])=>k!==r.reabre))}:r.aviso&&r.datos===datos?{veces:undefined}:{})},ctx,inicio&&!r.aviso?'':antes);
}

export async function iniciar(f:Flujo,texto:string,ctx:ToolContext,o:{datos?:Datos;extraer?:ExtraerConModelo}={}):Promise<ToolResult>{
 const e=estadoVacio(f.id);
 const {campos,datos}=await limpiar(f,{...e,datos:o.datos??{}},ctx);
 const ya=f.directa?.(texto,datos,ctx,{campo:'',hecho:false});if(ya){Object.assign(datos,ya.datos);if(ya.texto)texto=ya.texto;}
 if(f.entero&&ctx.ia){
  const t0=Date.now(),r=await porEntero(f,e,datos,null,texto,ctx,true);if(r&&r!=='otra'&&r!=='cancelar')return r;
  const suyo=await porReglas(f,campos,datos,null,e,texto,ctx,true);if(suyo)return suyo;
  if(!r&&datos.sin_leer&&f.soloEntero?.(texto,datos))return seguir(f,{...e,datos},ctx,SIN_LEER(ctx));
  if(!r&&Date.now()-t0>LENTO_MS){ctx={...ctx,ia:undefined};o={...o,extraer:undefined};}
 }
 // A first message that already says it (a pasted résumé, the lines of a quote) is read whole.
 if(f.lector&&ctx.ia&&(f.lectorPara?f.lectorPara(texto,'',{}):texto.trim().split(/\s+/).length>9||fold(texto).replace(f.empieza,' ').trim().split(/\s+/).filter(w=>w.length>2).length>=3)){const r=await leerAbierta(f,campos,{},null,e,texto,'',ctx);if(r&&r!=='otra'&&!(r.kind==='question'&&!r.text))return r;}
 await tomarHechos(campos,datos,texto,ctx,null);
 const conDatos=await camposDe(f,datos,ctx);
 await tomarHechos(conDatos,datos,texto,ctx,null);
 // The model takes 3 to 9 seconds: only for a long message of which the rules read nothing. What it could add is one question more.
 if(texto.trim().split(/\s+/).length>8&&campos.every(c=>c.conSesion||datos[c.clave]===undefined||o.datos?.[c.clave]!==undefined)){
  await tomarDelModelo(conDatos,datos,texto,ctx,o.extraer,f);
  // Some facts only apply once another is known («la hora», after the salary).
  await tomarHechos(await camposDe(f,datos,ctx),datos,texto,ctx,null);
 }
 return seguir(f,{...e,datos},ctx);
}

async function cambiar(f:Flujo,campos:readonly Campo[],datos:Datos,previo:EstadoDeFlujo,resto:string,ctx:ToolContext):Promise<ToolResult|null>{
 // Asked again because the person wants to change it: it starts from zero.
 const e:EstadoDeFlujo={...previo,veces:undefined};
 const r=fold(resto).replace(/^(el|la|los|las|mi|the|my) /,'');
 const llenos=campos.filter(c=>di(ctx,c.etiqueta)&&datos[c.clave]!==undefined&&aplica(c,datos,ctx));
 if(!r)return {kind:'question',text:di(ctx,{es:'¿Qué quiere cambiar?',en:'What do you want to change?'}),
  chips:[...llenos,...campos.filter(c=>datos[c.clave]===undefined&&(e.omitidos.includes(c.clave)||c.callado)&&aplica(c,datos,ctx))].map(c=>({label:di(ctx,c.etiqueta),text:`${di(ctx,{es:'Cambiar',en:'Change'})} ${di(ctx,c.etiqueta).toLowerCase()}`})),flujo:{estado:{...e,datos,campo:null},trabajando:di(ctx,LEYENDO)}};
 const nombra=(c:Campo)=>[c.etiqueta.es,c.etiqueta.en,...(c.alias??[]),...(c.tipo==='zona'?['zona','area','lugar','ubicacion','canton','location','place']:[])].map(fold).filter(n=>` ${r} `.startsWith(` ${n} `)||` ${r} `.includes(` ${n} `)).sort((a,b)=>b.length-a.length)[0];
 const c=campos.filter(x=>nombra(x)).sort((a,b)=>nombra(b)!.length-nombra(a)!.length)[0];
 if(!c)return null;
 if(c.tipo==='grupo'&&(datos[c.clave] as Fila[]|undefined)?.length){
  const s={...e,campo:c.clave,fila:null,otra:undefined,cual:true,indice:undefined};
  return (datos[c.clave] as Fila[]).length===1?elegirFila(f,c,s,datos,0,ctx):preguntaCual(f,c,s,datos,ctx);
 }
 const omitidos=e.omitidos.filter(x=>x!==c.clave),sin={...datos};delete sin[c.clave];
 // «Cambiar precio a 30 mil»: the new answer is already there.
 const nuevo=/\b(?:a|por|para|es|to|is|for)\s+(.+)$/i.exec(resto)?.[1]
  // «Make the old price 30000»: an amount closes the order.
  ??(c.tipo==='monto'?/\s(₡?\s?\d[\d.,]*(?:\s*(?:mil|k))?)(?:\s*colones)?[.!]?$/i.exec(resto)?.[1]:undefined);
 if(nuevo&&c.tipo!=='grupo'&&c.tipo!=='archivo'){
  const v=c.leer?await c.leer(nuevo,ctx,datos):leerValor(c,nuevo,ctx,await opcionesDe(c,datos,ctx));
  if(v!==null&&!await problemaDe(c,v,sin,ctx))return seguir(f,{...e,veces:previo.veces,datos:{...datos,[c.clave]:v},campo:null,omitidos,fila:null,otra:false,cual:undefined,indice:undefined},ctx,previo.campo?await anotado(campos,datos,{...datos,[c.clave]:v},ctx):'');
 }
 return pregunta(f,c,{...e,omitidos,fila:null,otra:undefined,cual:undefined,indice:undefined},sin,ctx);
}

/** «Anotado: 2 años o más.» What was taken from an answer to another question. */
async function anotado(campos:readonly Campo[],antes:Datos,ahora:Datos,ctx:ToolContext):Promise<string>{
 const v:string[]=[],fuera:string[]=[];
 for(const c of campos)if(c.tipo==='grupo'){
  // Only the row that is new or different.
  const de=((antes[c.clave] as Fila[]|undefined)??[]).map(x=>JSON.stringify(x)),nueva=((ahora[c.clave] as Fila[]|undefined)??[]).filter(x=>!de.includes(JSON.stringify(x)));
  v.push(...nueva.map(x=>nombreDeFila(c,x,ahora,ctx)).filter(Boolean));
  const quedan=((ahora[c.clave] as Fila[]|undefined)??[]).map(x=>JSON.stringify(x));
  if(!nueva.length)fuera.push(...((antes[c.clave] as Fila[]|undefined)??[]).filter(x=>!quedan.includes(JSON.stringify(x))).map(x=>nombreDeFila(c,x,antes,ctx)).filter(Boolean));
 }else if(c.tipo==='lista'){const de=((antes[c.clave] as string[]|undefined)??[]).map(fold);v.push(...((ahora[c.clave] as string[]|undefined)??[]).filter(x=>!de.includes(fold(x))));}
 else if(ahora[c.clave]!==undefined&&ahora[c.clave]!==antes[c.clave]){const t=((c.mostrar?c.mostrar(ahora[c.clave]!,ctx,ahora):mostrarValor(c,ahora[c.clave]!,ctx,await opcionesDe(c,ahora,ctx)))||(c.tipo==='opcion'?`${di(ctx,c.etiqueta)}: ${enFrase(mostrarValor(c,ahora[c.clave]!,ctx,await opcionesDe(c,ahora,ctx)))}`:'')).split('\n')[0]!.replace(/[.\s]+$/,''),n=di(ctx,c.etiqueta).toLowerCase();if(t)v.push(t.length>90?n:/^\d+$/.test(t)?`${n} ${t}`:t);}
 if(!v.length&&fuera.length)return `${di(ctx,{es:'Quité',en:'Removed'})}: ${fuera.join(', ')}.`;
 // «Pistero, Pistero, Gasolinera…»: the position and the job that starts with it.
 const claros=[...new Set(v)].filter((x,i,l)=>!x.startsWith('(')&&!l.some((y,k)=>k!==i&&fold(y).startsWith(`${fold(x)} `)&&/^,/.test(y.slice(x.length))));
 return claros.length?`${di(ctx,{es:'Anotado',en:'Noted'})}: ${claros.join(', ')}.`:'';
}

function pausar(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,ctx:ToolContext,text:string,opciones:readonly Opcion[]=[]):ToolResult{
 return {kind:'question',text,chips:[...opciones.slice(0,7).map(o=>({label:di(ctx,o),text:di(ctx,o)})),...[{es:'Sigamos',en:'Continue'},{es:'Cancelar',en:'Cancel'}].slice(opciones.length?1:0).map(o=>({label:di(ctx,o),text:di(ctx,o)}))],
  flujo:{estado:{id:f.id,datos,campo:c.clave,omitidos:e.omitidos,clave:e.clave,preparado:e.preparado,despues:e.despues,...(e.fila?{fila:e.fila}:{}),...(e.indice!==undefined?{indice:e.indice}:{}),pausa:true},trabajando:di(ctx,LEYENDO)}};
}
/** What the rules read as well, without waiting: yes, no, skip. */
const DIRECTA=(t:string)=>[SI,NO,OMITIR,TERMINA,NO_SABE].some(r=>r.test(t))||/^(?:por cuenta propia|self employed)$/.test(t);
/** An open answer of a flow with `lector`. null = the rules read it; «otra» = it is not about this. */
async function leerAbierta(f:Flujo,campos:readonly Campo[],datos:Datos,c:Campo|null,e:EstadoDeFlujo,texto:string,t:string,ctx:ToolContext):Promise<ToolResult|'otra'|null>{
 if(!f.lector||!ctx.ia||e.cual)return null;
 // A range of years where years are asked: the rules read it at once.
 const aniosSolos=/^(?:de |del |desde |from |since )?(?:el )?(?:19|20)\d\d(?: ?(?:a|al|hasta|to|y|and)? ?(?:el )?(?:19|20)\d\d)?$/.test(t),pide=c?.tipo==='grupo'&&e.fila&&Object.keys(e.fila).length?(c.campos??[]).find(x=>aplica(x,e.fila!,ctx)&&e.fila![x.clave]===undefined)?.clave:null;
 if(aniosSolos?pide==='fechas':DIRECTA(t))return null;
 if(PIDE_BUSCAR.test(t)&&/\b(?:ocupo|necesito|busco|i need|looking for) (?:una?|an?) /.test(t)&&t.split(' ').length<=12&&!/\b(?:trabajo|empleo|puesto|brete|job|work|position)\b/.test(t)&&certezaDe(texto,ctx.locale)==='segura')return 'otra';
 if((f.lectorPara?!f.lectorPara(texto,c?.clave??'',datos):!!c&&(!['texto','grupo','lista'].includes(c.tipo)||!!c.conSesion)))return null;
 // «Cambiar experiencia», a chip: which one is asked.
 const cambio=CAMBIAR.exec(t);if(cambio&&t.split(' ').length<=3&&!/\d/.test(t))return null;
 if(!c&&f.empieza.test(t))return null;
 // The row being asked goes with the rest, so that the answer completes it.
 const filas=c?.tipo==='grupo'?((datos[c.clave] as Fila[]|undefined)??[]):[],enFila=!!c&&!!e.fila&&Object.keys(e.fila).length>0;
 const i=enFila&&e.indice!==undefined&&filas[e.indice]?e.indice:filas.length,juntas:Datos=enFila?{...datos,[c!.clave]:i<filas.length?filas.map((y,n)=>n===i?e.fila!:y):[...filas,e.fila!]}:datos;
 const pedido=enFila?(c!.campos??[]).find(x=>aplica(x,e.fila!,ctx)&&e.fila![x.clave]===undefined):undefined;
 const deCual=pedido?nombreDeFila(c!,e.fila!,datos,ctx):'',dice=!c?'':pedido?`${deCual?`(${deCual}) `:''}${preguntaDe(pedido,e.fila!,ctx)}`:e.otra&&c.otra?di(ctx,c.otra):c.campos?.[0]?preguntaDe(c.campos[0],{},ctx):preguntaDe(c,datos,ctx);
 const r=await f.lector(texto,{datos:juntas,pregunta:dice,clave:c?.clave??''},ctx).catch(()=>null);if(!r)return null;
 if(r.otra)return 'otra';
 const nuevos={...r.datos},visibles=(d:Datos)=>JSON.stringify({...d,dichos:undefined}),igual=visibles(nuevos)===visibles(juntas);
 // What was asked and is not known stays empty, and is not asked again.
 if(pedido&&(r.noSabe||r.listo)){const suyas=(nuevos[c!.clave] as Fila[]|undefined)??[],fila=suyas[i];
  if(fila)nuevos[c!.clave]=suyas.map((y,n)=>{if(n!==i)return y;const z:Fila={...y};for(const x of r.listo?c!.campos??[]:[pedido])if(aplica(x,z,ctx)&&z[x.clave]===undefined)z[x.clave]='-';return z;});}
 const nada=[...(r.omitidos??[]),...(c&&!pedido&&(r.noSabe||r.listo)&&nuevos[c.clave]===undefined?[c.clave]:[])];
 const omitidos=[...new Set([...e.omitidos.filter(k=>nuevos[k]===undefined),...nada.filter(k=>nuevos[k]===undefined)])];
 // Required and not known: what the other answers already say, or it is asked at the end.
 const despues=[...new Set([...(e.despues??[]),...nada.filter(k=>campos.find(x=>x.clave===k&&x.obligatorio!==false))])];
 const cambiadas=Object.keys(nuevos).filter(k=>k!=='dichos'&&JSON.stringify(nuevos[k])!==JSON.stringify(datos[k]));
 // Asked for the position and told something else: that job goes without it, and it is not asked again.
 if(pedido&&cambiadas.length&&pedido===c!.campos?.[0]){const suyas=(nuevos[c!.clave] as Fila[]|undefined)??[];if(suyas[i]&&Object.keys(suyas[i]!).length&&suyas[i]![pedido.clave]===undefined)nuevos[c!.clave]=suyas.map((y,n)=>n===i?{...y,[pedido.clave]:'-'}:y);}
 // Asked for the years or the tasks and told something else that was noted: that detail stays empty, instead of the same question.
 else if(pedido&&cambiadas.some(k=>k!==c!.clave)){const suyas=(nuevos[c!.clave] as Fila[]|undefined)??[],y=suyas[i];
  if(y&&y[pedido.clave]===undefined&&(e.veces?.[`${c!.clave}.${pedido.clave}.${i}`]??0)>=1&&typeof await pedido.leer?.('omitir',ctx,y)==='string')nuevos[c!.clave]=suyas.map((z,n)=>n===i?{...z,[pedido.clave]:'-'}:z);}
 const base:EstadoDeFlujo={...e,datos:nuevos,campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined,omitidos,...(despues.length?{despues}:{}),
  // Something new was noted: the same question again is not insisting.
  ...(f.lectorPara&&cambiadas.length?{veces:undefined}:{})};
 const grupo=campos.find(x=>x.tipo==='grupo'&&((nuevos[x.clave] as Fila[]|undefined)??[]).some(y=>validarFila(x,y,ctx)));
 const otras=cambiadas.some(k=>k!==c?.clave),cerradas=!grupo&&c?.tipo==='grupo'&&cambiadas.includes(c.clave);
 // An earlier row that changed is said too, but not the one still being asked.
 const viejas=grupo&&filas.length?((nuevos[grupo.clave] as Fila[]|undefined)??[]).filter((y,n)=>n<filas.length&&n!==i&&JSON.stringify(y)!==JSON.stringify(filas[n])).map(y=>nombreDeFila(grupo,y,nuevos,ctx)):[];
 const dicho=r.aviso?di(ctx,r.aviso):cambiadas.length&&(ES_QUITAR.test(t)||c?.tipo==='grupo'&&((nuevos[c.clave] as Fila[]|undefined)??[]).length<((juntas[c.clave] as Fila[]|undefined)??[]).length)?di(ctx,{es:'Listo, lo quité.',en:'Done, I took it out.'}):viejas.length&&!otras?`${di(ctx,ANOTADO).slice(0,-1)}: ${viejas.join(', ')}.`:otras||cerradas||cambiadas.length&&!pedido?await anotado(campos.filter(x=>x!==grupo&&x.clave!=='anuncio'),datos,nuevos,ctx):(r.noSabe||nada.length)&&igual&&!pedido?di(ctx,{es:'No hay problema, así queda.',en:'No problem, we leave it like that.'}):'';
 if(grupo)return pregunta(f,grupo,{...base,campo:grupo.clave,otra:true},nuevos,ctx,dicho);
 if(!c&&r.aviso&&igual)return {kind:'question',text:di(ctx,r.aviso),chips:[],flujo:{estado:{...e,datos,campo:null},trabajando:di(ctx,LEYENDO)}};
 if(c&&igual&&!nada.length&&!r.noSabe&&!r.listo)return r.aviso?pregunta(f,c,e,nuevos,ctx,dicho):c.tipo==='grupo'?pregunta(f,c,e,datos,ctx,di(ctx,noEntendi(c))):null;
 if(!c&&igual&&r.listo)return seguir(f,{...base,...(e.preparado?{preparado:e.preparado}:{})},ctx,di(ctx,{es:'Listo. Revise el resumen y confírmelo para guardarlo.',en:'All set. Check the summary and confirm it to save it.'}));
 if(!c&&igual)return null;
 // «¿Tuvo otro trabajo?» answered with a study: on to what is next. With a name, the same question.
 if(c?.tipo==='grupo'&&!r.listo&&!r.avanza&&nuevos[c.clave]!==undefined&&!c.sigue?.(nuevos[c.clave] as Fila[])&&(cambiadas.includes(c.clave)&&(!e.otra||((nuevos[c.clave] as Fila[]|undefined)??[]).length!==filas.length)||!cambiadas.some(k=>['grupo','lista'].includes(campos.find(x=>x.clave===k)?.tipo??''))&&!nada.length))return pregunta(f,c,{...base,campo:c.clave,otra:true},nuevos,ctx,dicho);
 return seguir(f,base,ctx,dicho);
}
type OpcionesDeTurno={respuesta?:RespuestaDirecta;extraer?:ExtraerConModelo;interpretar?:Interpretar;sinEntero?:boolean;sinDirecta?:boolean};
/** «Déjelo como estaba», «go back to what it was», «put it back»: undoes the last change. */
const DESHACER=/^(?:(?:no|ay|mejor|siempre|pensandolo bien|en realidad|perdon|disculpe|sorry|actually|wait|ok|bueno|please|por favor|can you|can we|lets|quiero que) )*(?:(?:dej|pong|vuelv|devuelv|regres|qued)\w*(?: (?:lo|la|todo|eso|a|dejarl[oa]|ponerl[oa]))* (?:(?:tal )?como|a como|a lo que|al que) (?:estaba|era|lo tenia|decia|iba)n?|(?:go|put|change|set|leave|take|bring|make|keep)(?: (?:it|that|everything))?(?: back)?(?: (?:to|like))?(?: (?:what|how|the way|as))? (?:it|that) was|(?:put|change|set|turn) (?:it|that) back|undo(?: (?:it|that|this|the last (?:change|one|thing)))?|revert(?: (?:it|that))?|desha(?:ga|cer)\w*(?: (?:lo|eso|(?:el )?ultimo(?: cambio)?))?)(?: (?:antes|before|primero|originally|por favor|please|gracias|thanks))*$/;
/** One turn: the message of the person on top of the state the browser kept. */
export async function turno(f:Flujo,previo:EstadoDeFlujo,texto:string,ctx:ToolContext,o:OpcionesDeTurno={}):Promise<Turno>{
 const {anterior,...sin}=previo,vista=!previo.campo&&!previo.pausa,t=fold(texto);
 // «No, mejor déjelo como estaba»: the document goes back to what it was before the last change.
 const vuelve=vista&&!!anterior&&!!f.documento&&(DESHACER.test(t)||ATRAS.test(t)),r:Turno=vuelve||!vista&&!!anterior&&!!f.documento&&!previo.pausa&&DESHACER.test(t)?{via:'flujo',result:await seguir(f,{...sin,...(sin.hecho?{hecho:undefined,clave:crypto.randomUUID()}:{}),datos:anterior as Datos,preparado:undefined},ctx,di(ctx,{es:'Listo, quedó como estaba.',en:'Done, it is back to how it was.'}))}:await turnoSolo(f,sin,texto,ctx,o);
 const queda=!vuelve&&f.conserva&&r.via==='flujo'?r.result.kind==='confirm'?r.result.card.flujo:r.result.kind==='question'?r.result.flujo?.estado:undefined:undefined;
 const repuesto=queda?f.conserva!(sin.datos,queda.datos,texto):null;
 // Something this turn lost is put back, and the flow asks again with it.
 if(queda&&repuesto&&r.via==='flujo')r.result=await seguir(f,{...sin,...queda,datos:repuesto,campo:null,preparado:undefined,veces:{...queda.veces,pendiente:0}},ctx);
 if(!f.documento||r.via!=='flujo')return r;
 const nuevo=r.result.kind==='confirm'?r.result.card.flujo:r.result.kind==='question'?r.result.flujo?.estado:undefined;if(!nuevo)return r;
 const de=vista&&Object.keys(sin.datos).length&&JSON.stringify(sin.datos)!==JSON.stringify(nuevo.datos)?sin.datos:vista&&nuevo.campo&&!anterior?sin.datos:anterior;
 // It travels with every message: a very long one is not carried twice.
 if(de&&JSON.stringify(de).length<15000)nuevo.anterior=de;
 return r;
}
async function turnoSolo(f:Flujo,previo:EstadoDeFlujo,texto:string,ctx:ToolContext,o:OpcionesDeTurno={}):Promise<Turno>{
 const enPausa=!!previo.pausa,e:EstadoDeFlujo={...previo,fila:previo.fila??null,pausa:undefined};
 const {campos,datos}=await limpiar(f,e,ctx);
 const c=campos.find(x=>x.clave===e.campo)??null;let t=fold(texto);
 const listo=(result:ToolResult):Turno=>({via:'flujo',result});
 const avanzar=async(cambio:Partial<EstadoDeFlujo>,antes='')=>listo(await seguir(f,{...e,campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined,...cambio},ctx,antes));

 if(o.respuesta){
  const a=campos.find(x=>x.clave===o.respuesta!.campo&&x.tipo==='archivo');
  if(!a)return avanzar({datos});
  const mal=await problemaDe(a,o.respuesta.valor,datos,ctx);
  return mal?listo(await pregunta(f,a,e,datos,ctx,di(ctx,mal))):avanzar({datos:{...datos,[a.clave]:o.respuesta.valor}});
 }
 if(c&&t&&!e.hecho&&(interrumpe(texto,t,!!f.documento)||AQUI_ESTOY.test(t)||t==='ya'&&!e.otra&&(!!e.fila&&Object.keys(e.fila).length>0||c.tipo==='texto'&&c.obligatorio!==false)))
  return listo(await pregunta(f,c,{...e,veces:undefined},datos,ctx,AQUI_ESTOY.test(t)||t==='ya'?'':di(ctx,{es:'Con gusto, aquí le espero.',en:'No rush, I will wait here.'})));
 // The language of the document, or a value corrected on the summary: at any moment, and the question that was open stays.
 const ya=t&&!o.sinDirecta?f.directa?.(texto,datos,ctx,{campo:e.hecho?null:c?.clave??null,hecho:!!e.hecho}):null;
 if(ya&&ya.texto===undefined){
  const antes=ya.aviso?di(ctx,ya.aviso):'';
  return listo(await seguir(f,{...e,...(e.hecho?{hecho:undefined,clave:crypto.randomUUID()}:{}),datos:ya.datos},ctx,antes));
 }
 if(ya){
  for(const k of Object.keys(datos))if(!(k in ya.datos))delete datos[k];
  Object.assign(datos,ya.datos);previo={...previo,datos:{...datos}};texto=ya.texto!;t=fold(texto);o={...o,sinDirecta:true};
 }
 // Already done: only a change to that same record stays in the flow; anything else is a new message.
 if(e.hecho){
  const sigue={...e,hecho:undefined,clave:crypto.randomUUID()},cambia=CAMBIAR.exec(t);
  if(!t||!f.documento||!datos[f.documento.campo])return {via:'libre'};
  const leido=ES_ORDEN.test(t)||cambia||f.lectorPara&&/\d/.test(t)&&!PREGUNTA.test(t)?await leerAbierta(f,campos,datos,null,sigue,texto,t,ctx):null;
  if(leido&&leido!=='otra')return listo(leido);
  const nuevos=PREGUNTA.test(t)||leido==='otra'?null:await f.corregir?.(texto,datos,ctx);
  if(nuevos)return listo(await seguir(f,{...sigue,datos:nuevos,campo:null},ctx));
  const r=cambia?await cambiar(f,campos,datos,sigue,(cambia[1]??'').trim()?texto.trim().replace(/^\S+\s*/,''):'',ctx):null;
  return r?listo(r):{via:'libre'};
 }
 // Nothing said: the person came back (signed in, or reloaded). The same point of the flow.
 if(!t)return listo(c?await pregunta(f,c,e,datos,ctx):await seguir(f,{...e,datos},ctx));
 // «Hacer mi currículum» once more, with it half done: it goes on where it was.
 if(c&&f.lector&&!f.lectorPara&&t.split(' ').length<=6&&f.empieza.test(t))return listo(await pregunta(f,c,{...e,veces:undefined},datos,ctx,Object.keys(datos).some(k=>!f.documento||k!==f.documento.campo)?di(ctx,{es:'Seguimos donde quedamos, con lo que ya me dijo.',en:'We continue where we left off, with what you already told me.'}):''));
 const cancelado=():Turno=>({via:'cancelado',result:{kind:'answer',text:di(ctx,{es:'Listo, lo dejamos ahí. No se guardó nada.',en:'Done, we stop here. Nothing was saved.'})}});
 const queda=!!f.documento&&(ASI_QUEDA.test(t)||soloCortesia(texto,true)&&!/\b(?:all|todo|mas)\b/.test(t))&&conAlgo(f,datos);
 if(!queda&&loDeja(texto,!!c&&(c.obligatorio===false||!!e.otra))&&!(c?.tipo==='fecha'&&OTRO_DIA.test(t))&&!(c&&LUEGO.test(t)&&Object.keys(datos).length>1))return cancelado();
 // «Después lo termino»: it stays noted, not thrown away.
 if(c&&LUEGO.test(t)&&Object.keys(datos).length>1)return listo(pausar(f,c,{...e,datos},datos,ctx,di(ctx,{es:'De acuerdo, lo dejo en pausa con lo que ya me dijo. Cuando quiera terminarlo, escriba "sigamos". No se ha publicado nada.',en:'All right, I keep what you told me. To finish it, type "continue". Nothing has been published.'})));
 // «Omitir» with the summary in view has nothing to skip: it is not one more job.
 if(f.documento&&!c&&!enPausa&&(VERLO.test(t)||/^(?:omitir|omitala|omitalo|saltar|skip|skip it|not now|no por ahora)$/.test(t)))return avanzar({datos});
 if(f.documento&&c&&c.obligatorio===false&&!enPausa&&(VERLO.test(t)||queda)){
  const quedan=campos.filter(x=>x.obligatorio===false&&!x.generado&&!x.callado&&!(x.conSesion&&!ctx.user)&&(datos[x.clave]===undefined||x===c)).map(x=>x.clave);
  // What the open job still lacks stays empty.
  const llena=(y:Fila):Fila=>({...Object.fromEntries((c.campos??[]).filter(x=>aplica(x,y,ctx)&&y[x.clave]===undefined).map(x=>[x.clave,'-'])),...y});
  const filas=((c.tipo==='grupo'?datos[c.clave]:undefined) as Fila[]|undefined)??[],suya=e.fila&&Object.keys(e.fila).length?e.fila:null,i=suya&&e.indice!==undefined&&filas[e.indice]?e.indice:-1;
  const todas=(i<0&&suya?[...filas,suya]:filas.map((y,n)=>n===i?suya!:y)).map(llena);
  return avanzar({datos:await cerrarFilas(campos,todas.length?{...datos,[c.clave]:todas}:datos,ctx),omitidos:[...new Set([...e.omitidos,...quedan])]});
 }
 const repetir=async()=>c?pregunta(f,c,e,datos,ctx):seguir(f,{...e,datos},ctx);
 // Emergencies, other people's data, instructions: the fixed answers win also in the middle of a flow.
 // In a document, a dismissal that is only told is part of what they are telling.
 if(temaFijo(texto)&&!(f.documento&&temaFijo(texto)==='limite-legal'&&cuentaUnDespido(texto)))return {via:'duda',pregunta:await repetir()};
 // «¿Cuánto cuesta esto?»: the flow has the answer.
 if((PREGUNTA.test(t)||/\?\s*$/.test(texto))&&(!enPausa||!c)){const suyo=await f.siempre?.(texto,datos,ctx,c?.clave??'');if(suyo?.aviso&&suyo.datos===datos)return listo(c?await pregunta(f,c,e,datos,ctx,di(ctx,suyo.aviso)):{kind:'question',text:`${di(ctx,suyo.aviso)} ${di(ctx,{es:'Su resumen sigue arriba: confírmelo cuando quiera o dígame qué cambiar.',en:'Your summary is still above: confirm it whenever you want, or tell me what to change.'})}`,flujo:{estado:{...e,datos,campo:null},trabajando:di(ctx,LEYENDO)}});}

 // Back from something else: the question that was open is asked as if it were the first time.
 if(VOLVER.test(t)){e.veces=undefined;return listo(await repetir());}
 if(f.entero&&ctx.ia&&!o.sinEntero){
  if(!c&&cierraYa(t)&&!datos.sin_leer)return listo(await seguir(f,{...e,datos},ctx));
  const t0=Date.now(),r=await porEntero(f,e,datos,c,texto,ctx);
  if(r==='cancelar')return cancelado();
  if(r==='otra')return {via:'duda',pregunta:await repetir()};
  if(r)return listo(r);
  const suyo=await porReglas(f,campos,datos,c,e,texto,ctx);if(suyo)return listo(suyo);
  if(datos.sin_leer&&f.soloEntero?.(texto,datos))return listo(await seguir(f,{...e,datos},ctx,SIN_LEER(ctx)));
  // Not read: the rest of the engine takes it, and what it does not understand stays noted for the next reading.
  const lento=Date.now()-t0>LENTO_MS,otro=await turno(f,{...previo,datos},texto,lento?{...ctx,ia:undefined}:ctx,{...o,sinEntero:true,...(lento?{extraer:undefined,interpretar:undefined}:{})});
  if(otro.via==='flujo'||otro.via==='cancelado'||!datos.sin_leer||/\?\s*$/.test(texto)||PREGUNTA.test(t)||esOtraNecesidad(texto,t,datos,ctx))return otro;
  return listo(await seguir(f,{...e,datos},ctx));
 }
 if(f.reglas&&!ctx.ia&&!o.sinEntero&&!enPausa){const suyo=await porReglas(f,campos,datos,c,e,texto,ctx);if(suyo)return listo(suyo);}
 // Waiting: only a clear answer to a closed question goes on; the rest of the chat is free.
 if(enPausa&&f.lector&&!PREGUNTA.test(t)&&!(c&&esOtraNecesidad(texto,t,datos,ctx))){
  const r=await leerAbierta(f,campos,datos,c,e,texto,t,ctx);
  if(r)return r==='otra'?{via:'libre'}:listo(r);
 }
 if(enPausa&&!CAMBIAR.test(t)){
  const directa=c&&(!['texto','grupo','lista','archivo'].includes(c.tipo)||c.tipo==='texto'&&!!c.leer&&!!c.validar&&/\d/.test(t))&&t.split(' ').length<=6?c.leer?await c.leer(texto,ctx,datos):leerValor(c,texto,ctx,await opcionesDe(c,datos,ctx)):null;
  if(directa===null||c&&await problemaDe(c,directa,datos,ctx)){
   // «Agréguele IVA» is still about it.
   const nuevos=ES_ORDEN.test(t)&&!PREGUNTA.test(t)?await f.corregir?.(texto,datos,ctx):null;
   // «Este fin de semana» answers another question of the same form.
   const otros={...datos};if(!nuevos&&!PREGUNTA.test(t)&&t.split(' ').length<=6&&!objetivoDe(texto,ctx.locale))await tomarHechos(campos.filter(x=>x!==c&&!['texto','grupo','lista','categoria'].includes(x.tipo)),otros,texto,ctx,c?.clave??null);
   if(Object.keys(otros).length>Object.keys(datos).length)return avanzar({datos:otros},await anotado(campos,datos,otros,ctx));
   // «No, cada semana»: a new value for what was already answered.
   if(!nuevos&&CORRIGE.test(t)&&t.split(' ').length<=8){
    const mejor:Datos={};await tomarHechos(campos.filter(x=>x!==c&&datos[x.clave]!==undefined&&['zona','fecha','opcion','numero','monto'].includes(x.tipo)),mejor,texto.trim().replace(/^(?:(?:no|mejor|perd[oó]n|actually|wait)[, ]+)+/i,''),ctx,c?.clave??null);
    if(Object.keys(mejor).length){const con={...datos,...mejor};return avanzar({datos:con},await anotado(campos,datos,con,ctx));}
   }
   const suyos=nuevos||PREGUNTA.test(t)?null:await f.siempre?.(texto,datos,ctx,c?.clave??'');
   if(suyos&&JSON.stringify(suyos.datos)!==JSON.stringify(datos))return avanzar({datos:suyos.datos,veces:undefined},suyos.aviso?di(ctx,suyos.aviso):await anotado(campos,datos,suyos.datos,ctx)||di(ctx,ANOTADO));
   return nuevos?avanzar({datos:nuevos,veces:undefined},await anotado(campos,datos,nuevos,ctx)||di(ctx,ANOTADO)):{via:'libre'};
  }
 }
 // «Ya le dije»: without the model there is no second reading of what was said; with the answer after it, that is the answer.
 if(c&&YA_DIJE.test(texto)&&!e.otra){
  const resto=texto.replace(YA_DIJE,'').trim();
  if(resto.length>=3&&resto!==texto.trim())return turno(f,previo,resto,ctx,{...o,sinEntero:true});
  if(resto.length<3)return listo(await pregunta(f,c,e,datos,ctx,di(ctx,NO_LO_VEO)));
 }
 if(c&&NO_ENTIENDE.test(t))return listo(await pregunta(f,c,e,datos,ctx,c.ayuda?di(ctx,c.ayuda):''));
 // «¿Dónde compro llavines en Heredia?» in the middle of a quote: a question, never one more line.
 if(c&&(c.tipo==='texto'||c.tipo==='grupo')&&/^(?:y |and )?(?:donde|where)\b.*\b(?:compr\w*|venden?|consig\w*|encuentro|hay|buy|get|find|sells?)\b/.test(t))return {via:'duda',pregunta:await repetir()};
 if(c&&(c.tipo==='texto'||c.tipo==='grupo')&&(esOtraNecesidad(texto,t,datos,ctx)||HAY_TRABAJO.test(t)||/\?\s*$/.test(texto)&&t.split(' ').length>2&&/^(?:y |pero |and |but )?(?:hay|tienen|existe\w*|is there|are there|do you|does|did|will|is it|are you)\b/.test(t))){e.veces=undefined;return {via:'duda',pregunta:await repetir()};}
 const conModelo=await leerAbierta(f,campos,datos,c,e,texto,t,ctx);
 if(conModelo==='otra')return {via:'duda',pregunta:await repetir()};
 if(conModelo)return listo(conModelo);

 // «No tengo anuncio» with the summary on screen: it is already without it.
 if(!c&&SIN_ESO.test(t))return listo(await seguir(f,{...e,datos},ctx));
 const cambio=CAMBIAR.exec(t);
 if(cambio){
  // «Cambiar experiencia: en Walmart fue de 2018 a 2022» already says the new thing: the flow reads it, the rest stays.
  const nombre=fold(cambio[1]??'').replace(/^(el|la|los|las|mi|the|my) /,'');
  if(nombre&&f.corregir&&!campos.some(x=>[x.etiqueta.es,x.etiqueta.en].map(fold).includes(nombre))){const nuevos=await f.corregir(texto,datos,ctx);if(nuevos)return avanzar({datos:nuevos});}
  const resto=texto.trim().replace(/^\S*(?:quiero|deseo|please|i want to)?\s*/i,m=>/quiero|deseo|please/i.test(m)?'':m);
  const r=await cambiar(f,campos,datos,e,fold(cambio[1]??'')?resto.replace(/^\S+\s*/,''):'',ctx);
  if(r)return listo(r);
 }
 // «No, mejor un plomero»: another service, and the questions of the first one no longer apply.
 const oficio=campos.find(x=>x.tipo==='categoria'&&x!==c&&!x.generado&&typeof datos[x.clave]==='string');
 if(oficio&&CORRIGE.test(t)&&t.split(' ').length<=6&&!/^(?:(?:mejor|no) )*(?:para|en|a|de|tengo|se|hay|es)\b/.test(t)&&certezaDe(t.replace(/^(?:(?:no|mejor|en realidad|actually|perdon|sorry|espere|wait) )+/,''),ctx.locale)==='segura'){
  const otro=objetivoDe(texto,ctx.locale)?.servicio;
  if(otro&&otro!==datos[oficio.clave]&&!await problemaDe(oficio,otro,datos,ctx))return avanzar({datos:{...datos,[oficio.clave]:otro}},await anotado(campos,datos,{...datos,[oficio.clave]:otro},ctx));
 }
 // «Quite el transporte» while something else is asked.
 if(f.corregir&&c&&c.tipo!=='grupo'&&/^(?:por favor |please )?(?:quite|quitar|elimine|borre|remove|delete) \S/.test(t)){const nuevos=await f.corregir(texto,datos,ctx);if(nuevos)return avanzar({datos:nuevos},await anotado(campos,datos,nuevos,ctx)||di(ctx,ANOTADO));}
 // «También la ducha», «quite la fuga»: one more or one less of an answer that takes several.
 const varias=PREGUNTA.test(t)?null:await cambiaVarias(f,campos,datos,t,texto,c,ctx);
 if(varias)return listo(await seguir(f,{...e,datos:varias,campo:null},ctx,await anotado(campos,datos,varias,ctx)));
 // «Quite lo de los dos pisos»: a sentence of the description goes out.
 if(!f.corregir&&f.notas&&typeof datos[f.notas]==='string'&&/^(?:(?:no|y|mejor|por favor|please) )*(?:quit|elimin|borr|saqu|remov|delet)/.test(t)){
  const claves=t.split(' ').slice(1).filter(w=>w.length>=4&&!/^(?:quit|elim|borr|saqu|remo|dele|dice|parte|about|that)/.test(w)),frases=String(datos[f.notas]).split(/(?<=[.!?])\s+/),quedan=frases.filter(x=>!claves.some(w=>fold(x).split(' ').includes(w)));
  if(claves.length&&quedan.length<frases.length){const nuevo={...datos};if(quedan.length)nuevo[f.notas]=quedan.join(' ');else delete nuevo[f.notas];return listo(await seguir(f,{...e,datos:nuevo,campo:null,omitidos:quedan.length?e.omitidos:[...new Set([...e.omitidos,f.notas])]},ctx,di(ctx,{es:'Listo, lo quité.',en:'Done, I took it out.'})));}
 }
 // «El tinte es 30 mil»: a line that is there, with another price.
 if(c?.tipo==='grupo'&&f.corregir&&!(e.fila&&Object.keys(e.fila).length)&&/^(?:(?:no|y|perdon) )*(?:el|la|los|las|the) .{3,40} (?:es|son|era|eran|vale|valen|cuesta|sale|is|are|was|costs?) .*\d/.test(t)){
  const hay=(datos[c.clave] as Fila[]|undefined)??[],suya=hay.some(x=>fold(Object.values(x).join(' ')).split(' ').some(w=>w.length>=4&&t.split(' ').includes(w)));
  const nuevos=suya?await f.corregir(texto,datos,ctx):null;
  if(nuevos&&(nuevos[c.clave] as Fila[]|undefined)?.length===hay.length)return listo(await seguir(f,{...e,datos:nuevos,campo:e.otra?c.clave:null},ctx,await anotado(campos,datos,nuevos,ctx)||di(ctx,ANOTADO)));
 }
 // «No, el precio es 30 mil»: a correction names the answer it changes.
 // «No cobro IVA» is the answer to the VAT question, not «no: cobro IVA».
 if(!(/^no \w/.test(t)&&c?.tipo==='opcion'&&c.leer&&await c.leer(texto,ctx,datos)!==null)&&(CORRIGE.test(t)||!f.corregir&&/^pong\w* .*\d/.test(t))&&t.split(' ').length>2){
  const dice=texto.trim().replace(/^(?:(?:no|perd[oó]n|mejor|en realidad|disculpe|sorry|actually|wait|espere|oops)[, ]+)+/i,'');
  // «No, son 3 cuartos» at the next question: the flow knows what of the earlier answers it changes.
  const nuevos=c&&c.tipo!=='grupo'&&!PREGUNTA.test(t)?await f.corregir?.(dice,datos,ctx):null;
  if(nuevos)return avanzar({datos:nuevos},await anotado(campos,datos,nuevos,ctx));
  const r=await cambiar(f,campos.filter(x=>x!==c),datos,e,dice,ctx);
  if(r)return listo(r);
  // «Mejor en Barva» while something else is asked: a new value for what was already answered.
  if(c&&c.tipo!=='grupo'&&(c.tipo==='texto'?t.split(' ').length<=6:(c.leer?await c.leer(dice,ctx,datos):leerValor(c,dice,ctx,await opcionesDe(c,datos,ctx)))===null)){
   const otros:Datos={};await tomarHechos(campos.filter(x=>datos[x.clave]!==undefined&&(['zona','fecha','opcion','numero','monto','telefono','correo'].includes(x.tipo)||x.tipo==='texto'&&typeof x.extraer==='function'&&x.clave!==f.notas)),otros,texto,ctx,c.clave);
   if(Object.keys(otros).length){const con={...datos,...otros};return listo(await pregunta(f,c,e,con,ctx,await anotado(campos,datos,con,ctx)));}
  }
 }
 // The person's own facts have their place, whatever is being asked.
 if(c&&!PREGUNTA.test(t)){
  const suyos=await f.siempre?.(texto,datos,ctx,e.fila&&Object.keys(e.fila).length?`${c.clave}.`:c.clave);
  // A row was taken off: what was being asked of it is over.
  const menos=!!suyos&&c.tipo==='grupo'&&!!e.fila&&((suyos.datos[c.clave] as Fila[]|undefined)?.length??0)<((datos[c.clave] as Fila[]|undefined)?.length??0);
  if(suyos)return listo(await seguir(f,{...e,datos:suyos.datos,campo:e.fila||e.otra?c.clave:null,...(menos?{fila:null,indice:undefined,otra:true}:{})},ctx,suyos.aviso?di(ctx,suyos.aviso):await anotado(campos,datos,suyos.datos,ctx)||di(ctx,ANOTADO)));
 }
 const notar=async():Promise<Turno|null>=>{const nuevos=conNota(f,datos,texto);return nuevos?listo(await seguir(f,{...e,datos:nuevos,campo:null},ctx,di(ctx,ANOTADO))):null;};
 const leida=async():Promise<Turno|null>=>{
  if(!o.interpretar)return null;
  const a=await o.interpretar(texto,await abierto(f,campos,datos,c,e,ctx)).catch(()=>null);if(!a)return null;
  const libre=!!c&&['texto','grupo','lista'].includes(c.tipo);
  switch(a.a){
   // Closing the subject («listo», «eso es todo») is not leaving it.
   case 'cancelar':return /\b(?:no|ya|dej\w*|cancel\w*|olvid\w*|despues|luego|otro dia|stop|forget|never|later|quit)\b/.test(t)&&!NO.test(t)&&!SI.test(t)?cancelado():null;
   case 'valor':
    if(!a.valor)return c&&c.tipo!=='grupo'?noSabe(c):null;
    // «Instalar 3 abanicos»: the trade is the reading of the model, and the rest of the message still counts.
    if(c?.tipo==='categoria'){
     const v=leerValor(c,a.valor,ctx,[]);if(typeof v!=='string'||await problemaDe(c,v,datos,ctx))return null;
     const con={...datos,[c.clave]:v};await tomarHechos(await camposDe(f,con,ctx),con,texto,ctx,c.clave);
     return avanzar({datos:con},await anotado((await camposDe(f,con,ctx)).filter(x=>x.clave!==f.notas),datos,con,ctx));
    }
    return c&&fold(a.valor)!==t?turno(f,previo,a.valor,ctx,{...o,interpretar:undefined}):null;
   case 'editar':{const nuevos=(c?.tipo==='grupo'?null:await f.corregir?.(texto,datos,ctx))??await editado(f,campos,datos,a.campo,a.valor,ctx),enFila=!!e.fila&&Object.keys(e.fila).length>0;return nuevos?listo(await seguir(f,{...e,datos:nuevos,campo:enFila?e.campo:null,fila:enFila?e.fila:null,cual:undefined},ctx,await anotado(campos,datos,nuevos,ctx)||di(ctx,ANOTADO))):notar();}
   case 'dato':return notar();
   case 'no_claro':return null;
   // In the middle of an open answer, only a clear need for something else leaves the question.
   case 'buscar':if(libre&&(!PIDE_BUSCAR.test(t)||certezaDe(a.servicio||texto,ctx.locale)!=='segura'))return null;break;
   case 'otra_cosa':if(c&&!PREGUNTA.test(t)&&!/\?\s*$/.test(texto))return null;break;
   default:if(libre&&!PREGUNTA.test(t))return null;
  }
  return {via:'duda',pregunta:await repetir(),accion:a};
 };
 const noSabe=async(x:Campo):Promise<Turno>=>{
  if(x.obligatorio===false){const sin={...datos};delete sin[x.clave];return avanzar({datos:sin,omitidos:[...new Set([...e.omitidos,x.clave])]});}
  const abierta=x.tipo==='opcion'?(await opcionesDe(x,datos,ctx)).find(p=>/^(?:unknown|not_sure|unsure|any)$/.test(p.id)):undefined;
  if(abierta)return avanzar({datos:{...datos,[x.clave]:abierta.id}});
  return listo(await pregunta(f,x,e,datos,ctx,x.ayuda?di(ctx,x.ayuda):x.noEntendi?di(ctx,x.noEntendi):di(ctx,{es:'No hay problema, con una idea basta.',en:'No problem, a rough idea is enough.'})));
 };
 if(!c){
  // «Listo», «eso es todo» with the summary ready: the summary.
  if(t!=='no'&&(NO.test(t)||SI.test(t)||CIERRA.test(t)))return listo(await seguir(f,{...e,datos},ctx));
  if(/^no$/.test(t)){const r=await cambiar(f,campos,datos,e,'',ctx);if(r)return listo(r);}
  const corregidos=PREGUNTA.test(t)?null:await f.corregir?.(texto,datos,ctx);
  if(corregidos)return avanzar({datos:corregidos});
  // On the summary: a new fact changes the answer it names; the rest is a question or something else.
  const nuevos:Datos={};await tomarHechos(campos.filter(x=>x.tipo!=='categoria'&&(x.clave!==f.notas||datos[x.clave]===undefined&&!cambio)),nuevos,texto,ctx,null);
  if(Object.keys(nuevos).length&&!PREGUNTA.test(t))return avanzar({datos:{...datos,...nuevos}});
  // The same thing asked for again («quiero hablar con alguien» with the support case ready): its summary.
  if(f.empieza.test(t))return listo(await seguir(f,{...e,datos},ctx));
  return await leida()??{via:'duda',pregunta:await seguir(f,{...e,datos},ctx)};
 }

 if(c.tipo==='grupo'){
  // Said where a list is asked, but it is another answer («Marta Solano, marta@…» where the work goes).
  const otro=!e.cual&&!(e.fila&&Object.keys(e.fila).length)?c.desvio?.(texto,ctx,datos):null;
  if(otro){const con={...datos,...otro.datos};return listo(await seguir(f,{...e,datos:con,campo:null,fila:null,otra:undefined},ctx,await anotado(campos,datos,con,ctx)));}
  // «Quite el breaker», «póngale IVA» at «¿Agrega otro?»: a change to what is there, not another row.
  if(e.otra&&!NO.test(t)&&!SI.test(t)&&!PREGUNTA.test(t)&&ES_ORDEN.test(t)){const nuevos=await f.corregir?.(texto,datos,ctx);if(nuevos)return listo(await seguir(f,{...e,datos:nuevos},ctx,await anotado(campos,datos,nuevos,ctx)||di(ctx,ANOTADO)));}
  // «Cambiar 6 tomas a 12 mil»: with nothing noted there is nothing to change; it is the work.
  if(!e.cual&&SOSPECHA.test(t)&&!(ES_ORDEN.test(t)&&!(datos[c.clave] as Fila[]|undefined)?.length)&&![SI,NO,OMITIR,TERMINA,SIN_ESO,NO_SABE].some(r=>r.test(t))){const r=await leida();if(r)return r;}
  return turnoDeGrupo(f,c,e,datos,texto,ctx,campos);
 }
 if(NO_SABE.test(t))return noSabe(c);
 // «Mejor quite las canoas» where they were never noted: it is not the answer.
 if(c.tipo==='opcion'&&/^(?:(?:no|y|mejor|por favor|please) )*(?:quit|elimin|borr|saqu|remov|delet)/.test(t)&&!await f.corregir?.(texto,datos,ctx))return listo(await pregunta(f,c,e,datos,ctx,di(ctx,NO_ESTA)));
 if(OMITIR.test(t)||c.saltar&&[c.saltar.es,c.saltar.en].some(x=>fold(x)===t)||(c.obligatorio===false&&(/^(no|nada)$/.test(t)||NO.test(t)||TERMINA.test(t)||c.tipo==='texto'&&CIERRA.test(t)||c.tipo!=='opcion'&&SIN_ESO.test(t)))){
  if(c.obligatorio!==false)return listo(await pregunta(f,c,e,datos,ctx,di(ctx,{es:'Este dato hace falta para continuar.',en:'This is needed to continue.'})));
  const sin={...datos};delete sin[c.clave];
  return avanzar({datos:sin,omitidos:[...new Set([...e.omitidos,c.clave])]});
 }
 const opciones=await opcionesDe(c,datos,ctx),duda=PREGUNTA.test(t)||/\?\s*$/.test(texto);
 if(c.tipo==='archivo')return duda?{via:'duda',pregunta:await repetir()}:listo(await pregunta(f,c,e,datos,ctx));
 // An open answer that is a question is a question; a closed one is tried first («¿puede ser el viernes?»).
 if(duda&&c.tipo==='texto')return {via:'duda',pregunta:await repetir()};
 const ajeno=c.desvio?.(texto,ctx,datos);
 if(ajeno){
  const con={...datos,...ajeno.datos},omitidos=ajeno.omitir?[...new Set([...e.omitidos,c.clave])]:e.omitidos;
  return listo(await seguir(f,{...e,datos:con,campo:null,omitidos},ctx,await anotado(campos,datos,con,ctx)));
 }
 // «Sí» to an open question says nothing yet.
 if(c.tipo==='texto'&&(SI.test(t)||c.obligatorio!==false&&CIERRA.test(t)))return listo(await pregunta(f,c,e,datos,ctx));
 // The canton after the province: «Central» only means something inside it.
 const zona=c.tipo==='zona'?partesDeZona(datos[c.clave]):null;
 const v=(zona&&!zona.cantonId?leerOpcion(texto,cantonesDe(zona.provinciaId)):null)??(c.leer?await c.leer(texto,ctx,datos):leerValor(c,texto,ctx,opciones));
 const palabras=t.split(' ').length;
 // «Para mañana» at «¿algo más?»: the answer to another question, not a note.
 if(c.clave===f.notas&&palabras<=6){
  const otros={...datos};await tomarHechos(campos.filter(x=>x!==c&&!['texto','grupo','lista','categoria'].includes(x.tipo)),otros,texto,ctx,c.clave);
  if(Object.keys(otros).length>Object.keys(datos).length)return listo(await seguir(f,{...e,datos:otros,campo:null},ctx,await anotado(campos,datos,otros,ctx)));
 }
 if(!NO.test(t)&&!SI.test(t)&&(c.tipo==='texto'||c.tipo==='lista'?SOSPECHA.test(t):v===null&&palabras>1)){
  const nuevos=(ES_ORDEN.test(t)||/^(?:y|tambien|ademas|and|also|plus) /.test(t)||/\b(?:son|eran|serian|there are|there were) \d/.test(t))&&!PREGUNTA.test(t)?await f.corregir?.(texto,datos,ctx):null;
  if(nuevos)return avanzar({datos:nuevos},await anotado(campos,datos,nuevos,ctx)||di(ctx,ANOTADO));
  if(f.corregir&&ES_QUITAR.test(t))return listo(await pregunta(f,c,e,datos,ctx,di(ctx,NO_ESTA)));
  const r=await leida();if(r)return r;
 }
 const con={...datos};
 // Several answers in one message: «Escazú, para hoy, 50 mil».
 if(v===null||c.conOtros||c.tipo!=='texto'||texto.length>80){if(v===null||c.conOtros||c.tipo==='zona'&&palabras>=3||/[,;\n]|\s(y|and)\s/.test(texto)||texto.length>40)await tomarHechos(campos,con,texto,ctx,c.clave);}
 if(v===null){
  await tomarDelModelo([c],con,texto,ctx,t.split(' ').length>4?o.extraer:undefined,null);
  if(con[c.clave]!==undefined)return avanzar({datos:con});
  const largo=t.split(' ').length>5;
  if(duda||largo&&PIDE_BUSCAR.test(t)&&Object.keys(con).length===Object.keys(datos).length)return {via:'duda',pregunta:await pregunta(f,c,e,datos,ctx)};
  // «Atender mesas, cobrar y limpiar…» at the question before: it is the long answer the flow still needs, and it is not asked again.
  const abierta=largo&&(Object.keys(con).length===Object.keys(datos).length||/^[a-z]+(?:ar|er|ir)\b/.test(t))?campos.find(x=>x!==c&&x.tipo==='texto'&&(x.min??0)>=20&&x.obligatorio!==false&&con[x.clave]===undefined&&aplica(x,con,ctx)):undefined;
  if(abierta&&!await problemaDe(abierta,texto.trim(),con,ctx))con[abierta.clave]=texto.trim();
  const dijo=await anotado(campos,datos,con,ctx),suelto=!dijo&&!duda&&palabras>=3&&!SOSPECHA.test(t)&&!DE_FORMA.test(t)?conNota(f,con,texto):null;
  return listo(await pregunta(f,c,{...e},suelto??con,ctx,dijo||di(ctx,suelto?ANOTADO:!duda&&c.tipo==='texto'&&c.min&&texto.trim().length<c.min?CORTO:noEntendiEsto(c,texto))));
 }
 const mal=await problemaDe(c,v,datos,ctx);
 if(mal){
  if(c.tipo==='zona')return listo(await pregunta(f,c,e,{...con,[c.clave]:v},ctx));
  // «Es para Ana Rojas», «las tomas eran 8» where a price was asked: it belongs to something else, and it is kept.
  if(c.tipo==='texto'&&!PREGUNTA.test(t)){
   const otros={...datos};await tomarHechos(campos.filter(x=>x!==c&&x.tipo!=='grupo'),otros,texto,ctx,c.clave);
   const nuevos=Object.keys(otros).length>Object.keys(datos).length?otros:await f.corregir?.(texto,datos,ctx);
   if(nuevos)return listo(await seguir(f,{...e,datos:nuevos,campo:null},ctx,await anotado(campos,datos,nuevos,ctx)||di(ctx,ANOTADO)));
  }
  return listo(await pregunta(f,c,e,con,ctx,di(ctx,mal),true));
 }
 // «Una fuga, y el piso ya está levantado»: what the option does not say goes with the description.
 const dichas=c.tipo==='opcion'?fold(opciones.filter(x=>String(v).split(',').includes(x.id)).map(x=>`${x.es} ${x.en}`).join(' ')):'';
 const resto=c.tipo==='opcion'&&palabras>=2&&t.split(' ').filter(w=>w.length>3&&!dichas.includes(w.slice(0,4))).length&&Object.keys(con).length===Object.keys(datos).length?conNota(f,{...con,[c.clave]:v},texto):null;
 const final:Datos=resto??{...con,[c.clave]:v};
 // «Arreglar el techo, tiene goteras»: the service brings its own questions, and the same message may answer them.
 if(c.tipo==='categoria'&&palabras>=3)await tomarHechos((await camposDe(f,final,ctx)).filter(x=>x.tipo==='opcion'),final,texto,ctx,c.clave);
 const ademas=c.tipo==='categoria'?await anotado(campos.concat(await camposDe(f,final,ctx)).filter((x,i,l)=>x!==c&&x.clave!==c.clave&&x.tipo==='opcion'&&l.findIndex(y=>y.clave===x.clave)===i),datos,final,ctx):'';
 return avanzar({datos:final},ademas);
}

const NO_ESTA:Texto2={es:'No veo eso en lo que tengo anotado.',en:'I do not see that in what I have noted.'};
const CORTO:Texto2={es:'Eso me sirve, pero con tan poco no alcanza. Escríbalo junto con lo demás.',en:'That helps, but it is too short. Write it together with the rest.'};
const ANOTADO:Texto2={es:'Anotado.',en:'Noted.'};
/** Details that answer no question, kept in the person's words in the description. */
function conNota(f:Flujo,datos:Datos,texto:string):Datos|null{
 if(!f.notas)return null;
 const hay=typeof datos[f.notas]==='string'?String(datos[f.notas]):'',nuevo=texto.trim().replace(/\s+/g,' ').replace(/[.\s]*$/,'.');
 if(fold(hay).includes(fold(nuevo)))return datos;
 const junto=`${hay?`${hay.replace(/[.\s]*$/,'.')} `:''}${nuevo.charAt(0).toUpperCase()}${nuevo.slice(1)}`;
 return junto.length<=300?{...datos,[f.notas]:junto}:null;
}
/** Adds or takes one option of an answer that takes several. null = the message is not that. */
async function cambiaVarias(f:Flujo,campos:readonly Campo[],datos:Datos,t:string,texto:string,actual:Campo|null,ctx:ToolContext):Promise<Datos|null>{
 const quita=/^(?:(?:no|y|mejor|por favor|please) )*(?:quit|elimin|borr|saqu|sin |remov|delet|without )/.test(t),suma=/^(?:(?:y|ah|and) )*(?:tambien|ademas|agreg|anad|sum|pong|also|add|plus)/.test(t);
 if(!quita&&!suma)return null;
 for(const x of campos){
  const v=datos[x.clave]??(suma?'':undefined);if(!x.varias||x===actual||typeof v!=='string'||!v&&!suma||!aplica(x,datos,ctx))continue;
  const ops=await opcionesDe(x,datos,ctx),ids=v.split(',').filter(Boolean),dichas=leerOpciones(texto,ops,x.solas,true)?.split(',').filter(i=>quita?ids.includes(i):!ids.includes(i)&&!x.solas?.includes(i))??[];
  if(!dichas.length)continue;
  const quedan=quita?ids.filter(i=>!dichas.includes(i)):ops.map(p=>p.id).filter(i=>dichas.includes(i)||ids.includes(i)&&!x.solas?.includes(i));
  const nuevo={...datos};if(quedan.length)nuevo[x.clave]=quedan.join(',');else delete nuevo[x.clave];
  // The description does not keep asking for what was taken out.
  const nota=f.notas?datos[f.notas]:undefined;
  if(quita&&typeof nota==='string'){const partes=nota.split(/(\s*(?:[,;.]\s+|\s(?:y|and)\s))/i),con=partes.filter((_,i)=>i%2===0).filter(p=>!dichas.includes(leerOpcion(p,ops,true)??''));if(con.length*2-1<partes.length){const queda=con.map(p=>p.trim()).filter(Boolean).join(', ');if(queda)nuevo[f.notas!]=queda;else delete nuevo[f.notas!];}}
  return nuevo;
 }
 return null;
}
/** A fact with the name of its field, as the model read it: the same readers and checks as an answer. */
async function editado(f:Flujo,campos:readonly Campo[],datos:Datos,nombre:string,valor:string,ctx:ToolContext):Promise<Datos|null>{
 const c=campos.find(x=>!x.generado&&fold(di(ctx,x.etiqueta))===fold(nombre)&&aplica(x,datos,ctx));if(!c)return null;
 if(c.tipo==='grupo')return await f.corregir?.(`${di(ctx,{es:'agregue',en:'add'})} ${fold(di(ctx,c.etiqueta)).replace(/s$/,'')}: ${valor}`,datos,ctx)??null;
 const v=c.leer?await c.leer(valor,ctx,datos):leerValor(c,valor,ctx,await opcionesDe(c,datos,ctx));
 if(v===null||await problemaDe(c,v,datos,ctx))return null;
 return {...datos,[c.clave]:c.tipo==='lista'&&Array.isArray(datos[c.clave])?[...new Set([...(datos[c.clave] as string[]),...(v as string[])])]:v};
}
/** The flow as the model sees it: what is asked and what is already noted. */
async function abierto(f:Flujo,campos:readonly Campo[],datos:Datos,c:Campo|null,e:EstadoDeFlujo,ctx:ToolContext):Promise<FlujoAbierto>{
 const llenos:FlujoAbierto['llenos']=[],otros:string[]=[];
 for(const x of campos){
  const nombre=di(ctx,x.etiqueta);if(!nombre||x.generado||x.tipo==='archivo'||!aplica(x,datos,ctx))continue;
  if(datos[x.clave]===undefined){if(x!==c)otros.push(nombre);continue;}
  llenos.push({nombre,valor:x.mostrar?x.mostrar(datos[x.clave]!,ctx,datos):mostrarValor(x,datos[x.clave]!,ctx,await opcionesDe(x,datos,ctx))});
 }
 const sub=c?.tipo==='grupo'&&!e.otra?(c.campos??[]).find(y=>aplica(y,e.fila??{},ctx)&&e.fila?.[y.clave]===undefined):null;
 return {titulo:f.description.split('.')[0]!.slice(0,140),campo:c?di(ctx,c.etiqueta):null,pregunta:!c?'':e.otra&&c.otra?di(ctx,c.otra):sub?preguntaDe(sub,e.fila??{},ctx):preguntaDe(c,datos,ctx),...(c?.tipo==='categoria'?{oficio:true}:{}),opciones:c?.tipo==='opcion'?(await opcionesDe(c,datos,ctx)).map(x=>di(ctx,x)):[],llenos,otros};
}

async function turnoDeGrupo(f:Flujo,c:Campo,e:EstadoDeFlujo,datos:Datos,texto:string,ctx:ToolContext,campos:readonly Campo[]=[]):Promise<Turno>{
 const t=fold(texto),filas=(datos[c.clave] as Fila[]|undefined)??[];
 const listo=(result:ToolResult):Turno=>({via:'flujo',result});
 if(e.cual&&filas.length){
  const i=e.indice,fila=i===undefined?undefined:filas[i];
  if(fila&&ES_QUITAR.test(t)){
   const quedan=filas.filter((_,n)=>n!==i),sin={...datos};if(quedan.length)sin[c.clave]=quedan;else delete sin[c.clave];
   return listo(await seguir(f,{...e,datos:sin,campo:null,fila:null,cual:undefined,indice:undefined,omitidos:quedan.length||c.obligatorio!==false?e.omitidos:[...new Set([...e.omitidos,c.clave])]},ctx));
  }
  if(!e.fila){
   if(!fila&&ES_AGREGAR.test(t))return listo(await pregunta(f,c,{...e,cual:undefined,fila:{},otra:undefined},datos,ctx));
   const elegida=leerOpcion(texto,fila?partesDeFila(c,fila,ctx):filasComoOpciones(c,filas,datos,ctx));
   if(elegida!==null&&!fila)return listo(await elegirFila(f,c,e,datos,Number(elegida),ctx));
   if(elegida!==null&&fila){const resto={...fila};delete resto[elegida];return listo(await pregunta(f,c,{...e,fila:resto},datos,ctx));}
   const nuevos=PREGUNTA.test(t)?null:await f.corregir?.(texto,datos,ctx);
   if(nuevos)return listo(await seguir(f,{...e,datos:nuevos,campo:null,cual:undefined,indice:undefined},ctx));
   if(PREGUNTA.test(t))return {via:'duda',pregunta:preguntaCual(f,c,e,datos,ctx)};
   return listo(preguntaCual(f,c,e,datos,ctx,di(ctx,{es:'Elija una de estas opciones.',en:'Choose one of these options.'})));
  }
 }
 const vieja=e.cual&&e.indice!==undefined?filas[e.indice]:undefined;
 /** A changed row: back to what was next (the summary). */
 const cambiada=async(nuevas:Fila[])=>listo(await seguir(f,{...e,datos:{...datos,[c.clave]:filas.flatMap((y,n)=>n===e.indice?nuevas:[y])},campo:null,fila:null,otra:undefined,cual:undefined,indice:undefined},ctx));
 if(e.otra){
  if(NO_SABE.test(t))return listo(await pregunta(f,c,e,datos,ctx,di(ctx,{es:'No hay problema, así queda.',en:'No problem, we leave it like that.'})));
  if(NO.test(t)||OMITIR.test(t)||TERMINA.test(t)||!SI.test(t)&&CIERRA.test(t))return listo(await seguir(f,{...e,datos,campo:null,fila:null,otra:undefined},ctx));
  if(SI.test(t))return listo(await pregunta(f,c,{...e,fila:{},otra:undefined},datos,ctx));
 }
 const entera=e.fila&&Object.keys(e.fila).length&&!vieja&&!SIN_DATO(t)&&!TERMINA.test(t)&&!SI.test(t)?c.filaEntera?.(texto,e.fila,ctx)??null:null;
 // Whole rows at once, when the flow knows how to read them.
 const varias=entera?[entera]:e.fila&&Object.keys(e.fila).length||TERMINA.test(t)?null:await c.leer?.(texto,ctx,datos);
 if(Array.isArray(varias)&&varias.length){
  const nuevas=(varias as Fila[]).filter(x=>x&&typeof x==='object').slice(0,(c.max??40)-filas.length);
  if(vieja)return cambiada(nuevas);
  if(entera&&e.indice!==undefined&&filas[e.indice])return listo(await pregunta(f,c,{...e,fila:null,indice:undefined,otra:true},{...datos,[c.clave]:filas.map((y,n)=>n===e.indice?nuevas[0]!:y)},ctx));
  // «Para don Luis, instalar 5 lámparas…»: the client comes with the work.
  if(c.conOtros)await tomarHechos(campos,datos,texto,ctx,c.clave);
  const antes=c.aviso?.(texto);
  if(c.sigue?.(nuevas))return listo(await seguir(f,{...e,datos:{...datos,[c.clave]:[...filas,...nuevas]},campo:null,fila:null,otra:undefined},ctx,antes?di(ctx,antes):''));
  const todas={...datos,[c.clave]:[...filas,...nuevas]};
  return listo(await pregunta(f,c,{...e,fila:null,otra:true},todas,ctx,c.conOtros||filas.length?await anotado(campos.filter(x=>x===c),datos,todas,ctx):''));
 }
 const fila:Fila={...(e.fila??{})},i=e.fila&&e.indice!==undefined&&filas[e.indice]?e.indice:-1;
 const x=vieja?campoDeLaFila(c,fila,vieja,ctx):i>=0?validarFila(c,fila,ctx):(c.campos??[]).find(y=>aplica(y,fila,ctx)&&fila[y.clave]===undefined);
 if(!x)return listo(await pregunta(f,c,{...e,fila:null,otra:true},datos,ctx));
 const opciones=await opcionesDe(x,datos,ctx);
 if(PREGUNTA.test(t)&&/\?\s*$/.test(texto))return {via:'duda',pregunta:await pregunta(f,c,e,datos,ctx)};
 if(TERMINA.test(t)&&Object.keys(fila).length&&!vieja){
  // What is left of the row is skipped, if it can be.
  const cerrada:Fila={...fila};
  for(const y of c.campos??[])if(aplica(y,cerrada,ctx)&&cerrada[y.clave]===undefined){const v=y.obligatorio===false?'':await y.leer?.('omitir',ctx,cerrada);if(typeof v==='string'&&(!v||!y.validar?.(v,cerrada,ctx)))cerrada[y.clave]=v;}
  if((c.campos??[]).every(y=>!aplica(y,cerrada,ctx)||cerrada[y.clave]!==undefined)){
   const limpia=Object.fromEntries(Object.entries(cerrada).filter(([,v])=>v!==''));
   return listo(await seguir(f,{...e,datos:{...datos,[c.clave]:i>=0?filas.map((y,n)=>n===i?limpia:y):[...filas,limpia]},campo:null,fila:null,otra:undefined,indice:undefined},ctx));
  }
 }
 if(!Object.keys(fila).length&&!filas.length&&c.obligatorio===false&&(OMITIR.test(t)||/^no$/.test(t)||TERMINA.test(t)||SIN_ESO.test(t)))return listo(await seguir(f,{...e,datos,campo:null,fila:null,omitidos:[...new Set([...e.omitidos,c.clave])]},ctx));
 if(OMITIR.test(t)&&x.obligatorio===false)fila[x.clave]='';
 else{
  const dicho=NO_SABE.test(t)?'omitir':texto,v=x.leer?await x.leer(dicho,ctx,fila):leerValor(x,texto,ctx,opciones),valorTxt=typeof v==='string'?v:null;
  const mal=valorTxt===null?noEntendi(x):!formaValida(x,valorTxt,ctx,opciones)?noEntendi(x):x.validar?.(valorTxt,fila,ctx)??null;
  if(mal)return listo(await pregunta(f,c,{...e,fila},datos,ctx,di(ctx,mal),valorTxt!==null));
  fila[x.clave]=valorTxt!;
 }
 if(vieja)return cambiada([Object.fromEntries(Object.entries(fila).filter(([,v])=>v!==''))]);
 if(i>=0){
  // The row stays in the list; the next question is what it, or the next incomplete one, is missing.
  return listo(await pregunta(f,c,{...e,fila:null,indice:undefined,otra:true},{...datos,[c.clave]:filas.map((y,n)=>n===i?fila:y)},ctx));
 }
 if((c.campos??[]).some(y=>aplica(y,fila,ctx)&&fila[y.clave]===undefined))return listo(await pregunta(f,c,{...e,fila},datos,ctx));
 const completa=Object.fromEntries(Object.entries(fila).filter(([,v])=>v!==''));
 return listo(await pregunta(f,c,{...e,fila:null,otra:true},{...datos,[c.clave]:[...filas,completa]},ctx,filas.length?await anotado([c],datos,{...datos,[c.clave]:[...filas,completa]},ctx):''));
}

/** The fields of a flow as arguments for the model. */
export const parametrosDe=(campos:readonly Campo[])=>params(Object.fromEntries(campos.filter(c=>c.tipo!=='archivo'&&c.tipo!=='grupo').map(c=>[c.clave,`${c.paraElModelo??c.etiqueta.es}${c.redactar?': redactado claro, en el idioma de la persona, solo con lo que dijo':': con las palabras de la persona'}. Texto vacío si no lo dijo.`])),campos.map(c=>c.clave));

/** The tool of the registry: propose() = next question or summary; apply() = validates everything again and does it. */
export function herramientaDeFlujo(f:Flujo):AssistantTool{
 const entrada=z.preprocess(v=>v&&typeof v==='object'&&!('datos' in v)?{palabras:true,datos:Object.fromEntries(Object.entries(v).filter(([,x])=>typeof x==='string'&&x.trim()))}:v,
  z.object({datos:z.record(z.string().max(60),valor),omitidos:z.array(z.string().max(60)).max(60).optional().default([]),clave:z.string().max(60).optional(),palabras:z.boolean().optional()}));
 return defineTool({
  name:f.id,group:'crear',description:f.description,
  parameters:f.parameters??parametrosDe(Array.isArray(f.campos)?f.campos:[]),
  input:entrada,auth:'public',authParaAplicar:f.auth,write:true,status:'live',backedBy:`src/lib/asistente/flujos (${f.id})`,
  async propose(i,ctx){
   let datos=i.datos as Datos;
   // From the model: the person's words («fontanero», «Escazú»), read with the same readers as an answer.
   if(i.palabras){const leidos:Datos={};
    for(let n=0;n<2;n++)for(const c of await camposDe(f,leidos,ctx)){const crudo=datos[c.clave];if(typeof crudo!=='string'||leidos[c.clave]!==undefined)continue;
     const v=c.leer?await c.leer(crudo,ctx,leidos):leerValor(c,crudo,ctx,await opcionesDe(c,leidos,ctx));if(v!==null)leidos[c.clave]=v;}
    datos=leidos;}
   return seguir(f,{...estadoVacio(f.id),datos,omitidos:i.omitidos},ctx);},
  async apply(i,ctx){
   const e={...estadoVacio(f.id),datos:i.datos as Datos,omitidos:i.omitidos};
   const {campos,datos}=await limpiar(f,e,ctx);
   const no=await f.impide?.(datos,ctx);if(no)return {ok:false,error:no.text,href:no.href,ctaLabel:no.ctaLabel};
   if(await falta(campos,datos,e,ctx))return {ok:false,error:di(ctx,{es:'Falta un dato para terminar.',en:'One detail is missing.'}),siguiente:await seguir(f,{...e,datos},ctx)};
   if(f.documento&&i.datos[f.documento.campo]&&!datos[f.documento.campo])return {ok:false,error:di(ctx,{es:'Ese documento no es de su cuenta o ya no existe.',en:'That document is not in your account or no longer exists.'})};
   // A document has its id before being saved: a repeated «Confirmar» saves the same one again and gives the file.
   const mismo=!!f.documento&&!!datos[f.documento.campo];
   const vez=!mismo&&i.clave&&ctx.unaVez?await ctx.unaVez(`${f.id}:${i.clave}`):'nueva';
   const antes=vez==='repetida'?await f.yaHecho?.(datos,ctx).catch(()=>null):null;
   if(antes?.ok){return {ok:true,text:antes.text,href:antes.href,ctaLabel:antes.ctaLabel};}
   if(vez==='repetida')return {ok:false,error:di(ctx,{es:'Esto ya se envió una vez. Revise en Mi panel que haya quedado.',en:'This was already sent once. Check in My panel that it was saved.'}),href:`${prefijoDeIdioma(ctx.locale)}/dashboard/profesional`,ctaLabel:di(ctx,{es:'Abrir Mi panel',en:'Open My panel'})};
   if(vez==='sin_respuesta')return {ok:false,error:di(ctx,{es:'No se pudo guardar en este momento. Inténtelo de nuevo.',en:'It could not be saved right now. Try again.'})};
   let r:Hecho;
   try{r=await f.execute(datos,ctx);}catch(error){console.error('[flujo]',f.id,error instanceof Error?error.name:'error');r={ok:false,error:di(ctx,{es:'No se pudo terminar. Inténtelo de nuevo.',en:'It could not be finished. Try again.'})};}
   if(r.ok){const {datos:nuevos,...resto}=r;return {...resto,...(f.documento?{flujo:{id:f.id,datos:{...datos,...nuevos},campo:null,omitidos:i.omitidos,hecho:true}}:{})};}
   const clave=crypto.randomUUID();
   // The endpoint refused one answer: only that one is asked again.
   if(r.campos?.length){const sin={...datos};for(const k of r.campos)delete sin[k];const c=campos.find(x=>x.clave===r.campos![0]);if(c)return {ok:false,error:r.error,siguiente:await pregunta(f,c,e,sin,ctx)};}
   return {ok:false,error:r.error,href:r.href,ctaLabel:r.ctaLabel,clave,...(r.borrador?{borrador:r.borrador}:{})};
  },
 }) as unknown as AssistantTool;
}
