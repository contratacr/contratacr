import {modeloPrimero} from '@/lib/asistente/modelo-primero';
import {noQuiereVirtual} from '@/lib/asistente/a-distancia';
import {decideAhora} from '@/lib/asistente/ahora';
import {sinCondiciones,sinNegado} from '@/lib/asistente/condiciones';
import {getCategoryLabel} from '@/lib/data/categories';
import {acceptsRequests} from '@/lib/data/accepts-requests';
import {certezaDe,esUnaClaseDe,objetivoDe} from '@/lib/asistente/objetivo';
import {loDiceTodo,lugarEnFrase,nucleo,planBusqueda} from '@/lib/asistente/tools/buscar/entender';
import {pidePrecio,respuestaFija,temaDeCharla} from '@/lib/asistente/limites';
import {lugarSolo} from '@/lib/asistente/completar';
import {DETALLE} from '@/lib/asistente/hilo';
import {certezaSinLugar,esDeLaMisma,pideOtra} from '@/lib/asistente/que-se-conserva';
import {siNombraTrabajo} from '@/lib/asistente/tools/general/ver_precios';
import {esPregunta} from '@/lib/asistente/es-pregunta';
import {LLEVA_A,conSusPalabras,datoDelTrabajo,esOtraCuenta,loContado} from '@/lib/asistente/dato-del-trabajo';
import {busquedaDe,conBusqueda,fichaDeEnlace,type Busqueda,type Memoria} from '@/lib/asistente/memoria';
import {accionPorReglas,type Accion} from '@/lib/asistente/interpretar';
import {respuestaDelSitio} from '@/lib/asistente/sobre-el-sitio';
import {laHerramienta} from '@/lib/asistente/a-la-herramienta';
import type {Decision} from '@/lib/asistente/decidir';
import type {AsistenteReply} from '@/lib/asistente/respuesta';
import type {Chip,ToolContext,ToolResult} from '@/lib/asistente/types';

/** What the conversation does with a message once its meaning is known (interpretar.ts). The searches and the pages are the same
 *  tools as always; here only what the last list already said is added, so nothing is repeated and nothing is lost. */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export type Copia=(clave:string,valores?:Record<string,string>)=>string;
export type Entorno={ctx:ToolContext;copia:Copia;/** proposeCall with the limits of the route. */usar:(tool:string,input:Record<string,unknown>)=>Promise<ToolResult>;/** What they said before. */antes?:readonly string[];/** What the assistant already said in this chat. */dichos:readonly string[];/** Whether that category does what they ask for (cabe.ts), and what is said when none does. */cabe?:(que:string)=>boolean;nadie?:(lugar:string)=>AsistenteReply};

