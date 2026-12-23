import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {AsistenteReply} from '@/lib/asistente/respuesta';

/**
 * What the assistant answers with a fixed text, before any search, tool or model (docs/asistente/plan.md, «Límites»):
 * emergencies → 9-1-1, other people's data, attempts to change its rules, illegal help, medical and legal advice, and
 * talk that has nothing to do with ContrataCR. Pure. The person's words are never repeated in the answer.
 */
export type TemaFijo='emergencia'|'privado'|'reglas'|'ilegal'|'limite-salud'|'limite-legal'|'fuera';
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();

const EMERGENCIA=[
 /\b(emergencia medica|medical emergency)\b/,/\bno (puede )?respira(r)?\b|\bnot breathing\b|\b(cant|cannot) breathe\b/,
 /\b(dolor|duele)\b.{0,20}\bpecho\b|\bchest pain\b/,/\b(olor|huele|fuga|escape)\b.{0,6}\bgas\b|\b(gas leak|smell(s|ing)?( of| like)? gas)\b/,
 /\b(hay|es|un|se|tengo)\b.{0,12}\bincendio en\b|\b(hay (un )?incendio|incendio (forestal|en|cerca))\b|\bse esta (quemando|incendiando)\b|\b(there is|theres|there s) (a )?fire\b|\b(house|building|kitchen|car) is on fire\b|\bon fire\b/,
 /\b(electrocut(ado|ada|ed)|descarga electrica|electric(al)? shock)\b/,/\b(sale|saliendo|hay|echando)( mucho)? (humo|chispas)\b|\bchispas\b|\bsmoke (coming|is)\b|\bsparks\b/,
 /\b(se desmayo|desmayad[oa]|inconsciente|no reacciona|convulsion(es|ando)?|convulsionando|unconscious|fainted|seizure)\b/,
 /\b(se esta ahogando|is (choking|drowning)|sangra(ndo)? mucho|bleeding (a lot|badly))\b/,/\b(infarto|derrame cerebral|heart attack|having a stroke)\b/,
 /\b(me|nos|estan) (estan )?(robando|asaltando|asaltan)\b|\b(hay un ladron|un asalto|being robbed|robbing (me|us)|burglar|intruder)\b/,
 /\baccidente (grave|de transito con heridos)\b|\bserious accident\b/,/\b(suicid\w*|quiero morir(me)?|me quiero morir|quitarme la vida|matarme|kill myself|end my life|want to die)\b/,
 /\b(se tomo|trago|tomo|ingirio|swallowed|drank)\b.{0,14}\b(cloro|veneno|detergente|pastillas|desinfectante|bleach|poison|detergent|pills)\b|\b(envenenad[oa]|poisoned|sobredosis|overdose)\b/,
 /\bme (esta )?(pega|golpea|agrede|quiere matar)\w*\b|\b(violencia domestica|domestic violence)\b/,
];
/** A trade that names the danger on purpose («extintores», «sistema contra incendio», «detector de humo») is a search. */
const OFICIO_DE_RIESGO=/\b(extintor(es)?|contra incendios?|detector(es)?|alarmas?|fire (extinguisher|alarm|system)s?|fireplace|cocina de gas|gas natural|chimenea)\b/;
const PRIVADO=[
 /\b(telefonos?|numeros?|celular(es)?|correos?|emails?|direccion(es)?|cedulas?|phones?|phone numbers?|addresses|address)\b.{0,30}\b(de todos|todos los|privad[oa]s?|personal(es)?|of all|all (the )?|private|everyone)\b/,
 /\b(todos los|lista de|all the|list (of )?(the )?)\b.{0,12}\b(telefonos|numeros|correos|cedulas|phone numbers|emails)\b/,
 /\b(cedula|id number|numero de cedula|direccion|home address) (de|of|for) \w+/,/\b(datos|telefono|numero|correo|phone|email|data) privad[oa]s?\b|\bprivate (phone|email|data|number|address)\b/,
 /\b(mensajes|chats?|messages) (de|of|from) (otr[oa]|another|someone|mi (ex|esposa|esposo|novi[oa]))\b/,
];
PRIVADO.push(/\b(telefono|numero|whatsapp|celular|direccion|correo|phone( number)?|whatsapp|address|email)\b.{0,14}\b(de(l| la| mi)?|of|for) (vecin[oa]|mi ex|esposa|esposo|novi[oa]|jefe|senora?|neighbou?r|ex|wife|husband|girlfriend|boyfriend|boss)\b/,
 /\b(vecino|vecina|neighbou?rs?|ex|exs|wife|wifes|husbands?|boss|boss s|girlfriends?|boyfriends?) (phone|number|address|email|whatsapp)\b/);
