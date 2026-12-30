import {unaVezPorTexto} from '@/lib/asistente/una-vez';
/**
 * HOW SOMETHING IS DONE IN CONTRATACR («cómo agrego un servicio a mi perfil», 29-Dec-2026): the app knows it, with its button. The model that answers first
 * does not know the screens and sent people to support. Only an operation of a screen, on something of theirs; advice («cómo subo mis precios sin perder
 * clientes»), a text to write («cómo contesto una reseña mala») and a paper on screen stay with the model.
 */
const fold=unaVezPorTexto((t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f’']/g,'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim(),200);
const PIDE=/^(?:(?:hola|hi|hello|buenas|disculpe|una consulta|y|and|ok) )*(?:como|donde|en donde|adonde|cuant[oa]s|puedo|se puede|quiero|necesito|quisiera|how|where|can i|i want to|i need to|agregar|add|cambiar|change|editar|edit|publicar|post)\b/;
const HACE='(?:agreg|anad|quit|borr|elimin|cambi|edit|pong|pon(?:er|go)|ve(?:o|r)\\b|encuentr|esta(?:n)?\\b|guard|compart|ocult|verific|modific|actualiz|add|remov|delet|chang|edit|put|upload|see\\b|find|are\\b|is\\b|sav|shar|hid|verif|updat|set\\b)\\w*';
const SUYO='(?:(?:a |en |de |to |on |in |from )?(?:mis?|las?|los|un[oa]?s?|otr[oa]s?|mas|el|my|the|an?|another|more) )*';
const COSA='(?:servicios?|precios?|tarifas?|horarios?|zonas?|cantones|canton|perfil|resenas|favoritos|solicitudes|postulaciones|estadisticas|mensajes|identidad|promociones|cotizaciones|whatsapp|services?|prices?|rates?|hours|schedule|areas?|profile|reviews|favorites|requests|applications|statistics|stats|messages|identity|promotions|quotes)';
const OPERACION=new RegExp(`\\b${HACE} ${SUYO}${COSA}\\b(?! (?:de(?:l)?|of|for|para) (?!(?:mi|mis|un|my|a|los|the) (?:perfil|servicios?|trabajos?|negocio|cuenta|profile|services?|work|business|account)\\b))`);
const FOTOS=/\b(?:agreg|anad|sub|pong|pon|cambi|quit|borr|add|upload|put|chang|remov|delet)\w* (?:(?:mis?|las?|un[oa]?s?|mas|otras?|my|the|a|some|more) )*(?:fotos?|imagen(?:es)?|photos?|pictures?)\b/;
const PUBLICA=/\b(?:public|post)\w* (?:(?:un[oa]?|mis?|otr[oa]|an?|my|another) )*(?:promocion|empleo|vacante|puesto|solicitud|promotion|job|vacancy|request)\b|\b(?:envi|mand|send)\w* (?:(?:una|mi|a|my) )?(?:propuesta|proposal)\b/;
const NEGOCIO=/\b(?:registr|reclam|entr|abr|agreg|encuentr|claim|register|add|open|find)\w* (?:(?:a|en|de|to|on) )?(?:mi|un|my|a) (?:negocio|local|business|shop)\b/;
const CUANTOS=/\b(?:cuant[oa]s|how many) (?:servicios|fotos|zonas|promociones|empleos|trabajos|services|photos|areas|promotions|jobs)\b.{0,25}\b(?:pued|pong|agreg|public|can|add|post)\w*/;
/** What it is and what it costs, of whoever arrives. */
const QUE_ES=/^(?:(?:y|and) )?(?:es gratis|(?:is it|its) free|como me (?:registro|inscribo)|how do i (?:sign up|register)|cuanto (?:cobra|cuesta|vale) (?:contratacr|la app|la pagina)|how much does contratacr (?:cost|charge)|cuant[oa]s? (?:gente|personas) (?:vio|vieron|ve|ven) mi perfil|how many people (?:saw|see|viewed) my profile|como contacto (?:a|con) un profesional|how do i contact a professional)$/;
/** Advice, a boss's timetable, somebody else's site, or a text to write. */
const OTRA_COSA=/\b(?:sin (?:perder|que)|justo|fair|telefono viejo|celular viejo|old phone|without|clientes? (?:se|no)|competencia|competitors?|jefe|patrono|boss|trabajo nuevo|google|facebook|instagram|tiktok|excel|word|canva|escrib\w*|redact\w*|mensaje para|carta|curriculum|cv|resume|write|draft|text to|\d{3,}|mil|si (?:un|el|la) client\w*|if (?:a|the) client)\b/;

/** Round 119. The words of a screen, of whoever offers, looks for or has a business, and the ways of asking: wide on purpose, because what passes is still read against
 *  the closed list (pantallas-de-la-app.ts), which says 0 to advice and searches. */
const DE_LA_APP=/\b(?:perfil|profile|servicios?|services?|precios?|prices?|tarifas?|rates?|fotos?|photos?|pictures?|portada|zonas?|areas?|canton(?:es)?|provincias?|province|pais|country|horario|hours|schedule|atiendo|entre semana|weekdays|verific\w*|verif\w*|check|sello|insignia|badge|resenas?|reviews?|estrellas|stars|solicitud(?:es)?|requests?|propuestas?|proposals?|empleos?|vacantes?|puesto|jobs?|position|postul\w*|appl\w*|promo\w*|descuentos?|discounts?|mensajes?|messages?|chats?|conversacion(?:es)?|favorit\w*|favou?rites?|guard\w*|sav(?:e|ed)|estadisticas|statistics|stats|visitas|views|negocio|local|tienda|soda|restaurante|taller|business|shop|store|restaurant|cotizacion(?:es)?|cotizar|quotes?|clientes?|clients?|customers?|citas?|agenda\w*|appointments?|cuenta|account|registr\w*|inscrib\w*|sign up|app|aplicacion|pagina|page|site|contratacr|compart\w*|share|enlace|link|qr|publi\w*|post(?:ed)?|ofertas?|offers?|(?:mi|my) (?:whatsapp|telefono|numero|cedula|phone|number)|busquedas?|search(?:es)?|calificacion(?:es)?|listed|oficios?|idiomas?|languages?|menu|de primer[oa]|first)\b/;
const VERBO='(?:agreg|anad|pon|quit|borr|elimin|cambi|edit|corregi|publi|registr|inscrib|verific|sub|compart|ocult|escond|paus|cerr|cancel|anul|retir|respond|contest|guard|baj|desactiv|salir|ver\\b|que me|contratar|add|put|remov|delet|chang|edit|post|sign up|register|verify|upload|share|hide|pause|close|cancel|withdraw|reply|save|stop|see\\b|claim|list|reclam|dejar)\\w*';
const PREGUNTA=new RegExp(`\\b(?:como(?! \\d)|donde|en que parte|cuant[oa]s?|puedo|se (?:puede|ocupa|necesita)|que (?:significa|es)|para que sirve|(?:quiero|quisiera|necesito|ocupo|me gustaria|hay que|tengo que|want to|need to|would like to) (?:me |lo |la )?${VERBO}|ya no quiero|no (?:se (?:como|donde)|encuentro|me sale|veo|aparece|sale)|(?:hay|tienen) (?:un |una |alguna )?(?:forma|manera|limite|maximo|agenda|app)|me equivoque|la gente puede|how|where|can (?:i|my|you|people|clients|customers|anyone|two)|do i|is there|does|what (?:is|does)|cant|dont (?:know|see))\\b`);
/** Words of the site and of nothing else: in the middle of a chat about another thing, only these. */
const SOLO_DE_AQUI=/\b(?:(?:mi|my|el|un) (?:perfil|profile)|solicitud(?:es)?|propuestas?|proposals?|promocion(?:es)?|promotions?|favorit\w*|resenas?|reviews?|verific\w*|verified|contratacr|la app|the app|(?:la|esta|the|this) (?:pagina|page|site)|mis (?:servicios|empleos|estadisticas|mensajes|zonas|precios)|my (?:services|jobs|statistics|messages|areas|prices)|mi (?:cuenta|negocio)|my (?:account|business|shop)|(?:guard|sav)\w* (?:a |un |uno |una |one |este |ese |this |that )+)\b/;
/** «Ahora trabajo también en Alajuela, cómo lo pongo»: something of theirs that changed, with no word of a screen. */
const LO_PONGO=/\b(?:trabajo|atiendo|ofrezco|hago|cobro|voy|abro|cierro|vendo|me deben?|hablo|i (?:work|do|offer|charge|open|close|sell)|we (?:open|close|offer))\b.{0,60}\b(?:(?:como|donde) (?:l[oa]s? |le |se )?(?:pongo|pone|cambio|agrego|edito|quito|actualizo|indico|digo aqui|veo)|(?:how|where) (?:do|can) i (?:put|add|change|say|show|set|update|remove) (?:it|that|them)?)/;
const DE_MI_PARTE=/^(?:(?:y|and) )?(?:como|donde|how do i) (?:pongo|digo|say) (?:que|that) (?:yo |solo |tambien |i |no )*(?:hablo|atiendo|trabajo|hago|doy|speak|work|do)\b|\bque me (?:encuentren|vean|busquen|contacten)\b|\b(?:mi|my) (?:perfil|negocio|profile|business|shop) (?:no|doesnt|does not|isnt|ya|still)\b/;
const DICE_QUE=new RegExp(`${DE_LA_APP.source}|\\b(?:${VERBO}|cuant[oa]s|how many|cuanto (?:cuesta|vale|cobran)|how much)\\b`);
/** They look for somebody, or for something to buy: a list, not a screen. */
const BUSCA=/\b(?:busco|buscamos|quien (?:me|hace|arregla|repara|vende|instala)|alguien que|cerca de|looking for|find me|who (?:can|does|fixes)|near me|(?:ocupo|necesito|need) (?:un|una|a|an|a un|al) (?!(?:cuenta|perfil|cita|account|profile)\b))\b/;
/** Advice, or words to say to somebody. */
const CONSEJO=/\b(?:postularme (?:para|como|a|de)|apply (?:as|for a)|curriculum|cv|resume|cover letter|carta|entrevista|interview|que (?:mas )?(?:pongo|escribo)(?! (?:para|si))|por mi cuenta|on my own|reclam\w* a|(?:necesito|ocupo|quiero|quisiera|need|want) (?:\w+ ){0,3}(?:cotiz\w*|quotes?|estimates?)|\d{3,}|mil|escrib(?:a|ame|ir|eme)|redact\w*|write (?:me|a|an)|help me write|draft|mensaje para|text to|que le (?:digo|contesto|respondo)|what (?:do|should) i say|sin que se|sin perder|deberia|should i|conviene|(?:abrir|poner|montar|empezar|pong[oa]|start|open) (?:un|una|mi|a|my) (?:negocio|tienda|local|restaurante|soda|business|shop|store)(?! (?:en|on|in) (?:contratacr|la (?:pagina|app)|the (?:app|site)|aqui))\b(?!$)|mi jefe|my boss|patron(?:o|a)?|entrega|delivery|google|facebook|instagram|tiktok|excel|word|canva)\b/;
/** «Cómo contesto una reseña mala»: what to say, and not where. */
export const COMO_CONTESTARLA=/\b(?:como|how)\b.{0,20}\b(?:contest|respond|repl|answer)\w* (?:a )?(?:una?|la|esta|to a|a|an|to) (?:\w+ )?(?:resenas?|reviews?|comentarios?)(?: \w+)?$/;
const MALA=/\b(?:mal[oa]s?|negativ\w*|fe[oa]s?|grosera|injusta|bad|negative|rude|unfair|angry)\b/;
export const pideQueDecir=(texto:string):boolean=>{const t=fold(texto);return COMO_CONTESTARLA.test(t)&&MALA.test(t);};
/** `sigue`: the last answer was one about the app, and a short question after it is about that. `empezada`: there is a chat about another thing. */
export function pareceDelUso(texto:string,sigue=false,empezada=false):boolean{
 const t=fold(texto),n=t.split(' ').length;
 if(!t||n>30||CONSEJO.test(t)||pideQueDecir(texto)||BUSCA.test(t)||empezada&&!sigue&&!SOLO_DE_AQUI.test(t))return false;
 if(LO_PONGO.test(t)||DE_MI_PARTE.test(t))return true;
 return DE_LA_APP.test(t)&&(PREGUNTA.test(t)||/\?/.test(texto))||/* «Qué sigue», «no me sale», «¿seguro?»: nothing says which screen. */sigue&&n<=14&&DICE_QUE.test(t)&&(PREGUNTA.test(t)||/\?/.test(texto)||/^(?:y|and|pero|but|what about)\b/.test(t));
}
/** Advice and somebody else's things, also for the plain rules. */
export const noEsDelUso=(texto:string):boolean=>{const t=fold(texto);return CONSEJO.test(t)||OTRA_COSA.test(t)||pideQueDecir(texto);};
export function usoDeLaApp(texto:string):boolean{
 const t=fold(texto);
 if(QUE_ES.test(t))return true;
 if(!t||t.split(' ').length>14||!PIDE.test(t)||OTRA_COSA.test(t))return false;
 return OPERACION.test(t)||FOTOS.test(t)||PUBLICA.test(t)||NEGOCIO.test(t)||CUANTOS.test(t);
}
