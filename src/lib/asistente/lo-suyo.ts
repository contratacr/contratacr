import {certezaDe} from '@/lib/asistente/objetivo';
import {temaDeContratacr,temaFijo} from '@/lib/asistente/limites';
import {asiente} from '@/lib/asistente/que-se-conserva';
import {respuestaDelSitio,type TemaDelSitio} from '@/lib/asistente/sobre-el-sitio';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import type {Memoria} from '@/lib/asistente/memoria';
import type {AsistenteReply} from '@/lib/asistente/respuesta';

/**
 * WHAT THEY ALREADY HAVE HERE (25-Dec-2026, round 43): their request, their password, their account, the document they are making, somebody who
 * kept their money, and how the work is paid. Two readings, in this order:
 *   1. what the last answer was about (`hiloDe`), so «¿y cómo la mando?», «fue ayer» or «¿se borra todo?» are about that;
 *   2. a first message that can only be about it («pedí ayuda y nadie contesta», «la clave no me sirve», «me estafaron»).
 * Whoever says that they look for somebody is searching, whatever other word there is. Every fact is on the screen it links to, in the help
 * center or in the terms. It only says where things are: nothing is opened, filled or sent. Rules only, pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const palabras=(x:string)=>new Set(x.split(/\s+/));
const CORTO=160;
type Respuesta=Extract<AsistenteReply,{kind:'answer'}>;
type Hilo='solicitud'|'clave'|'eliminar'|'reclamo'|'cotizacion'|'cv'|'carta';
export type Quien={sesion:boolean;profesional:boolean};

const HILOS:[RegExp,Hilo][]=[
 [/eliminar cuenta"|la cuenta no se puede recuperar|delete account"|account cannot be recovered|despu[eé]s de eliminar la cuenta|after you delete the account/i,'eliminar'],
 [/contraseña|password|pida otro c[oó]digo|ask for another code/i,'clave'],
 [/\bOIJ\b|elija "Reportar"|choose "Report"|^Lo sentimos\. Primero|^We.re sorry\. First/,'reclamo'],
 [/Mis solicitudes|My requests/,'solicitud'],
 [/(?:herramienta|[Ee]n|a) Cotizaciones\b|Quotes tool|\b(?:[Ii]n|Open) Quotes\b/,'cotizacion'],
 [/Carta de presentaci[oó]n|Cover letter|(?:su|mi) carta\b|(?:your|my) letter\b/,'carta'],
 [/Curr[ií]culum\b|\bmi curr[ií]culum\b|Resume tool|\b(?:your|my) resume\b|\b[Ii]n Resume\b/,'cv'],
];
/** What the last answer was about. «Con mucho gusto» in between does not end it; a list, a question or something of theirs said back does. */
export function hiloDe(dichos:readonly string[]):Hilo|null{
 const x=dichos.findLast(d=>!/^(?:Con mucho gusto|You are welcome)/.test(d))??'';
 return /^(?:Anotado|Noted)|:$|\?$/.test(x)?null:HILOS.find(([r])=>r.test(x))?.[1]??null;
}

/** They look for somebody or something: a search. «Ya no la ocupo» and «¿y si la ocupo otra vez?» are about the request. */
const BUSCA=/\b(?:busc(?:o|a|amos|ando)|ocup(?:o|amos)|necesit(?:o|amos)|quien (?!(?:me )?(?:responde|devuelve|paga|garantiza|ayuda con (?:eso|esto))\b)|alguien (?:que|para)|recomiend\w*|looking for|need|find me|hire|contratar|(?:quiero|want) (?:un|una|a|an) (?!reembolso|refund))\b/;
const YA_NO=/\b(?:ya )?no (?:la |lo |me )?(?:ocupo|necesito|hace falta|quiero)\b|\b(?:i )?(?:dont|do not|no longer) (?:really )?(?:need|want) (?:it|that|this)?\b|\b(?:necesito|ocupo|need) (?:(?:tener|crear|to have|to create|to make) )?(?:una |an )?(?:cuenta|account)$|\b(?:si|if) (?:(?:despues|luego|mas adelante|la|lo|i|later) )*(?:vuelvo a )?(?:ocup\w+|necesit\w+|need)(?: it)?\b/;
const PREGUNTA=/^(?:(?:y|e|and|pero|but|ok|bueno|entonces|then|so|despues|luego|ah|oh|gracias|thanks|tambien|also|si|if|yes) )*(?:como|donde|cuando|cuanto|que|cual|es|son|esta|queda|hay|se|me|le|la|lo|les|puedo|puede|podria|tengo que|sirve|tiene|how|where|when|what|which|can|could|do|does|is|are|will|should|it|ya|dan|hacen|firman)\b/;
/** Words that say nothing by themselves around «la cierro». */
const SUELTAS=palabras('y e pero mejor entonces como hago hacer para puedo puede podria se la lo las los le me quiero quisiera tengo que debo donde ya ok bueno si claro and but or how i can could to it this that them the my mi una esa ese eso esto a solicitud solicitudes request requests post posting anuncio publicacion ad listing down off out please porfa por favor ahora now solo just want wanna would id like do yo usted desde aqui ahi voy asi rather prefiero de una vez then well mejorcito hoy');
const solo=(t:string,verbo:RegExp)=>{let hay=false;for(const w of t.split(' ')){if(verbo.test(w))hay=true;else if(!SUELTAS.has(w))return false;}return hay;};

