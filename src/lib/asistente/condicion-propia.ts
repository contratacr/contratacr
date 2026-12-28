import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {plano} from '@/lib/asistente/del-hilo';
/**
 * With a document under way, what the person says of their own hours, transport, license, languages or availability is a
 * fact of that document (round 88): never a search, a vacancy or a question. It is read by its shape: who says it (the
 * first person) and what it is about; what they ask to do with the document itself («puedo mandarlo por whatsapp») is not.
 */
export type Condicion='horario'|'transporte'|'licencia'|'idioma';
const V=(...p:string[])=>new RegExp(`\\b(?:${p.join('|')})\\b`);
const HORARIO=V('turnos?','(?:de|la|las|por la|por las|en la|en las) (?:dia|noches?|madrugadas?|mananas?|tardes?)','madrugar','(?:de |los |el |las )?(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|feriados?)','fin(?:es)? de semana','entre semana','ya mismo','de una vez','de inmediato','inmediat[ao](?:mente)?','(?:hoy|manana) mismo','(?:medio tiempo|tiempo completo|jornada \\w+)','horas extras?','horarios?(?: \\w+)?',
 '(?:night|day|late|early|graveyard|swing|double|weekend|any) shifts?','shifts','nights?','(?:early )?mornings?','evenings?','afternoons?','overnights?','weekends?','weekdays?','holidays','(?:mon|tues|wednes|thurs|fri|satur|sun)days?','right away','immediately','full time','part time','overtime','any (?:hours|time|day)','flexible hours');
const TRANSPORTE=V('moto(?:cicleta)?','carro','vehiculo','bici(?:cleta)?','bus','buses','transporte','trasladar(?:me)?','mover(?:me)?','me muevo','me traslado','viajar','mudar(?:me)?','otras? (?:provincias?|zonas?)','car','truck','van','vehicle','motor(?:bike|cycle)','bike','transport(?:ation)?','relocate','commute','travel','move to','get around');
const LICENCIA=V('licencia(?: de conducir)?','(?:drivers? |driving )?licen[sc]e');
const IDIOMA=V('ingles','espanol','frances','aleman','portugues','italiano','mandarin','lesco','bilingue','english','spanish','french','german','portuguese','italian','bilingual');
/** Who says it, and that it is so: «me puedo», «tengo … propia», «i can», «weekends are fine for me». */
const YO=/^(?:(?:me )?(?:puedo|podria)|tengo|cuento con|ando en (?:moto|bici(?:cleta)?|carro|mi)|manejo|me (?:muevo|traslado|movilizo|sirve\w*|queda\w* bien|acomodo)|trabajo|estoy (?:disponible|dispuest[oa])|hablo|entiendo|no tengo (?:problemas?|inconvenientes?) (?:con|en|para|de)|i (?:can|could|have|own|got|drive|ride|speak|take|work|get)|ive got|im (?:available|free|open|ok|fine|willing|flexible|able|bilingual)|i am (?:available|free|open|ok|fine|willing|flexible|able|bilingual)|i (?:dont|do not) mind|no problem (?:with|working))\b|\b(?:tambien |si |yo )?puedo$|\b(?:me sirven?|(?:is|are|works?) (?:fine|ok|okay|good|great)?(?: ?(?:for|with) me)?)$/;
/** The document itself, somebody else, a job of the past or something looked for: it is not this. */
const NO_ES=/\b(?:poner(?:l[oa])?|mandar\w*|enviar\w*|subir\w*|imprimir\w*|descargar\w*|editar\w*|borrar\w*|cambiar\w*|guardar\w*|abrir\w*|escribir\w*|hacer(?:l[oa])|quitar\w*|put|send|email|upload|print|download|edit|delete|change it|save|open|write|include|add|curriculum|cv|carta|cotizacion|resume|letter|quote|documento?|busco|ocupo|necesito|quiero|contrat\w*|looking for|need|want|hire|si (?:tengo|puedo)|aunque|although|though|years?|anos?|meses|months?|experiencia|experience|clases|lessons|cursos?|courses?|certs?|certificad\w*|hij[oa]s?|mama|papa|kids?|sons?|daughters?|citas?|entrevistas?|reunion\w*|examen\w*|varad[oa]|mal[oa]|danad[oa]|interviews?|appointments?|meetings?|exams?|broke\w*)\b/;
const RELLENO=/^(?:(?:y|e|and|also|tambien|ademas|bueno|pues|ah|oh|ok|si|yes|pero|but|yo|eso si|solo|solamente|only|just|por cierto|btw|by the way|well|so|mae|diay) )+/;
/** «Trabajo de noche en una bodega», «i drive a truck for a bakery»: a job, and it goes with the experience. */
export const ES_TRABAJO=/^(?:trabajo|manejo|entiendo|i (?:work|drive|got|get|take))\b.* (?:en (?!las? |el (?:dia|turno)|fin|turnos?|horario|jornada|bus|moto|bici|carro|ingles)|en (?:la|el) (?!noche|dia|manana|tarde|madrugada|turno)|como|para|at (?!nights?)|as|for (?!me)|in (?!the (?:morning|evening|afternoon)|english|spanish))/;
/** Read once for each text: an answer asks it for the same sentences many times. */
export const condicionPropia=unaVezPorTexto(leerCondicion,200);
function leerCondicion(texto:string):Condicion|null{
 if(/[?¿]/.test(texto))return null;
 // «No tengo carro pero me muevo en bus»: what they do have is the fact.
 const t=plano(positivo(texto)).replace(RELLENO,'');
 if(!t||t.split(' ').length>14||NO_ES.test(t)||/\b(?:no puedo|cant|cannot|can not|no hablo|dont speak)\b/.test(t)||!YO.test(t)||ES_TRABAJO.test(t)||/^(?:no tengo|i (?:dont|do not) (?:have|own))\b/.test(t)&&!/^no tengo (?:problemas?|inconvenientes?)/.test(t))return null;
 return LICENCIA.test(t)?'licencia':IDIOMA.test(t)?'idioma':HORARIO.test(t)?'horario':TRANSPORTE.test(t)?'transporte':null;
}
/** The part that is so, of «no tengo X pero sí Y». */
export function positivo(texto:string):string{return texto.replace(/^\W*(?:y |and )?(?:no tengo|no cuento con|i (?:don'?t|do not) (?:have|own))\b[^,.;]{2,30}?,?\s+(?:pero|but)\s+(?=\p{L})/iu,'').trim();}