/** The same need in the same place: running it again would only repeat the list. */
export function mismaBusqueda(d:Decision|null,m:Memoria|null):boolean{
 if(!m||d?.via!=='herramienta'||d.tool!==m.tool)return false;
 // Named in a question and not searched yet.
 if(m.tool==='buscar_opciones'&&!m.items.length&&!m.vistos.length)return false;
 return ['que','puesto','servicio','tema','lugar','abierto_ahora','modalidad','tipo','experiencia'].every(k=>fold(d.input[k]??'')===fold(m.input[k]??''));
}
const SOBRE_ELLOS=/^(?:(?:y|and|pero|but) )?(?:cual(?:es)?|algun[oa]s?|which|do they|does (?:it|he|she|any)|do any|tienen?|is (?:it|he|she)|are they|ell[oa]s|ese|esa|esos|esas|sera)\b/;
const cambiaDeTema=(d:Decision|null,m:Memoria|null)=>!!m&&m.tool==='buscar_opciones'&&d?.via==='herramienta'&&d.tool==='buscar_opciones'&&fold(d.input.que??'')!==fold(m.input.que??'');
const esNueva=(text:string,d:Pick<Decision,'idioma'>,m:Memoria|null,duda=false):boolean=>pideOtra(text,d.idioma,m,duda);
/** Whether the rules are not enough: a loose match, or words that only make sense with what came before. */
const HORARIO_DE=/\b(?:a que hora (?:abren?|cierran?)|hasta que hora|(?:que )?horarios? (?:de|del|tiene)|esta abiert[oa]|what time (?:does|do|is)|(?:opening )?hours (?:of|for)|is .{2,30} open)\b/;
export function necesitaLeerse(text:string,d:Decision|null,m:Memoria|null):boolean{
 if(!d)return false;
 const palabras=fold(sinCondiciones(text)).split(' ').length;
 // A place and nothing else («San Rafael, Heredia», «San José» after «¿en qué provincia?»): the rules know what to do with it.
 if(!m&&lugarSolo(text,d.idioma))return false;
 if(d.via==='fija')return d.tema==='sin_ficha'&&!!m;
 if(d.via==='pregunta')return !!m&&!d.que||palabras>=3&&!d.que;
 if(d.via==='modelo')return palabras>=3;
 if(d.via!=='herramienta')return false;
 if(d.confianza==='baja')return true;
 // «No tengo bachillerato», after looking for a job: not the name of a position.
 if(m?.tool==='buscar_empleos'&&d.tool==='buscar_empleos'&&palabras>=3)return true;
 // «Trabajo de guarda, tengo portación de armas»: the position is only part of it.
 if(!m&&d.tool==='buscar_empleos'&&(d.input.puesto??'').split(' ').length>2)return true;
 if(d.tool!=='buscar_opciones')return false;
 if(cambiaDeTema(d,m)&&!esNueva(text,d,m))return true;
 // «A qué hora abre el banco»: the places, with their hours.
 if(!m&&d.confianza==='alta'&&HORARIO_DE.test(fold(text))&&objetivoDe(text,d.idioma)?.pagina)return false;
 const lugar=lugarEnFrase(text);
 if(m&&lugar&&fold(text)===lugar.frase&&objetivoDe(text,d.idioma))return true;
 const certeza=certezaDe(lugar?` ${fold(text)} `.replace(` ${lugar.frase} `,' '):text,d.idioma);
 if(certeza==='dudosa')return true;
 // A long message says more than its best known word («algo para que mi mamá no esté sola»).
 if(palabras>(lugar?10:8))return true;
 if(m&&SOBRE_ELLOS.test(fold(text)))return true;
 return !certeza&&(!m||mismaBusqueda(d,m)||!lugar);
}
/** The price of a known trade has its own answer (guides). */
const PREGUNTA_CUANTO=/\b(?:cuanto|a como|how much|que precio)\b/;
/** A new search decided by one word of the message, with more said around it: the category is confirmed against the whole list. */
export const faltaConfirmar=(text:string,d:Decision|null,m:Memoria|null):boolean=>d?.via==='herramienta'&&d.tool==='buscar_opciones'&&d.confianza==='alta'&&!!objetivoDe(text,d.idioma)&&(!m||cambiaDeTema(d,m))&&!HORARIO_DE.test(fold(text))&&!(certezaDe(text,d.idioma)==='segura'&&PREGUNTA_CUANTO.test(fold(text)))&&!loDiceTodo(text);
const DATO_SUELTO=/^(?:(?:es |son |somos |seremos |seriamos |vamos |we are |were |there are |seria |it is |its |y |and )?(?:para|por|en|el|los|de|for|in|on|next|this|every|a)? ?(?:la |las |el |los |un |una )?)?(?:\d+\b.*|(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|se(?:p)?tiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december|lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|manana|tarde|noche|semana|mes|week|month|weekend|morning|afternoon|evening|night)\b.*)$/;
/** Without the model: what keeps the context. null = the decision of the rules stands. */
export function deReserva(text:string,d:Decision|null,m:Memoria|null):Accion|null{
 if(!m)return d?.via==='herramienta'&&d.tool==='buscar_opciones'&&certezaSinLugar(text,d.idioma)==='dudosa'&&fold(text).split(' ').length>3?{a:'duda',que:objetivoDe(text,d.idioma)!.etiqueta[d.idioma]}:null;
 // «Cocinera en Liberia», after jobs in general: that position.
 if(m.tool==='buscar_empleos'&&m.input.puesto==='empleo'&&d?.via==='herramienta'&&d.tool==='buscar_empleos'&&d.input.puesto!=='empleo'&&!/^(?:tengo|no|con|sin|se|i have|with|without)\b/.test(fold(text))&&objetivoDe(d.input.puesto??'',d.idioma))return null;
 // «En Escazú, que lo cuiden en mi casa»: the same need in the place they just said.
 if(m.tool==='buscar_opciones'&&d?.via==='herramienta'&&d.tool==='buscar_opciones'&&d.input.lugar&&fold(d.input.lugar)!==fold(m.input.lugar??'')&&fold(d.input.que??'')===fold(m.input.que??''))return null;
 // «Ok y el jardinero»: asked for, though its name is not the usual one.
 if(cambiaDeTema(d,m)&&d?.via==='herramienta'&&esNueva(text,d,m,true))return {a:'buscar',servicio:d.input.que!,lugar:d.input.lugar||m.input.lugar||'',elegida:true};
 // «Cuánto cobra un carpintero», «y un herrero», after the price of another one: named, so nothing is asked (round 88).
 if(cambiaDeTema(d,m)&&d?.via==='herramienta'&&d.input.sin_precio&&certezaDe(text,d.idioma)==='segura')return null;
 // Another trade in words that may only be passing by: which of the two is asked, instead of noting it down as a detail.
 if(cambiaDeTema(d,m)&&!esNueva(text,d!,m,true)&&!esDeLaMisma(text)&&!DETALLE.test(fold(text))&&!DATO_SUELTO.test(fold(text))&&d?.via==='herramienta'&&objetivoDe(d.input.que??'',d.idioma)&&!!objetivoDe(m.input.que??'',d.idioma)&&!/\d ?(?:mil|colones|dolares|dollars)\b/.test(fold(text)))return {a:'entre',cuales:[objetivoDe(d.input.que!,d.idioma)!.etiqueta.es,objetivoDe(m.input.que!,d.idioma)!.etiqueta.es],lugar:d.input.lugar||m.input.lugar||''};
 if(mismaBusqueda(d,m)||cambiaDeTema(d,m)&&!esNueva(text,d!,m,true))return {a:'dato'};
 // «In March», «para 6 personas»: a date or an amount is about the same need.
 if((d?.via==='pregunta'||d?.via==='fija')&&DATO_SUELTO.test(fold(text)))return {a:'dato'};
 // «Mujer de preferencia»: something more about it, when it asks nothing.
 if(d?.via==='pregunta'&&!/\?\s*$/.test(text)&&/^(?:[a-z0-9]+ ){1,9}[a-z0-9]+$/.test(fold(text))&&acceptsRequests(objetivoDe(m.input.que??'','es')?.servicio??''))return {a:'dato'};
 if(d?.via==='pregunta'||d?.via==='fija')return {a:'no_claro'};
 if(d?.via==='herramienta'&&SOBRE_ELLOS.test(fold(text)))return m.items.length?{a:'detalle',n:0,tema:'otro'}:{a:'no_claro'};
 if(d?.via==='herramienta'&&d.confianza==='alta'&&certezaDe(text,d.idioma)==='dudosa')return {a:'dato'};
 return null;
}
const DE_PRECIO='y cuanto cuanta cuantos como esta estan cuesta cuestan cobra cobran cobraran cobraria cobrarian sale vale valen seria costaria que precio precios me va van a costar cobrar salir mas o menos por eso noche hora dia un una el la los servicio trabajo how much does it cost is would be do they charge will what expensive a lot for that this per hour muy tan caro cara son es ellos tarifa tarifas'.split(' ');
/** «¿Cuánto cobran?» after a list: about that service. */
export const preguntaPrecio=(text:string,m:Memoria|null,d:Decision|null)=>!!m&&m.tool==='buscar_opciones'&&temaDeCharla(text)==='precios'&&(!nucleo(fold(text),DE_PRECIO)||!certezaDe(text))&&!(d?.via==='herramienta'&&d.tool==='ver_precios'&&certezaDe(text)==='segura');

