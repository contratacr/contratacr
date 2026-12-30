/**
 * «¿Dónde consigo X?» (round 109). The assistant has no stock and no prices: with a list of shops under such a question it says to ask
 * before going, and a «¿ellos sí tienen?» after it is answered the same way. Hardware stores and car parts stores also get «Preguntar a
 * los negocios», only with ASK_BUSINESSES_ENABLED.
 */
import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {plegado} from '@/lib/asistente/plegar';
import {PROVINCES} from '@/lib/data/cr-geography';
import {ASK_RUBROS,type AskRubro} from '@/lib/directory/ask-businesses';
import {ASK_BUSINESSES_ENABLED} from '@/lib/directory/feature-flags';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {objetivoDe} from './objetivo';
import type {AsistenteReply} from './respuesta';
import {lugarEnFrase} from './tools/buscar/entender';

type Idioma='es'|'en';
const llano=unaVezPorTexto((t:string)=>plegado(t).replace(/[^a-z0-9ñ]+/g,' ').trim(),200);
const DONDE=/\b(?:(?:donde|where|quien(?:es)?|who|que (?:ferreteria|tienda))\b(?: \w+){0,4}? (?:consig\w*|consegu\w*|compr\w*|vend\w*|encuentr\w*|hay|buy|sells?|get|find|has)|venden)\b/;
/** What is looked for is the shop itself, a job or clients: not a thing that the shop may or may not have. */
const NO_ES_COSA=/\b(?:consig\w*|consegu\w*|encuentr\w*|hay|find|get|is|are) (?:(?:un|una|unas|unos|el|la|las|los|a|an|the|some) )?(?:ferreterias?|farmacias?|supermercados?|veterinarias?|pulperias?|tiendas?(?! de repuest)|talleres|taller|pharmac\w*|hardware stores?|stores?|shops?|supermarkets?|vets?|trabajos?|empleos?|brete|clientes?|jobs?|work|clients?)\b/;
/** Already bought, their own business, or a second question (how much is needed, how it is done): not a shopping question alone. */
const OTRA_COSA=/\b(?:compre|compramos|compraron|bought|devolv\w*|devuelv\w*|reembols\w*|refund\w*|warranty|garantia|sal(?:io|ieron) mal\w*|(?:mi|my|nuestra|our) (?:ferreteria|farmacia|tienda|negocio|local|pulperia|veterinaria|store|shop|business)|cuant[oa]s? (?:ocupo|ocupa|necesito|lleva|se (?:ocupa|necesita|lleva))|how (?:much|many) (?:do|will|would) i|como (?:se )?(?:hago|hace|pongo|pone|instalo|instala)|how (?:do|can) i (?:install|put|make|fix)|que hago|what (?:do|can|should) i do)\b/;
export const pideCosa=(text:string):boolean=>{const t=llano(text);return DONDE.test(t)&&!NO_ES_COSA.test(t)&&!OTRA_COSA.test(t);};

const SI_HAY=/^(?:(?:y|pero|ok|bueno|and|but|so) )*(?:(?:(?:ellos|ellas|alguno|alguna|ahi|estos|esos) )?(?:si )?(?:(?:lo|la|los|las) )?(?:tienen?|venden?)(?: (?:eso|ahi|disponible|en existencia))?|(?:cual|quien)(?: de (?:ellos|esos|esas))? (?:(?:lo|la|los|las) )?(?:tiene|vende)|(?:do|does) (?:they|any(?: of them)?|one of them|it) (?:have|sell|carry)(?: (?:it|them|that|one))?|(?:which(?: one)?|who)(?: of them)? (?:has|sells|carries) (?:it|them|that|one))$/;

const NOTA={es:'No sé si lo tienen ni a cuánto: conviene preguntar antes de ir.',en:'I do not know whether they have it or what it costs: ask before you go.'};
const NO_SE={es:'No lo sé: no tengo el inventario ni los precios de los negocios. Llámelos o escríbales antes de ir.',en:'I do not know: I do not have the stock or the prices of the businesses. Call or message them before you go.'};

function rubroDe(seccion:string,kinds:string):AskRubro|null{
 const k=kinds.split(',').filter(Boolean);
 for(const [rubro,r] of Object.entries(ASK_RUBROS))if(r.path===`/${seccion}`&&(k.length?k.every(x=>(r.kinds as readonly string[]).includes(x)):rubro==='ferreterias'))return rubro as AskRubro;
 return null;
}
function preguntarles(rubro:AskRubro,canton:string|undefined,l:Idioma):AsistenteReply{
 return {kind:'answer',text:l==='en'?'You can also ask the businesses from here who has it.':'También puede preguntarles desde aquí quién lo tiene.',
  href:`${prefijoDeIdioma(l)}/preguntar-a-negocios?rubro=${rubro}${canton?`&canton=${canton}`:''}`,ctaLabel:l==='en'?'Ask the businesses':'Preguntar a los negocios'};
}
const SHOPS=/^(?:ferreterias|farmacias|supermercados|tiendas|mercados-y-carnicerias|veterinarias|pulperias)$/;
/** Of the workshops, only the ones that sell: not the mechanic nor the car wash. */
const laVende=(seccion:string,kind:string)=>SHOPS.test(seccion)||seccion==='talleres'&&/^(?:parts|tyres)$/.test(kind);

