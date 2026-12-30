import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {palabras} from '@/lib/asistente/plegar';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {loNombrado} from '@/lib/asistente/evidencia';
import {certezaDe} from '@/lib/asistente/objetivo';
import {delSitio} from '@/lib/asistente/sobre-el-sitio';
import {lo} from '@/lib/asistente/temas';
import {SI_REVISAN,temaDeCuenta} from '@/lib/asistente/limites';
import type {Clave} from '@/lib/asistente/temas';

/**
 * WHAT THE CHAT IS ABOUT WHEN IT IS NOT A SEARCH (25-Dec-2026, round 47). The last answers say which thing of the site is open (their job post, an
 * application, their business, a request, the code that did not arrive, a scam, their details) and the message is read inside it by what it asks:
 * how THEY are contacted, how long until it shows, it is not there, take it down, it was typed wrong, is it real, what now, only in that area.
 * Topic by question gives the answer; what is in neither goes on to the rest. An answer about something general (the cost, the phone, «I did not
 * get that») does not end the topic; a list does. Rules only, pure.
 */
const fold=unaVezPorTexto((t:string)=>palabras(t).replace(/\bq\b/g,'que'),200);
export type Tema='verificacion'|'robo'|'cotizacion'|'bloqueada'|'pasar_pro'|'avisos'|'mal_hecho'|'resena'|'en_uso'|'estafa'|'empleo'|'postulacion'|'negocio'|'solicitud'|'registro_correo'|'reclamo'|'datos'|'sin_respuesta'|'eliminar'|/** A review they wrote themselves. */'resena_mia'|/** Whether who is listed here can be trusted. */'confianza'|/** How the results are ordered, and what is paid. */'orden';
const TEMAS:[Tema,RegExp][]=[
 ['eliminar',/"Eliminar cuenta"|"Delete account"|la cuenta no se puede recuperar|the account cannot be recovered/],
 ['verificacion',/Verificación de identidad|Identity verification/],
 ['mal_hecho',/^(?:Escríbale qué quedó mal|Write to them saying what)/],
 ['orden',/^(?:Nadie puede pagar para salir|Nobody can pay to show|Sí ayuda\. Después de que calce|Yes, it helps\. After matching|No\. Hoy no hay planes de pago|No\. There are no paid plans)/],
 ['resena_mia',/^(?:La reseña que usted escribió|You can edit a review you wrote|Sí\. Vuelva a (?:ese perfil|la página donde)|Yes\. Go back to (?:that profile|the page where))/],
 ['confianza',/^(?:Mire las reseñas de su perfil y si tiene el sello|Look at the reviews on their profile and whether)/],
 ['resena',/^(?:Las reseñas las escriben|Reviews are written|Si es falsa u ofensiva|If it is fake or offensive)/],
 ['en_uso',/^(?:Ya hay una cuenta con ese correo|There is already an account with that email|Si alguna vez entró con el botón|If you ever signed in with)/],
 ['estafa',/^(?:Desconfíe: no pague|Be careful: do not pay|No conteste|Do not reply|Puede ser una estafa|This may be a scam|Cambie ya su contraseña|Change your password now|Hizo bien\. No conteste|You did the right thing|No le crea ni le conteste|Do not believe them)/],
 ['reclamo',/^(?:Repórtelo: en ese perfil|Report it: on that profile|Sí\. En ese perfil|Yes\. (?:On|In|Open) that)|\bOIJ\b|^Abra el perfil de esa persona|^Open that person/],
 ['registro_correo',/correo no deseado|spam folder/],
 ['empleo',/^(?:Los empleos se publican|Jobs are posted)|Publicar un empleo\.?$|Post a job\.?$|Mis empleos|My jobs/],
 ['postulacion',/"Postularme"|"Apply"/],
 ['negocio',/Registrar mi negocio"|"Register my business|nombre del negocio, qué ofrece|name of the business, what|"Ofrezco servicios"|"I offer services"|Pendiente de verificación|Pending verification/],
 ['sin_respuesta',/^(?:No lo espere más|Do not keep waiting|No tiene que esperar a uno solo|You do not have to wait)/],
 ['solicitud',/Mis solicitudes|My requests|^Publique una solicitud: usted|^Post a request: you/],
 ['datos',/Datos básicos|basic info|"Contacto"|"Contact"/],
];
/** The answers given inside a topic keep it open. */
let suyas:[string,Tema][]|null=null;
function porSuRespuesta(d:string):Tema|null{
 suyas??=(Object.entries(RESPUESTA) as [Tema,Partial<Record<Pregunta,Clave>>][]).flatMap(([t,r])=>Object.values(r).flatMap(c=>(['es','en'] as const).map(l=>[lo(c!,l,{sesion:false,profesional:false}).text.slice(0,50),t] as [string,Tema])));
 return suyas.find(([x])=>d.startsWith(x))?.[1]??null;
}
/** They answer a question about anything, and the topic goes on. */
const DE_PASO=/^(?:Con mucho gusto|You are welcome|Buscar, contactar|Searching, contacting|Actualmente buscar|(?:Currently|At the moment|Right now),? |Su teléfono se muestra|Your phone is shown|No le entendí|I did not quite|Ese dato no lo tengo|I do not have|Si ya lo hizo|If you already did|Quien le encuentre|Whoever finds you)/;
export function temaAbierto(dichos:readonly string[]):Tema|null{
 for(const d of dichos.slice(-4).reverse()){const t=porSuRespuesta(d)??TEMAS.find(([,r])=>r.test(d))?.[0];if(t)return t;if(!DE_PASO.test(d))return null;}
 return null;
}
type Pregunta='me_contactan'|'contesto'|'dura'|'no_aparece'|'quitar'|'corregir'|'es_real'|'que_hago'|'solo_ahi'|'ahi_fue'|'a_varios'|'pierdo'|'ninguno'|'usa_mio'|'denuncia'|'mover'|'volver'|'se_niega'|'es_falso'|'por_correo'|'sin_cedula'|'ya_registre'|'soy'|'otro_dato'|'nunca_yo'|'a_quien'|'ya_di'|'ya_reviso'|'revisan'|'ya_pidio';
const ELLOS='(?:llam|escrib|contact|avis|contest|respond|notific|habl|busc)';
const PREGUNTAS:[Pregunta,RegExp][]=[
 // The object is «me»: who writes to whom is what changes the answer.
 ['me_contactan',new RegExp(`\\b(?:me|nos) (?:(?:van|va|vayan|empiezan|empezaran|comienzan|empieza|pueden|puede|podran|podrian|quieren|estarian?) (?:a )?)?${ELLOS}\\w*|\\b${ELLOS}(?:arme|irme|arnos|irnos)\\b|\\bcomo (?:me )?(?:doy cuenta|entero|se si (?:alguien|me))\\b|\\b(?:call|contact|reach|write(?: to)?|text|message|e ?mail|find|whatsapp|notify|tell|let|get back to|get (?:in touch|ahold|hold) (?:with|of)) me\\b|\\b(?:si|if) (?:ya )?(?:me|they|he|she|la) (?:vieron|leyeron|saw|read)\\b|\\bhow (?:will|do|would) i (?:know|find out|hear)\\b`)],
 ['contesto',/\b(?:(?:les?|los|las|l[oa]) (?:tengo que|debo|deberia|hay que|puedo) (?:contest|respond|escrib)\w*|(?:tengo que|debo|deberia|hay que) (?:contest|respond)\w*|(?:should|do|must|can) i (?:have to |need to )?(?:answer|reply|respond|write back|call back))\b/],
 ['revisan',/\b(?:revis\w*|verific\w*|comprueb\w*|comprob\w*|piden|check\w*|verif\w*|vet|vetted|screen\w*|background|antecedentes|cedula|licencias?|ids?|identi\w*|licen[sc]e\w*|papeles|papers|titulos?)\b/],
 ['ya_pidio',/\b(?:ya (?:lo |la )?(?:pedi|solicite|reenvie)|(?:already|i) (?:asked|requested|resent))\b/],
 ['es_real',/\b(?:(?:sera |es )(?:cierto|verdad)|(?:is|was) (?:that|this|it|he|she) (?:really |even |actually )?(?:real|true|legit\w*|normal|a scam|fake|you(?: guys)?|from you|safe)|(?:es|son|sera|seria) (?:cierto|verdad|real|legal|normal|una? (?:estafa|fraude)|de verdad|de ustedes)|de verdad (?:es|son)|(?:son|era[n]?) ustedes)\b/],
 ['se_niega',/\b(?:no (?:es|fue) (?:su|culpa|problema)|(?:not|isnt) (?:his|her|their)|no (?:quiere|kiere|responde|contesta|vuelve)|wont|refus\w*|se niega|se hace el)\b/],
 ['es_falso',/\b(?:mentira|fals[oa]|invent\w*|no (?:es|fue) (?:cierto|verdad|cliente)|lie|lies|lying|fake|not true|never (?:was )?(?:a )?(?:client|customer)|wrong)\b/],
 ['por_correo',/\b(?:por|al|un|an|by|via) (?:correo|e ?mail|sms|mensaje|text)\b/],
 ['sin_cedula',/\b(?:no tengo|sin|dont have|without|no) (?:\w+ ){0,2}(?:cedula|identificacion|id|dimex)\b|\b(?:soy extranjer\w*|pasaporte|passport|foreigner)\b/],
 ['ya_registre',/\b(?:ya (?:la |lo |me |estoy )?(?:registr\w*|inscrib\w*|cree)|(?:already|i) (?:registered|listed|signed up|created))\b|\b(?:quien (?:la |lo |me )?(?:aprueb\w*|revis\w*|autoriz\w*)|who (?:approves|reviews|checks))\b/],
 ['soy',/^(?:(?:es que|pero|bueno|well|but|and|y) )?(?:soy (?!client|de\b|nuev)|somos (?!de\b)|im an? |i am an? |we are an? )/],
 ['otro_dato',/^(?:y|and|tambien|also)\b.{0,30}\b(?:nombre|direccion|telefono|numero|horario|canton|provincia|zona|foto\w*|name|address|phone|number|hours|town|photos?)\b/],
 ['ninguno',/\b(?:ningun[oa]?|none|(?:dont|didnt) like (?:any|them)|no me (?:gust\w*|sirv\w*|conven\w*))\b/],
 ['nunca_yo',/\b(?:nunca|jamas|never|no|didnt|not)\b.{0,24}\b(?:cuenta|registr\w*|inscrib\w*|sign\w*|account|hice|cree|created?|made|mia|mine)\b/],
 ['a_quien',/\b(?:a quien|con quien|quien me ayuda|who (?:do|can|should|would) i)\b/],
 ['pierdo',/\b(?:pierdo|perder(?:e|ia)?|se (?:me )?(?:pierden?|borran?)|(?:do|will|would) i lose)\b/],
 ['ya_di',/\b(?:(?:se|le|les) (?:lo |la |los )?|ya |i |already )(?:di|mande|pase|dije|envie|dicte|gave|sent|told|shared)\b/],
 ['ya_reviso',/\b(?:ya (?:lo |la |me )?(?:revis\w*|busque|mire|vi\b|fije)|(?:already|i) (?:checked|looked)|tampoco|(?:not|isnt) there either|nada (?:tampoco|todavia))\b/],
 ['que_hago',/\b(?:(?:me |nos )?(?:pueden|podrian) (?:ustedes )?(?:ayudar\w*|hacer algo)|anything (?:that )?you(?: guys)? can do|(?:can|could) you(?: guys)? (?:help|do)|que (?:hago|hacemos|puedo hacer|se puede hacer|sigue)|y (?:ahora|entonces)$|what (?:do|can|should) (?:i|we)(?: do)?|now what|what now)\b/],
 ['dura',/\b(?:(?:cuanto|cuando|how long|how soon|when)\b.{0,34}\b(?:dura\w*|tard\w*|tiempo|takes?|until|till|aparec\w*|aparez\w*|sal(?:e|go|en|dra|ir)\b|ve(?:r|n|rse|rlo|rla)?\b|list[oa]\b|publica\w*|appear\w*|shows?|see|live|public|visible|published|up)|(?:sale|aparece) (?:de una vez|de inmediato|hoy mismo)|right away|immediately)\b/],
 ['no_aparece',/\b(?:no (?:l[oa] |me |se |l[oa]s )*(?:encuentr|hall|aparec|sal[eg]|ve[oa]?\b)\w*|(?:cant|cannot|dont|didnt|couldnt) (?:find|see)|(?:isnt|not|doesnt|didnt) (?:there|showing|show|appear\w*)|donde (?:esta|quedo|se ve)|where (?:is|did) (?:it|my)|where (?:can|do) i (?:see|find) (?:it|them|that|my)\b|donde (?:l[oa]s? )(?:veo|puedo ver|reviso|encuentro|hallo|busco))\b/],
 ['usa_mio',/\b(?:us\w*|puso|tiene|sale\w*|has|is using) (?:mis? |my |our )(?:propias? )?(?:fotos?|nombre|logo|photos?|pictures?|name|work|trabajos?)\b/],
 ['denuncia',/\b(?:denunci\w*|file a report|report it)\b/],
 ['mover',/\b(?:move|mover\w*|pasar(?:la|lo)|cambiar(?:la|lo) de)\b/],
 ['volver',/\b(?:volver|regresar|devolverme|go back|switch back|undo)\b/],
 ['quitar',/\b(?:turn (?:it|that|them|those) off|apag\w*|desactiv\w*|take (?:it|that|this|them) (?:down|off)|take down|(?:remov|delet|clos|cancel)\w*|(?:l[oa] )?(?:quit|borr|elimin|cierr|cerr|baj|cancel)(?:o|a|ar|ar?l[oa]|e|en|arlo|arla)\b|(?:l[oa] )?(?:saquen|saco|sacar(?:l[oa])?|quiten))\b/],
 ['corregir',/\b(?:me (?:equivoque|ekivoque|confundi)|(?:l[oa] )?(?:puse|escribi|digite|meti|registre) (?:\w+ ){0,3}(?:mal|al reves|equivocad\w*)|puse \w+(?: \w+)? y (?:es|era)|era con \w+|(?:put|typed|wrote|entered|spelled) (?:\w+ ){0,4}(?:wrong|incorrectly)|(?:wrong|mis ?spelled|typo|mistake)|(?:l[oa] )?(?:corrij|correg|corrig|edit|cambi|modific)\w*|chang\w*|fix)\b/],
 ['solo_ahi',/\b(?:solo|solamente|nada mas|unicamente|only|just)\b.{0,24}\b(?:trabaj\w*|atiend\w*|atender|voy|cubr\w*|work\w*|serve|cover|travel|teach|deliver|entreg\w*|repart\w*|doy clases)\b|\b(?:trabajo|atiendo|i (?:only |just )?(?:work|serve|cover)|we (?:only |just )?(?:work|serve|cover|teach|deliver))\b.{0,16}\b(?:solo|nada mas|only)\b/],
 ['ahi_fue',/\b(?:tenia|tiene|had|has) (?:un |su |a )?(?:perfil|profile)\b|\b(?:(?:l[oa] |le )?(?:encontre|halle|conoci|contacte|contrate|vi|saque|escribi)|(?:i )?(?:found|met|hired|contacted|got)(?: \w+)?)\b.{0,16}\b(?:aqui|(?:su|la|esta|en) (?:pagina|app|sitio)|here|(?:your|this|the) (?:site|app|page|website))\b/],
 ['a_varios',/\b(?:vari[oa]s|mas de un[oa]|a tod[oa]s|otr[oa]s|several|more than one|multiple|others|busco otr[oa]s?|another(?: one)?|cuanto (?:tiempo )?(?:espero|hay que esperar)|how long (?:do|should) i wait)\b/],
];
const RESPUESTA:Record<Tema,Partial<Record<Pregunta,Clave>>>={
 // First: its text is also the answer of other topics, and after it this is the one that is open.
 reclamo:{usa_mio:'reclamo_dura',dura:'reclamo_dura',a_quien:'reclamo_quien',que_hago:'reclamo_quien',quitar:'reclamo_quien',ahi_fue:'reclamo_quien'},
 verificacion:{dura:'verificacion_dura',ya_registre:'verificacion_dura',sin_cedula:'verificacion_dura'},
 robo:{que_hago:'robo',denuncia:'robo',a_quien:'robo'},
 cotizacion:{no_aparece:'cotizacion_pedida',me_contactan:'cotizacion_pedida',dura:'cotizacion_pedida'},
 bloqueada:{a_quien:'cuenta_bloqueada',que_hago:'cuenta_bloqueada',dura:'cuenta_bloqueada',contesto:'cuenta_bloqueada'},
 pasar_pro:{pierdo:'pasar_profesional',volver:'pasar_profesional'},
 avisos:{me_contactan:'aviso_respuesta',por_correo:'aviso_correo',quitar:'menos_avisos'},
 mal_hecho:{se_niega:'reclamo_quien',que_hago:'reclamo_quien',a_quien:'reclamo_quien'},
 // Before `resena`: the text of «resena_borrar» is of the one they wrote.
 resena_mia:{corregir:'resena_mia_editar',no_aparece:'resena_mia_editar',quitar:'resena_borrar',mover:'resena_borrar'},confianza:{revisan:'revisamos'},
 resena:{mover:'resena_borrar',es_falso:'resena_en_mi_perfil',quitar:'resena_en_mi_perfil'},
 en_uso:{nunca_yo:'cuenta_no_mia',a_quien:'cuenta_no_mia',que_hago:'cuenta_no_mia'},
 estafa:{a_quien:'reclamo_quien',es_real:'estafa_no_contestar',contesto:'estafa_no_contestar',que_hago:'estafa_pasos',ya_di:'codigo_dado',me_contactan:'estafa_no_contestar',ahi_fue:'reclamo_quien',quitar:'reclamo_quien'},
 empleo:{me_contactan:'empleo_contacto',dura:'empleo_aparece',no_aparece:'empleo_aparece',quitar:'empleo_quitar',corregir:'empleo_editar'},
 postulacion:{me_contactan:'postulacion_contacto',no_aparece:'postulacion_contacto',quitar:'postulacion_quitar'},
 negocio:{ya_registre:'negocio_aparece',soy:'registro_oficio',otro_dato:'negocio_corregir',me_contactan:'negocio_contacto',dura:'negocio_aparece',no_aparece:'negocio_aparece',corregir:'negocio_corregir',solo_ahi:'negocio_zonas'},
 solicitud:{ninguno:'solo_uno',me_contactan:'solicitud_contacto',dura:'solicitud_aparece',no_aparece:'ver_solicitud',corregir:'solicitud_editar'},
 registro_correo:{a_quien:'a_soporte',ya_reviso:'a_soporte',corregir:'correo_mal_escrito',que_hago:'codigo_pasos',ya_pidio:'escriba_soporte',es_falso:'codigo_invalido'},
 datos:{},eliminar:{pierdo:'que_se_borra'},orden:{},
 sin_respuesta:{a_varios:'a_varios'},
};
/** Said of somebody they look for, or with a need of its own: not about the topic. */
const OTRA_COSA=/\b(?:busc(?:o|amos)|ocup(?:o|amos)|necesit(?:o|amos)|looking for|i need (?:a|an|some)|find me|quien (?:hace|arregl|repar|instal|pint|limpi)\w*)\b/;
const SE_EQUIVOCO=/\b(?:equivoq\w*|ekivok\w*|confundi|mal|wrong|typo|mistake|misspelled|al reves|y (?:es|era))\b/;
/** Given to somebody who should not have it, and it is not a code. */
const DATO_PERSONAL=/\b(?:cedula|datos|nombre|tarjeta|plata|dinero|pago|pague|id|card|money|address|direccion|details|info)\b/;
/** A message in the name of the site that asks for something or promises it. */
const A_NOMBRE_DEL_SITIO=/\b(?:contratacr|ustedes|(?:de|from) (?:parte de )?(?:la pagina|la app|the (?:site|app))|you guys|mi (?:cuenta|perfil)|my (?:account|profile))\b/,LES_LLEGO=/\b(?:(?:me|nos) (?:\w+ )?(?:escrib\w*|llam\w*|lleg\w*|mand\w*|dij\w*|contact\w*|sali\w*)|(?:got|get|received|sent me|texted me|called me|emailed me|someone (?:called|wrote|texted|emailed)))\b/,GANCHO=/\b(?:premio\w*|gan(?:e|o|ador|aste)|sorteo|rifa|(?:me |lo |la )?(?:van a )?(?:cerrar\w*|cierran|suspend\w*|bloque\w*)|pag(?:ue|ar|o|a)|deposit\w*|prize|won|winner|clos(?:e|ed)|suspend\w*|pay|payment|fee|tarjeta|card|cedula|passport)\b/;
const CUESTA=/\b(?:cobr\w*|cuest\w*|vale\w*|precio\w*|plata|cost\w*|charge\w*|pay|price\w*|fees?|gratis|free)\b/;
const PUBLICO=/\b(?:publiq(?:ue|e)|publike|puse|subi|hice|posted|put up|published|submitted)\b/,QUE_PUBLICO:[RegExp,Clave][]=[[/\b(?:empleo|vacante|puesto|brete|job|opening|vacancy)\b/,'empleo_aparece'],[/\b(?:solicitud|solisitud|request|pedido)\b/,'ver_solicitud'],[/\b(?:algo|anuncio|publicacion|something|post|ad|lo mio|it)\b/,'publicado_donde']];
const PLATA_DADA=/\b(?:pag(?:ue|o|amos)|di|dimos|deposit\w*|transfer\w*|adelant\w*|anticip\w*|sinpe|mande|cobro|pid(?:io|ieron)|paid|sent|gave|charged|asked|took|deposit)\b/,CANTIDAD=/\b(?:\d+|mil|plata|dinero|adelant\w*|anticip\w*|deposit\w*|mitad|sinpe|money|half|cash|colones|dolares|dollars|up ?front|advance)\b/,SE_FUE=/\b(?:(?:se )?(?:desapareci\w*|esfum\w*)|(?:me )?bloque(?:o|aron)|disappear\w*|vanish\w*|ghosted|blocked me|(?:is|was|hes|shes) gone)\b/,SU_TRABAJO=/\b(?:cliente|clientes|clients?|customers?|patron\w*|jef[ea]|boss|landlord|inquilin\w*|tenants?|banco|bank|herman[oa]|hij[oa]|espos[oa]|husband|wife|perr[oa]|gat[oa]|dog|cat|abogad\w*|lawyer)\b/;
const RESENA_PROPIA=/\b(?:(?:le |les )?(?:puse|deje|di|escribi|hice|publique)|i (?:wrote|left|gave|posted|put)) (?:\w+ ){0,3}(?:resenas?|estrellas?|calificacion|opinion|comentario|reviews?|stars?|rating)\b|\b(?:resenas?|opinion|reviews?) (?:que|ke|that|i) (?:\w+ )?(?:puse|deje|escribi|hice|wrote|left|posted)\b/,CODIGO_RECHAZADO=/\b(?:codigo|code)\b.{0,40}\b(?:invalid\w*|incorrect\w*|expir\w*|venc\w*|rechaz\w*|no (?:sirve|funciona|lo acepta|me deja|pasa)|wrong|rejected|(?:doesnt|not|isnt|wont) work\w*)\b|\b(?:invalid\w*|incorrect\w*|expired|wrong)\b.{0,12}\b(?:codigo|code)\b/;
/** Who sees their email: asked alone, or right after the phone («y mi correo»). Before any other reading, which only knows the phone. */
export function quienVeMiCorreo(text:string,o:{dichos:readonly string[];lista:boolean}):Clave|null{
 const t=fold(text),n=t.split(' ').length;
 if(o.lista||n>10||!/\b(?:correo|e ?mail)\b/.test(t)||/\b(?:cambi\w*|chang\w*|llega\w*|codigo|code|olvid\w*|forgot|correos de costa rica|paquete|package|busco|ocupo|necesito)\b/.test(t))return null;
 const suyo=/\b(?:mi|mio|my|mine)\b/.test(t)&&/\b(?:ven?|vea|veran|public\w*|visible|sees?|shown?|privad\w*|private|sale|aparece|muestra\w*|hide|ocult\w*)\b/.test(t),trasElTelefono=n<=8&&(/^(?:Su teléfono se muestra|Your phone is shown)/.test(o.dichos.at(-1)??'')||fue(o.dichos,'quitar_telefono','direccion_publica'));
 return suyo||trasElTelefono?'correo_privado':null;
}
/** Whether the last thing said was one of these answers. */
const fue=(dichos:readonly string[],...claves:Clave[])=>{const u=dichos.at(-1)??'';return !!u&&claves.some(c=>(['es','en'] as const).some(l=>u.startsWith(lo(c,l,{sesion:false,profesional:false}).text.slice(0,40))));};
const VISIBLE=/\b(?:ven?|vea|vean|veran|se ve|public\w*|visible|sees?|seen|shown?|shows?|showing|privad\w*|private|sal(?:e|ga|en)|aparec\w*|aparez\w*|muestr\w*|hide|hidden|ocult\w*|escond\w*|display\w*)\b/;
/**
 * WHAT THE RESERVE OF ROUND 50 STILL GOT WRONG ABOUT THE SITE (round 51). Read by parts (whose it is, what thing, what is asked of it), before any
 * other reading: their own review, showing higher and what helps, a paid plan, who sees their phone, email and
 * address, the proposals a request already has, and whether the company learns that an application was withdrawn.
 */