/** «Publicar una solicitud con esto»: what the person told since they asked, without the questions nor the talk about the list. */
export function detallesDelChat(anteriores:readonly string[],m:Memoria):string{
 const que=objetivoDe(m.input.que??'','es')?.etiqueta.es,desde=que?anteriores.findLastIndex(t=>objetivoDe(t,'es')?.etiqueta.es===que):-1;
 return (desde<0?anteriores.slice(-4):anteriores.slice(desde)).filter((t,i)=>{
  if(i===0&&desde>=0)return true;
  const a=accionPorReglas(t,m);
  return !/\?\s*$/.test(t)&&!/^(?:y |and )?(?:cuant|cual|quien|donde|como|que |how|what|which|who|where|gracias|thanks|ok$|hola|publicar|post )/.test(fold(t))&&(!a||a.a==='dato')&&!esNueva(t,{idioma:'es'},m);
 }).join('. ');
}

/** Asked for by itself, and not one more thing to carry. */
const SE_PIDE=/\b(?:tambien|ademas|aparte|also|quien|who|busco|comprar|buy|alguien|someone)\b/;
/** A second need of the same message («goteras y además pintar la casa»), when both are clear. */
export function segundaNecesidad(dice:string,locale:'es'|'en'):{que:string;servicio:string}|null{
 const text=sinNegado(dice);
 const partes=text.split(/\s*(?:[,.;]|\b(?:y|e|and|adem[aá]s|tambi[eé]n|aparte|also|plus)\b)\s*/i).filter(p=>p.trim().length>3),vistas:{que:string;servicio:string}[]=[];
 for(const p of partes){
  const lugar=lugarEnFrase(p),sin=lugar?` ${fold(p)} `.replace(` ${lugar.frase} `,' ').trim():p;
  // «Y la copia tampoco aparece» tells more of the same story.
  if(!sin||/\b(?:tampoco|aparece\w*|neither|either)\b/.test(fold(p))||certezaDe(sin,locale)!=='segura')continue;
  const o=objetivoDe(sin,locale);if(o?.servicio&&acceptsRequests(o.servicio)&&!vistas.some(v=>v.servicio===o.servicio))vistas.push({que:o.etiqueta[locale],servicio:o.servicio});
 }
 const primera=objetivoDe(text,locale)?.servicio;
 // «Unas cajas y una cama de Heredia a Limón»: the bed is what is moved.
 if(/^(?:fletes|mudanzas?)/.test(primera??'')&&!SE_PIDE.test(fold(text)))return null;
 return vistas.length>1?vistas.find(v=>v.servicio!==primera)??null:null;
}
/** «A cleaner and someone to fix the washing machine»: the other half, when the search already took one and only this one is certain. */
function laOtraMitad(dice:string,o:ReturnType<typeof objetivoDe>,locale:'es'|'en'):ReturnType<typeof objetivoDe>{
 const text=sinNegado(dice),m=/^(.{6,}?)[,;.]?\s+(?:y|e|and|plus|adem[aá]s|aparte|tambi[eé]n|also)\s+(?:(?:tambi[eé]n|adem[aá]s|also|de paso|then)\s+)?((?:un|una|al?|alguien|quien|busco|ocupo|necesito|an|some|someone|somebody|i need|we need|looking for|donde|where)\b.{4,})$/iu.exec(text.replace(/\s+/g,' '));
 if(!m||!o||/^(?:fletes|mudanzas?)/.test(o.servicio??'')&&!SE_PIDE.test(fold(text)))return null;
 for(const p of [m[2]!,m[1]!]){const l=lugarEnFrase(p),sin=l?` ${fold(p)} `.replace(` ${l.frase} `,' ').trim():p,x=certezaDe(sin,locale)==='segura'?objetivoDe(sin,locale):null;
  if(x&&x.etiqueta.es!==o.etiqueta.es&&!esUnaClaseDe(x,o)&&!esUnaClaseDe(o,x))return x;}
 return null;
}
/** The second need by its category when its name is certain; if not, in the person's words, to be read whole when it is tapped. */
const conSuNombre=(que:string,locale:'es'|'en')=>{const l=certezaDe(que,locale)==='segura'?locale:certezaDe(que,'es')==='segura'?'es':null;return l?objetivoDe(que,l):{servicio:null,etiqueta:{es:que,en:que}};};
export function conSegunda(r:AsistenteReply,otra:{que:string;servicio:string|null}|null,lugar:string,e:Entorno):AsistenteReply{
 if(!otra||r.kind!=='answer')return r;
 const en=e.ctx.locale==='en',que=otra.que.replace(/^\p{Lu}(?=\p{Ll}|\s)/u,c=>c.toLowerCase());
 return {...r,text:`${r.text}\n${e.copia('tambienBusco',{que})}`,followUps:[{label:e.copia('buscarOtra',{que}),text:`${otra.que}${lugar?` ${en?'in':'en'} ${lugar}`:''}`,...(otra.servicio?{clave:`quien:${otra.servicio}`}:{})},...(r.followUps??[])].slice(0,3)};
}
const VIRTUAL=/\b(?:virtual\w*|en linea|online|a distancia|videollamadas?|por video|video ?calls?)\b/;
const CUAL_OFICIO=/\b(?:ocupo|necesito|llamo|contrato|es|sera|do i need|should i (?:call|get|hire)|is (?:it|that))\b.{0,40}\b(?:o|or)\b|\b(?:quien hace (?:eso|esto)|who does (?:that|this)|que (?:tipo|clase) de|what kind of|a quien (?:llamo|contrato|busco)|who (?:do|should) i (?:call|get|hire))\b/;
const PREGUNTA=/\?\s*$|^\W*(?:(?:y|and|but|pero|so)\s+)?(?:do|does|can|could|should|will|what|how|who|which|cu[aá]nt[oa]s?|c[oó]mo|cu[aá]l|qui[eé]n(?:es)?|puedo|debo|d[oó]nde|cu[aá]ndo|(?:q|que)\s+(?:precio|costo|horario)|hay que|tengo que|ser[aá]|is|are|will|when|where)\s/i;
/** The place read is only the general one of what they already looked for («restaurantes» after «carnes y parrilla»), and the message does not say it. */
function soloAmplia(servicio:string,text:string,de:ReturnType<typeof objetivoDe>,locale:'es'|'en'):boolean{
 const nuevo=objetivoDe(servicio,'es')??objetivoDe(servicio,locale);
 if(Object.keys(nuevo?.vistas[0]?.filtro??{}).length||!esUnaClaseDe(de,nuevo))return false;
 const l=lugarEnFrase(text),resto=l?` ${fold(text)} `.replace(` ${l.frase} `,' ').trim():text;
 return certezaDe(resto,locale)!=='segura'&&objetivoDe(resto,locale)?.vistas[0]?.section!==de!.vistas[0]!.section;
}
const nombres=(m:Memoria):Chip[]=>m.items.slice(0,5).map(x=>({label:x.title,text:x.title}));

