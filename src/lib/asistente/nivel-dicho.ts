import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {plegado} from '@/lib/asistente/plegar';
/**
 * THE LEVEL OF A LANGUAGE IS THE ONE THEY SAID (round 121). After «hablo un poco de inglés», no text says «fluido», «avanzado» or «bilingüe»,
 * whoever wrote it; asked to, it is said why. Saying it as a fact of their own («en realidad hablo fluido») does change it. Pure.
 */
type L='es'|'en';
const llano=unaVezPorTexto((x:string)=>plegado(x).replace(/['’]/g,''),200);
const IDIOMAS:readonly {re:RegExp;es:string;en:string}[]=[
 {re:/\b(?:ingles|english)\b/,es:'inglés',en:'English'},{re:/\b(?:espanol|spanish)\b/,es:'español',en:'Spanish'},{re:/\b(?:frances|french)\b/,es:'francés',en:'French'},
 {re:/\b(?:aleman|german)\b/,es:'alemán',en:'German'},{re:/\b(?:portugues|portuguese)\b/,es:'portugués',en:'Portuguese'}];
const POCO=/\b(?:poco|poquito|basic[oa]?|algo de|mas o menos|apenas|a little|little|basic|some|a bit)\b/,ALTO=/\b(?:fluid[oa]|fluidez|avanzad[oa]|bilingue|perfect[oa]|nativ[oa]|fluent\w*|advanced|bilingual|native)\b/;
const PIDE=/\b(?:pong\w*|ponle|diga\w*|escriba\w*|agreg\w*|incluya\w*|put|say|write|add|mention|mejor|make it)\b/,NO_PIDE=/\b(?:no (?:le )?(?:pong\w*|diga|escriba|agregue)|dont (?:put|say|write|add))\b/,LO_AFIRMA=/\b(?:hablo|domino|soy|mi \w+ es|i speak|i am|im|my \w+ is)\b/;
/** «De idiomas ponga inglés básico»: the level, without the order to write it. */
const SIN_EL_PEDIDO=/^(?:(?:mejor|y|de idiomas|en idiomas)\s+)*(?:(?:pon\w*|escriba\w*|agregue\w*|put|add|say)\s+(?:que |that )?)?/i;
type Nivel={dicho:string;idioma:{re:RegExp;es:string;en:string}};
/** The modest levels that still stand, in the words of the person. */
export function nivelDicho(dichos:readonly string[]):Nivel[]{
 const xs=new Map<RegExp,Nivel>();
 for(const m of dichos){const pide=PIDE.test(llano(m));
  for(const trozo of m.split(/[,.;:\n¿?!]+|\s(?:pero|but)\s|\s(?:y|and)\s(?=(?:i|hablo|tengo|entiendo|manejo|speak)\b)/i)){const t=llano(trozo);
   if(ALTO.test(t)){if(!pide&&LO_AFIRMA.test(t))for(const i of IDIOMAS)if(i.re.test(t)||/\b(?:bilingue|bilingual)\b/.test(t))xs.delete(i.re);continue;}
   if(POCO.test(t))for(const i of IDIOMAS)if(i.re.test(t))xs.set(i.re,{idioma:i,dicho:trozo.trim().replace(SIN_EL_PEDIDO,'')});
  }}
 return [...xs.values()];
}
const enLimpio=(x:string)=>{const y=x.replace(/^(?:y|and|que|that)\s+/i,'').replace(/\bingles\b/gi,'inglés').replace(/\bbasico\b/gi,'básico').replace(/\bfrances\b/gi,'francés').replace(/\baleman\b/gi,'alemán').replace(/\bportugues\b/gi,'portugués').replace(/\bespanol\b/gi,'español').replace(/\benglish\b/gi,'English').replace(/\bspanish\b/gi,'Spanish').replace(/\bi\b/g,'I');return y.charAt(0).toUpperCase()+y.slice(1);};
const DE_PAPEL=/\b(?:curriculum|curriculo|cv|hoja de vida|resume|carta|letter)\b/,OTRA_COSA=/\b(?:curso|clases?|profesor\w*|maestr[oa]|busco|buscar|ocupo|necesito|teacher|course|lessons?|looking for|i need)\b/;
/** «Ponga que hablo inglés fluido», after a modest level: it is not put, and why. */
export function pideSubirNivel(antes:readonly string[],ahora:string,l:L):string|null{
 const t=llano(ahora);/* Only of a paper of theirs, and not when they look for a course or a teacher. */if(!DE_PAPEL.test(llano(antes.join(' . ')))||OTRA_COSA.test(t)||!ALTO.test(t)||!PIDE.test(t)||NO_PIDE.test(t)||/\b(?:puedo|podria|debo|can i|should i|could i)\b/.test(t))return null;
 const xs=nivelDicho(antes),nombra=IDIOMAS.filter(i=>i.re.test(t)),n=nombra.length?xs.find(x=>x.idioma===nombra[0]):xs[0];if(!n)return null;
 return l==='es'?`Eso no lo pongo, porque antes me dijo "${enLimpio(n.dicho)}", y el idioma se lo pueden comprobar en la entrevista. Lo dejo como me lo contó. Si en realidad habla más que eso, dígamelo.`
  :`I will not put that, because you told me "${enLimpio(n.dicho)}", and they can check a language in the interview. I leave it as you told me. If you actually speak more than that, tell me.`;
}
/** Advice, a question or what a job asks for is not a claim about them. */
const NO_AFIRMA=/\?|\b(?:no|not|si|if|puede|puedo|podria|can|could|piden|pide|require\w*|curso|course|hay|trabajos|jobs|empleos|conviene|should|aprend\w*|learn\w*|mejorar|improve|dijo|told)\b/;
const RELLENO=/^(?:hablo|habla|hablar|soy|tengo|manejo|domino|speak|speaks|i|am|im|have|nivel|level|de|en|el|un|una|the|of|in|poco|basico|algo|little|some|muy|very|tambien|also|y|and|idiomas?|languages?|ingles|english|espanol|spanish|frances|french|aleman|german|portugues|portuguese|fluid[oa]|fluidez|avanzad[oa]|bilingue|perfect[oa]|nativ[oa]|fluent\w*|advanced|bilingual|native)$/;
/** One piece between commas brought down to their level; `entera` when it is the whole sentence. A piece of another language stays. */
function bajar(o:string,xs:readonly Nivel[],es:boolean,entera:boolean):string{
 const t=llano(o),nombra=IDIOMAS.filter(i=>i.re.test(t)),dos=/\b(?:bilingue|bilingual)\b/.test(t),n=nombra.length?xs.find(x=>nombra.includes(x.idioma)):dos?xs[0]:undefined;
 if(!n||!ALTO.test(t))return o;
 const [,pre='',cuerpo='',fin='']=/^(\s*(?:[-•*]\s*)?["“]?(?:(?:Idiomas?|Languages?):\s*)?)([\s\S]*?)([.!]?["”]?)$/.exec(o)!;
 if(entera&&(llano(cuerpo).match(/[a-z]+/g)??[]).filter(w=>!RELLENO.test(w)).length<=1)return `${pre}${enLimpio(n.dicho)}${fin||'.'}`;
 const nombre=es?n.idioma.es:n.idioma.en;
 return `${pre}${cuerpo.replace(/\s*\((?:un poco|básico|basico|a little|little|basic|some)\)/gi,'')
  .replace(/(?<!\p{L})(?:soy )?biling[üu]e(?!\p{L})/giu,`con ${nombre} básico`).replace(/\bbilingual\b/gi,`with basic ${nombre}`)
  .replace(/\bfluent in\b/gi,'with basic').replace(/(?<!\p{L})(?:muy |con )?fluidez(?!\p{L})/giu,es?'a nivel básico':'at a basic level')
  .replace(/(?<!\p{L})(?:muy )?(?:fluid[oa]|avanzad[oa]|perfect[oa]|nativ[oa])(?!\p{L})/giu,'básico').replace(/\b(?:very )?(?:fluent|advanced|native)\b/gi,'basic')}${fin}`;
}
/** The text with every language at the level they said. */
export function sinSubirNivel(texto:string,dichos:readonly string[],l:L):string{
 const xs=nivelDicho(dichos);if(!xs.length||!ALTO.test(llano(texto)))return texto;
 return texto.split('\n').map(linea=>{
  const vistas=new Set<string>();let cierre='';
  return linea.split(/(?<=[.!?]["”]?)\s+/).map(o=>{
   const t=llano(o);if(!ALTO.test(t)||NO_AFIRMA.test(t))return o;
   const trozos=o.split(/(,\s*|\s+(?:y|e|and)\s+)/);
   return trozos.map((y,i)=>i%2?y:bajar(y,xs,l==='es',trozos.length===1)).join('');
  }).filter(y=>{const k=llano(y).replace(/[^a-z0-9]+/g,' ').trim();if(!k||!xs.some(x=>x.idioma.re.test(k)))return true;const ya=vistas.has(k);vistas.add(k);/* The quote it closed stays. */if(ya&&/["”]$/.test(y))cierre=y.slice(-1);return !ya;}).join(' ')+cierre;
 }).join('\n');
}
/** «Balance [(14*12+35-80)*exchange rate] colones»: a formula is not an answer. The line goes, and the rate is asked. */
const CRUDA=/\[[^\]\n]*(?:\d\)*\s*[*×+]\s*\(*\d|exchange rate|tipo de cambio)[^\]\n]*\]/i;
export function sinFormulaCruda(texto:string,l:L):string{
 if(!CRUDA.test(texto))return texto;
 const resto=texto.split('\n').filter(x=>!CRUDA.test(x)).join('\n').replace(/\n{3,}/g,'\n\n').trim(),pide=l==='es'?'Para pasarlo a colones, dígame a cuánto quiere el tipo de cambio y lo calculo.':'To put it in colones, tell me the exchange rate you want and I work it out.';
 /* Already asked in the text: once. */return !resto?pide:/(?:tipo de cambio|exchange rate|the rate)/i.test(resto)?resto:`${resto}\n\n${pide}`;
}
