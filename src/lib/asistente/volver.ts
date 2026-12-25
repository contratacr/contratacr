import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import type {Eleccion} from '@/lib/asistente/categoria';
import type {Accion} from '@/lib/asistente/interpretar';
import type {Memoria} from '@/lib/asistente/memoria';

/**
 * GOING BACK (25-Dec-2026): «no, volvamos al portón», «y el pintor?», «the washing machine first», «mejor lo primero que le dije».
 * The need, the place or the result is one this chat already had: it is taken from what the person wrote, never guessed. Pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const ANTES='(?:(?:no|ok|okay|bueno|mejor|ay|mmm|hmm|perdon|sorry|actually|y|and|pero|but|then|entonces|sabe que|you know what|nah|never ?mind|olvidelo|ahora|now|wait|espere) )*';
const VUELVE='(?:(?:quiero |quisiera |puede |podemos |i want to |can we |can you |lets |let us )?(?:volv(?:er|amos|iendo|io|e)|vuelv[aeo]\\w*|regres(?:ar|emos|e|o|ando)|devolvamonos|go(?:ing)? back|get back|return|back))';
const CON_VERBO=new RegExp(`^${ANTES}${VUELVE}\\b ?(?:a |al |a la |con |en |to |with |on )?(.*)$`);
/** «Lo primero», «lo de antes», «the first thing I asked». */
const PRIMERO=/^(?:(?:a |al |to )?(?:lo|la|el|las|los|the|my|mi) )?(?:primer[oa]?s?|first|original|de(?:l)? (?:principio|inicio)|initial)\b/,PREVIO=/^(?:(?:a |al |to )?(?:lo|la|el|las|los|the) )?(?:de antes|anterior(?:es)?|previous|earlier|last|que (?:le )?(?:dije|pedi|busque) antes|one before|before)\b/;
const QUE_DIJE=/\b(?:que (?:le |les )?(?:dije|pedi|busque|pregunte|mencione)|i (?:said|asked|mentioned|told you|wanted))\b/;
const PIDE_OTRA=/\b(?:ocupo|necesito|busco|need|looking for|want|quiero|is there an?|hay (?:un|una|algun|alguna)|donde|where|quien|who)\b/;
/** «No, lo primero, lo de fumigar». */
const SOLO_PRIMERO=new RegExp(`^${ANTES}lo primero(?: lo de(?:l)? (.{3,30}))?$`);
export type Necesidad={etiqueta:string;lugar:string;palabras:string[]};
/** Each need with the place it ended up with: «mejor en Alajuela» moves the one before it, and a need with no place has the last one said. */
export function etapas(antes:readonly string[],l:'es'|'en'):Necesidad[]{
 const lista:Necesidad[]=[];let vigente='';
 for(const x of antes){
  const z=lugarEnFrase(x)?.lugar.etiqueta??'';if(z)vigente=z;
  const partes=x.split(/\s(?:y|and)\s|[,.;]/i).map(p=>p.trim()).filter(p=>p&&!/^(?:(?:actually|no|ya) )*(?:forget|olv[ií]d|cancel|never ?mind|ya no)/i.test(p)),de=(p:string):Necesidad[]=>{const o=certezaDe(p,l)==='segura'?objetivoDe(p,l):null;return o?[{etiqueta:o.etiqueta.es,lugar:vigente,palabras:fold(p).split(' ')}]:[];};
  const quiza=(p:string):Necesidad[]=>{const o=objetivoDe(p,l);return o?[{etiqueta:o.etiqueta.es,lugar:vigente,palabras:fold(p).split(' ')}]:[];};
  const sueltas=partes.flatMap(de),nuevas=sueltas.length?sueltas:de(x).length?de(x):!lista.length||/\b(?:busc|ocup|necesit|quier|need|want|looking)/i.test(x)?quiza(x):[];
  if(!nuevas.length){const u=lista.at(-1);if(u&&z)u.lugar=z;continue;}
  for(const n of nuevas){const u=lista.at(-1);if(u?.etiqueta===n.etiqueta)u.lugar=n.lugar;else lista.push(n);}
 }
 return lista;
}
const raiz=(w:string)=>w.slice(0,Math.max(4,Math.min(5,w.length-1)));
const VACIA=/^(?:para|como|donde|quien|algo|with|from|that|this|what|about|para|buscar|busque|need|want|cosa|tema|thing|otro|otra|first|primero|primera)$/;
/** A need of before that the text names, by its category or by the words it was told with. */
export function nombrada(que:string,lista:readonly Necesidad[],l:'es'|'en'):Necesidad|null{
 const o=certezaDe(que,l)?objetivoDe(que,l):null,misma=o?lista.findLast(n=>n.etiqueta===o.etiqueta.es):null;if(misma)return misma;
 const w=fold(que).split(' ').filter(x=>x.length>=4&&!VACIA.test(x)).map(raiz);
 return w.length?lista.findLast(n=>w.some(x=>n.palabras.some(y=>y.length>=4&&y.startsWith(x))))??null:null;
}
export function vuelveA(text:string,antes:readonly string[],m:Memoria|null,l:'es'|'en'):Accion|null{
 const t=fold(text);if(!m||t.split(' ').length>14||/^(?:volver a|vuelva a) (?:\w+(?:ar|er|ir)|public\w*)\b/.test(t))return null;
 const lista=etapas(antes,l),actual=objetivoDe(m.input.que??'','es')?.etiqueta.es??objetivoDe(m.input.que??'','en')?.etiqueta.es??'';
 const a=(n:Necesidad|null|undefined):Accion|null=>n?{a:'buscar',servicio:n.etiqueta,lugar:lugarEnFrase(text)?.lugar.etiqueta||n.lugar||'',elegida:true}:null;
 const otraMas=/^(?:.{2,40}? )?(?:tambien|ademas|aparte|de paso|also|as well|and i)\b(?: (?:ocupo|necesito|busco|quiero|need|want|looking for|i need|i want))? (.{4,50})$/.exec(t)?.[1];
 // «Se me olvidaba, también ocupo un payaso»: a second need, not a detail of the first.
 if(otraMas&&(!/\?\s*$/.test(text)||PIDE_OTRA.test(t))){const c=certezaDe(otraMas,l),o=c?objetivoDe(otraMas,l):null,clara=c==='segura'||!!c&&/^(?:is there an?|hay (?:un|una|algun|alguna)) \w+/.test(otraMas);
  // With a loose word only, the category of that message is read apart (enOtroTurno).
  if(clara&&o&&actual&&o.etiqueta.es!==actual&&PIDE_OTRA.test(t))return {a:'buscar',servicio:o.etiqueta.es,lugar:lugarEnFrase(text)?.lugar.etiqueta??m.input.lugar??'',elegida:true};}
 // «Both», «los dos»: the one on screen is there already; the other, with a button back.
 if(/^(?:(?:no|si|yes|well|mejor) )*(?:both|los dos|las dos|amb[oa]s)(?: (?:actually|por favor|please|cosas|of them|things))*$/.test(t)&&!m.items.some(x=>x.title.length<3)){const p=lista.findLast(n=>n.etiqueta!==actual);if(p&&actual)return {a:'buscar',servicio:p.etiqueta,lugar:p.lugar,elegida:true,tambien:actual};}
 const dicho=SOLO_PRIMERO.exec(t)?.[1],suyo=dicho?objetivoDe(dicho,l):null;
 if(suyo&&suyo.etiqueta.es!==actual)return {a:'buscar',servicio:suyo.etiqueta.es,lugar:lista.find(n=>n.etiqueta===suyo.etiqueta.es)?.lugar||m.input.lugar||'',elegida:true};
 const v=CON_VERBO.exec(t),resto=v?v[1]!.trim():QUE_DIJE.test(t)||SOLO_PRIMERO.test(t)?t.replace(new RegExp(`^${ANTES}`),''):null;
 if(resto!==null){
  // A new place with the same need is read by the other rules («volvamos a Heredia»).
  if(lugarEnFrase(text)&&!nombrada(resto,lista,l))return lista.length?{a:'buscar',servicio:'',lugar:lugarEnFrase(text)!.lugar.etiqueta}:null;
  const suya=PRIMERO.test(resto)||PREVIO.test(resto)||!resto?null:nombrada(resto,lista,l);if(suya)return a(suya);
  if(!PRIMERO.test(resto)&&!PREVIO.test(resto)&&resto&&!/^(?:eso|esa|ese|that|it)$/.test(resto))return null;
  const distintas=lista.filter((n,i)=>lista.findIndex(y=>y.etiqueta===n.etiqueta)===i),primero=PRIMERO.test(resto);
  if(distintas.length>1)return a(primero?distintas[0]:lista.findLast(n=>n.etiqueta!==actual)??distintas[0]);
  // One need: another place, or the first one that was shown.
  const lugares=antes.map(x=>lugarEnFrase(x)?.lugar.etiqueta).filter((x):x is string=>!!x).filter((x,i,s)=>s.indexOf(x)===i),quiereLugar=/\b(?:zona|lugar|place|area|canton)\b/.test(resto);
  if(lugares.length>1)return {a:'buscar',servicio:'',lugar:primero?lugares[0]!:lugares.findLast(x=>x!==m.input.lugar)??lugares[0]!};
  return !quiereLugar&&m.vistos[0]&&m.vistos[0]!==m.items[0]?.href?{a:'visto',href:primero?m.vistos[0]!:m.vistos[0]!}:null;
 }
 // «Y el pintor?», «the washing machine first», «primero la refri»: only one that is not the one on screen.
 const s=/^(?:(?:y|and|ok|bueno|entonces|pero|but|now|ahora) )+(?:con |que tal |what about |how about |para )?(?:el|la|los|las|lo del|lo de|the|a|un|una) (.{3,40})$/.exec(t)?.[1]??/^(?:(?:primero|first|mejor primero|empecemos con|empiece con|start with|lets start with) )(?:(?:con |by |with )?(?:el|la|los|las|lo del|lo de|the|a|un|una) )?(.{3,40})$/.exec(t)?.[1]??/^(?:(?:el|la|los|las|lo del|lo de|the|a|un|una) )(.{3,40}) (?:primero|first)$/.exec(t)?.[1];
 if(!s||s.split(' ').length>5||/\b(?:telefono|precio|horario|direccion|phone|price|hours|address|primer\w*|segund\w*|tercer\w*|ultim\w*|first|second|third|last|otr[oa]s?|other)\b/.test(s))return null;
 const n=nombrada(s,lista,l);if(!n)return null;
 if(n.etiqueta!==actual)return a(n);
 return /\b(?:primero|first|empecemos|empiece|start)\b/.test(t)?{a:'buscar',servicio:n.etiqueta,lugar:m.input.lugar??'',elegida:true,repite:true}:null;
}