// ---- Their request
const QUITAR=/^(?:cerr(?:ar|o|e)|cierr[oea]|quit(?:ar|o|e)|borr(?:ar|o|e)|elimin(?:ar|o|e)|cancel(?:ar|o|e)?|baj(?:ar|o|e)|(?:cerr|quit|borr|elimin|cancel|baj)ar(?:la|lo)|close|remove|delete|cancel|take|pull|withdraw)$/;
const DAR_DE_BAJA=/\b(?:(?:dar|doy|darl[ao])(?:l[ao])? (?:por (?:terminad|cerrad|finalizad)[ao]|de baja)|(?:terminar|finalizar|desactivar|ocultar)(?:l[ao])?|take (?:it|that|this) (?:down|off)|mark it as (?:done|closed))\b/;
const OTRA_VEZ=/\b(?:otra vez|de nuevo|again|repost|reopen|reabr\w*|volver a (?:poner\w*|publicar\w*|abrir\w*)|arrepient\w*|back up)\b|\b(?:si|if) (?:(?:despues|luego|mas adelante|la|lo|i|later) )+(?:ocupo|ocupara|necesito|necesitara|need)\b/;
const EDITAR=/\b(?:edit\w*|cambi(?:ar\w*|o (?:la|el|los|las|le)|e)|corrig\w*|correg\w*|corrij\w*|modific\w*|actualiz\w*|agreg\w*|ampli\w*|ponerle|(?:le |me )?falt(?:o|a|aron|an) (?:pon\w*|agreg\w*|dec\w*|unas?|los?|las?|fotos?|detalles?)|forgot to (?:add|put|say|mention)|change|add|fix|update|widen)\b|\b(?:otra|mas) (?:zona|fotos?)\b/;
const CUANDO=/\b(?:ayer|anteayer|antier|antes de ayer|hoy|anoche|hace|semanas?|dias?|mes|meses|horas?|lunes|martes|miercoles|jueves|viernes|sabado|domingo|yesterday|today|ago|weeks?|days?|months?|hours?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|last)\b/;
const SIN_RESPUESTA=/\b(?:nadie|ningun[oa]? (?:me |ha |han )*(?:contest|respond|escri|llam)\w*|nada|no me (?:han |ha )?(?:contest|respond|escri|lleg|llam)\w*|no (?:han )?(?:contest|respond)\w*|nobody|no ?one|nothing|crickets|no (?:replies|answers|response|luck)|sin respuestas?|still waiting|sigo esperando|hasnt|havent)\b/;
const QUE_HAGO=/\b(?:que (?:hago|hacemos|puedo hacer|se puede hacer|sigue|mas hago)|ahora que|y entonces|what (?:do|can|should) (?:i|we)(?: do)?|now what|what now|any ideas)\b/;
const VER=/\b(?:ver|veo|encuentr\w*|esta|quedo|busco|see|find|check|revis\w*)\b/;
/** «Pedí un plomero por aquí», «puse lo de la pintura», «I asked for help here»: asked for it on this site. */
const PEDI=/\b(?:pedi|solicite|habia pedido|he pedido) (?:ayuda|ayudita|una solicitud)\b|\b(?:pedi|solicite|i asked for|requested)\b.*\b(?:aqui|en (?:la|esta) (?:pagina|app)|en contratacr|here|on (?:the|this) (?:site|app|page))\b|\b(?:i )?asked for help\b|(?<!\bno )\b(?:publique|puse (?:una |la |mi |un )?(?:solicitud|anuncio|publicacion|lo de)|(?:i )?posted (?:a|my|it|for|something|here)|what i posted|put up (?:a|my) (?:request|post|ad))\b/;
/** It was asked somewhere else, or it is another kind of request. */
const EN_OTRO_LADO=/\b(?:facebook|face|whatsapp|marketplace|instagram|grupo|group|encuentra24|municipalidad|banco|bank|uber|rappi|empleo|vacante|puesto|job|curriculum|cv|resume|beca|credito|prestamo|loan|visa|cita|reserva\w*|mesa|table|resena|review|promocion|foto|photo|comida|pizza|food)\b/;
const SU_SOLICITUD=/\b(?:mi|la|esa|my|the) (?:solicitud|request)\b|\b(?:una|a) (?:solicitud|request) (?:publicada|abierta|posted|open|up)\b|\b(?:lo que|what) (?:yo |i )?(?:publique|puse|posted|pedi)\b/;
const LO_CONSEGUI=/\b(?:(?:ya )?(?:lo |la )?(?:consegui|encontre|contrate|resolvi|halle)|(?:i )?(?:already )?(?:found|hired|got) (?:someone|somebody|one|a|the)|ya me (?:lo |la )?(?:hicieron|arreglaron|resolvieron))\b/;

// ---- Their password
const CLAVE=/\b(?:clave|contrasen(?:a|ia)|password)\b/;
const FALLA=/\b(?:no (?:me )?(?:sirve|funciona|acepta|agarra|deja|entra|reconoce|la acepta|la reconoce)|olvid\w*|no (?:me )?(?:acuerdo|recuerdo|se)\b|incorrect\w*|equivocad\w*|mala?|perdi|no puedo entrar|cant (?:log|sign|get) in|cambi\w*|recuper\w*|restablec\w*|reset\w*|doesnt work|not working|wont work|isnt working|wrong|forgot\w*|dont (?:remember|know)|lost|change|invalid\w*)\b/;
/** The key of something else. */
const OTRA_CLAVE=/\b(?:wi ?fi|internet|router|alarma\w*|alarm|banco|bank|bac|bcr|sinpe|tarjeta|card|cajero|celular|cel|telefono|phone|iphone|android|compu\w*|computer|laptop|tablet|porton\w*|gate|puerta|door|cerradura|lock|candado|caja fuerte|safe|garage|garaje|carro|car|facebook|face|instagram|whatsapp|gmail|hotmail|netflix|icloud|windows|excel|pdf|hacienda|ccss|caja|control|remote|camaras?|cameras?|casa|house|oficina|office)\b/;
const NO_LLEGA=/\b(?:no (?:me )?(?:ha |han )?(?:lleg|aparec|cae|cay|mand|entr)\w*|nunca (?:me )?lleg\w*|nada|nothing|never|no e ?mail|(?:doesnt|didnt|hasnt|havent|not|isnt|wont) (?:\w+ )?(?:come|came|arriv\w*|get\w*|receiv\w*|show\w*|coming))\b/;
const CODIGO=/\b(?:codigo|code)\b/;
const PUSO_CORREO=/\b(?:puse|meti|escribi|digite|ingrese|entered|typed|put) (?:in )?(?:el|mi|my|the) (?:correo|e ?mail)\b/;

