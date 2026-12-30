import {unaVezConTodo} from '@/lib/asistente/una-vez';
import {palabrasSueltas as fold} from '@/lib/asistente/plegar';
import {getAllCategories,versionDelCatalogo} from '@/lib/data/categories';
import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {lugarDe,lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {AsistenteReply} from '@/lib/asistente/respuesta';

/**
 * SOMEBODY IS SICK OR HURT NOW (25-Dec-2026). Posting a request and waiting for proposals is never the way out of that: the answer is
 * hospitals, clinics and pharmacies of the directory, or 9-1-1. `sinSolicitud` goes over the finished answer, whoever wrote it. Pure.
 */
const CUERPO='(?:mano|dedo|pie|pierna|brazo|cabeza|cara|codo|rodilla|tobillo|muneca|espalda|boca|ojo|nariz|labio|cuello|costilla|hand|finger|foot|leg|arm|head|face|elbow|knee|ankle|wrist|back|mouth|eye|nose|lip|neck|rib|cadera|hombro|hip|shoulder)s?';
const HERIDA=new RegExp(`\\b(?:se|me|le|nos|he|she|i|my \\w+) (?:\\w+ ){0,2}(?:cort|quem|quebr|fractur|golpe|lastim|abri(?!r)|torci|dobl|cut|burn|br[eo]k|sprain|twist|hit|hurt|smash)\\w*(?: \\w+){0,3} ${CUERPO}\\b`);
const SINTOMA=/\b(?:(?:me|se|le) (?:queme|quemo) con (?:\w+ )?(?:aceite|agua|cafe|acido|la plancha|la olla|el sarten|sol|fuego|cera)|(?:bad|serious|terrible|nasty) burn|burn(?:ed|t) (?:myself|himself|herself)|no (?:se )?(?:puede|puedo|aguanta|aguanto) (?:ni )?(?:mover (?:la|el|las|los) (?:cadera|pierna|brazo|mano|cuello|espalda|pie)s?|moverse|pararse|levantarse|caminar|tragar|respirar)|(?:cant|cannot|couldnt|unable to|hard to|trouble|hard time|difficulty) (?:walk\w*|get up|stand up|swallow\w*|breath\w*|move (?:his|her|my|the) (?:hip|leg|arm|hand|neck|back|foot))|(?:cuesta|costando) (?:mucho )?tragar|(?:me|le) duele (?:demasiado|muchisimo|horrible)|in a lot of pain|fiebres?|calentura|fever|feverish|high temperature|vomit\w*|throwing up|threw up|diarrea|diarrhea|deshidrat\w*|dehydrat\w*|(?<!(?:examen(?:es)?|analisis|prueba|pruebas|tipo|donar|de) (?:de )?)sangr(?:e|a|ando|ado)|bleed\w*|(?:se|me) (?:desmay[eo]|intoxic[oeu]\w*)|(?:se (?:me )?|me |le )?hinch(?:o|ada|ado|ando)|swollen|swelling|ronchas|rash|hives|alergi(?:a|ca) (?:fuerte|muy|a)|reaccion alergica|allergic reaction|(?:cuesta|costando|trouble|hard time|hard to|dificultad\w*(?: para)?) (?:respirar|breath\w*)|short of breath|(?:me|le|lo|la) (?:pico|picaron|mordio) (?:un|una|el|la)|(?:stung|bitten|bit) (?:by|me|him|her|my)|dolor (?:muy |bien |super )?(?:fuerte|horrible|insoportable|intenso)|(?:severe|terrible|bad|awful) (?:pain|stomach|headache|migraine)|muy (?:enferm[oa]|decaid[oa])|(?:really|very) sick|food poisoning|intoxicacion|dengue|se (?:siente|sintio) (?:muy |bien |super )?mal|me siento (?:muy |bien |super )?mal|(?:feel|feels|feeling) (?:really |very |so )?(?:sick|awful|terrible))\b/;
const ANIMAL=/\b(?:perr\w*|gat[oa]s?|gatit\w*|mascotas?|cachorr\w*|conej\w*|caballos?|yeguas?|vacas?|loros?|gallinas?|dogs?|pupp(?:y|ies)|cats?|kittens?|pets?|horses?|parrots?)\b/;
/** The animal is what hurt somebody, not the patient. */
const LO_HIZO_UN_ANIMAL=/\b(?:mordio|mordido|rasguno|bit|bitten|scratched)\b/;
const PERSONA=/\b(?:mi|my) (?:hij\w*|nin\w*|bebe|mama|papa|abuel\w*|espos\w*|herman\w*|son|daughter|baby|mom|dad|wife|husband|kid|child)\b|\b(?:yo|i|im)\b/;
const RELATO=/\b(?:curriculum|cv|resume|cotizacion|quote|trabajo de|contratar|hire|hiring|masaje|ortodoncia|maquillaje|disfraz|sangre falsa|makeup|fake blood)\b/;
const deSalud=(text:string,l:'es'|'en'):boolean|null=>{const o=objetivoDe(text,l);if(!o)return null;const c=getAllCategories().find(x=>x.id===o.servicio);
 return /^(?:salud|farmacias)$/.test(o.pagina?.section??'')||c?.groupId==='salud';};
/** «Se me quebró del brazo», «broke at the neck»: a part of a guitar or a chair, not of somebody. */
const PARTE_DE_UNA_COSA=new RegExp(`\\b(?:quebr|rompi|br[eo]k|snap)\\w* (?:de|del|de la|por el|por la|at the|off the) ${CUERPO}\\b`);
/** A word of a symptom said of a thing, a colour, a drink or a way of speaking («rojo sangre», «me muero de calor», «to die for»): nobody is sick. */
const DE_UNA_COSA=/\b(?:(?:color|colores|tono|tonos|rojo|roja|vino|pintura|pintar\w*|tela|vestido|labial|unas|pelo|cabello) (?:\w+ ){0,3}sangre|sangre (?:de (?:toro|drago|grado|cristo|pichon)|azul|fria|nueva|joven)|(?:naranja|naranjas|jugo|mora) (?:de )?sangre|blood (?:red|orange|moon)|(?:fiebre|fever) (?:del|de la|de los|de|for|of) (?:oro|sabado|futbol|mundial|compras|gold|saturday)|cabin fever|la hinchada|(?:swollen|hinchad[oa]) (?:door|wood|puerta|madera|piso|mueble|bateria|battery)|(?:puertas?|ventanas?|cielo ?raso|cielorraso|techos?|ceilings?|roofs?|madera|pisos?|muebles?|gavetas?|bateria|celular|telefono|pared(?:es)?|llantas?|laminado|zocalo|rodapie|marcos?|doors?|windows?|wood|floors?|drawers?|cabinets?|battery|phone|walls?|tires?|laminate|frames?|baseboards?) (?:\w+ ){0,7}(?:hinch\w*|swollen|swelling|swells?))\b/g;
const sintoma=(text:string)=>{const t=fold(text).replace(PARTE_DE_UNA_COSA,'').replace(DE_UNA_COSA,' ');return (SINTOMA.test(t)||HERIDA.test(t))&&!RELATO.test(t)&&(!ANIMAL.test(t)||LO_HIZO_UN_ANIMAL.test(t));};
/** This message, or the ones just before while they go on about the same («estoy en Los Chiles»). */
/** «Me siento mal, cómo se lo cuento», «i feel awful, did i do something»: sorry, not sick. */
const PENA=/\b(?:me siento (?:muy |re |tan )?(?:mal|fatal)|i feel (?:so |really |very )?(?:bad|terrible|awful|guilty))\b.*\b(?:se l[oa]s? (?:cuento|digo|explico|confieso)|(?:tell|say|explain) (?:it|her|him|them|this)|(?:her|him|them) about it|did i do|my fault|was it me|sera (?:mi )?culpa|hice algo|culpa mia|por (?:haber|no haber))\b/;
function leerSaludUrgente(text:string,antes:readonly string[],l:'es'|'en'):boolean{
 if(PENA.test(fold(text)))return false;
 const cerca=antes.slice(-3).map(fold);
 // «Está vomitando», after the dog ate chocolate: the vet's.
 if(sintoma(text))return !cerca.some(x=>/\b(?:veterinari\w*|vets?)\b/.test(x)||ANIMAL.test(x)&&!LO_HIZO_UN_ANIMAL.test(x))||PERSONA.test(fold(text));
 const i=antes.slice(-3).findLastIndex((x,n,l3)=>sintoma(x)&&!PENA.test(fold(x))&&!l3.slice(0,n).some(y=>ANIMAL.test(fold(y))));if(i<0)return false;
 // Another need after it ends it.
 return ![text,...antes.slice(-3).slice(i+1)].some(x=>ANIMAL.test(fold(x))||certezaDe(x,l)==='segura'&&deSalud(x,l)===false);
}
export const saludUrgente=unaVezConTodo(leerSaludUrgente,40,versionDelCatalogo);
const PUBLICAR=/\b(?:solicitud|request)\b/i,sinFrase=(t:string)=>t.replace(/[^.!?\n]*\b(?:solicitud|request)\b[^.!?\n]*[.!?]?(?: (?:Es gratis|It is free)\.)?/gi,'').replace(/[ \t]+$/gm,'').trim();
const AVISO={es:'Si es grave o empeora, vaya a emergencias o llame al 9-1-1.',en:'If it is serious or gets worse, go to the emergency room or call 9-1-1.'};
const AQUI={es:'Aquí están los hospitales, las clínicas y las farmacias.',en:'Here are the hospitals, clinics and pharmacies.'};
export function paginasDeSalud(lugar:string,l:'es'|'en',secciones:readonly string[]):{title:string;href:string}[]{
 const z=lugar?lugarDe(lugar)??lugarEnFrase(`en ${lugar}`)?.lugar??null:null,p=prefijoDeIdioma(l),en=l==='en',donde=z?` ${en?'in':'en'} ${z.canton??z.provincia}`:'';
 const a=(section:string,es:string,ingles:string,kind='')=>{const q=new URLSearchParams({...(kind?{kind}:{}),...(z?{province:z.provincia}:{}),...(z?.canton?{canton:z.canton}:{})}).toString();return {section,title:`${en?ingles:es}${donde}`,href:`${p}/${section}${q?`?${q}`:''}`};};
 return [a('salud','Hospitales','Hospitals','hospital'),a('salud','Clínicas y consultorios','Clinics and practices'),a('farmacias','Farmacias','Pharmacies')].filter(x=>secciones.includes(x.section)).map(({title,href})=>({title,href}));
}
/** `avisos`: what the assistant already said. `solas`: fixed answers that stay as they are (call 9-1-1 now). */
/** Health, but not of what hurts them (round 56): a burn was sent to dentists by the word «atienden». */
const DE_OTRO_CUERPO:[RegExp,RegExp][]=[[/\/(?:odontologia|ortodoncia)\b/,/\b(?:dientes?|muelas?|dental\w*|dentist\w*|odontolog\w*|encias?|boca|cordal\w*|calza|brackets?|frenillos|tooth|teeth|molar|gums?|mouth|braces|wisdom)\b/],[/\/(?:psicologia|nutricion|estetica|masajes|barberias?|belleza)\b/,/\b(?:psicolog\w*|ansiedad|nutri\w*|estetic\w*|masaj\w*|pelo|therapist|anxiety|massage|hair)\b/]];
export function sinSolicitud(replies:readonly AsistenteReply[],o:{/** It is a text they asked for, to be sent: the warning goes apart, and never inside it (round 123). */escrito?:boolean;/** What they told, folded or not. */textos?:readonly string[];locale:'es'|'en';lugar:string;avisos:string;solas:readonly string[];secciones:readonly string[]}):AsistenteReply[]{
 if(replies.some(r=>'text' in r&&!!r.text&&o.solas.includes(r.text)))return [...replies];
 const paginas=paginasDeSalud(o.lugar,o.locale,o.secciones),salida=replies.map((r):AsistenteReply=>{
  // «In Upala», said after the fever: what is looked for there is already known. Nor is a guess offered to somebody who is sick.
  // A guess that is not of health («¿Busca cortinas?», for a swollen ankle) goes the same way.
  const duda=r.kind==='question'?/^(?:¿Busca|Are you looking for) (.+?)(?: (?:en|in) [^?]+)?\? (?:Si es otra cosa|If it is something else)/.exec(r.text)?.[1]:null;
  if(duda&&paginas.length&&deSalud(duda,o.locale)===false)return {kind:'answer',text:'',items:[],href:null,ctaLabel:null,followUps:[]};
  if(r.kind==='question'&&paginas.length&&/^(?:¿Qué busca\b|What are you looking for\b|No encontré (?:un servicio|una categoría)\b|I did not find a service\b)/.test(r.text))return {kind:'answer',text:'',items:[],href:null,ctaLabel:null,followUps:[]};
  if(r.kind==='question'){const chips=r.chips?.filter(c=>!PUBLICAR.test(typeof c==='string'?c:c.label));return {...r,text:sinFrase(r.text)||r.text,...(r.chips?{chips}:{})} as AsistenteReply;}
  if(r.kind!=='answer')return r;
  const rutas=[r.href??'',...(r.items??[]).map(x=>x.href)].join(' ');if(paginas.length&&o.textos&&DE_OTRO_CUERPO.some(([ruta,dicho])=>ruta.test(rutas)&&!o.textos!.some(x=>dicho.test(fold(x)))))return {kind:'answer',text:'',items:[],href:null,ctaLabel:null,followUps:[]};
  const items=r.items?.filter(x=>!/\/publicar-solicitud/.test(x.href)),publica=/\/publicar-solicitud/.test(r.href??''),text=sinFrase(r.text);
  return {...r,text,...(r.items?{items}:{}),...(r.followUps?{followUps:r.followUps.filter(f=>!PUBLICAR.test(`${f.label} ${f.text} ${f.clave??''}`))}:{}),...(publica?{href:null,ctaLabel:null}:{})};
 });
 const i=salida.findLastIndex(r=>r.kind==='answer'),r=salida[i];
 if(r?.kind==='answer'&&paginas.length){
  const hay=!!r.items?.some(x=>/\/(?:profesionales|negocios)\//.test(x.href)),dichos=`${o.avisos}\n${salida.map(x=>'text' in x?x.text:'').join('\n')}`;
  const aviso=/9-1-1/.test(dichos)?'':AVISO[o.locale];
  if(hay){
   if(!r.items!.some(x=>/\/farmacias/.test(x.href)))salida[i]={...r,text:aviso?`${aviso}\n${r.text}`:r.text,followUps:[...(r.followUps??[]),...paginas.filter(x=>/kind=hospital|farmacias/.test(x.href)).map(x=>({label:x.title,text:x.title}))].slice(0,3)};
  // Nobody found, or an answer with no list: where care is.
  }else if(o.escrito&&r.text&&!r.items?.some(x=>!/\/(?:servicios|herramientas|soporte)$/.test(x.href))){if(aviso)salida[i]={...r,items:[],text:`${r.text}\n\n${aviso}`,href:null,ctaLabel:null,followUps:[]};
  }else if(!/\/(?:cotizar|dashboard|empleos)/.test(r.href??''))salida[i]={...r,text:[r.items?.length?'':r.text,AQUI[o.locale],AVISO[o.locale]].filter(Boolean).join(' '),items:paginas,href:null,ctaLabel:null,followUps:[]};
 }
 return salida.filter(x=>x.kind!=='answer'||!!x.text||!!x.items?.length);
}