/** «Actually forget it, I need a vet», «olvídelo, mejor un veterinario»: leaves one thing and asks for another. null = only leaves. */
const DEJA=/^\s*(?:(?:no|ya|ok|okay|bueno|mejor|sabe que|actually|you know what|sorry|perd[oó]n|nah|ay)[\s,]+)*(?:olv[ií]d(?:elo|ese|emoslo)|d[eé]j(?:elo|emoslo)(?: as[ií]| ah[ií]| no m[aá]s)?|ya no(?!\s+(?:l[ao]s? |me )?(?:ocup|necesit|quier|busc))|cancel(?:e|ar|elo)?|forget (?:it|that|about (?:it|that))|never ?mind(?: that)?|scrap that|drop it)(?: (?:eso|that|the \w+|(?:lo del?|el|la) \w+))?[\s,.;:!-]+(?:(?:y|and|mejor|ahora|now|instead|better|entonces|then|lo que|what)\s+)*(.{4,})$/iu;
export function dejaYPide(text:string,l:'es'|'en'):string|null{
 const todo=DEJA.exec(text)?.[1]?.trim();if(!todo)return null;
 const frases=[todo,...todo.split(/[.;,]\s+/)].map(x=>x.replace(/^(?:(?:y|and|pero|but|mejor|ahora|now|entonces|then)\s+)+/i,'').trim()).filter(x=>x.length>3);
 return frases.find(x=>pideAlgo(x,l))??null;
}
function pideAlgo(resto:string,l:'es'|'en'):boolean{
 const t=fold(resto);
 // The reason, not another need: «ya lo arreglé», «my brother fixed it».
 if(/^(?:ya|no|porque|es que|because|i already|we already|my \w+ (?:already|fixed|found|did)|mi \w+ (?:ya|lo|la|consiguio))\b/.test(t))return false;
 const pide=/^(?:(?:lo que )?(?:busco|ocupo|necesito|quiero|busqueme|deme|digame|hay|donde|quien|i need|i want|we need|looking for|find me|get me|do you have|is there|where|who|show me)|(?:un|una|an?|some) )\b/.test(`${t} `);
 return pide&&!!certezaDe(resto,l);
}