/** A cylinder of cooking gas is brought by the service that sells it: «gas para la cocina en Jacó», «quién me trae» (round 113). */
const PIDE_GAS=/\b(?:donde|where|quien|who|necesito|ocupo|i need|acabo|ran out|cilindros?|cylinders?|propane|cooking gas|gas (?:para|de) (?:(?:la|mi) )?cocin\w*|gas for (?:my|the) (?:stove|kitchen))\b/,NO_ES_PEDIRLO=/\b(?:cuant[oa]s?|how (?:much|many|do|to|can)|como|precio|price|fug\w*|leak\w*|huele|smell\w*|instal\w*|revis\w*|guard\w*|vendo|reparto|ofrezco|i sell|i deliver)\b/;
const pideGas=(text:string,l:Idioma):boolean=>{const t=llano(text);return PIDE_GAS.test(t)&&!NO_ES_PEDIRLO.test(t)&&objetivoDe(text,l)?.servicio==='servicio_gas';};

/** A thing that a kind of shop sells: the app answers with that list, and the model, which has no directory, is not asked. */
export function esDeTienda(text:string,l:Idioma):boolean{
 if(pideGas(text,l))return true;
 if(!pideCosa(text))return false;
 const o=objetivoDe(text,l),v=o?.vistas[0] as {section:string;texto?:string;filtro?:{kind?:string|string[]}}|undefined,k=v?.filtro?.kind;
 // Tires are a service with its own list. A view by `texto` is a trade looked up among the places, not a shop.
 return o?.servicio==='cambio_llantas'||!!v&&!v.texto&&laVende(v.section,Array.isArray(k)?k.join(','):k??'');
}

/** The answer to «do they have it?», after a question of where to get something. null = not that. */
export function siLoTienen(text:string,antes:readonly string[],l:Idioma):AsistenteReply[]|null{
 const previo=antes.slice(-3).findLast(pideCosa);
 if(!previo||!SI_HAY.test(llano(text)))return null;
 const vista=(objetivoDe(previo,l)?.vistas[0]) as {section:string;filtro?:{kind?:string|string[]}}|undefined,kind=vista?.filtro?.kind;
 const rubro=ASK_BUSINESSES_ENABLED&&vista?rubroDe(vista.section,Array.isArray(kind)?kind.join(','):kind??''):null;
 return [{kind:'answer',text:NO_SE[l]},...(rubro?[preguntarles(rubro,lugarEnFrase(previo)?.lugar.cantonId??undefined,l)]:[])];
}

/** A list of shops under a question of where to get something: the note, and the offer to ask them. */
export function conPreguntarAntes(replies:AsistenteReply[],text:string,l:Idioma):AsistenteReply[]{
 if(!pideCosa(text))return replies;
 const i=replies.findIndex(r=>r.kind==='answer'&&!!r.items?.length&&!!r.href),x=replies[i];
 if(!x||x.kind!=='answer'||!x.href)return replies;
 const u=new URL(x.href,'http://x'),[seccion='',categoria='']=u.pathname.replace(/^\/en(?=\/)/,'').slice(1).split('/');
 // Professionals: only where what they ask for is a thing they may sell (tires, a filter, a part).
 const vende=seccion==='profesionales'&&(categoria==='cambio-llantas'||categoria==='servicio-gas'||/\b(?:filtros?|repuestos?|piezas?|filters?|parts?)\b/.test(llano(text)));
 if(!laVende(seccion,u.searchParams.get('kind')??'')&&!vende)return replies;
 const rubro=ASK_BUSINESSES_ENABLED?rubroDe(seccion,u.searchParams.get('kind')??''):null,nombre=u.searchParams.get('canton');
 const canton=nombre?PROVINCES.flatMap(p=>p.cantons).find(c=>c.name===nombre)?.id:undefined;
 /* Before the intro: its «:» stays right above the list. */return [...replies.slice(0,i),{...x,text:`${NOTA[l]}\n${x.text}`},...replies.slice(i+1),...(rubro?[preguntarles(rubro,canton,l)]:[])];
}