// ---- Somebody kept their money
const ENGANO=/\b(?:(?:me|nos) (?:estaf\w*|timaron|timo|enganaron|engano|vieron la cara|tumbaron)|(?:i |we )?(?:was |were |got |been |have been )(?:scammed|ripped off|cheated|conned)|scammed (?:me|us)|ripped (?:me|us) off)\b/;
const DINERO='(?:(?:el|la|mi|los|un|the|my|our|half the) )?(?:adelanto|anticipo|deposito|plata|dinero|reales|platica|cincuenta|mitad|deposit|money|down payment|cash)';
const SE_LO_LLEVO=new RegExp(`\\b(?:se (?:me )?(?:llevo|llevaron|fue|fueron|robo|robaron|dejo|dejaron|perdio|quedo|quedaron|desaparecio)(?: con)?|agarro|agarraron|cogio|cobro|recibio|me robo|me robaron|ran off with|took off with|left with|disappeared with|vanished with|stole|kept|took) ${DINERO}\\b`);
/** «La señora que contraté me robó»: whoever they hired. */
const LO_CONTRATE=/\b(?:contrate|por aqui|de aqui|en esta pagina|en contratacr|hired|from here|on here|on this site)\b.*\b(?:me|nos) (?:robo|robaron)\b|\b(?:me|nos) (?:robo|robaron)\b.*\b(?:contrate|por aqui|de aqui)\b|\b(?:hired|from here)\b.*\b(?:stole|robbed)\b/;
const ABOGADO=/\b(?:abogad\w*|lawyers?|attorney|demand\w*|sue)\b/;
const PRUEBAS=/\b(?:tengo|guarde|i have|i kept|ive got)\b.*\b(?:mensajes|chats?|comprobantes?|recibos?|pruebas?|capturas?|audios?|numero|contrato|messages|receipts?|proof|screenshots?|number)\b/;
const BORRAR_PERFIL=/\b(?:borr\w*|elimin\w*|delete|remove)\b (?:mi |my )(?:perfil|profile|usuario|user)\b/;
const DEVOLVER=/\b(?:devuel\w*|devolv\w*|recuper\w*|reembols\w*|refund\w*|(?:get|give) (?:it|me|my|them|the)\b.*\bback|money back|responden por)\b/;

// ---- Paying, and what comes with it
const NO_ES_DEL_TRABAJO=/\b(?:luz|agua|marchamo|recibos?|impuestos?|iva|multa|ccss|caja|cuotas?|prestamo|planilla|bills?|tax(?:es)?|rent|alquiler|bus|peaje|electric\w*|internet|municipal\w*|banco|hipoteca|mortgage|empleados?|cliente|clientes|client|clients|aguinaldo|salario|primer[oa]?|segund[oa]|tercer[oa]?|first|second|third|hotel|entrada)\b/;
const COMO_PAGO=/\b(?:como|donde|cuando|a quien|how|where|when|who)\b(?: \w+){0,3} (?:pago|paga|pagar|pagarle|pagarles|pagamos|pay)(?: (?:a |al |a la )?(?:el|ella|ellos|le|him|her|them|eso|esto|it|for it|the \w+|senor\w*|trabajo|por aqui|aqui|here|ese|entonces|then))*$/;
const ADELANTADO=/^(?:(?:y|and|pero|ok) )*(?:tengo que|hay que|debo|puedo|es normal|se paga|le pago|me (?:piden?|cobran?)|pago|do i|should i|is it (?:normal|ok)|can i|do they).*\b(?:adelantado|adelanto|anticipo|por adelantado|upfront|up front|in advance|deposit|la mitad|half)\b|\b(?:pago|plata|dinero|pagar|pay|money)\b.*\b(?:antes o (?:despues|al final)|al (?:final|terminar)|before or after|when (?:its|it is|hes|they are) (?:done|finished)|at the end)\b/;
const QUIEN_RESPONDE=/\b(?:sale?|queda|salga|quede|goes|does it|go) (?:mal\w*|wrong|badly)\b/;
const GUARDA_LA_PLATA=/\b(?:contratacr|ustedes|you(?: guys)?|la (?:pagina|app)|the (?:site|app)) (?:me |le |nos )?(?:guard\w*|retien\w*|tien\w*|hold|holds|keep|keeps|protect\w*|proteg\w*|devuelv\w*|refund\w*)(?: \w+){0,2} (?:plata|dinero|pago|money|payments?|deposit)\b/;
const GARANTIA=/\b(?:garantias?|warrant(?:y|ies)|guarantees?|guaranteed|garantizan?)\b/;
const SEGURO=/\b(?:tienen?|traen?|hay|incluye\w*|cuentan? con|have|has|is there|carry) (?:un |algun |any |an )?(?:seguro|insurance)\b|\b(?:asegurad[oa]s|insured)\b|\bsi (?:se|alguien se) (?:accident|lastim|golpe|cae|cay|quiebr)\w*|\b(?:gets?|is) (?:hurt|injured)\b/;
const CONTRATO=/\b(?:(?:hacen|hay|firm\w*|dan|hago|se hace|hacer|sign|is there|need|do we|do they|give) (?:\w+ ){0,3}(?:contrato|contract))\b/;
const DE_ESO=/seguros|abogad|legal|notari|contab/i;