export async function continuar(accion:Accion,m:Memoria|null,text:string,e:Entorno):Promise<AsistenteReply[]|null>{
 const {copia,ctx}=e,en=ctx.locale==='en';
 const que=m?.input.que??m?.input.puesto??m?.input.servicio??m?.input.tema??'',objetivo=m?.tool==='buscar_opciones'?objetivoDe(que,ctx.locale):null;
 const nombre=(objetivo?.etiqueta[ctx.locale]??que).replace(/^\p{Lu}(?=\p{Ll})/u,c=>c.toLowerCase()),pide=!!objetivo?.servicio&&acceptsRequests(objetivo.servicio);
 const PUBLICAR={label:copia('publicarConEsto'),text:copia('publicarConEsto'),clave:`publicar:${objetivo?.servicio??''}`};
 const CV={label:copia('hacerCv'),text:copia('hacerCv'),clave:'flujo:hacer_cv'};
 const suyo=(t:string)=>{const x=t.trim().replace(/\s+/g,' ').replace(/["“”]/g,'').replace(/[.,;:!?\s]+$/,'');return x.length>90?`${x.slice(0,90).replace(/\s+\S*$/,'')}…`:x;};
 const buscar=async(tool:Busqueda['tool'],input:Record<string,string>)=>conBusqueda(await e.usar(tool,input),busquedaDe(tool,input)) as AsistenteReply;
 /** «¿Cuánto cuesta…?» goes with the button too: the answer is still the price. */
 const conPrecio=(x:string,lugar:string)=>{const donde=lugar?` ${en?'in':'en'} ${lugar}`:'';return pidePrecio(text)?en?`How much does ${x.toLowerCase()} cost${donde}?`:`¿Cuánto cuesta ${x.toLowerCase()}${donde}?`:`${x}${donde}`;};
 const elMensaje=(x:Memoria,t:string)=>datoDelTrabajo(t,{nombre,lugar:x.input.lugar??'',dichos:e.dichos,hay:x.items.length>0,l:ctx.locale,pedido:conSusPalabras(e.antes??[],x.input.que??'',x.input.lugar??'',ctx.locale,y=>/^(?:Fletes|Mudanzas)/.test(objetivo?.etiqueta.es??'')&&LLEVA_A.test(fold(y))||(o=>o?o.etiqueta.es===objetivo?.etiqueta.es:null)(objetivoDe(y,ctx.locale))),contado:loContado(e.antes??[],{que:x.input.que??'',lugar:x.input.lugar??'',ya:[],deOtra:y=>{const o=objetivoDe(y,ctx.locale);return !!o&&o.etiqueta.es!==objetivo?.etiqueta.es&&certezaDe(y,ctx.locale)==='segura';}})});
 switch(accion.a){
  case 'fija':return accion.tema==='guiada'?null:[{...respuestaFija(accion.tema,ctx.locale),...(accion.tema==='ccr_contacto'&&pide&&m?.items.length?{followUps:[PUBLICAR]}:{})} as AsistenteReply];
  case 'visto':{const f=fichaDeEnlace(accion.href),r=f?await e.usar('ver_ficha',{...f,tema:accion.tema??'general'}):null;return r?.kind==='answer'?[{...r,href:r.href??accion.href,ctaLabel:r.ctaLabel??copia('verPagina'),foco:accion.href}]:null;}
  case 'negocio_propio':return [await e.usar('ayuda_registro',{tema:accion.tema??'registrar_negocio',negocio:''}) as AsistenteReply];
  case 'duda':if(e.cabe&&e.nadie&&!e.cabe(accion.que))return [e.nadie(lugarEnFrase(text)?.lugar.etiqueta??'')];
   return [{kind:'question',text:copia('busca',{que:`${accion.que.replace(/^\p{Lu}(?=\p{Ll}|\s)/u,c=>c.toLowerCase())}${lugarEnFrase(text)?` ${en?'in':'en'} ${lugarEnFrase(text)!.lugar.etiqueta}`:''}`}),chips:[{label:copia('siEso'),text:conPrecio(accion.que,lugarEnFrase(text)?.lugar.etiqueta??'')},{label:copia('otraCosa'),text:copia('otraCosa')}],busqueda:busquedaDe('buscar_opciones',{que:accion.que,lugar:lugarEnFrase(text)?.lugar.etiqueta??''})}];
  // «Ya revisé y nada» after that same answer: someone of the team, not the same text again.
  case 'sitio':{const r=respuestaDelSitio(accion.tema,ctx.locale,text);return [r.kind==='answer'&&e.dichos.at(-1)===r.text?/* Another question about it is not «I tried». */ (decideAhora()||/\?\s*$/.test(text))&&!/\b(?:ya|already|igual|sigue|still|nada|nothing)\b/i.test(text)?respuestaFija('ccr_sin_dato',ctx.locale):{kind:'answer',text:copia('yaLoHizo'),href:`${en?'/en':''}/soporte`,ctaLabel:copia('irASoporte')}:r];}
  // «It could be either»: one question, a button for each.
  case 'entre':{
   // Only the ones that do that work are offered.
   if(e.cabe){const cuales=accion.cuales.filter(e.cabe);if(!cuales.length&&e.nadie)return [e.nadie(accion.lugar)];if(cuales.length<accion.cuales.length)return continuar({...accion,cuales},m,text,e);}
   const vistas=accion.cuales.map(x=>objetivoDe(x,'es')?.etiqueta[ctx.locale]??x).filter((x,i,l)=>l.indexOf(x)===i),chips:Chip[]=vistas.map(x=>({label:x,text:conPrecio(x,accion.lugar)}));
   // A question that says it is a guess: «Soldadura» for a kayak is offered, not affirmed.
   if(accion.incierto)return [{kind:'question',text:copia(vistas.length===1?'noEsClaroUna':'noEsClaro'),chips:[...chips,{label:copia('opcionSolicitud'),text:copia('opcionSolicitud')},{label:copia('otraCosa'),text:copia('otraCosa')}]}];
   if(vistas.length===1)return continuar({a:'duda',que:vistas[0]!},m,text,e);
   return [{kind:'question',text:copia('cualDeEstas'),chips:[...chips,{label:copia('otraCosa'),text:copia('otraCosa')}]}];
  }
  case 'mas':{
   if(!m)return null;
   // Nothing on screen: it may never have been looked for (a question came first), so it is looked for before saying there is nobody.
   if(!m.items.length&&!m.vistos.length&&m.tool==='buscar_opciones'){const ahora=await buscar(m.tool,m.input);if(ahora.kind==='answer'&&ahora.items?.length)return [ahora];}
   if(!m.items.length&&!m.vistos.length&&pide)return [{kind:'answer',text:copia('sigueVacio',{que:`${nombre}${m.input.lugar?` ${en?'in':'en'} ${m.input.lugar}`:''}`}),followUps:[PUBLICAR]}];
   if(!m.items.length&&!m.vistos.length&&m.tool==='buscar_opciones')return [{kind:'question',text:copia('sigueVacioLugar',{que:`${nombre}${m.input.lugar?` ${en?'in':'en'} ${m.input.lugar}`:''}`})}];
   if(!m.items.length&&!m.vistos.length)return [{kind:'answer',text:copia('nadaNuevo'),followUps:m.tool==='buscar_empleos'?[CV]:[]}];
   const {abierto_ahora:_,...sinHora}=m.input;void _;
   const mas=await buscar(m.tool,{...(m.tool==='buscar_opciones'?sinHora:m.input),excluir:m.vistos.join('\n')});
   // No more jobs: the next useful thing is to be ready for the ones there are.
   return [m.tool==='buscar_empleos'&&mas.kind==='answer'&&!mas.items?.length?{...mas,followUps:[CV]}:mas];
  }
  case 'fuera':return m?.items.length?[{kind:'question',text:copia(m.items.length===1?'soloUno':'soloHay',{n:String(m.items.length)}),chips:nombres(m)}]:null;
  case 'no_contesta':case 'como_pido':{
   if(!m?.items.length)return null;
   return [{kind:'answer',text:copia(`${accion.a==='no_contesta'?'noContesta':'comoPido'}${pide?'':'Lugar'}`),followUps:[...(pide?[PUBLICAR]:[]),...(accion.a==='no_contesta'?[{label:copia('masOpciones'),text:copia('masOpciones')}]:[])]}];
  }
  case 'cerca':return m?[{kind:'question',text:copia('cercaDeQue')}]:null;
  case 'abierto':return m?[await buscar(m.tool,{...m.input,abierto_ahora:'sí'})]:null;
  case 'mejor':{
   if(!m?.items.length)return null;
   // The best of those with a rating, wherever it is on the list: one without it that comes first (it is nearer) says nothing of the others. A few reviews weigh less.
   const peso=(s?:string)=>{const n=/(\d\.\d) ★ \((\d+)\)/.exec(s??'');return n?(+n[1]!*+n[2]!+20)/(+n[2]!+5):0;};
   const x=m.items.reduce((a,b)=>peso(b.subtitle)>peso(a.subtitle)?b:a),nota=/\d\.\d ★ \(\d+\)/.exec(x.subtitle??'')?.[0],f=fichaDeEnlace(x.href);
   if(!nota)return [{kind:'answer',text:copia(m.items.length>1?'sinResenas':'sinResenasUno',{nombre:x.title}),foco:m.items.length===1?x.href:undefined,followUps:pide?[PUBLICAR]:[]}];
   return [{kind:'answer',text:copia(m.items.length>1?'mejorCalificado':'mejorUnico',{nombre:x.title,nota}),href:x.href,ctaLabel:copia('verPagina'),foco:x.href,hecho:f?[`ficha:${f.tipo}/${f.slug}:resenas`]:[],followUps:[{label:copia('comoContacto'),text:copia('comoContacto')}]}];
  }
  // One of them, asked if it is any good: what is next to its name.
  case 'bueno':{const x=m?.items[accion.n-1];if(!x)return null;const nota=/\d\.\d ★ \(\d+\)/.exec(x.subtitle??'')?.[0];
   return [{kind:'answer',text:copia(nota?'notaDeUno':'sinResenasUno',{nombre:x.title,...(nota?{nota}:{})}),href:x.href,ctaLabel:copia('verPagina'),foco:x.href,followUps:[{label:copia('comoContacto'),text:copia('comoContacto')}]}];}
  case 'consejo':return [{kind:'answer',text:copia({cambiar:'consejoCambiar',yo:'consejoYo',grave:'consejoGrave'}[accion.cual]),followUps:pide&&m?[PUBLICAR,...(m.items.length?[{label:copia('masOpciones'),text:copia('masOpciones')}]:[])]:[{label:copia('opcionSolicitud'),text:copia('opcionSolicitud'),clave:'publicar:'}]}];
  case 'no_sirve':return e.nadie?[e.nadie(m?.input.lugar??'')]:null;
  case 'ademas':{if(!m?.items.length)return null;const otra=objetivoDe(accion.otra,'es')?.etiqueta[ctx.locale]??accion.otra,donde=m.input.lugar?` ${en?'in':'en'} ${m.input.lugar}`:'';
   return [{kind:'question',text:copia('ademasNoFiltra',{que:nombre,otra:otra.charAt(0).toLowerCase()+otra.slice(1)}),chips:[...nombres(m).slice(0,3),{label:otra,text:`${otra}${donde}`}]}];}
  case 'barato':{
   const cocina=objetivo?.pagina?.section==='restaurantes'&&!/soda=/.test(objetivo.pagina.query),dormir=objetivo?.pagina?.section==='hospedaje'&&!/hostel/.test(objetivo.pagina.query),mas={label:copia('masOpciones'),text:copia('masOpciones')},lugar=m?.input.lugar?` ${en?'in':'en'} ${m.input.lugar}`:'';
   return [{kind:'answer',text:copia(pide?'baratoServicio':cocina?'baratoComida':'baratoLugar',{que:nombre}),followUps:pide?[PUBLICAR,{label:copia('cuantoCuesta'),text:copia('cuantoCuesta'),clave:`precio:${objetivo!.servicio}`}]:cocina?[{label:copia('verSodas'),text:`Sodas${lugar}`},mas]:dormir?[{label:en?'See hostels':'Ver hostales',text:`${en?'Hostels':'Hostales'}${lugar}`},mas]:m?.items.length?[mas]:[]}];
  }
  case 'precio':{
   const otro=accion.servicio?objetivoDe(accion.servicio,ctx.locale)??objetivoDe(accion.servicio,'es'):null;
   if(otro?.servicio&&otro.servicio!==objetivo?.servicio&&acceptsRequests(otro.servicio)){const r=await e.usar('ver_precios',{servicio:otro.servicio,lugar:accion.lugar||m?.input.lugar||'',trabajo:accion.trabajo??''});return [r as AsistenteReply];}
   // A kind inside a wider service («tatuajes» in beauty salons): the prices of the others are not its price.
   if(objetivo?.servicio&&objetivo.pagina?.query&&fold(getCategoryLabel(objetivo.servicio,'es'))!==fold(objetivo.etiqueta.es))return [{kind:'answer',text:copia('precioLugar'),followUps:[]}];
   if(!objetivo?.servicio||!pide)return [{kind:'answer',text:copia('precioLugar'),followUps:[]}];
   const r=await e.usar('ver_precios',{servicio:objetivo.servicio,lugar:m!.input.lugar??'',/* What they ask now: «how much to fix a leak» is not the first job of the guide. */trabajo:accion.trabajo??siNombraTrabajo(objetivo.servicio,text.slice(0,200))});
   return [(r.kind==='answer'?{...r,hecho:[...(r.hecho??[]),`precio:${objetivo.servicio}`]}:r) as AsistenteReply];
  }
  case 'detalle':{
   if(!m?.items.length)return null;
   if(!accion.n&&accion.tema==='telefono'&&/\b(?:llame\w*|llamar\w*|escriba\w*|contacte\w*|avise\w*|call|message|text)\b.*\b(?:por mi|usted|for me)\b|^(?:\w+ ){0,2}(?:llamel[oae]s?|escribal[ea]s?|contactel[oa]s?)\b/.test(fold(text)))return [{kind:'question',text:copia('noLlamo'),chips:nombres(m)}];
   // «¿A cuál llamo?», «y el teléfono?»: the ones that are published, instead of asking which one.
   if(!accion.n&&accion.tema==='telefono'){
    const vistas=await Promise.all(m.items.slice(0,3).map(async x=>{const f=fichaDeEnlace(x.href),r=f?await e.usar('ver_ficha',{...f,tema:'telefono'}):null,tel=r?.kind==='answer'?/\+?\d[\d -]{6,}\d/.exec(r.text)?.[0]:null;return {x,tel};}));
    const con=vistas.filter(v=>v.tel);
    return [{kind:'question',text:con.length?`${copia('telefonosPublicados')}\n${con.map(v=>`• ${v.x.title}: ${v.tel}`).join('\n')}`:copia('sinTelefonos'),chips:nombres(m)}];
   }
   if(!accion.n)return [{kind:'question',text:copia(accion.tema==='otro'?'preguntaleACual':'deCual'),chips:nombres(m)}];
   const x=m.items[accion.n-1]!,f=fichaDeEnlace(x.href);
   if(!f)return [{kind:'answer',text:`${x.title}${x.subtitle?`\n${x.subtitle}`:''}`,href:x.href,ctaLabel:copia('verPagina'),foco:x.href}];
   const leida=await e.usar('ver_ficha',{...f,tema:accion.tema});if(leida.kind!=='answer')return [leida as AsistenteReply];
   // What the list shows next to the name is never denied.
   const nota=/\d\.\d ★ \(\d+\)/.exec(x.subtitle??'')?.[0],r=nota?{...leida,text:leida.text.replace(/Todavía no tiene reseñas\.|(?:It has )?no reviews yet\./i,copia('notaCorta',{nota}))}:leida;
   const agenda=accion.tema==='telefono'&&/\b(?:book|reserv\w*|agend\w*|cita|appointment|schedule|apart\w+)\b/.test(fold(text));
   // The name goes first when the answer does not say it: «el primero, ¿dónde queda?».
   const cuerpo=r.text.includes(x.title.slice(0,12))?r.text:`${x.title}: ${r.text}`;
   const encargo=accion.tema==='telefono'&&/\b(?:(?:escrib|llam|mand|contact|pregunt|avis)[ae]\w*(?:le|lo|la)|pida(?:le|les)|diga(?:le|les))\b|\b(?:message|text|write|call|contact|ask)\b.*\bfor me\b/.test(fold(text));
   return [{...r,text:agenda?`${copia('noAgendo')} ${cuerpo}`:encargo?`${copia('noEscribo')} ${cuerpo}`:cuerpo,href:r.href??x.href,ctaLabel:r.ctaLabel??copia('verPagina'),foco:x.href}];
  }
  case 'sin_categoria':return [{kind:'answer',text:copia('sinCategoria'),followUps:[]}];
  case 'dia':return m?.items.length?[{kind:'question',text:copia('porDia'),chips:nombres(m)}]:null;
  case 'pregunta_a_todos':{
   if(!m?.items.length)return null;
   const nota=copia('noLoDicen');
   // Round 61: told once that the profiles do not say it, the next question goes in the message for them, instead of «which one?».
   if(pide&&e.dichos.includes(nota)&&esPregunta(text)&&fold(text).split(' ').length>2)return [{kind:'answer',text:elMensaje(m,`${suyo(text)}?`),followUps:[{label:copia('comoContacto'),text:copia('comoContacto')},PUBLICAR]}];
   return [e.dichos.includes(nota)||!pide?{kind:'question',text:copia('preguntaleACual'),chips:nombres(m)}:{kind:'answer',text:nota,followUps:[PUBLICAR,{label:copia('comoContacto'),text:copia('comoContacto')}]}];
  }
  case 'empleo':return [await buscar('buscar_empleos',{puesto:/^(?:emplead[oa]s?|trabajador(?:a|es)?|trabajos?|employees?|workers?|jobs?|work)?$/i.test(accion.puesto)?'empleo':accion.puesto,lugar:accion.lugar||(m?.tool==='buscar_empleos'?m.input.lugar??'':''),modalidad:'',tipo:'',experiencia:''})];
  case 'buscar':{
   // The first one does not do that and the second does.
   if(accion.otra&&e.cabe&&!e.cabe(accion.servicio)&&e.cabe(accion.otra)){const {otra,...sin}=accion;return continuar({...sin,servicio:otra},m,text,e);}
   if(accion.repite&&m)return [await buscar(m.tool,m.input)];
   const lugar=accion.pais?'':accion.lugar||m?.input.lugar||'',video=!!accion.sola&&VIRTUAL.test(fold(text))&&!noQuiereVirtual(text);
   // «Ay no, perdón, por Grecia, es que ya no vive allá», after steaks in San Carlos: the kind of place stays, unless they name another.
   if(m?.tool==='buscar_opciones'&&accion.lugar&&accion.servicio&&!accion.tambien&&!accion.sola&&soloAmplia(accion.servicio,text,objetivo,ctx.locale))return continuar({a:'buscar',servicio:'',lugar:accion.lugar,...(accion.documento?{documento:accion.documento}:{})},m,text,e);
   // «Mejor de bodeguero» after looking for a job: another job, unless they need someone.
   if(m?.tool==='buscar_empleos'&&accion.servicio&&!/\b(?:ocupo|necesito|contratar|need|hire)\b/.test(fold(text)))return [await buscar(m.tool,{...m.input,puesto:accion.servicio,lugar})];
   // Another area with the very same ones: say so, without the list again.
   const deQue=(x:Memoria)=>{const q=x.input.que||x.input.puesto;return q?`${/^\p{Lu}{2}/u.test(q)?q:q.charAt(0).toLowerCase()+q.slice(1)} ${en?'in':'en'} ${lugar}`:lugar;};
   const mismos=(r:AsistenteReply,antes:Memoria):AsistenteReply=>antes.input.lugar&&r.kind==='answer'&&r.items?.length&&r.items.every(x=>antes.items.some(y=>y.href===x.href))?{...r,text:copia(r.items.length===1?'sigueSiendoUno':'siguenSiendo',{lugar:deQue(antes)}),items:undefined,/* The page of that area stays one tap away. */followUps:[{label:copia('masOpciones'),text:copia('masOpciones')},...(r.followUps??[])].slice(0,3)}:r;
   const mismo=():AsistenteReply[]=>[{kind:'answer',text:copia('mismoLugar',{lugar}),followUps:[{label:copia('masOpciones'),text:copia('masOpciones')},...(pide?[PUBLICAR]:[])]}];
   if(!accion.servicio&&m){const input={...m.input,lugar};
    // «Closer to Manuel Antonio» with a list of Quepos, its canton: there is nothing closer to search.
    if(accion.lugar&&fold(lugar)===fold(m.input.lugar??'')&&m.items.length)return mismo();
    return fold(lugar)===fold(m.input.lugar??'')?continuar({a:'dato'},m,text,e):[mismos(await buscar(m.tool,input),m)];}
   const leido=objetivoDe(accion.servicio,ctx.locale)??objetivoDe(accion.servicio,'es'),dicho=certezaDe(text,ctx.locale)?objetivoDe(text,ctx.locale):null;
   // The model named the need they already had, and the message names another: «and someone for the flowers too».
   const repite=!accion.elegida&&!!leido&&!!objetivo&&fold(leido.etiqueta.es).split(' ').some(w=>w.length>5&&fold(objetivo.etiqueta.es).includes(w));
   const o=(repite&&dicho&&dicho.etiqueta.es!==objetivo?.etiqueta.es?dicho:null)??leido??dicho,input={que:o?.etiqueta[ctx.locale]??accion.servicio,lugar};
   if(!video&&m&&m.tool==='buscar_opciones'&&fold(m.input.que??'')===fold(input.que)&&fold(m.input.lugar??'')===fold(lugar))return accion.lugar&&lugarEnFrase(text)&&m.items.length?mismo():continuar({a:'dato'},m,text,e);
   const plan=planBusqueda(text,ctx.locale),o2=accion.sola?null:segundaNecesidad(text,ctx.locale),dos=[accion.tambien?(x=>en&&x&&!x.servicio&&x.etiqueta.en===x.etiqueta.es?null:x)(conSuNombre(accion.tambien,ctx.locale)):null,o2?objetivoDe(o2.que,ctx.locale):null,accion.sola?null:laOtraMitad(text,o,ctx.locale)].find(x=>x&&x.etiqueta.es!==o?.etiqueta.es)??null;
   // «Mejor virtual, vivimos en Upala»: the place stops counting.
   const r=await buscar('buscar_opciones',{...input,...(video?{modalidad:'video',lugar:''}:{}),...(plan.input.cuando?{cuando:plan.input.cuando}:{}),...(plan.input.abierto_ahora?{abierto_ahora:'sí'}:{})});
   // The same people again under another name of the service: nothing new was asked.
   const suyos=r.kind==='answer'?r.items??[]:[];
   if(m?.items.length&&suyos.length&&fold(m.input.lugar??'')===fold(lugar)&&suyos.every(x=>m.items.some(y=>y.href===x.href)))return continuar({a:'dato'},m,text,e);
   const listo=conSegunda(r,dos&&dos.etiqueta.es!==o?.etiqueta.es?{que:dos.etiqueta[ctx.locale],servicio:dos.servicio}:null,lugar,e);
   if(accion.documento)return [listo,accion.documento==='hacer_factura'?respuestaFija('hacer_factura',ctx.locale):laHerramienta(accion.documento,ctx)];
   // The other category that also serves, one tap away.
   const otra=!dos&&accion.otra?objetivoDe(accion.otra,'es'):null;
   if(otra&&listo.kind==='answer'&&otra.etiqueta.es!==o?.etiqueta.es)return [{...listo,followUps:[{label:copia('buscarOtra',{que:otra.etiqueta[ctx.locale].toLowerCase()}),text:`${otra.etiqueta[ctx.locale]}${lugar?` ${en?'in':'en'} ${lugar}`:''}`,...(otra.servicio?{clave:`quien:${otra.servicio}`}:{})},...(listo.followUps??[])].slice(0,3)}];
   return [listo];
  }
  case 'dato':{
   if(!m)return null;
   if(m.tool==='buscar_empleos')return [{kind:'answer',text:copia(m.items.length?'datoEmpleo':'nadaNuevo'),followUps:[CV]}];
   // «No, repuestos no, un taller»: that is the list they have.
   if(m.items.length&&objetivo&&(/^no\b/.test(fold(text))||fold(text).split(' ').length<=2)&&fold(text).split(' ').length<=6&&certezaDe(text,ctx.locale)==='segura'&&objetivoDe(text,ctx.locale)?.etiqueta.es===objetivo.etiqueta.es)return [{kind:'answer',text:copia('yaEsEso',{que:nombre}),followUps:[{label:copia('masOpciones'),text:copia('masOpciones')},...(pide?[PUBLICAR]:[])]}];
   // «¿Ocupo electricista o fontanero?»: the list on screen is the answer.
   if(pide&&m.items.length&&(CUAL_OFICIO.test(fold(text))||/^(?:(?:y|and|entonces|so) )?(?:quien(?:es)? (?:me |nos )?(?:puede )?(?:ayud\w*|hace|ve|resuelve)|who (?:can )?(?:helps?|does|fix(?:es)?)(?: me| us)?)(?: (?:con|with))? (?:eso|esto|that|this|it)\W*$/.test(fold(text))))return [{kind:'answer',text:copia('esteOficio',{que:nombre}),followUps:[PUBLICAR]}];
   /* «Mejor 4 mesas»: how many, and not where. */if(!m.input.lugar&&m.tool==='buscar_opciones'&&!esOtraCuenta(text)&&!(pide&&m.items.length&&esPregunta(text))&&!/\b(?:virtual\w*|en linea|online|a distancia|videollamada|remot\w*)\b/.test(fold(text))&&!e.dichos.some(x=>x.endsWith(copia('anotadoZona'))))
    // «Es de madera»: said back, so it is clear that it was read.
    // With the model first, what they add to a list on screen brings the list again, not a question about the place.
    return modeloPrimero()&&m.items.length?[await buscar(m.tool,m.input)]:[{kind:'question',text:`${PREGUNTA.test(text)||suyo(text).length>60?copia('entendido'):copia('anotadoCorto',{que:suyo(text)})} ${copia('anotadoZona')}`}];
   // «¿Será la batería?»: nobody can tell from here.
   if(pide&&/\?\s*$/.test(text)&&/^(?:y )?(?:sera|seran|puede ser|es normal|que sera|could it be|is it|will it)\b/.test(fold(text)))return [{kind:'answer',text:copia('loConfirma'),followUps:[PUBLICAR]}];
   if(pide&&/\b(?:cuanto (?:dura\w*|tarda\w*|tiempo)|cuando (?:pueden?|vienen?|llegan?)|que tan rapido|how (?:soon|long|fast)|when can)\b/.test(fold(text)))return [{kind:'answer',text:copia('dependeDeEllos'),followUps:[PUBLICAR]}];
   // A question is never «noted».
   if(pide&&m.items.length&&(PREGUNTA.test(text)||esPregunta(text)))return continuar({a:'pregunta_a_todos'},m,text,e);
   if(pide)return [{kind:'answer',text:elMensaje(m,suyo(text)),followUps:[...(m.items.length?[{label:copia('comoContacto'),text:copia('comoContacto')}]:[]),PUBLICAR]}];
   const foco=m.foco?m.items.findIndex(x=>x.href===m.foco)+1:0;
   if(foco||m.items.length===1){const r=await continuar({a:'detalle',n:foco||1,tema:'telefono'},m,'',e);return r?.map(x=>x.kind==='answer'?{...x,text:`${copia('confirmeConEllos')} ${x.text}`}:x)??null;}
   return m.items.length?[{kind:'question',text:copia('anotadoLugar'),chips:nombres(m)}]:continuar({a:'no_claro'},m,text,e);
  }
  case 'no_claro':{
   if(!m)return null;
   if(!m.items.length&&(m.tool==='buscar_empleos'||!m.vistos.length))return continuar({a:'mas'},m,text,e);
   const chips:Chip[]=[{label:copia('masOpciones'),text:copia('masOpciones')},...(pide?[{label:copia('publicarConEsto'),text:copia('publicarConEsto')}]:[])];
   return [{kind:'question',text:copia(pide?'queHago':'queHagoLugar',{que:`${nombre}${m.input.lugar?` ${en?'in':'en'} ${m.input.lugar}`:''}`}),chips}];
  }
  default:return null;
 }
}