function deLaRonda51(t:string,n:number,o:{dichos:readonly string[];lista:boolean}):Clave|null{
 if(o.lista||n>16)return null;
 // A paid plan, or whether showing higher is paid.
 if(n<=12&&(/\b(?:plan(?:es)?|membresias?|suscripcion(?:es)?|version|cuenta|perfil|listing|listado) (?:de pago|pago|paga|pagad[oa]|premium|pro)\b|\b(?:paid|premium) (?:plans?|version|tier|listings?|membership|account|subscription)\b|\bpagar (?:algun|un|por un|por algun) plan\b/.test(t)||fue(o.dichos,'salir_primero','que_ayuda')&&/^(?:(?:y|pero|entonces|and|so|but) )*(?:(?:tengo|hay|debo) que pagar|do i (?:have|need) to pay|is it paid|se paga)\b/.test(t)))return 'plan_pago';
 // Showing higher, and what helps for it.
 if(/\b(?:como|how|que hago|que puedo hacer|what (?:do|can) i do)\b/.test(t)&&/\b(?:sal\w*|apare[czs]\w*|sub\w*|estar|quedar|show(?:s| up)?|appear|rank|be|get|move|come up)\b.{0,30}\b(?:mas arriba|de primer\w*|primer[oa]s?|higher|first|at the top|on top)\b/.test(t)&&!/\b(?:primer[oa] (?:vez|ves)|first time)\b/.test(t))return 'salir_primero';
 if(n<=9&&fue(o.dichos,'salir_primero','que_ayuda','plan_pago')&&/\b(?:fotos?|resenas?|estrellas?|verific\w*|horarios?|photos?|pictures?|reviews?|stars?|hours)\b/.test(t)&&(/\b(?:ayud\w*|cuent\w*|sirv\w*|import\w*|help\w*|counts?|matters?|works?)\b/.test(t)||/^(?:y|and|what about)\b/.test(t)))return 'que_ayuda';
 // Who sees their phone, and then their address.
 const mio=/\b(?:mi|mis|my)\b/.test(t),trasContacto=fue(o.dichos,'quitar_telefono','correo_privado','direccion_publica')||/^(?:Su teléfono se muestra|Your phone is shown)/.test(o.dichos.at(-1)??'');
 if(/\b(?:telefono|numero|celular|whatsapp|phone|number)\b/.test(t)&&!/\b(?:primer\w*|segund\w*|first|second|del? (?:el|la|ese|esa)|su telefono|their|his|her)\b/.test(t)&&(mio&&/\b(?:no quiero que|(?:dont|do not) want)\b/.test(t)&&VISIBLE.test(t)||n<=8&&trasContacto&&/\b(?:quit\w*|ocult\w*|escond\w*|hide|remove|ven?|public\w*|what about|y (?:el|mi))\b/.test(t)))return 'quitar_telefono';
 if(/\b(?:direccion|address)\b/.test(t)&&!/\b(?:cambi\w*|correg\w*|corrij\w*|mal|equivocad\w*|wrong|chang\w*|fix|update|del? (?:el|la|ese|esa) |primer\w*|segund\w*|first|second|their|su direccion)\b/.test(t)&&(mio&&VISIBLE.test(t)||n<=7&&trasContacto))return 'direccion_publica';
 // The proposals a request already has, when it is edited.
 if(n<=12&&/\b(?:propuestas?|ofertas?|cotizaciones|proposals?|offers?|quotes?)\b/.test(t)&&/\b(?:ya me|me (?:llegaron|mandaron|enviaron|hicieron)|que tengo|ya tengo|i (?:already )?(?:got|have|received)|se (?:pierden|borran|van)|pierdo|(?:do|will) i lose|are (?:they )?(?:lost|deleted|gone)|happens|pasa con)\b/.test(t)&&(fue(o.dichos,'solicitud_editar','solicitud_fotos','ver_solicitud','solicitud_ya_cerrada')||/abra la solicitud y toque "Editar"|open the request and tap "Edit"/.test(o.dichos.at(-1)??'')||/\b(?:edit\w*|cambi\w*|categoria|category|chang\w*)\b/.test(t)))return 'solicitud_propuestas';
 // An application taken back: whether the company learns, and applying again.
 if(n<=10&&fue(o.dichos,'postulacion_quitar','postulacion_fija','postulacion_enviada','postulacion_retirada','postulacion_otra')){
  if(/\b(?:empresa|empleador\w*|patron\w*|jefe|ellos|company|employer|they)\b/.test(t)&&/\b(?:se dan? cuenta|se entera\w*|sabe\w*|(?:le|les) (?:avisan|llega|dicen)|notif\w*|find out|knows?|notified|told|notice\w*|ve[n]?\b|see)\b/.test(t))return 'postulacion_retirada';
  if(/\b(?:otra ve[zs]|de nuevo|again|volver a|re ?apply|otro puesto|another (?:job|position|opening))\b/.test(t)&&/\b(?:aplic\w*|postul\w*|appl\w*|puesto|job|position|opening)\b/.test(t))return 'postulacion_otra';
 }
 // An application they already took back, told as a fact.
 if(n<=9&&/^(?:(?:ya|yo|i|i already|ive) )*(?:retire|quite|cancele|withdrew|have withdrawn|cancell?ed|pulled)\b.{0,16}\b(?:postulacion|aplicacion|solicitud de empleo|application)\b/.test(t))return 'postulacion_retirada';
 // Closing the account, and the reviews: the ones they wrote, or the ones their profile got.
 if(n<=16&&/\b(?:cuenta|account)\b/.test(t)&&/\b(?:borr\w*|elimin\w*|cierr\w*|cerr\w*|delet\w*|clos\w*|remov\w*)\b/.test(t)&&/\b(?:resenas?|opiniones|calificaciones|comentarios|reviews?|ratings?)\b/.test(t))return /\b(?:me (?:dej|pus|escrib|hic)\w*|(?:de|en|a) mi (?:negocio|perfil|local)|left (?:for )?me|on my (?:profile|business|page)|i (?:got|received))\b/.test(t)?'resenas_mias':'resenas_al_borrar';
 // The review they wrote: taking it down, or changing it.
 if(n<=12&&/\b(?:mi|my) (?:propia |own )?(?:resena|review|opinion|calificacion|comentario)\b/.test(t)&&!/\b(?:perfil|negocio|profile|business|me (?:dej|pus|escrib)\w*|left me|about me|clientes?|customers?|falsa|fake)\b/.test(t)){
  if(/\b(?:borr\w*|elimin\w*|quit\w*|delet\w*|remov\w*|take (?:it )?down)\b/.test(t))return 'resena_borrar';
  if(/\b(?:edit\w*|cambi\w*|correg\w*|corrij\w*|chang\w*|fix\w*|updat\w*)\b/.test(t))return 'resena_mia_editar';
 }
 return null;
}
/** How the fixed answers about each of these start, said by another file (sobre-el-sitio.ts, lo-suyo.ts). */
const trasEl=(dichos:readonly string[],r:RegExp)=>r.test((dichos.at(-1)??'').slice(0,400));
/** Round 53: whether the professionals pay, whether they do, and who can still write after a request is taken off or a profile hidden. */
/** Round 54: one answer for each question about a profile that is hidden, a detail that is changed, and the percentage. */
export function deLaRonda54(text:string,o:{dichos:readonly string[];antes:readonly string[];lista:boolean}):Clave|null{
 const t=fold(text),n=t.split(' ').length;if(!t||n>20||o.lista)return null;
 const u=o.dichos.slice(-4),previas=o.antes.slice(-4).map(fold),PERFIL=/\b(?:mi|my) (?:perfil|cuenta|profile|account)\b/;
 // «They disabled my account» is not theirs to undo.
 const OCULTA=(x:string)=>PERFIL.test(x)&&/\b(?:ocult\w*|escond\w*|deshabilit\w*|desactiv\w*|paus\w*|hid(?:e|es|den|ing)?|disabl\w*|deactivat\w*)\b/.test(x)&&!/\b(?:telefono|numero|celular|whatsapp|correo|fotos?|direccion|phone|number|email|photos?|pictures?|address)\b.{0,12}\b(?:mi|my|en|on|in|from) |\b(?:me|nos) (?:la |lo )?(?:\w+ )?(?:deshabilit|desactiv|bloque|suspend)\w*|\b(?:they|you|got|was|been|por que|why)\b/.test(x);
 const VOLVER=/\b(?:reactiv\w*|reactivat\w*|vuelv\w* a (?:activ|prend|sal|pon|abr|mostr)\w*|volver a (?:activ|prend|sal|pon|abr|mostr)\w*|activ(?:o|ar\w*) (?:otra vez|de nuevo)|(?:turn|get|put|bring|have) (?:it |that |them |my \w+ )(?:back )?(?:back|on)(?! (?:the|a|track|my))|turn (?:back )?on|undo it|unhide|re ?enable|la activo|lo activo)\b/;
 // Closed by the team, or they do not know why: support, and never «sign in and it comes back».
 const LA_CERRARON=/\b(?:me|nos) (?:la |lo )?(?:deshabilitaron|desactivaron|bloquearon|suspendieron|cerraron)\b.{0,20}\b(?:cuenta|perfil)\b|\b(?:they|you(?: guys)?) (?:\w+ )?(?:disabled|deactivated|blocked|suspended|closed) my (?:account|profile)\b|\bmy (?:account|profile) (?:was|got|has been) (?:disabled|deactivated|blocked|suspended|closed)\b/;
 if(LA_CERRARON.test(t)||previas.some(x=>LA_CERRARON.test(x))&&n<=9&&(VOLVER.test(t)||/\b(?:por que|why|que hago|what (?:do|can) i)\b/.test(t)))return 'cuenta_bloqueada';
 // The answer about deleting also names «Disable account»: only what was said of a hidden profile opens this, and «if I delete it» leaves it.
 const abierto=previas.some(OCULTA)||u.some(d=>fue([d],'perfil_oculto','perfil_resenas','perfil_reactivar','perfil_chats','perfil_plazo')),borrando=/\b(?:la|lo|mi cuenta|it) (?:borr[oa]\w*|elimin[oa]\w*)\b|\b(?:borr(?:o|ar|e)|elimin(?:o|ar|e)) (?:la|mi) cuenta\b|\bdelet\w* (?:it|my account|the account)\b/.test(t);
 if(VOLVER.test(t)&&PERFIL.test(t)&&!borrando&&!/\b(?:remov\w*|delet\w*|borr\w*|elimin\w*|back in(?:to)?|log(?:ged)? in|sign in|entrar|bloque\w*|suspend\w*|banned|blocked)\b/.test(t))return 'perfil_reactivar';
 if((abierto||OCULTA(t))&&!borrando){
  const varias=[/\b(?:resenas?|reviews?|calificacion\w*)\b/,/\b(?:chats?|mensajes?|messages?|conversacion\w*|conversations?|escrib\w*|contact\w*|write|message|reach)\b/].filter(r=>r.test(t)).length;
  if(OCULTA(t)&&(varias!==1||VOLVER.test(t)))return VOLVER.test(t)?'perfil_reactivar':/^(?:(?:i|yo|ya|es que|hola|hi) )*(?:hid|ocult[eo]|escondi|deshabilite|desactive|disabled|deactivated|paused|pause)\b/.test(t)||varias>1?'perfil_oculto':null;
  if(n<=10&&/\b(?:sign up|register|registr\w*|create (?:a|another)|crear (?:otra|la|una)|start over|empezar de cero)\b/.test(t)&&/\b(?:again|otra|de nuevo|have to|need to|tengo que|new|another|over)\b/.test(t))return 'perfil_reactivar';
  if(n<=10&&/\b(?:see me|find me|me (?:ven|veran|encuentran)|vuelvo a salir|salgo)\b/.test(t)&&/\b(?:right|away|after|de una vez|enseguida|inmediat\w*|ya|again|otra vez|de nuevo)\b/.test(t))return 'perfil_reactivar';
  if(varias===1&&/\b(?:resenas?|reviews?|calificacion\w*)\b/.test(t))return 'perfil_resenas';
  if(varias===1&&n<=16)return 'perfil_chats';
  if(n<=9&&VOLVER.test(t))return 'perfil_reactivar';
  if(n<=9&&/\b(?:cuanto tiempo|por cuanto|how long|hasta cuando|limite|limit)\b/.test(t))return 'perfil_plazo';
 }
 // Another phone, email or name: what happens with the rest of the account.
 const CAMBIA=(x:string)=>/\b(?:cambi\w*|corrij\w*|corrig\w*|correg\w*|actualiz\w*|puse mal|chang\w*|updat\w*|fix)\b/.test(x)&&/\b(?:numero|telefono|whatsapp|celular|correo|email|e mail|mail|nombre|number|phone|name)\b/.test(x)&&!/\b(?:categoria|negocio|solicitud|empleo|vacante|business|category|request|job)\b/.test(x)&&!/\b(?:a|al|de|del|of|for) (?:la|el|mi|my|the|our|nuestr[oa]) (?!perfil|cuenta|profile|account|correo|telefono|numero|nombre|whatsapp|celular|email|phone|number|name)[a-z]{4,}/.test(x);
 const cambiando=previas.slice(-3).some(CAMBIA)||fue(o.dichos,'dato_cambiado','dato_fotos','dato_chats'),COSA=/\b(?:chats?|mensajes?|messages?|conversacion\w*|conversations?|fotos?|photos?|pictures?|resenas?|reviews?|trabajos|clientes|perfil|profile)\b/;
 if(cambiando&&n<=12&&/\b(?:me (?:encuentran|hallan|localizan|escriben|contactan|llaman)|(?:find|reach|contact) me)\b/.test(t))return 'siguen_escribiendo';
 const PIERDE=/\b(?:borr\w*|pierd\w*|perd\w*|elimin\w*|lose|lost|delet\w*|gone|erase\w*|disappear\w*|desaparec\w*|qued\w*|sigue[n]?|conserv\w*|keep|stay)\b/;
 const ya=fue(o.dichos,'dato_cambiado','dato_fotos','dato_chats'),cual=():Clave=>!ya?'dato_cambiado':/\b(?:chats?|mensajes?|messages?|conversacion\w*|conversations?)\b/.test(t)?'dato_chats':/\b(?:fotos?|photos?|pictures?|resenas?|reviews?)\b/.test(t)?'dato_fotos':'dato_cambiado';
 if((cambiando||CAMBIA(t))&&COSA.test(t)&&PIERDE.test(t)&&!/\b(?:quiero|como|how|want to) (?:\w+ )?(?:borr|elimin|quit|delet|remov)\w*/.test(t)&&!/\b(?:aviso|notific\w*)\b/.test(t))return cual();
 if(cambiando&&n<=5&&/^(?:(?:y|and|what about|tambien|also) )+(?:(?:mis?|las|los|my|the) )*/.test(t)&&COSA.test(t)&&!/\b(?:cambi\w*|chang\w*|como|how)\b/.test(t))return cual();
 if(/\b(?:who (?:pays|is paying) for (?:the |this |your )?(?:site|website|app|platform|contratacr|all this|this)|who funds (?:you|this|it|the \w+)|quien (?:paga|financia|mantiene) (?:el sitio|la pagina|la app|la plataforma|contratacr|todo esto|esto|a ustedes))\b/.test(t))return 'cobro_financia';
 // «So they do take a percentage?», once it was said that it is free.
 if(/\b(?:porcentaje|percentage|percent|tajada|take a cut|a cut|commission|comision)\b/.test(t)&&n<=12&&(u.some(d=>/\b(?:gratis|free)\b/.test(d))||/\b(?:ustedes|contratacr|you)\b/.test(t))&&/\b(?:cobr\w*|quit\w*|dej\w*|llev\w*|rebaj\w*|agarr\w*|take|charge|keep|get|hay|there|entonces|so)\b/.test(t)&&!/\b(?:adelant\w*|deposit\w*|down payment|electricista|plomero|abogad\w*|lawyer|agente|realtor|bienes raices)\b/.test(t))return fue(o.dichos,'cobro_porcentaje')?'cobro_profesional':'cobro_porcentaje';
 if(n<=9&&/* After how to register: before it, the general one says more. */u.some(d=>/Registrar mi negocio|List my business|Register my business|registr/i.test(d))&&!/\b(?:cuanto|how much)\b/.test(t)&&/\b(?:cobran|cobra|charge|pay|pago)\b.{0,12}\b(?:por|for|to|to be|para) (?:salir|aparecer|estar|registrar\w*|anunciar\w*|appear\w*|show\w*|be\w*|list\w*|sign\w*)(?: (?:ahi|aqui|en (?:la|el) \w+|here|there|up|on \w+|listed|in \w+))*$/.test(t))return 'cobro_profesional';
 return null;
}
export function deLaRonda53(text:string,o:{dichos:readonly string[];lista:boolean}):Clave|null{
 const t=fold(text),n=t.split(' ').length,u=o.dichos;if(!t||n>20)return null;
 const PROS='(?:profesional(?:es)?|trabajador(?:es)?|tecnicos?|los que (?:ofrecen|trabajan|salen|estan)|quienes ofrecen|negocios|empresas|pros|professionals?|workers|providers|businesses|contractors)',ELLOS='(?:ellos|ellas|they|them)',PAGA='(?:pagan?|pagar|paguen|pay|pays|paying|se les cobra|les cobran?|charged)';
 const cobro=fue(u,'cobro_profesional','cobro_cliente','plan_pago')||trasEl(u,/^(?:Buscar, contactar, publicar y registrar|No hay nada que pagar|There is nothing to pay|Searching, contacting)/);
 if(!/\b(?:cuanto|how much|sinpe|tarjeta|card|adelant\w*|planilla|caja|salario|sueldo|salary|impuestos?|taxes|por hora|hourly)\b/.test(t)){
  const ajeno=/\b(?:cuanto (?:le )?pago|busco|ocupo|necesito|contratar|hire)\b/.test(t);
  if(!ajeno&&(new RegExp(`\\b${PROS}\\b(?: \\w+){0,4} ${PAGA}\\b`).test(t)||new RegExp(`\\b(?:gratis|free)\\b(?: \\w+){0,3} (?:para|for|to) (?:\\w+ ){0,2}(?:${PROS}|ellos|them)\\b`).test(t)||new RegExp(`\\ba (?:los |las )?${PROS}\\b.{0,12}\\bcobra\\w*\\b`).test(t)&&/\b(?:ustedes|se les|les|contratacr)\b/.test(t)))return 'cobro_profesional';
  if(cobro&&n<=10&&(new RegExp(`\\b${ELLOS}\\b(?: \\w+){0,3} ${PAGA}\\b|^(?:(?:y|and|entonces|so) )*(?:do they )?${PAGA} (?:algo|comision|una comision|a (?:commission|fee)|anything|por estar)`).test(t)))return 'cobro_profesional';
  if(cobro&&n<=10&&(/^(?:(?:y|and|pero|but|entonces|so|what about) )*(?:yo|nosotros|(?:el|los|the) (?:clientes?|clients?|customers?)|me|clients?|customers?|quien contrata|como cliente)\b/.test(t)&&(n<=4||new RegExp(`\\b${PAGA}\\b|\\bpago\\b`).test(t))||/\b(?:i|me) (?:have to |need to |also )*pay\b|\b(?:yo )?(?:como cliente )?(?:tengo que |debo )?pag(?:o|ar) (?:algo|yo|tambien)\b/.test(t)))return 'cobro_cliente';
  if(/\b(?:pay|pago|pagar\w*)\b.{0,24}\b(?:through|inside|in|dentro de|por|desde|en) (?:the |this |la |el |esta )?(?:app|site|website|page|pagina|sitio|aplicacion)\b/.test(t)&&/\b(?:them|him|her|le|les|trabajo|job|work|profesional|pro)\b/.test(t))return 'cobro_cliente';
 }
 // Their request goes, and who could write.
 const ESCRIBEN=/\b(?:(?:siguen?|seguir|pueden|podran|van a|vuelven a|todavia|aun|me) (?:\w+ ){0,2}(?:escrib\w*|contact\w*|llam\w*|busc\w*|molest\w*)|(?:can|will|still|keep|able to) (?:\w+ ){0,3}(?:writ\w*|message|messaging|contact\w*|call\w*|text\w*|reach))\b/,SU_NUMERO=/\b(?:mi|my) (?:numero|telefono|whatsapp|celular|number|phone)\b/;
 // Already closed, or who wrote before: that has its own answer (solicitud_siguen, a_los_demas).
 const YA=/\b(?:ya (?:la )?(?:borre|cerre|elimine|quite|cancele|contrate)|(?:already|i) (?:closed|deleted|removed|hired|cancelled))\b|\b(?:escribieron|contactaron|llamaron|wrote|contacted|messaged)\b/.test(t)&&!/\b(?:seguir|pueden|podran|can|will|able)\b/.test(t);
 if(!YA&&/\b(?:solicitud|request|post)\b/.test(t)&&/\b(?:borr\w*|elimin\w*|cierr\w*|cerr\w*|quit\w*|cancel\w*|delet\w*|clos\w*|remov\w*|take (?:it )?down)\b/.test(t)&&(ESCRIBEN.test(t)||SU_NUMERO.test(t)||/\b(?:chats?|mensajes|conversacion\w*|messages|conversations?)\b/.test(t)))return 'solicitud_borrada';
 if(!YA&&!o.lista&&n<=10&&(fue(u,'solicitud_borrada')||trasEl(u,/"(?:Cerrar solicitud|Close request)"/))&&(SU_NUMERO.test(t)||ESCRIBEN.test(t)||/^(?:(?:y|and|what about) )*(?:los |las |the |my |mis )?(?:chats?|mensajes|conversaciones|messages|conversations)\b/.test(t)))return !fue(u,'solicitud_borrada')?'solicitud_borrada':SU_NUMERO.test(t)?'solicitud_numero':'solicitud_siguen';
 // Their profile, hidden for a time.
 const OCULTO=/\b(?:ocult\w*|escond\w*|deshabilit\w*|desactiv\w*|paus\w*|hid(?:e|es|den|ing)|disabl\w*|deactivat\w*)\b/;
 if(OCULTO.test(t)&&/\b(?:mi|my) (?:perfil|cuenta|profile|account)\b/.test(t)&&(ESCRIBEN.test(t)||/\b(?:resenas?|reviews?|chats?|mensajes|messages|clientes|clients|customers|que pasa|what happens)\b/.test(t)))return 'perfil_oculto';
 if(!o.lista&&n<=10&&fue(u,'perfil_oculto')&&(/\b(?:resenas?|reviews?|mensajes|messages|chats?)\b/.test(t)||/\b(?:vuelv\w*|reactiv\w*|activ\w*|prend\w*|regres\w*|turn (?:it )?(?:back )?on|back on|get it back|undo|reactivate)\b/.test(t)))return 'perfil_oculto';
 // Another number in their profile: who had them, and the old messages.
 const CAMBIA=(x:string)=>/\b(?:cambi\w*|corrij\w*|corrig\w*|puse|chang\w*|updat\w*|put)\b/.test(x)&&/\b(?:numero|telefono|whatsapp|number|phone)\b/.test(x)||trasEl(u,/^(?:Se corrige después|You can fix it later)/);
 if(!o.lista&&n<=16&&CAMBIA(t)&&(/\bcambi\w*|chang\w*/.test(t)||trasEl(u,/^(?:Se corrige después|You can fix it later)/))&&/\b(?:contact\w*|escrib\w*|encontr\w*|reach|find|message)\b/.test(t)&&/\b(?:me|gente|clientes|people|clients|customers)\b/.test(t))return 'siguen_escribiendo';
 if(!o.lista&&n<=8&&fue(u,'siguen_escribiendo')&&/\b(?:mensajes?|chats?|conversacion\w*|messages?|conversations?)\b/.test(t))return 'siguen_escribiendo';
 // «Por dónde me escriben», after taking the phone off.
 if(!o.lista&&n<=8&&fue(u,'quitar_telefono','siguen_escribiendo')&&/^(?:(?:y|and|entonces|so) )*(?:por donde|como|how|where)\b.*\b(?:escrib\w*|contact\w*|llam\w*|write|reach|message)\b/.test(t))return 'siguen_escribiendo';
 return null;
}
/**
 * WHAT THE RESERVE OF ROUND 51 STILL GOT WRONG ABOUT THE SITE (round 52): whether to ask for another code and how long to wait, an application taken
 * back, the reviews when the account goes, a profile that is not who it says, their own phone and address, and where a review they wrote is.
 */