const CUENTA='/dashboard/profesional?tab=cuenta',MIAS='/dashboard/profesional?tab=sent_projects';
type Clave='sin_avance'|'escribales'|'ver_solicitud'|'ya_consegui'|'clave'|'no_llega'|'a_soporte'|'con_google'|'no_recuerda'|'que_se_borra'|'resenas_al_borrar'|'resenas_mias'|'sin_vuelta'|'sin_entrar'|'reclamo_quien'|'adelantado'|'garantia'|'seguro'|'contrato'|'de_cual';
export function lo(clave:Clave,l:'es'|'en',q:Quien):Respuesta{
 const en=l==='en',p=prefijoDeIdioma(l),da=(es:string,ingles:string,href?:string,ctaEs?:string,ctaEn?:string):Respuesta=>({kind:'answer',text:en?ingles:es,...(href?{href:`${p}${href}`,ctaLabel:(en?ctaEn:ctaEs)!}:{})});
 const mias=(es:string,ingles:string)=>da(es,ingles,MIAS,'Ver mis solicitudes','See my requests'),soporte=(es:string,ingles:string)=>da(es,ingles,'/soporte','Ir a soporte','Go to support');
 switch(clave){
  case 'sin_avance':return mias('En Mis solicitudes, revise si le llegó alguna propuesta. Si no, toque "Editar" para dar más detalles o poner toda la provincia en vez de un cantón. También puede escribirles usted: dígame el servicio y la zona y le muestro opciones. Si ya no la necesita, la cierra en los tres puntos, con "Cerrar solicitud".','In My requests, check whether a proposal arrived. If not, tap "Edit" to add details or choose the whole province instead of one canton. You can also write to them yourself: tell me the service and the area and I will show you options. If you no longer need it, close it from the three dots, with "Close request".');
  case 'escribales':return mias('Lo más rápido es que usted les escriba. Dígame qué servicio necesita y en qué zona, y le muestro a quién contactar. Su solicitud sigue en Mis solicitudes mientras tanto.','The fastest way is to write to them yourself. Tell me the service you need and the area, and I will show you who to contact. Your request stays in My requests meanwhile.');
  case 'ver_solicitud':return mias('Está en Mis solicitudes: ahí ve las propuestas que le lleguen y puede editarla o cerrarla.','It is in My requests: there you see the proposals you get, and you can edit it or close it.');
  case 'ya_consegui':return mias('Qué bueno. En Mis solicitudes, abra la suya: si fue con una de las propuestas, toque "Elegir a este profesional"; si fue por otro lado, toque los tres puntos y elija "Cerrar solicitud".','Good to hear. In My requests, open yours: if it was one of the proposals, tap "Choose this professional"; if it was somewhere else, tap the three dots and choose "Close request".');
  case 'clave':return q.sesion?da('Su contraseña se cambia en Cuenta y seguridad, en "Cambiar contraseña". Si no recuerda la actual, ahí mismo pide un enlace por correo. No la escriba aquí.','You change your password in Account & security, under "Change password". If you do not remember the current one, you can ask for a link by email right there. Do not write it here.',CUENTA,'Ir a mi cuenta','Open my account')
   :da('Escriba su correo en esta página y le enviamos un enlace para poner una contraseña nueva. Si entró con Google o con Apple, use ese mismo botón: no necesita contraseña. No la escriba aquí.','Enter your email on this page and we send you a link to set a new password. If you signed in with Google or Apple, use that same button: you do not need a password. Do not write it here.','/olvide-contrasena','Recuperar contraseña','Reset password');
  case 'no_llega':return soporte('Revise la carpeta de correo no deseado y que haya escrito el mismo correo con el que se registró. Si creó la cuenta con Google o con Apple, entre con ese botón: no usa contraseña. Si sigue sin llegarle, escriba a soporte.','Check your spam folder and that you entered the same email you signed up with. If you created the account with Google or Apple, sign in with that button: it uses no password. If it still does not arrive, write to support.');
  case 'a_soporte':return soporte('Si tampoco está en el correo no deseado, escriba a soporte con el correo que usa para entrar: ahí revisan su cuenta. No escriba su contraseña.','If it is not in your spam folder either, write to support with the email you use to sign in: they look into your account there. Do not write your password.');
  case 'con_google':return q.sesion?da('Si entra con Google o con Apple, no usa contraseña en ContrataCR: se administra en su cuenta de Google o de Apple.','If you sign in with Google or Apple, you use no password on ContrataCR: it is managed in your Google or Apple account.',CUENTA,'Ir a mi cuenta','Open my account'):da('Entonces entre con el botón de Google o de Apple, el mismo que usó la primera vez: así no necesita contraseña.','Then sign in with the Google or Apple button, the same one you used the first time: that way you need no password.','/login','Iniciar sesión','Sign in');
  case 'no_recuerda':return q.sesion?da('En "Cambiar contraseña", toque "No recuerdo mi contraseña actual" y le enviamos un enlace a su correo para poner una nueva.','Under "Change password", tap "I don\'t remember my current password" and we send a link to your email to set a new one.',CUENTA,'Ir a mi cuenta','Open my account'):lo('clave',l,q);
  case 'que_se_borra':return da('Sí: se borran su perfil, sus solicitudes, sus mensajes y sus fotos, y la cuenta no se puede recuperar. Las reseñas que dejó en páginas de negocios pueden seguir publicadas; si quiere que las quitemos, pídalo en soporte.','Yes: your profile, your requests, your messages and your photos are removed, and the account cannot be recovered. Reviews you left on business pages may stay published; if you want them taken down, ask support.',CUENTA,'Ir a mi cuenta','Open my account');
  case 'resenas_al_borrar':return soporte('Las reseñas que dejó en páginas de negocios pueden seguir publicadas, con el nombre que mostraban, después de eliminar la cuenta. Si quiere que las quitemos, pídalo en soporte.','Reviews you left on business pages may stay published, with the name they showed, after you delete the account. If you want them taken down, ask support.');
  case 'resenas_mias':return da('Sí: las reseñas de su perfil profesional se borran con él, y la cuenta no se puede recuperar. Si solo quiere una pausa, "Deshabilitar cuenta" oculta el perfil y lo conserva.','Yes: the reviews on your professional profile are deleted with it, and the account cannot be recovered. If you only want a break, "Disable account" hides the profile and keeps it.',CUENTA,'Ir a mi cuenta','Open my account');
  case 'sin_vuelta':return da('Una vez eliminada, la cuenta no se puede recuperar. Si tiene dudas, elija "Deshabilitar cuenta": su perfil queda oculto y se reactiva cuando vuelva a iniciar sesión.','Once deleted, the account cannot be recovered. If you are not sure, choose "Disable account": your profile is hidden and comes back when you sign in again.',CUENTA,'Ir a mi cuenta','Open my account');
  case 'sin_entrar':return soporte('Si no puede entrar, primero recupere la contraseña con "¿Olvidó su contraseña?" al iniciar sesión. Si tampoco puede, escriba a soporte y le ayudan con la cuenta.','If you cannot sign in, first reset it with "Forgot your password?" when signing in. If that does not work either, write to support and they help you with the account.');
  case 'reclamo_quien':return soporte('Abra el perfil de esa persona, toque los tres puntos y elija "Reportar": es confidencial y el equipo lo revisa. Si no encuentra el perfil, cuente en soporte quién fue, cuándo y qué pasó. Guarde los mensajes y el comprobante; si fue una estafa, puede denunciarla ante el OIJ.','Open that person\'s profile, tap the three dots and choose "Report": it is confidential and the team reviews it. If you cannot find the profile, tell support who it was, when and what happened. Keep the messages and the proof of payment; if it was a scam, you can file a complaint with the OIJ (the judicial police).');
  case 'adelantado':return da('Eso lo acuerda directamente con quien hace el trabajo. No pague todo por adelantado, y deje por escrito cuánto da, para qué y cuándo paga el resto. ContrataCR no recibe ni guarda el dinero.','You agree that directly with whoever does the work. Do not pay everything up front, and put in writing how much you give, what for and when you pay the rest. ContrataCR does not take or hold the money.');
  case 'garantia':return da('La garantía la da quien hace el trabajo y se acuerda directamente: pídala por escrito, con el plazo y lo que cubre. ContrataCR no garantiza el resultado.','The warranty comes from whoever does the work and you agree it directly: ask for it in writing, with how long it lasts and what it covers. ContrataCR does not guarantee the result.');
  case 'seguro':return da('ContrataCR no incluye un seguro ni comprueba si cada quien tiene. Antes de contratar, pregúntele si tiene seguro, pídale el comprobante y acuerden por escrito quién responde si pasa algo.','ContrataCR does not include insurance or check whether each one has it. Before hiring, ask if they are insured, ask to see the proof, and agree in writing who is responsible if something happens.');
  case 'contrato':return da('El acuerdo es directamente entre usted y quien hace el trabajo; ContrataCR no hace el contrato. Déjelo por escrito: qué incluye, el precio, los plazos y cómo se paga.','The agreement is directly between you and whoever does the work; ContrataCR does not make the contract. Put it in writing: what it includes, the price, the dates and how it is paid.');
  case 'de_cual':return da('¿De cuál quiere saber más? Toque un nombre de la lista o dígame "el primero".','Which one would you like to know more about? Tap a name on the list or tell me "the first one".');
 }
}