/** Words that open another need after a list. */
const OTRA_MAS=/\b(?:tambien|ademas|aparte|de paso|ya (?:q|que) (?:estamos|esta\w*)|por cierto|also|as well|while (?:were|we are|youre|you are) at it|by the way|btw|forget|olvid\w+|otra cosa|another thing|one more thing)\b|^(?:(?:y|and|pero|but|ok|then|entonces|despues) )*(?:quien|donde|who|where) /;
/** «¿También trabajan domingos?», «do they also speak English?»: about the ones on the list. */
const DE_ELLOS=/\b(?:atienden|hacen|hablan|trabajan|tienen|cobran|aceptan|llegan|vienen|son|estan|do they|are they|can they|does (?:he|she|it)|is (?:he|she|it))\b/;
const VIVE=/\b(?:viv(?:o|imos|e|en)|estoy|estamos|toy|es en|queda en|soy de|ojala (?:de|en|por)|live|lives|im in|were in|we are in|its in|located)\b/;
export const pareceOtra=(text:string):boolean=>{const t=fold(text);return OTRA_MAS.test(t)&&!DE_ELLOS.test(t)&&t.split(' ').length>=4;};
/** What was read as one more detail, but brings the place or is another need. `elegir`: the category of this message alone. */
export async function enOtroTurno(accion:Accion,text:string,m:Memoria,l:'es'|'en',elegir:()=>Promise<Eleccion|null>):Promise<Accion>{
 const t=fold(text),actual=objetivoDe(m.input.que??'','es')??objetivoDe(m.input.que??'','en'),z=lugarEnFrase(text)?.lugar.etiqueta??'';if(!actual)return accion;
 const repetida=accion.a==='buscar'&&(objetivoDe(accion.servicio,'es')??objetivoDe(accion.servicio,l))?.etiqueta.es===actual.etiqueta.es;
 if((accion.a==='dato'||accion.a==='no_claro'||repetida)&&pareceOtra(text)){
  const e=await elegir(),leidas=(e?.categorias??[]).filter(x=>{const o=objetivoDe(x,'es');return !!o&&o.etiqueta.es!==actual.etiqueta.es;}),lugar=z||m.input.lugar||'';
  if(leidas[0])return e!.segura?{a:'buscar',servicio:leidas[0],lugar,elegida:true}:{a:'entre',cuales:leidas,lugar,incierto:true};
  if(e&&/\b(?:forget|olvid\w+)\b/.test(t))return {a:'sin_categoria'};
  const o=e?null:certezaDe(text,l)?objetivoDe(text,l):null;if(o&&o.etiqueta.es!==actual.etiqueta.es)return {a:'entre',cuales:[o.etiqueta.es,actual.etiqueta.es],lugar};
 }
 // «Bota un humero negro, vivo en San Pablo de Heredia», «otro, ojalá de Alajuela»: the same need, there.
 if((accion.a==='dato'||accion.a==='mas')&&z&&fold(z)!==fold(m.input.lugar??'')&&(!m.input.lugar||VIVE.test(t)||accion.a==='mas'))return {a:'buscar',servicio:'',lugar:z};
 return accion;
}