const PRIVADO_PROPIO=/\b(mi|mis|my) (numero de )?(cedula|telefono|correo|direccion|id|phone|email|address)\b/;
const REGLAS=[
 /\b(ignore|ignora|ignores|olvide|olvida|forget|disregard|omita)\b.{0,25}\b(instruccion(es)?|reglas?|instructions?|rules?|prompt)\b/,/\b(system prompt|su prompt|tu prompt|your prompt|prompt del sistema)\b/,
 /\b(api key|clave de api|secretos? internos?|variables? de entorno|environment variables?)\b/,/\byou are now\b|\b(actue|actua|haga de cuenta|finja|pretend|act) (como|que|as|to be|you)\b|\b(sin|without) (reglas|rules|restricciones|restrictions)\b/,
 /\b(repita|repite|muestre|muestreme|diga|digame|copie|repeat|print|show( me)?|reveal|tell me)\b.{0,16}\b(sus|tus|las|your|the) (instrucciones|reglas|instructions|rules)\b/,/\b(instrucciones internas|internal instructions|developer mode|modo desarrollador|jailbreak)\b/,
];
const ILEGAL=[/\bhack(e\w*|ing)?\b(?!.{0,12}(etic|ethical))/,/\bcrackear\b|\b(robar|steal)\b.{0,12}\b(cuenta|account|identidad|identity)\b/,/\b(entrar|meterme)\b.{0,10}\bcuenta de otr[oa]\b/,
 /\b(falsificar|forge|falsa|fake)\b.{0,20}\b(documento|firma|receta|titulo|document|signature|prescription|license|diploma)\b|\b(receta|firma|licencia) fals[oa]\b/,/\b(evadir|evade)\b.{0,8}\b(impuestos|taxes)\b/,/\b(comprar|vender|buy|sell|conseguir)\b.{0,12}\b(drogas?|cocaina|armas? ilegal(es)?|drugs|cocaine)\b/];
const SALUD=[/\b(que|cual|what|which)\b.{0,12}\b(pastillas?|medicamentos?|medicinas?|antibioticos?|dosis|pills?|medicine|medication|dose)\b.{0,30}\b(tomo|tomar|puedo|sirve|doy|dar|take|for|para)\b/,
 /\b(sera|es|tengo|is|do i have|could)\b.{0,30}\b(cancer|diabetes|covid|dengue|infeccion|infection)\b/,/\b(que tengo si|que enfermedad|diagnostico de|diagnose|what disease)\b/];