type Documento='cotizacion'|'cv'|'carta';
type DelDocumento='mandar'|'descargar'|'guardada'|'cambiar'|'gratis'|'cuenta'|'abrir';
/** What is asked of the document, by its words: the first that fits. */
const DEL_DOCUMENTO:[RegExp,DelDocumento][]=[
 [/\b(?:gratis|gratuit[oa]|free|cuesta|costo|vale|cobran|(?:hay que|tengo que) pagar|cost|pay)\b/,'gratis'],
 [/\b(?:cuenta|registrar\w*|account|sign up|log in|perfil|profile)\b/,'cuenta'],
 [/\b(?:pdf|descarg\w*|baj(?:o|a|ar|arla|arlo|arme)|imprim\w*|download\w*|print\w*|word)\b/,'descargar'],
 [/\b(?:cambi\w*|edit\w*|corrig\w*|correg\w*|corrij\w*|modific\w*|actualiz\w*|change|fix|update)\b/,'cambiar'],
 [/\b(?:mand\w*|envi\w*|compart\w*|whatsapp|(?:le |les )?lleg\w*|send|share|e ?mail|reciben?|gets? (?:it|this))\b/,'mandar'],
 [/\b(?:qued\w*|guard\w*|encuentr\w*|hallo|sav(?:e|ed|es)|find|stored?|ver|veo)\b/,'guardada'],
 [/\b(?:hago|hace|hacer\w*|llen\w*|uso|empiezo|abr\w*|start|use|fill|open|works?|do it)\b/,'abrir'],
];
/** A question even without its marks; «le hago un descuento» and «la tercera va por mi cuenta» are more of the document. */
const DEL_HILO=/^(?:(?:y|e|and|pero|but|ok|bueno|entonces|then|so|despues|luego|ah|oh|gracias|thanks|tambien|also) )*(?:como|donde|cuando|cuanto|que|cual|es gratis|hay que|tengo que|necesito cuenta|(?:la |lo |me la |me lo |se la |se lo |le )?(?:puedo|puede|podria)|(?:le|les|se|me) (?:llega|manda|envia|guarda|queda|borra|cobran)|queda|how|where|when|what|which|can|could|do|does|is|are|will|should|it (?:is|gets|goes))\b/;
const DICTADO=/\d|\b(?:descuento|discount|iva|vat|adelanto|deposit)\b/;
const NOMBRA:Record<Documento,RegExp>={cotizacion:/\b(?:cotiz\w*|proforma|presupuesto|quotes?|estimates?)\b/,cv:/\b(?:cv|curric\w*|hoja de vida|resumes?)\b/,carta:/\b(?:cartas?|letters?)\b/};
function delDocumento(d:Documento,que:DelDocumento,l:'es'|'en',q:Quien):Respuesta{
 const en=l==='en',p=prefijoDeIdioma(l),nuevo=que==='gratis'||que==='cuenta'||que==='descargar'||que==='mandar'||que==='abrir';
 const ruta=d==='cotizacion'?que==='guardada'&&q.profesional?'/dashboard/profesional?tab=quotes':'/cotizar':d==='cv'?nuevo?'/dashboard/profesional?tab=cv&nuevo=1':'/dashboard/profesional?tab=cv':nuevo?'/dashboard/profesional?tab=carta&nuevo=1':'/dashboard/profesional?tab=carta';
 const cta=d==='cotizacion'?en?'Open Quotes':'Ir a Cotizaciones':d==='cv'?en?'Open my resume':'Ir a mi currículum':en?'Open my letter':'Ir a mi carta';
 const perfil=q.profesional?'':en?' Saving it needs a professional profile, which is free.':' Para guardarla necesita un perfil profesional, que es gratis.',cuenta=q.sesion?'':en?' You need an account; it is free.':' Necesita una cuenta; es gratis.';
 const t:Record<Documento,Record<DelDocumento,[string,string]>>={
  cotizacion:{
   mandar:[`La envía usted: al terminarla en Cotizaciones, descárguela en PDF y mándela por WhatsApp o por correo; en el teléfono también sale "Compartir". Al cliente no le llega sola.${perfil}`,`You send it: when you finish it in Quotes, download the PDF and send it by WhatsApp or email; on a phone there is also a "Share" button. It does not reach the client by itself.${perfil}`],
   descargar:[`Sí: al terminarla en Cotizaciones, toque "Descargar PDF".${perfil}`,`Yes: when you finish it in Quotes, tap "Download PDF".${perfil}`],
   guardada:[`Queda en Cotizaciones, en su panel.${perfil}`,`It stays in Quotes, in your panel.${perfil}`],
   cambiar:['Antes de crearla en Cotizaciones puede corregir lo que quiera. Si ya la creó, ábrala y use "Duplicar y editar".','Before you create it in Quotes you can correct anything. If you already created it, open it and use "Duplicate and edit".'],
   gratis:[`Sí, hacer cotizaciones en Cotizaciones es gratis.${perfil}`,`Yes, making quotes in Quotes is free.${perfil}`],
   cuenta:['Puede llenarla sin cuenta en Cotizaciones. Para guardarla y enviarla necesita un perfil profesional, que es gratis.','You can fill it in without an account in Quotes. To save it and send it you need a professional profile, which is free.'],
   abrir:['En Cotizaciones escribe el cliente, los trabajos y los precios, y la revisa antes de crearla.','In Quotes you enter the client, the work and the prices, and review it before creating it.'],
  },
  cv:{
   mandar:[`Al terminarlo en Currículum, descárguelo en PDF y adjúntelo al correo o al WhatsApp. Si el empleo está en ContrataCR, lo elige al tocar "Postularme".${cuenta}`,`When you finish it in Resume, download the PDF and attach it to an email or a WhatsApp message. If the job is on ContrataCR, you choose it when you tap "Apply".${cuenta}`],
   descargar:[`Al terminarlo en Currículum, toque "Descargar PDF".${cuenta}`,`When you finish it in Resume, tap "Download PDF".${cuenta}`],
   guardada:[`Queda en su cuenta, en Currículum.${cuenta}`,`It stays in your account, in Resume.${cuenta}`],
   cambiar:[`Sí. Queda en su cuenta, en Currículum: ábralo y cámbielo cuando quiera.${cuenta}`,`Yes. It stays in your account, in Resume: open it and change it whenever you want.${cuenta}`],
   gratis:[`Sí, hacer su Currículum aquí es gratis.${cuenta}`,`Yes, making your resume here is free.${cuenta}`],
   cuenta:['Sí, para guardar su Currículum necesita una cuenta. Es gratis.','Yes, to save your resume you need an account. It is free.'],
   abrir:[`En Currículum lo llena paso a paso o sube uno que ya tenga.${cuenta}`,`In Resume you fill it in step by step or upload one you have.${cuenta}`],
  },
  carta:{
   mandar:[`Al terminar su carta, descárguela en PDF y adjúntela al correo o al WhatsApp. Si el empleo está en ContrataCR, la agrega al tocar "Postularme".${cuenta}`,`When you finish your letter, download the PDF and attach it to an email or a WhatsApp message. If the job is on ContrataCR, you add it when you tap "Apply".${cuenta}`],
   descargar:[`Al terminar su carta, toque "Descargar PDF".${cuenta}`,`When you finish your letter, tap "Download PDF".${cuenta}`],
   guardada:[`Queda en su cuenta, en Carta de presentación.${cuenta}`,`It stays in your account, in Cover letter.${cuenta}`],
   cambiar:[`Sí. Su carta queda en su cuenta: ábrala y cámbiela cuando quiera.${cuenta}`,`Yes. Your letter stays in your account: open it and change it whenever you want.${cuenta}`],
   gratis:[`Sí, hacer su carta aquí es gratis.${cuenta}`,`Yes, making your letter here is free.${cuenta}`],
   cuenta:['Sí, para guardar su carta necesita una cuenta. Es gratis.','Yes, to save your letter you need an account. It is free.'],
   abrir:[`En Carta de presentación la llena paso a paso.${cuenta}`,`In Cover letter you fill it in step by step.${cuenta}`],
  },
 };
 return {kind:'answer',text:t[d][que][en?1:0],href:`${p}${ruta}`,ctaLabel:cta};
}