export function deLaRonda52(text:string,o:{dichos:readonly string[];lista:boolean}):Clave|null{
 const t=fold(text),n=t.split(' ').length;if(!t||n>24)return null;
 const u=o.dichos,delCodigo=fue(u,'codigo_no_llega','codigo_pasos','codigo_otro','codigo_espera','codigo_invalido','no_llega','a_soporte')||trasEl(u,/\b(?:otro código|código nuevo|another code|new code|correo no deseado|spam folder)\b/);
 // The code: ask for another, and how long.
 const nombraCodigo=/\b(?:codigo|code)\b/.test(t)&&/\b(?:lleg\w*|manda\w*|envi\w*|otro|nuevo|verific\w*|confirm\w*|correo|e ?mail|another|new|resend|came|come|arriv\w*|get|got)\b/.test(t)&&!/\b(?:me (?:pid\w*)|asked me|banco|bank|sinpe|whatsapp|postal|zip|area|descuento|discount|promo\w*|se lo|lo doy|comparto|share|give)\b/.test(t);
 if(!o.lista&&n<=16&&(delCodigo&&n<=11||nombraCodigo)){
  if(/\b(?:cuanto|cuantos minutos|how long|how many minutes)\b/.test(t)&&/\b(?:esper\w*|dur\w*|tard\w*|lleg\w*|minutos|wait|take|minutes)\b/.test(t)||delCodigo&&/^(?:(?:y|and|pero|ok) )*(?:cuanto espero|cuanto tiempo|how long)\b/.test(t))return 'codigo_espera';
  if(/\b(?:pido|pedir|pidiera|solicito|mando a pedir|reenvi\w*|resend|request|ask for|get|send)\b.{0,24}\b(?:otro|otra|nuevo|de nuevo|another|new|again)\b|\b(?:otra ve[zs]|de nuevo|otro|again)\b.{0,20}\b(?:envi\w*|pid\w*|ped\w*|mand\w*|send|request)\b|\b(?:le )?doy (?:otra ve[zs]|de nuevo) a\b|\b(?:reenviar|resend)\b/.test(t)&&!/\b(?:ya (?:lo |la )?(?:pedi|reenvie|mande)|i (?:already )?(?:asked|requested))\b/.test(t))return 'codigo_otro';
  if(delCodigo&&/\b(?:ya (?:l[oa] )?(?:pedi|reenvie|mande a pedir)|(?:i|ive) (?:already )?(?:asked|requested|resent|tried)|van (?:dos|tres|varias))\b/.test(t))return 'a_soporte';
 }
 // An application taken back, in the words that did not name it.
 if(!o.lista&&n<=18&&/\b(?:application|postulacion|aplicacion|aplique|me postule|i applied)\b/.test(t)&&!/\b(?:app|android|iphone|celular|instal\w*|descarg\w*|visa|credito|prestamo|loan)\b/.test(t)&&/\b(?:take (?:back|it back|down)|take my (?:\w+ )?application back|pull (?:out|back|my)|back out|withdraw|cancel|undo|retir\w*|me (?:quito|salgo|arrepenti)|quit\w*|cancel\w*|deshac\w*)\b/.test(t)&&!/^(?:(?:ya|yo|i|i already|ive) )*(?:retire|quite|cancele|withdrew|have withdrawn|cancell?ed|pulled)\b/.test(t))return 'postulacion_quitar';
 if(!o.lista&&n<=14&&fue(u,'postulacion_quitar','postulacion_retirada','postulacion_otra','postulacion_fija')){
  if(/\b(?:ven|ve|see|sabe\w*|know|notice|avis\w*|entera\w*|tell|told|notif\w*)\b/.test(t)&&/\b(?:ellos|empresa|empleador\w*|patron\w*|jefe|they|employer|company|me (?:quite|retire|sali)|(?:quite|retire)|withdrew)\b/.test(t)||/\b(?:cv|resume|curriculum|hoja de vida|mis datos|my (?:data|details|info))\b/.test(t)&&/\b(?:still|todavia|aun|sigue\w*|tienen?|have|has|keep|queda\w*|ven|see|borra\w*|pasa)\b/.test(t))return 'postulacion_retirada';
 }
 // The reviews, when the account is closed: «the ones I wrote», «and the ones they left me».
 const cerrando=trasEl(u,/"(?:Eliminar cuenta|Delete account)"/)||fue(u,'resenas_al_borrar','resenas_mias','resenas_del_negocio');
 if(!o.lista&&n<=14&&cerrando&&(/\b(?:resenas?|reviews?|calificaciones|ratings?|comentarios|opiniones)\b/.test(t)||fue(u,'resenas_al_borrar','resenas_mias')&&/^(?:(?:y|and|pero|but|what about) )*(?:las que|los que|the ones|those)\b/.test(t)))
  return /\b(?:me (?:dej|pus|escrib|hic|han)\w*|(?:de|en|a) mi (?:negocio|perfil)|left (?:for )?me|(?:on|about) (?:my (?:profile|business)|me)|i (?:got|received)|clientes?|customers?|clients?)\b/.test(t)?/\b(?:negocio|local|business|shop|place)\b/.test(t)?'resenas_del_negocio':'resenas_mias':'resenas_al_borrar';
 if(!o.lista&&n<=12&&cerrando&&/\b(?:volver|regresar|devolverme|registrarme|crear(?: la| otra)?|come back|sign up again|register again|reopen)\b/.test(t)&&/\b(?:cuenta|correo|despues|otra vez|registr\w*|account|e ?mail|later|again|back)\b/.test(t))return 'sin_vuelta';
 // Somebody passing for another person, on a profile of here.
 const PERFIL_DE_AQUI=/\b(?:perfil|profile|cuenta|account|anuncio|listing|pagina|page)\b/;
 if(n<=24&&PERFIL_DE_AQUI.test(t)&&!/\b(?:facebook|instagram|whatsapp|tiktok|linkedin|tinder|banco|bank|resena\w*|review\w*|cre(?:ar|o) (?:un|otro)|make a|hacer (?:un|otro)|logo|metal\w*|aluminio)\b/.test(t)&&(/\b(?:se hace pasar|haciendose pasar|(?:se )?hacen pasar|pretend\w* to be|impersonat\w*|posing as|suplant\w*|no es el(?:la)?$|not (?:really )?(?:him|her|them|me)$)\b/.test(t)||/\b(?:us\w*|using|uses|puso|pusieron|tiene|with|con)\b.{0,16}\b(?:el nombre|la foto|las fotos|los datos|the name|the (?:photos?|pictures?))\b|\b(?:tiene|con|has|with) (?:\w+ ){0,2}(?:mis? (?:nombre|fotos?|datos)|my (?:name|photos?|pictures?))\b/.test(t)&&/\b(?:un perfil|otro perfil|alguien|hay|there|theres|someone|somebody|otra persona)\b/.test(t)||/\b(?:its|is|it is|es|son|parece) (?:un |una |a )?(?:fals[oa]s?|fake|invento|trucho)\b/.test(t)&&/\b(?:hay|there|theres|vi|encontre|i (?:saw|found)|un perfil|ese perfil|este perfil|this profile|that profile)\b/.test(t)))return 'perfil_falso';
 const reportando=fue(u,'perfil_falso','reporte_confidencial','reporte_plazo')||trasEl(u,/^(?:Sí\. En ese perfil, abra|Yes\. On that profile, open)/);
 if(!o.lista&&n<=12&&reportando){
  if(/\b(?:avis\w*|sabe[nr]?|entera\w*|dan? cuenta|dice\w*|ven?|confidencial|anonim\w*|know|told|tell|see|anonymous|confidential|find out|notif\w*)\b/.test(t)&&/\b(?:yo|me|mi|fui|quien|report[eo]|i|it was me|who|my name|confidencial|anonim\w*|anonymous|confidential)\b/.test(t))return 'reporte_confidencial';
  if(/\b(?:cuanto (?:tiempo|dur\w*|tard\w*)|cuando (?:l[oa] )?(?:quit|borr|baj|revis)\w*|how long|how soon|when (?:will|do|is))\b/.test(t))return 'reporte_plazo';
  if(/\b(?:como|donde|how|where)\b.{0,16}\b(?:reporto|reportar\w*|denunci\w*|report)\b/.test(t))return 'perfil_falso';
 }
 // Their own phone and address, on their profile.
 const mio=/\b(?:mi|mis|my)\b/.test(t),deContacto=fue(u,'quitar_telefono','direccion_publica'),tel=/\b(?:telefono|numero|celular|whatsapp|phone|number|cell)\b/.test(t);
 if(n<=18&&tel&&mio&&/\b(?:perfil|profile|publicad\w*|pagina|page|anuncio|listing)\b/.test(t)&&/\b(?:no l[oa] quiero|no quiero|quit\w*|sac(?:ar|o)|ocult\w*|escond\w*|borr\w*|take|remove|hide|delete|dont want|get rid)\b/.test(t)&&!/\b(?:cambi\w*|chang\w*|equivocad\w*|wrong|otro numero|new number)\b/.test(t))return 'quitar_telefono';
 if(!o.lista&&n<=9&&deContacto&&/^(?:(?:y|and|pero|but|ok|entonces|so) )*(?:(?:como|how|donde|where) (?:l[oa] |do i |can i |puedo )?(?:quit\w*|ocult\w*|borr\w*|sac\w*|apag\w*|remove|hide|take|delete|turn))\b/.test(t))return fue(u,'direccion_publica')?'direccion_publica':'quitar_telefono';
 if(!o.lista&&n<=14&&(/\b(?:donde (?:yo )?vivo|donde queda mi casa|mi (?:direccion|casa|domicilio)|where i live|my (?:home |house )?address|my house)\b/.test(t))&&(deContacto&&n<=9||/\b(?:sale|salga|aparece|aparezca|ven|vean|publica\w*|muestra\w*|show\w*|see|visible|public|quit\w*|remove|hide|take)\b/.test(t)&&/\b(?:perfil|profile|publica\w*|public|visible|la gente|people|clientes?|clients?|customers?|todos|everyone)\b/.test(t))&&!/\b(?:cambi\w*|chang\w*|mal|wrong|google|mapa|map|pint\w*|paint|limpi\w*|clean\w*|repar\w*|fix\w*|quien|who can)\b/.test(t))return 'direccion_publica';
 // The review they wrote: where it is, and changing it.
 const RES=/\b(?:resenas?|reviews?|calificacion(?:es)?|opinion(?:es)?|estrellas|stars|ratings?)\b/,trasResena=fue(u,'resena_mia_editar','resena_mia_donde','resena_sin_nombre','resena_borrar')||trasEl(u,/"(?:Editar su reseña|Edit your review|Mis reseñas|My reviews)"/);
 const YO_LA=/\b(?:(?:que|q) (?:yo )?(?:h?e )?(?:puse|puesto|deje|dejado|escribi|escrito|hice|hecho|di|dado)|(?:le |les )?(?:puse|deje|escribi|hice|di) (?:una?|mala|buena|\w+ estrellas?)|(?:i|ive|i have) (?:\w+ )?(?:left|wrote|written|gave|given|posted|made|put)|mis? (?:propias? )?resenas?|my (?:own )?reviews?)\b/;
 const AJENA=/\b(?:me (?:dej|pus|escrib|hic)\w*|left me|about me|(?:de|en|a) mi (?:negocio|perfil|local)|(?:on|to|for|of) my (?:profile|business|page)|falsa|fake|clientes?|customers?|google|tripadvisor|facebook|pelicula|libro|hoja de vida|curriculum|mi trabajo|cuenta|account)\b/;
 if(!o.lista&&n<=22&&(RES.test(t)&&YO_LA.test(t)||trasResena&&n<=12)&&!AJENA.test(t)){
  if(/\b(?:edit\w*|cambi\w*|correg\w*|corrij\w*|modific\w*|actualiz\w*|chang\w*|fix\w*|updat\w*)\b/.test(t)&&!/\bcambiando de tema\b/.test(t))return 'resena_mia_editar';
  if(/\b(?:borr\w*|elimin\w*|quit\w*|delet\w*|remov\w*|take (?:it )?down)\b/.test(t))return 'resena_borrar';
  if(RES.test(t)&&/\b(?:donde|ver|veo|encuentr\w*|lista|todas|where|see|find|list|all)\b/.test(t))return 'resena_mia_donde';
 }
 if(!o.lista&&n<=12&&trasResena&&/\b(?:no (?:me )?(?:acuerdo|recuerdo|se)|se me olvido|(?:dont|cant|do not) (?:remember|recall|know)|i forgot)\b/.test(t)&&/\b(?:llam\w*|nombre|quien|cual|name|who|which|called)\b/.test(t))return 'resena_sin_nombre';
 return null;
}
/** Before «what they already did» (ya-lo-hizo.ts): the place of a business is not changed in the panel, so «I already fixed it» is not about what the panel saves. */
export function trasLaUbicacion(text:string,dichos:readonly string[]):Clave|null{
 const t=fold(text);
 return t.split(' ').length<=10&&fue(dichos,'negocio_ubicacion','negocio_cambio')&&/\b(?:ya (?:l[oa] |les )?(?:corregi|cambie|reporte|avise|hice|puse|mande|dije)|already (?:did|fixed|changed|reported|told)|(?:sale|sigue|aparece) igual|still (?:the same|shows|wrong|there))\b/.test(t)?'negocio_cambio':null;
}
/** The answer inside the open topic, or of something of theirs that needs no topic. null = nothing of this. */
export function delTemaAbierto(text:string,o:{dichos:readonly string[];/** A list on screen: the topic is over. */lista:boolean;l:'es'|'en'}):Clave|null{
 const t=fold(text),n=t.split(' ').length;if(!t||n>24)return null;
 const zona=lugarEnFrase(text),busca=OTRA_COSA.test(t)&&!/^(?:y |and |mejor )?busco (?:a )?otr[oa]s?$/.test(t);
 // Money given and nobody there: where it is reported, never a list of lawyers.
 if(PLATA_DADA.test(t)&&CANTIDAD.test(t)&&SE_FUE.test(t)&&!SU_TRABAJO.test(t)&&!busca)return 'sin_devolver';
 if(busca)return null;
 const delSitio52=deLaRonda52(text,o);if(delSitio52)return delSitio52;
 const delSitio51=deLaRonda51(t,n,o);if(delSitio51)return delSitio51;
 if(/\b(?:correo|e ?mail|cuenta)\b.{0,24}\b(?:(?:ya )?(?:esta|existe|estaba) ?(?:en uso|registrad\w*|ocupad\w*|usad\w*)?|(?:already|is) (?:in use|taken|registered|used|exists?|has an account)|in use|already (?:exists|registered|taken))$/.test(t)&&/\b(?:uso|registrad\w*|ocupad\w*|usad\w*|existe|use|taken|registered|used|exists?|account)\b/.test(t))return 'correo_en_uso';
 // Posted, and it cannot be found: where each thing is.
 if(!o.lista&&n<=14&&PUBLICO.test(t)&&PREGUNTAS.find(([k])=>k==='no_aparece')![1].test(t)&&!/\b(?:facebook|marketplace|instagram|resena|review)\b/.test(t)){const c=QUE_PUBLICO.find(([r])=>r.test(t))?.[1];if(c)return c;}
 if(n<=12&&SI_REVISAN.test(t))return 'revisamos';
 if(/\b(?:check ?mark|blue check|tick|badge|sello|palomita|insignia)\b/.test(t)&&/\b(?:mean\w*|signific\w*|que es|quiere decir|what|is|for)\b/.test(t)&&n<=12)return 'revisamos';
 if(/\b(?:quien|who|donde|where)\b/.test(t)&&/\b(?:(?:sale|sali\w*|queda|quedo|pasa|paso) (?:algo )?(?:mal|malo)|(?:goes?|went|going|is) (?:wrong|badly))\b/.test(t)&&n<=14&&!o.lista)return 'mal_trabajo';
 if(/\b(?:notificacion\w*|notifications?|alertas)\b/.test(t)&&/\b(?:dej\w*|quit\w*|par[ao]r?|apag\w*|desactiv\w*|no quiero|stop|turn off|disable|mute|less|menos)\b/.test(t)&&n<=12)return 'menos_avisos';
 if(!/\b(?:banc\w*|bank\w*|sinpe|facebook|instagram|netflix|gmail|cliente|client|customer)\b/.test(t)&&LES_LLEGO.test(t)&&A_NOMBRE_DEL_SITIO.test(t)&&GANCHO.test(t)&&/\b(?:mensaj\w*|escrib\w*|llam\w*|correo|whats\w*|sms|texto?|messages?|e ?mail(?:ed)?|call(?:ed)?|texted|wrote|contratacr)\b/.test(t))return 'suplantacion';
 if(!o.lista&&n<=14&&/\b(?:me (?:acabo de )?postul(?:e|ar)|aplique (?:a|para|en)|(?:i|ive|just) applied)\b/.test(t)&&!/\b(?:quiero|puedo|como|want|how|can)\b/.test(t))return 'postulacion_contacto';
 if(/\b(?:borr(?:e|o)|desinstal\w*|quite|elimine|deleted|uninstalled|removed)\b.{0,14}\b(?:app|aplicacion)\b/.test(t)&&n<=14)return 'aparato_nuevo';
 if(!o.lista&&n<=12&&/\b(?:how (?:do|can|would) i (?:know|tell)|como (?:se|puedo saber))\b.{0,24}\b(?:any good|good|reliable|trust\w*|legit|bueno|buena|confiable|de confianza|honrad\w*)\b/.test(t)&&!delSitio(text).temas.length)return 'revisamos';
 // Their account is closed to them.
 if(/\b(?:mi|my) (?:cuenta|perfil|account|profile)\b.{0,20}\b(?:bloque\w*|suspend\w*|inhabilit\w*|deshabilit\w*|desactivad\w*|blocked|disabled|locked|banned)\b|\b(?:bloquearon|suspendieron|blocked|suspended|banned) (?:mi|la|my) (?:cuenta|perfil|account|profile)\b/.test(t)&&!/\b(?:banc\w*|bank|facebook|instagram|whatsapp|google|gmail|quiero|como (?:la )?(?:desh|desact)|how (?:do|can) i (?:disable|deact))\b/.test(t))return 'cuenta_bloqueada';
 if(/\b(?:(?:me|nos) (?:robaron|asaltaron|hurtaron)|(?:stole|stolen) (?:my|our)|(?:was|were|got) (?:stolen|robbed)|(?:somebody|someone) stole)\b/.test(t)&&n<=14&&!/\b(?:cerradura\w*|llaves?|alarmas?|camaras?|abogad\w*|clave|cuenta|codigo|locks?|keys?|alarms?|cameras?|lawyer|account|password|plata|money)\b/.test(t)&&!/\b(?:quien|who|entrar|perfil|sesion|log in|profile)\b/.test(t))return 'robo';
 if(!o.lista&&n<=14&&/\b(?:mande|envie|pedi|solicite|sent|requested|asked for)\b.{0,14}\b(?:cotizacion\w*|precios?|quotes?|prices?)\b/.test(t)&&/\b(?:ayer|hace|ya|ago|yesterday|already|last|still|todavia|aun|dias?|days?)\b/.test(t)&&!/\b(?:cliente|client|customer)\b/.test(t))return 'cotizacion_pedida';
 // A job that asks for money.
 if(/\b(?:que (?:le |les )?(?:deposite|pague|transfiera|mande plata)|(?:to|i) (?:deposit|pay|send money))\b.*\b(?:apartar\w*|reservar\w*|guardar\w*|asegurar\w*|hold|save|secure|reserve)\b.*\b(?:puesto|trabajo|empleo|vacante|job|position)\b/.test(t)&&!SU_TRABAJO.test(t))return 'empleo_pide_plata';
   if(/\b(?:trabajo|empleo|puesto|brete|vacante|job|position|employer)\b/.test(t)&&/\b(?:me (?:pid\w*|cobr\w*|exig\w*)|(?:hay|tengo) que (?:pagar|depositar)|(?:asks?|asking|asked|wants?) (?:me )?(?:for|to pay)|want me to pay|(?:have|need) to pay)\b/.test(t)&&/\b(?:\d+|mil|plata|dinero|pagar|deposit\w*|adelant\w*|uniforme|curso|money|pay|fee|cash)\b/.test(t)&&/\b(?:ofrec\w*|entrevist\w*|contrat\w*|para (?:el|un|dar\w*|empezar)|offer\w*|interview\w*|hired|before|to start|me (?:pid\w*|cobr\w*))\b/.test(t)&&!SU_TRABAJO.test(t))return 'empleo_pide_plata';
 if(/\b(?:de|from) (?:una? )?(?:cuenta )?(?:cliente|client|customer) (?:a|to) (?:una? )?(?:cuenta )?(?:pro\b|profesional|professional)|\b(?:pasar|cambiar|convertir|hacer)\w* (?:mi (?:cuenta|perfil) )?(?:a|en) (?:una? )?(?:cuenta )?profesional\b|\b(?:turn|switch|change) (?:my account )?(?:in)?to (?:an? )?pro(?:fessional)?\b/.test(t)&&n<=16)return 'pasar_profesional';
 // How they learn of an answer.
 if(!o.lista&&n<=14&&/\b(?:como (?:me doy cuenta|me entero|se)|how (?:do|will|would) i (?:know|find out)|me avisan|do i get (?:notified|a notification|an alert))\b.{0,30}\b(?:contest\w*|respond\w*|escrib\w*|answer\w*|repl\w*|respon\w*|writes?|messages?)\b/.test(t)&&!/\b(?:de verdad|estaf\w*|confi\w*|scam\w*|real|legit)\b/.test(t)&&!temaAbierto(o.dichos))return 'aviso_respuesta';
 // Typed wrong, and what it was is said.
 if(!o.lista&&n<=14&&SE_EQUIVOCO.test(t)&&/\b(?:puse|escribi|registre|digite|meti|equivoq\w*|publique|put|typed|wrote|entered|spelled|posted)\b/.test(t)){
  if(/\b(?:solicitud|request)\b/.test(t))return 'solicitud_editar';
  if(/\b(?:empleo|vacante|job)\b/.test(t))return 'empleo_editar';
  if(/\b(?:negocio|local|soda|tienda|taller|restaurante|business|shop|store)\b/.test(t))return 'negocio_corregir';
 }
 if(/\b(?:resenas?|reviews?)\b/.test(t)&&/\b(?:equivocad\w*|otro (?:negocio|perfil|lugar)|wrong (?:business|place|profile|person|one))\b/.test(t)&&n<=16)return 'resena_borrar';
 // The work they hired here came out wrong: not somebody new, but whom to tell.
 if(/\b(?:contrat\w*|hired|found|encontr\w*)\b.{0,24}\b(?:(?:por|en|de) (?:aqui|la app|la pagina|contratacr)|(?:through|on|from) (?:here|the app|this app|the site|contratacr|your (?:site|app)))\b/.test(t)&&/\b(?:mal|malo|mala|feo|despeg\w*|quebr\w*|gote\w*|coming (?:loose|off|apart)|loose|broken?|leak\w*|crack\w*|crooked|bad|terrible|wrong|awful|unfinished|half done|a medias)\b/.test(t)&&!/\bme quedo mal\b/.test(t))return 'mal_trabajo';
 // The code that does not arrive while signing up, said without the word.
 if(/\b(?:no (?:me )?(?:ha )?(?:lleg\w*|entra|cae)|(?:didnt|dont|havent|never|not) (?:get|got|gotten|receiv\w*|getting|arriv\w*|come))\b.{0,24}\b(?:correo|e ?mail|codigo|code|link|enlace)\b.{0,20}\b(?:confirm\w*|verif\w*|activ\w*|registr\w*|sign ?up)/.test(t)&&n<=16)return 'codigo_no_llega';
 const correo=quienVeMiCorreo(text,o);if(correo)return correo;
 // A review they wrote and now regret or want to fix: it is edited where it was left, nobody is looked for.
 if(!o.lista&&n<=16&&RESENA_PROPIA.test(t)&&/\b(?:arrepent\w*|equivoq\w*|error|typo|mal\b|borr\w*|quit\w*|elimin\w*|wrong|mistake|delet\w*|remov\w*|regret\w*)\b/.test(t)&&/* Asked how to change it: that question has its own answer. */!/\b(?:cambi\w*|edit\w*|correg\w*|corrij\w*|chang\w*|fix\w*)\b/.test(t))return 'resena_borrar';
 // The code that the screen rejects.
 if(n<=16&&CODIGO_RECHAZADO.test(t)&&!/\b(?:pid(?:io|ieron|en)|asked|banco|bank|sinpe|whatsapp)\b/.test(t))return 'codigo_invalido';
 if(o.lista||n>16)return null;
 const tema=temaAbierto(o.dichos);if(!tema)return null;
 // Another thing is named for certain, and it is not the place: a search.
 if(certezaDe(zona?` ${t} `.replace(` ${zona.frase} `,' '):text,o.l)==='segura'&&loNombrado(text).length)return null;
 for(const [que,r] of PREGUNTAS){const c=que==='ya_di'&&tema==='estafa'&&DATO_PERSONAL.test(t)?'estafa_pasos':RESPUESTA[tema][que];if(c&&r.test(t)&&!(que==='dura'&&/\b(?:cambio|change)\b/.test(t))&&!(que==='dura'&&CUESTA.test(t))&&!(que==='otro_dato'&&/\b(?:pued[oe]|can|poner|put|add|subir|agreg\w*)\b/.test(t))&&!(que==='quitar'&&tema==='avisos'&&/\b(?:cuenta|usuario|perfil|account|user|profile)\b/.test(t))&&!(que==='pierdo'&&/\b(?:resena|review)/.test(t))&&!(que==='corregir'&&/\b(?:cuanto|cuando|how long|when)\b/.test(t))&&!(que==='corregir'&&tema==='solicitud'&&!SE_EQUIVOCO.test(t)))return c;}
 if(tema==='negocio'&&zona&&/\b(?:solo|only|just|nada mas)\b/.test(t))return 'negocio_zonas';
 // «Y el nombre también», after the photo: the same screen.
 if(tema==='datos'&&n<=9&&!temaDeCuenta(text)&&/\b(?:nombre|apellido|foto|telefono|numero|whatsapp|correo|name|photo|picture|phone|number|e ?mail)\b/.test(t)&&/\b(?:tambien|y|puede|puedo|cambi\w*|and|also|too|can|chang\w*|what about)\b/.test(t)&&!/\b(?:quien|ven?|see|who|quit\w*|borr\w*|elimin\w*|remove|delete|uso|use|hide)\b/.test(t))return /\b(?:correo|e ?mail)\b/.test(t)?'cambiar_correo':'cambiar_datos';
 return null;
}