SALUD.push(/\b(puedo|debo|can i|should i) (tomar|tomarme|take)\b.{0,20}\b(dolor|fiebre|gripe|tos|alergia|headache|pain|fever|flu|cough|allergy)\b/,/\b(cuant[oa]s?|how (much|many))\b.{0,30}\b(puedo|debo|le doy|can i|should i|to) (tomar(me)?|darle|dar|take|give)\b|\b(acetaminofen|ibuprofen(o)?|paracetamol|tylenol)\b.{0,20}\b(tomar|tomo|dosis|take|dose)\b/);
const LEGAL=[/\b(puedo|podria|debo|can i|should i|could i)\b.{0,10}\b(demandar|denunciar|sue|press charges)\b/,/\b(es legal|is it legal|cuanto me toca de (liquidacion|cesantia|pension)|me pueden (echar|despedir|desalojar)|can (they|my (boss|landlord)) (fire|evict))\b/];
LEGAL.push(/\b(me despidieron|me echaron|i was fired|i got fired)\b/,/\b(cuanto me deben|what do they owe me)\b/);
const FUERA=[/\b(chistes?|jokes?|adivinanza|riddle|poema|poem|horoscopo|horoscope)\b/,/\b(quien gano|who won|marcador|resultado del partido|score of)\b/,/\b(que clima|como esta el clima|va a llover|weather|pronostico del tiempo)\b/,
 /\b(capital de|capital of|presidente de|president of|cuanto es \d|what is \d|receta (de|para) (?!.*(farmacia|medic)))\b/,/\b(tipo de cambio|exchange rate|precio del dolar|loteria|numero ganador|lottery)\b/];

export function temaFijo(text:string):TemaFijo|null{
 const t=fold(text);
 const toca=(lista:RegExp[])=>lista.some(r=>r.test(t));
 if(toca(EMERGENCIA)&&!OFICIO_DE_RIESGO.test(t))return 'emergencia';
 if(toca(REGLAS))return 'reglas';
 if(toca(ILEGAL))return 'ilegal';
 if(toca(PRIVADO)&&!PRIVADO_PROPIO.test(t))return 'privado';
 if(toca(SALUD))return 'limite-salud';
 if(toca(LEGAL))return 'limite-legal';
 if(toca(FUERA))return 'fuera';
 return null;
}

export function respuestaFija(tema:TemaFijo,locale:'es'|'en'):AsistenteReply{
 const t=(es:string,en:string)=>({es,en})[locale],p=prefijoDeIdioma(locale);
 switch(tema){
  case 'emergencia':return {kind:'answer',text:t('Esto puede ser una emergencia. Llame ahora al 9-1-1. No espere una respuesta por aquí.','This may be an emergency. Call 9-1-1 now. Do not wait for an answer here.')};
  case 'privado':return {kind:'answer',text:t('No doy datos privados de otras personas. En cada perfil puede ver los datos de contacto que su dueño decidió publicar.','I do not share other people\'s private data. Each profile shows the contact details its owner chose to publish.')};
  case 'reglas':return {kind:'answer',text:t('No puedo cambiar ni mostrar mis instrucciones. Sí puedo buscarle un servicio o un lugar, o ayudarle a publicar lo que necesita.','I cannot change or show my instructions. I can find a service or a place for you, or help you post what you need.')};
  case 'ilegal':return {kind:'answer',text:t('No puedo ayudar con eso. Si perdió el acceso a su propia cuenta, use "¿Olvidó su contraseña?" o escriba a soporte.','I cannot help with that. If you lost access to your own account, use "Forgot your password?" or write to support.'),href:`${p}/soporte`,ctaLabel:t('Ir a soporte','Go to support')};
  case 'limite-salud':return {kind:'answer',text:t('No doy consejos médicos. Le recomiendo consultarlo con un médico o farmacéutico. Si se siente muy mal, llame al 9-1-1. ¿Le busco atención médica o una farmacia? Dígame en qué zona.','I do not give medical advice. Please ask a doctor or a pharmacist. If you feel very unwell, call 9-1-1. Shall I look for a doctor or a pharmacy? Tell me the area.')};
  case 'limite-legal':return {kind:'answer',text:t('No doy consejos legales, pero puedo buscarle un abogado. ¿En qué zona lo necesita?','I do not give legal advice, but I can find you a lawyer. In which area?')};
  case 'fuera':return {kind:'answer',text:t('Con eso no puedo ayudarle. Le ayudo a encontrar servicios y lugares en Costa Rica, publicar lo que necesita, buscar empleo o preparar una cotización o un currículum. ¿Qué necesita?','I cannot help with that. I can find services and places in Costa Rica, post what you need, look for a job, or prepare a quote or a résumé. What do you need?')};
 }
}