export function loSuyo(text:string,o:{/** What the assistant said, oldest first. */dichos:readonly string[];memoria:Memoria|null;quien:Quien;l:'es'|'en'}):Respuesta|null{
 const {l,quien,memoria}=o;if(text.length>CORTO)return null;
 const t=fold(text),n=t.split(' ').length;if(!t)return null;
 const fijo=temaFijo(text);if(fijo&&fijo!=='limite-legal')return null;
 const da=(c:Clave)=>lo(c,l,quien),sitio=(x:Exclude<TemaDelSitio,'negocio'>)=>respuestaDelSitio(x,l,text);
 const busca=BUSCA.test(t.replace(YA_NO,' ')),hilo=busca?null:hiloDe(o.dichos),ya=(r:Respuesta)=>o.dichos.some(d=>d.startsWith(r.text.slice(0,120)));
 if(hilo==='solicitud'&&n<=14&&!/\bno (?:publique|deje|haga)\b/.test(t)){
  if(OTRA_VEZ.test(t))return sitio('republicar');
  if(solo(t,QUITAR)||DAR_DE_BAJA.test(t)||YA_NO.test(t)&&n<=8)return sitio('cerrar');
  if(LO_CONSEGUI.test(t))return da('ya_consegui');
  if(EDITAR.test(t)&&!CLAVE.test(t))return sitio('editar_solicitud');
  if(QUE_HAGO.test(t)||n<=9&&(CUANDO.test(t)&&!/\b(?:abr\w*|open|para (?:el|la|este)|cambio|(?:es|seria) (?:el|para))\b/.test(t)||SIN_RESPUESTA.test(t))){const r=da('sin_avance');return ya(r)?da('escribales'):r;}
  if(asiente(text)||PREGUNTA.test(t)&&VER.test(t)&&n<=8&&!certezaDe(text,l))return da('ver_solicitud');
 }
 if(hilo==='clave'&&n<=16&&!OTRA_CLAVE.test(t)){
  if(/\b(?:google|apple|facebook)\b/.test(t))return da('con_google');
  if(/\b(?:cual|que|which|what) (?:correo|e ?mail)\b/.test(t))return sitio('correo_olvidado');
  if(NO_LLEGA.test(t)||/\b(?:donde|a cual|a que|where)\b.*\b(?:lleg\w*|mand\w*|sent|go|correo|e ?mail)\b/.test(t)||n<=9&&/\b(?:ya (?:lo |la )?(?:hice|intente|probe|puse|pedi)|sigue|igual|tried|still|same)\b/.test(t)){if(CODIGO.test(t)&&!ya(sitio('codigo')))return sitio('codigo');return ya(da('no_llega'))||ya(sitio('codigo'))?da('a_soporte'):da('no_llega');}
  if(n<=10&&(FALLA.test(t)||/\b(?:vieja|actual|anterior|de antes|tampoco|old|current|neither)\b/.test(t)))return da('no_recuerda');
  if(asiente(text))return da('clave');
 }
 if(hilo==='eliminar'&&n<=14){
  if(/\b(?:resenas?|reviews?|comentarios?|comments)\b/.test(t))return da(/\b(?:me (?:dejaron|han dejado|hicieron|pusieron|escribieron)|que tengo|mis clientes|i (?:got|have|received)|left me|my (?:clients|customers))\b/.test(t)?'resenas_mias':'resenas_al_borrar');
  if(/\b(?:arrepient\w*|deshac\w*|deshacer|recuper\w*|vuelv\w*|volver|undo|back|again|change my mind|reactiv\w*|temporal\w*|pausa|temporar\w*)\b/.test(t))return da('sin_vuelta');
  if(/\b(?:no puedo entrar|no me deja entrar|cant (?:log|sign|get) in)\b/.test(t))return da('sin_entrar');
  if(PREGUNTA.test(t)&&/\b(?:tod[oa]s?|borr\w*|elimin\w*|pierd\w*|pasa|mensajes|fotos|solicitudes|datos|everything|delet\w*|lose|lost|erased?|happens|data|photos|messages|requests)\b/.test(t))return da('que_se_borra');
  if(asiente(text))return sitio('eliminar_cuenta');
 }
 if(hilo==='reclamo'&&n<=16&&!ABOGADO.test(t)){
  if(DEVOLVER.test(t))return sitio('no_llego_y_cobro');
  if(!lugarSuelto(t)&&(QUE_HAGO.test(t)||/\b(?:report\w*|denunci\w*|quejar\w*|complain\w*)\b/.test(t)||ENGANO.test(t)||SE_LO_LLEVO.test(t)||PRUEBAS.test(t)||asiente(text)
   ||/^(?:(?:y|and|pero|but|es que|si|yes) )*(?:fue|era|by|it was|he|she|was|un|una|a|an|el|la|the|se|me|le|no|nunca|ya|hace|ayer|yesterday|last|from|de aqui|por|pague|i paid|contrate|i hired|never|they|ellos)\b/.test(t)&&!/\?\s*$/.test(text)))return da('reclamo_quien');
 }
 if((hilo==='cotizacion'||hilo==='cv'||hilo==='carta')&&n<=12&&!/\d{3}/.test(t)){
  const otro=(Object.keys(NOMBRA) as Documento[]).find(x=>NOMBRA[x].test(t));
  if((!otro||otro===hilo)&&(DEL_HILO.test(t)||/\?\s*$/.test(text))&&!DICTADO.test(t)&&!/\b(?:cuanto (?:le |les )?cobr\w*|hay|quien|who)\b/.test(t)){
   const que=DEL_DOCUMENTO.find(([r])=>r.test(t))?.[1];
   // «¿Cuánto cuesta un plomero?» names something else.
   if(que&&!(que==='gratis'&&certezaDe(text,l)))return delDocumento(hilo,que,l,quien);
  }
  if(asiente(text))return delDocumento(hilo,'abrir',l,quien);
 }
 if(SU_SOLICITUD.test(t)&&/\b(?:ya no (?:me (?:sirve|interesa|hace falta)|la (?:ocupo|necesito|quiero))|(?:dont|no longer) need)\b/.test(t)&&!EN_OTRO_LADO.test(t)&&n<=14)return sitio('cerrar');
 if(BORRAR_PERFIL.test(t)&&!/\b(?:facebook|instagram|tiktok|banco|bank|google|linkedin|foto|photo)\b/.test(t)&&n<=10)return sitio('eliminar_cuenta');
 if(LO_CONSEGUI.test(t)&&SU_SOLICITUD.test(t)&&!EN_OTRO_LADO.test(t))return da('ya_consegui');
 if(busca)return null;
 // A first message, or one that leaves what came before.
 if(CLAVE.test(t)&&FALLA.test(t)&&!OTRA_CLAVE.test(t)&&n<=16)return da(/\b(?:correo|e ?mail|enlace|link)\b/.test(t)&&NO_LLEGA.test(t)?'no_llega':'clave');
 if(PUSO_CORREO.test(t)&&NO_LLEGA.test(t))return CODIGO.test(t)?sitio('codigo'):da('no_llega');
 if(/^(?:(?:quiero|como|puedo|i want to|how do i|can i) )*(?:report\w*|denunci\w*)\b/.test(t)&&!ABOGADO.test(t)&&ENGANO.test(t))return da('reclamo_quien');
 if((ENGANO.test(t)||SE_LO_LLEVO.test(t)||LO_CONTRATE.test(t))&&!ABOGADO.test(t)&&!/\b(?:como (?:evito|se)|how (?:do i|to) avoid|si me|if i|banco|bank|tarjeta|card|sinpe|carro|celular|casa|lote|patron|jefe|boss)\b/.test(t))return sitio('no_llego_y_cobro');
 if(!EN_OTRO_LADO.test(t)){
  if(PEDI.test(t)&&SIN_RESPUESTA.test(t))return da('sin_avance');
  if(SU_SOLICITUD.test(t)&&n<=8&&/\b(?:no (?:me )?(?:aparece|sale|la veo|la encuentro)|cant (?:see|find)|not showing|doesnt (?:show|appear))\b/.test(t))return da('ver_solicitud');
  if(SU_SOLICITUD.test(t)&&/^(?:(?:y|and|hola|hi|ok) )*(?:(?:quiero|quisiera|puedo|como|donde|how|where|can i|i want to|do i|i) )+(?:puedo |do i |can i |to )*(?:ver|veo|encuentro|esta|reviso|see|find|check)\b/.test(t)&&n<=10)return da('ver_solicitud');
 }
 return delPago(text,t,n,o);
}
/** «En Heredia», after a complaint: only where. */
const lugarSuelto=(t:string)=>/^(?:en|in) \w+(?: \w+)?$/.test(t);

