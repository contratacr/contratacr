/**
 * HOW SOMETHING IS DONE IN CONTRATACR («cómo agrego un servicio a mi perfil», 29-Dec-2026): the app knows it, with its button. The model that answers first
 * does not know the screens and sent people to support. Only an operation of a screen, on something of theirs; advice («cómo subo mis precios sin perder
 * clientes»), a text to write («cómo contesto una reseña mala») and a paper on screen stay with the model.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f’']/g,'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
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

export function usoDeLaApp(texto:string):boolean{
 const t=fold(texto);
 if(QUE_ES.test(t))return true;
 if(!t||t.split(' ').length>14||!PIDE.test(t)||OTRA_COSA.test(t))return false;
 return OPERACION.test(t)||FOTOS.test(t)||PUBLICA.test(t)||NEGOCIO.test(t)||CUANTOS.test(t);
}
