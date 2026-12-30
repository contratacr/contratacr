import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {palabras} from '@/lib/asistente/plegar';
import type {Clave} from '@/lib/asistente/temas';
/**
 * THE PLAIN QUESTIONS ABOUT ONE'S OWN PROFILE (26-Dec-2026, round 55): how long until it shows, how one knows, what is reviewed, how it comes back, and
 * a second phone number. They named no service and got «I did not get that», or the category of a word in passing («telefono» is phone repair).
 * It returns the key of a fixed answer (temas.ts). Rules only, pure.
 */
const fold=unaVezPorTexto((t:string)=>palabras(t).replace(/\bq\b/g,'que'),200);
const COSA='(?:perfil|cuenta|registro|negocio|local|empresa|tienda|profile|account|business|shop|listing|registration)',MIO=new RegExp(`\\b(?:mi|my|el|la|the|un|una|a) (?:\\w+ )?${COSA}\\b`),NEGOCIO=/\b(?:negocio|local|empresa|tienda|business|shop|listing)\b/;
const APRUEBA=/\b(?:aprob\w*|aprueb\w*|acept(?:en|an|ar\w*)|verifi\w*|approv\w*|accept(?:ed|s)?|verif\w*|review(?:ed)?|publi(?:quen|can|cado|shed)|go live|goes live|live|sal(?:e|ga|ir|go)|aparec\w*|aparezc\w*|show(?:s| up)?|visible)\b/;
const PLAZO=/\b(?:cuant[oa]s? (?:tiempo |dias |horas )?(?:dur\w*|tard\w*|demor\w*|falta|se)|cuanto tiempo|en cuanto tiempo|cuando (?:me |lo |la |se )?|cuant[oa]s (?:dias|horas)|tarda\w*|dura\w*|how long|when (?:will|does|do|is)|how many (?:days|hours)|how soon|todavia no|aun no|not (?:yet|showing)|still not|no (?:sal[eg]\w*|aparec\w*|aparezc\w*))\b/;
const OTRO=/\b(?:solicitud|request|empleo|vacante|job|trabajo que|trabajos? (?:de|en)|plomer\w*|contratar|hire|resena|review(?! )|promocion|propuesta|proposal|prestamo|loan|visa|permiso|banco|bank|google|facebook|instagram|cambi\w*|chang\w*|ese|esa|their|his|her|cita)\b/;
export type SobreMiCuenta=Extract<Clave,'perfil_aprobacion'|'perfil_como_saber'|'perfil_que_revisan'|'perfil_dos_numeros'|'negocio_pendiente'|'perfil_reactivar'>;
export function sobreMiCuenta(text:string,o:{antes:readonly string[];dichos:readonly string[];lista:boolean}):SobreMiCuenta|null{
 const t=fold(text),n=t.split(' ').length;if(!t||n>20)return null;
 const ult=o.dichos.at(-1)??'',abierto=/no espera aprobaci[oó]n|does not wait for approval|"(?:Pendiente de verificación|Pending verification)"|Búsquese en Profesionales|Look for yourself in|coincidan|have to match/.test(ult);
 // Two numbers on the profile: not somebody who fixes phones.
 if(n<=16&&/\b(?:dos|2|otro|segundo|varios|mas de un|two|second|another|several|more than one)\b(?: \w+){0,2} (?:numeros?|telefonos?|whatsapps?|celular(?:es)?|numbers?|phones?)\b/.test(t)&&/\b(?:perfil|cuenta|negocio|profile|account|poner|pongo|put|add|agregar|tener|have)\b/.test(t)&&!/\b(?:arregl\w*|repar\w*|compr\w*|vend\w*|fix|repair|buy|sell|cambi\w*|chang\w*|plan|chip|sim)\b/.test(t))return 'perfil_dos_numeros';
 // Taken down by themselves, and wanted back.
 const APAGADA=/\b(?:(?:la|lo|mi cuenta|mi perfil|my (?:account|profile)|it) )?(?:(?:me )?(?:desactive|deshabilite|oculte)|(?:i )?(?:deactivated|disabled|hid|turned off|paused))\b/,fue=(x:string)=>APAGADA.test(x)&&!/\b(?:they|you|alarma|alarm|luz|light|router|breaker|gas|me la|notificac\w*|notific\w*)\b/.test(x);
 const VUELVE=/\b(?:reactiv\w*|activ(?:o|ar\w*|e)|vuelv\w*|volver|recuper\w*|abrir\w* (?:otra vez|de nuevo)|get (?:it|my \w+) back|(?:account|profile|it) back|turn (?:it )?(?:back )?on|re ?open|re ?activate|activate)\b/;
 if(!o.lista&&n<=16&&(new RegExp(`\\b(?:mi|my) (?:${'cuenta|perfil|account|profile'})\\b`).test(t)&&VUELVE.test(t)&&/\b(?:otra vez|de nuevo|again|back|reactiv\w*|re ?activate|desactiv\w*|deactivat\w*|deshabilit\w*|disabled)\b/.test(t)&&!/\b(?:bloque\w*|suspend\w*|blocked|suspended|banned|hack\w*|contrasena|password|borr\w*|elimin\w*|delet\w*)\b/.test(t)||n<=9&&fue(t)&&!/\b(?:como|how|quiero|want)\b.*\b(?:desactivar|deshabilitar|disable|deactivate)\b/.test(t)&&/^(?:(?:es que|yo|ya|i|la|lo|hola|hi) )*(?:desactive|deshabilite|deactivated|disabled)\b/.test(t)||n<=8&&VUELVE.test(t)&&o.antes.slice(-2).some(x=>fue(fold(x)))))return 'perfil_reactivar';
 if(OTRO.test(t)&&!/\b(?:mi|my) (?:perfil|cuenta|negocio|profile|account|business)\b/.test(t)||o.lista&&!MIO.test(t))return null;
 // What is looked at before it shows.
 if(n<=12&&/\b(?:que|what) (?:es lo que |cosas |do (?:you|they) |does (?:it|contratacr) )?(?:me |le |lo |la )?(?:revis\w*|verific\w*|chequean|check\w*|review\w*|verify|look at|approves?|aprueba\w*)\b/.test(t)&&(abierto||MIO.test(t)||/\b(?:ustedes|contratacr|you)\b/.test(t)&&/\b(?:aprob\w*|perfil\w*|approv\w*|profiles?|professionals?|profesional\w*)\b/.test(t)))return 'perfil_que_revisan';
 // How one learns of it.
 if(n<=14&&(/\b(?:me (?:avisan|notifican|mandan (?:un )?(?:correo|mensaje|aviso)|llega (?:un )?(?:correo|mensaje|aviso))|(?:como|donde) (?:se|sabre|voy a saber|veo|me doy cuenta|me entero)|how (?:do|will|can) i (?:know|find out|tell|see)|(?:do|will) (?:you|they|i) (?:\w+ )?(?:notify|tell|let me know|email|get (?:an? )?(?:email|notif\w*|notice|message)))\b/.test(t))&&(abierto||MIO.test(t)&&APRUEBA.test(t)))return 'perfil_como_saber';
 // How long.
 if(PLAZO.test(t)&&(MIO.test(t)&&APRUEBA.test(t)||MIO.test(t)&&/\b(?:tard\w*|dur\w*|demor\w*|list[oa]|ready)\b/.test(t)&&n<=10||/\baprob(?:arme|arlo|arla|arnos)\b|\b(?:approve|accept|verify) me\b/.test(t)||/\b(?:me registre|hice (?:el|mi) (?:registro|perfil|cuenta)|cree (?:el|mi) (?:perfil|cuenta|negocio)|i (?:signed up|registered|made my profile|created (?:my|a) (?:profile|account)))\b/.test(t)||abierto&&n<=7&&/\b(?:cuant\w*|how long|when|cuando)\b/.test(t))&&!/\b(?:borr\w*|elimin\w*|delet\w*|ocult\w*|hidden|reembolso|refund|guard\w*|saved?|compu\w*|celular|computer|correo|codigo|code|email)\b/.test(t))
  return NEGOCIO.test(t)||abierto&&o.antes.slice(-3).some(x=>NEGOCIO.test(fold(x)))?'negocio_pendiente':'perfil_aprobacion';
 return null;
}
/** «Cuánto más o menos», right after a price: the same figure, and that it is already the rough one. null = there was no price. */
export function masOMenos(text:string,dicho:string,l:'es'|'en'):string|null{
 const t=fold(text);if(!/^(?:(?:y|and|pero|but|ok|bueno|entonces|so|como) )*(?:(?:en )?cuanto(?: (?:seria|es|sale|cobran|cuesta))? )?(?:mas o menos|aproximad\w*|un aproximado|un estimado|roughly|more or less|approximately|ballpark|about how much|how much (?:roughly|more or less|approximately|about))(?: (?:cuanto|how much|seria|es|sale|cobran|cuesta|entonces|then))?$/.test(t))return null;
 const lineas=dicho.split('\n').filter(x=>/[₡$]\d/.test(x)),x=(lineas.find(y=>/^•/.test(y))??lineas.at(-1))?.replace(/^• /,'');if(!x)return null;
 const frase=/^•/m.test(dicho)?x:(x.match(/[^.]*?[₡$]\d(?:[^.]|\.(?=\d))*\.?/)?.[0]??x).trim();
 return l==='es'?`Lo más aproximado que tengo es lo que ya le dije: ${frase.replace(/\.$/,'')}. Para su caso, pida el precio a dos o tres que lo hagan.`:`The closest I have is what I already told you: ${frase.replace(/\.$/,'')}. For your case, ask two or three of them for a price.`;
}