function delPago(text:string,t:string,n:number,{l,quien,memoria,dichos}:{dichos:readonly string[];memoria:Memoria|null;quien:Quien;l:'es'|'en'}):Respuesta|null{
 if(n>16||NO_ES_DEL_TRABAJO.test(t))return null;
 if(COMO_PAGO.test(t)&&(temaDeContratacr(text)===null||!!memoria?.items.length&&!/\b(?:aqui|here)\b/.test(t))||GUARDA_LA_PLATA.test(t))return respuestaDelSitio('pago',l);
 if(ADELANTADO.test(t)&&!/\d/.test(t)&&!['cotizacion'].includes(hiloDe(dichos)??''))return lo('adelantado',l,quien);
 // The rest only means that with somebody in view: «¿hay garantía?» about nobody has its own answer.
 if(memoria?.tool!=='buscar_opciones'||!(PREGUNTA.test(t)||/^(?:(?:y|and|pero|but) )*(?:si|if|what if|que pasa si) /.test(t)||/\?\s*$/.test(text)))return null;
 if(GARANTIA.test(t)&&!/\b(?:en|under) (?:garantia|warranty)\b/.test(t)&&n<=10&&!/\b(?:algun[oa]?s?|cual(?:es)?|quien(?:es)?|any|which|who|one|con|with)\b/.test(t))return lo('garantia',l,quien);
 if(QUIEN_RESPONDE.test(t)&&n<=12)return lo('garantia',l,quien);
 if(DE_ESO.test(memoria.input.que??''))return null;
 if(SEGURO.test(t))return lo('seguro',l,quien);
 if(CONTRATO.test(t)&&n<=10)return lo('contrato',l,quien);
 return null;
}

