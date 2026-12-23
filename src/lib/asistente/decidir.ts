import {idiomaDelMensaje} from '@/lib/asistente/idioma';
import {temaFijo,type TemaFijo} from '@/lib/asistente/limites';
import {pideCerrarSolicitud} from '@/lib/asistente/cerrar-solicitud';
import {pantallaDe} from '@/lib/asistente/tools/general/abrir_herramienta';
import {CLIENTE_PIDE,classifyIntent} from '@/lib/asistente/router';
import {lugarEnFrase,nucleo,planBusqueda,planConAnterior,type Lugar,type PlanBusqueda} from '@/lib/asistente/tools/buscar/entender';
import type {AssistantUser} from '@/lib/asistente/types';

/**
 * What the public assistant does with a message, without a model (0 neurons). Pure: the route runs it and
 * scripts/asistente/evaluar.mjs scores it against the question set (scripts/asistente/preguntas/). The model is only asked
 * for what is left as «modelo» or as a search with low confidence.
 */
export type Decision={idioma:'es'|'en'}&(
 |{via:'fija';tema:TemaFijo}
 |{via:'guiada'}
 |{via:'herramienta';tool:string;input:Record<string,string>;confianza:'alta'|'baja';plan:PlanBusqueda|null}
 |{via:'pregunta';lugar:Lugar|null}
 |{via:'modelo';grupo:'crear'|'buscar'});

const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/** Questions about ContrataCR itself, the account or a greeting: the guided answers already have their text. */
const PRODUCTO=[
 /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hello|hi|hey|gracias|muchas gracias|thanks|thank you|ayuda|help|menu|que puede hacer|what can you do)( \w+){0,2}$/,
 /\b(contratacr|contrata cr|esta (app|aplicacion|pagina|plataforma)|this (app|site|platform))\b/,
 /\b(contrasena|password|mi cuenta|my account|cerrar sesion|iniciar sesion|log ?in|sign in|sin cuenta|without an account)\b/,
 /\b(comision|commission|suscripcion|subscription|verificarme|verificacion|get verified|verification)\b/,
 /\b(notificacion(es)?|notifications?)\b/,/\b(soporte|support|servicio al cliente|customer service)\b(?! tecnico)/,
 /\b(como|how) (se |do i |can i |to |puedo )?(dej|escrib|leave|write|contact|pag|pay|elij|escoj|choose|postul|aplic|apply)/,
 /\b(me estafaron|estafa|scam|reportar|report a)\b/,
];
const SOPORTE_TECNICO=/\bsoporte (tecnico|de (computadoras|sistemas))\b/;
/** «Busco», «dónde hay», «I need»: a need was stated, even if its category is not known. */
const BUSCA=/\b(busco|buscamos|buscando|ocupo|ocupamos|necesito|necesitamos|quien|donde|hay|quiero un|quiero una|recomiend\w+|looking for|i need|we need|find|where|who|is there|any)\b/;

/** Where the detail of a request is worth a filled card: a signed-in person who already told what the job is. */
const CON_DETALLE=60;

export function decidir(text:string,o:{pagina:'es'|'en';user:AssistantUser|null;anterior?:string|null}):Decision{
 const idioma=idiomaDelMensaje(text,o.pagina,o.anterior),t=fold(text);
 const tema=temaFijo(text);if(tema)return {idioma,via:'fija',tema};
 if(pideCerrarSolicitud(text))return {idioma,via:'guiada'};
 const pantalla=pantallaDe(text);
 // A long message with the facts of the CV, the letter or the vacancy: the drafting tools work with them (and ask to confirm).
 if(pantalla&&!(o.user&&text.length>140&&['cv','carta','empleo'].includes(pantalla)))
  return {idioma,via:'herramienta',tool:'abrir_herramienta',input:{pantalla,servicio:'',lugar:''},confianza:'alta',plan:null};
 if(pantalla)return {idioma,via:'modelo',grupo:'crear'};
 if(PRODUCTO.some(r=>r.test(t))&&!SOPORTE_TECNICO.test(t))return {idioma,via:'guiada'};

 if(classifyIntent(text,{user:null})==='crear'){
  if(!CLIENTE_PIDE.test(t))return {idioma,via:'modelo',grupo:'crear'};
  const plan=planBusqueda(text,idioma,{soloServicio:true});
  if(o.user&&text.length>=CON_DETALLE)return {idioma,via:'modelo',grupo:'crear'};
  return {idioma,via:'herramienta',tool:'abrir_herramienta',input:{pantalla:'solicitud',servicio:plan.categoria?.label??'',lugar:plan.lugar?.etiqueta??''},confianza:'alta',plan};
 }

 const plan=planBusqueda(text,idioma);
 if(plan.confianza==='alta')return {idioma,via:'herramienta',tool:plan.tool,input:plan.input,confianza:'alta',plan};
 // A short answer («Heredia», «para hoy») goes with what the person asked before.
 if(o.anterior&&text.length<60&&!temaFijo(o.anterior)){
  const junto=planConAnterior(text,o.anterior,idioma);
  if(junto.aporta&&junto.plan.confianza==='alta')return {idioma,via:'herramienta',tool:junto.plan.tool,input:junto.plan.input,confianza:'alta',plan:junto.plan};
 }
 const lugar=lugarEnFrase(text),resto=nucleo(lugar?` ${t} `.replace(` ${lugar.frase} `,' '):t);
 if(!resto||!(BUSCA.test(t)||lugar))return {idioma,via:'pregunta',lugar:lugar?.lugar??null};
 return {idioma,via:'herramienta',tool:'buscar_opciones',input:{...plan.input,que:resto},confianza:'baja',plan};
}
