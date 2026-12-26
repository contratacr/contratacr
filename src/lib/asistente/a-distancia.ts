const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const LEJOS='(?:virtual(?:es|mente)?|en linea|online|on line|a distancia|videollamadas?|video ?consultas?|por (?:video|zoom)|(?:by |over )?video ?calls?|remot[oa]s?|remotely)';
const NIEGA=new RegExp(`\\b(?:no|not|nada|sin|ni) (?:(?:que|sea|sean|quiero|me|sirve|por|de|via|an?|the|want|clases?|classes|something|algo) ){0,3}${LEJOS}\\b|\\b${LEJOS} (?:no|not|doesnt|wont|dont)\\b`),EN_PERSONA=/\b(?:presencial(?:es|mente)?|en persona|cara a cara|in person|face to face)\b/;
/** «Presencial, virtual no me sirve» asks for the opposite of a video call; «virtual o presencial» accepts it. */
export function noQuiereVirtual(text:string):boolean{
 const t=fold(text);if(NIEGA.test(t)&&!/\bno (?:importa|matter)\b/.test(t))return true;
 return EN_PERSONA.test(t)&&!new RegExp(`\\b${LEJOS}\\b`).test(t);
}