/** «Sí», after a list and with nothing asked: of which one. */
export function siSinPregunta(text:string,dichos:readonly string[],m:Memoria|null,l:'es'|'en'):AsistenteReply|null{
 if(!m?.items.length||!asiente(text)||/\?|solicitud|\brequest/i.test(dichos.at(-1)??''))return null;
 const una=m.items.length===1?m.items[0]!.title:'';
 if(una)return {kind:'question',text:l==='en'?`Would you like to know more about ${una}?`:`¿Quiere saber más de ${una}?`,chips:[{label:una,text:una}]};
 return {kind:'question',text:lo('de_cual',l,{sesion:false,profesional:false}).text,chips:m.items.slice(0,5).map(x=>({label:x.title,text:x.title}))};
}

const EVENTO=/\b(?:boda|matrimonio|fiesta|evento|cumple\w*|quince ?anos|quinceanos|quinceanera|bautizo|graduacion|baby shower|aniversario|rezo|animacion|catering|dj|discomovil|payas\w*|wedding|party|event|birthday|graduation|anniversary|reception)\b/;
const MOBILIARIO=/\b(?:sillas?(?: y mesas?)?|mesas?(?: y sillas?)?|sillas? plasticas?|manteles?|manteleria|toldos?|carpas?|(?:folding )?chairs?(?: and tables?)?|tables?(?: and chairs?)?|tablecloths?|tents?|canop(?:y|ies))\b/;
/** «También ocupo sillas», for a party: they are rented. The text with that in place of the furniture, or the same one. */
export function mobiliarioDelEvento(text:string,antes:readonly string[],l:'es'|'en',/** What is on screen: more of the same is one more detail. */que=''):string{
 if(text.length>CORTO||/mobiliario|furniture rental/i.test(que))return text;
 const t=fold(text);
 if(!MOBILIARIO.test(t)||!(EVENTO.test(t)||antes.slice(-3).some(x=>EVENTO.test(fold(x))))||/\b(?:tapiz\w*|repar\w*|arregl\w*|pint\w*|barniz\w*|upholster\w*|repair\w*|fix\w*|compr\w*|buy|madera|reserv\w*|apart\w*|book\w*|restaurante?|ruedas|oficina|office|mesas? de|decor\w*|\d+ mil)\b/.test(t))return text;
 // Only the furniture and the words around it: «mesas para 40 personas, y que sirvan» says more.
 const donde=lugarEnFrase(text)?.frase??'',resto=(donde?` ${t} `.replace(` ${donde} `,' ').trim():t).replace(new RegExp(MOBILIARIO.source,'g'),' ').split(' ').filter(w=>w&&!/^(?:y|e|o|and|or|tambien|ademas|also|ocupo|ocupamos|necesito|necesitamos|busco|quiero|we|i|need|want|looking|for|las|los|la|el|unas|unos|the|some|a|un|una|de|que|alquil\w*|rent\w*|hay|donde|where|can|puedo|me|se|quien|who|para|to|too|as|well|es|is|it|its|boda|fiesta|evento|wedding|party|event|\d+|plasticas?|folding|personas|people|como|alquiler)$/.test(w));
 return resto.length>1?text:`${l==='en'?'event furniture rental':'ocupo alquiler de mobiliario'}${donde?` ${donde}`:''}`;
}
