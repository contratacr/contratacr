import {temaFijo,type TemaFijo} from '@/lib/asistente/limites';
import {flujoDe} from '@/lib/asistente/flujos/registro';
import {detalleDicho,DETALLE_MAX} from '@/lib/asistente/flujos/crear_solicitud';
import {lugarEnFrase,nucleo,planBusqueda,type Lugar,type PlanBusqueda} from '@/lib/asistente/tools/buscar/entender';
import {fold} from '@/lib/asistente/flujos/leer';

/** What the person has been telling in this chat, message by message: the need, its zone and the details that came after. */
export type Hilo={plan:PlanBusqueda;lugar:Lugar|null;textos:string[]};
/** «Es una fuga…», «desde ayer», «it is under the sink»: more about the same need, not a new one. */
export const DETALLE=/^(?:(?:y|pero|and|but|bueno|ok) )?(?:(?:es|esta|estan|son|se|tiene|tienen|hay que|fue|empezo|sale|desde|its|it|is|there is|since|they are|the problem is|el problema es) )/;
/** «Para mi hija de 8 años», «para el jueves»: also a detail, unless it names another service. */
export const PARA=/^(?:(?:y|and) )?(?:para|for) /;
const PREGUNTA=/\?\s*$|^(?:¿|cu[aá]nt|qu[eé] |c[oó]mo|qui[eé]n|how|what|who|which)/i;
const NUEVA=/\b(busco|ocupo|necesito|quiero|looking for|i need|i want|find)\b/;

/** «Trabajé 3 años en una soda»: told of oneself for a document, never a place they look for (round 88). */
const DE_SU_PASADO=/^(?:(?:yo|i|y|and) )*(?:trabaje|estudie|cocine|limpie|cuide|maneje|fui (?:un |una )?[a-z]+(?:er[oa]|or|ora|ista|ente)|he (?:trabajado|sido|cuidado|estudiado)|worked|studied|used to work|was an?|have (?:worked|studied))\b/;
/** `mensajes`: what the person wrote before, oldest first. null = no need with a known category. */
/** After «no doy consejos legales, pero puedo buscarle un abogado», the need of the thread is that lawyer. */
const POR_LIMITE:Partial<Record<TemaFijo,{es:string;en:string}>>={'limite-legal':{es:'busco un abogado',en:'I need a lawyer'},'limite-salud':{es:'busco un médico',en:'I need a doctor'}};
export const conLimites=(mensajes:readonly string[],idioma:'es'|'en')=>mensajes.map(m=>{const x=temaFijo(m),y=x&&POR_LIMITE[x];if(!y)return m;const z=lugarEnFrase(m);return z?`${y[idioma]} en ${z.frase}`:y[idioma];});
/** «Que sea barato», «abiertas ahorita», «cheaper ones», «starting next week»: conditions of the same need. */
export const CONDICION=/\b(barat\w*|economic\w*|cheap\w*|affordable|less expensive|no (muy )?car[oa]s?|no cobren? (muy |tan )?caro|cercan?[oa]?s?|nearby|closer|abiert\w*|open|ahorita|ahora|hoy|today|manana|tomorrow|tonight|semanas?|weeks?|weekend|weekly|urgente?|urgent|asap|lo antes posible|lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|mejor calificad\w*|best rated|top rated|recomendad\w*|confianza|confiable|reliable|trustworthy|garantia|warranty|otr[oa]s?|mas opciones|more|others?)\b/;
export function hiloDe(mensajes:readonly string[],idioma:'es'|'en'):Hilo|null{
 const despues:string[]=[];let lugar:Lugar|null=null;
 for(const m of [...mensajes].reverse()){
  if(temaFijo(m)||flujoDe(m)||DE_SU_PASADO.test(fold(m)))return null;
  const plan=planBusqueda(m,idioma),t=fold(m);
  if(plan.tool!=='buscar_opciones')return null;
  lugar??=plan.lugar;
  if(plan.objetivo&&!DETALLE.test(t))return {plan,lugar,textos:[m,...despues]};
  // Another need whose category is not known: what came before is not about it.
  if(!plan.objetivo&&NUEVA.test(t))return null;
  despues.unshift(m);
 }
 return null;
}
const punto=(t:string)=>t.replace(/[\s,;:.]+$/,'')+'.';
/** The description of a request, with the person's own words and nothing else. */
export function detalleDelHilo(h:Hilo):string|null{
 let out='';
 for(const [i,m] of h.textos.entries()){
  // «Heredia» is an answer of its own and a question is not a description; «mañana» is not one of the dates of the form.
  const sola=/^(?:para |for )?(mañana|manana|tomorrow)$/i.exec(m.trim())?.[1],z=i?lugarEnFrase(m):null,t=fold(m);
  if(i&&!sola&&(PREGUNTA.test(m.trim())||!nucleo(z?` ${t} `.replace(` ${z.frase} `,' '):t,['y','and','mejor'])))continue;
  const d=sola?/tomorrow/i.test(sola)?'For tomorrow':'Para mañana':detalleDicho(m)??(i&&t.split(' ').length>=3?m.trim().charAt(0).toUpperCase()+m.trim().slice(1):null);
  if(d&&`${out} ${punto(d)}`.trim().length<=DETALLE_MAX)out=`${out} ${punto(d)}`.trim();
 }
 return out||null;
}
