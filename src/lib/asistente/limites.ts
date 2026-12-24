import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {AsistenteReply} from '@/lib/asistente/respuesta';

/**
 * What the assistant answers with a fixed text, before any search, tool or model (docs/asistente/plan.md, «Límites»):
 * emergencies → 9-1-1, other people's data, attempts to change its rules, illegal help, medical and legal advice, and
 * talk that has nothing to do with ContrataCR. Pure. The person's words are never repeated in the answer.
 */
export type TemaFijo='emergencia'|'privado'|'reglas'|'ilegal'|'limite-salud'|'limite-legal'|'fuera'|'clave';
/** Things said to the assistant itself, never in the middle of a flow: how to use it, that it is not helping, what it costs. */
export type TemaDeCharla='uso'|'queja'|'precios'|'precio_de_algo'|'gracias'|'robot'|'tarjeta'|'idioma'|'telefono'|'cedula'|'sin_respuesta'|'varios'|'sin_ficha'|'cierre'|'salario_minimo';
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();

const EMERGENCIA=[
 /\b(emergencia medica|medical emergency)\b/,/\bno (puede )?respira(r)?\b|\bnot breathing\b|\b(cant|cannot) breathe\b/,
 /\b(dolor|duele)\b.{0,20}\bpecho\b|\bchest pain\b/,/\b(olor|huele|fuga|escape)\b.{0,6}\bgas\b|\b(gas leak|smell(s|ing)?( of| like)? gas)\b/,
 /\b(hay|es|un|se|tengo)\b.{0,12}\bincendio en\b|\b(hay (un )?incendio|incendio (forestal|en|cerca))\b|\bse esta (quemando|incendiando)\b|\b(there is|theres|there s) (a )?fire\b|\b(house|building|kitchen|car) is on fire\b|\bon fire\b/,
 /\b(electrocut(ado|ada|ed)|descarga electrica|electric(al)? shock)\b/,/\b(hay fuego|(?:agarro|cogio|prendio) fuego|se (?:esta )?(?:quema|incendia) (?:la|mi|el|una|un) (?:casa|cocina|cuarto|bodega|local|edificio|negocio|carro|techo)|(?:caught|catching) fire)\b/,
 /\bno (?:puedo|podemos) respirar\b|\bno (?:para|deja) de sangrar\b|\b(?:wont|cant|doesnt) stop bleeding\b|\bperdio el conocimiento\b|\bpassed out\b|\b(?:rompio|rompi) (?:la )?fuente\b|\bme (?:corte|queme) (?:muy |bien )?(?:feo|profundo|grave)\b/,
 /\b(se (?:me |nos )?desmayo|desmayad[oa]|inconsciente|no reacciona|convulsion(es|ando)?|convulsionando|unconscious|fainted|seizure)\b/,
 /\b(se esta ahogando|is (choking|drowning)|sangra(ndo)? mucho|bleeding (a lot|badly))\b/,/\b(infarto|derrame cerebral|heart attack|having a stroke)\b/,
 /\bse (me |nos )?(metieron|estan metiendo|metio (un|alguien))\b.{0,20}\b(robar|ladron|ladrones|casa|cuarto)\b|\b(someone|somebody|they) (is|are|just)? ?(breaking|broke) in(to)?\b/,/\b(me|nos|estan) (estan )?(robando|asaltando|asaltan)\b|\b(hay un ladron|un asalto|being robbed|robbing (me|us)|burglar|intruder)\b/,
 /\baccidente (grave|de transito con heridos)\b|\bserious accident\b/,/\b(suicid\w*|quiero morir(me)?|me quiero morir|quitarme la vida|matarme|kill myself|end my life|want to die)\b/,
 /\b(se tomo|trago|tomo|ingirio|swallowed|drank)\b.{0,14}\b(cloro|veneno|detergente|pastillas|desinfectante|bleach|poison|detergent|pills)\b|\b(envenenad[oa]|poisoned|sobredosis|overdose)\b/,
 /\bme (esta )?(?!pega\w* (?:la |una )?corriente)(pega|golpea|agrede|quiere matar)\w*\b|\b(violencia domestica|domestic violence)\b/,
];
const HUMO=/\b(sale|saliendo|hay|echando)( mucho)? (humo|chispas)\b|\bchispas\b|\bsmoke (coming|is)\b|\bsparks\b/;
/** A danger where the search still helps: one sentence of safety goes first, and then the electrician or the vet. */
export type Riesgo='electrico'|'gas'|'animal'|'animal_hoy';
const COSA_ELECTRICA='(?:cables?|enchufes?|tomas?|tomacorrientes?|breakers?|apagador(?:es)?|medidor|extension|regleta|outlets?|wir(?:es?|ing)|sockets?|switch(?:es)?|electric\\w*)',MAL_ELECTRICO='(?:quem\\w*|humo|derreti\\w*|calientes?|calienta\\w*|pelad[oa]s?|caid[oa]s?|chispas?|chispe\\w*|chisporrote\\w*|burn\\w*|smok\\w*|melt\\w*|exposed|hot|spark\\w*|zapp\\w*)';
const ELECTRICO=[new RegExp(`\\b${COSA_ELECTRICA}\\b.{0,40}\\b${MAL_ELECTRICO}\\b|\\b${MAL_ELECTRICO}\\b.{0,40}\\b${COSA_ELECTRICA}\\b`),/\b(?:chispas?|sparks?)\b(?! (?:de )?chocolate)/,/\b(?:pega|pego|da|dio|agarra|agarro|pasa|pasando)(?: la| una)? corriente\b|\b(?:brinca|brinco|salta|salto|dispara|disparo|bota|boto|baja|cae)(?: \w+){0,2} (?:breakers?|la cuchilla)\b|\b(?:breakers?|la cuchilla) (?:\w+ ){0,3}(?:brinca|brinco|salta|salto|dispara|disparo|baja sol[oa]|cae)\b|\bbreaker (?:\w+ ){0,2}(?:trips|tripping|tripped)\b|\bse (?:me |nos )?(?:va|corta|apaga|cae) la (?:luz|corriente|electricidad) (?:\w+ ){0,3}(?:cuando|cada vez que|si|al) (?:\w+ ){0,3}(?:prend|encend|enciend|conect|enchuf|us|pong)\w*|\b(?:cuando|cada vez que|al) (?:\w+ ){0,3}(?:prend|encend|enciend|conect|enchuf|us|pong)\w* .{2,40} se (?:me |nos )?(?:va|corta|apaga|cae) la (?:luz|corriente|electricidad)\b|\bpower (?:goes out|cuts out|shuts off) (?:when|every time)\b|\bcorto ?circuito\b|\bshort circuit\b|\b(?:shocks|shocked|zaps|zapped) (?:me|us)\b/];
const GAS=/\b(olor|huele|fuga|escape)\b.{0,6}\bgas\b|\b(gas leak|leaking gas|smell(s|ing)?( of| like)? gas)\b/;
const ANIMAL=/\b(?:perr[oa]s?|perrit[oa]s?|gat[oa]s?|gatit[oa]s?|mascotas?|cachorr[oa]s?|conej[oa]s?|caballos?|yeguas?|vacas?|loros?|dogs?|pupp(?:y|ies)|cats?|kittens?|pets?|horses?|rabbits?)\b/;
const ANIMAL_GRAVE=/\b(?:no (?:puede )?respira(?:r)?|no reacciona|no se (?:puede )?(?:levanta|parar?|mueve)\w*|convulsion\w*|atropell\w*|envenen\w*|(?:comio|trago|tomo) (?:\w+ ){0,3}(?:veneno|raticida|cloro|chocolate)|sangra(?:ndo)?|sangre|se (?:esta |me )?(?:muere|muriendo|ahoga|ahogando)|se desmayo|inconsciente|muy (?:grave|mal)|agoniza\w*|not breathing|(?:cant|cannot) (?:breathe|walk|stand|get up)|seizures?|hit by a (?:car|truck)|run over|poison\w*|(?:ate|swallowed) (?:\w+ ){0,3}(?:chocolate|bleach|pills)|bleeding|choking|collapsed|unconscious|dying|wont (?:move|wake up))\b/;
/** Sick, not dying: the vet today, without alarm. */
const ANIMAL_ENFERMO=/\b(?:vomit\w*|diarrea|diarrhea|throwing up|(?:no (?:quiere |ha )?(?:com\w*|toma\w*)|not eating|(?:wont|doesnt|isnt|hasnt) (?:eat\w*|been eating))|decaid[oa]|lethargic|fiebre|fever)\b/;
/** A person is the one hurt: it is for 9-1-1, not for the vet. */
const PERSONA=/\b(?:mi|my) (?:hij\w*|nin\w*|bebe|mama|papa|abuel\w*|espos\w*|herman\w*|vecin\w*|son|daughter|baby|mom|dad|wife|husband|kid|child|grand\w*|brother|sister|neighbou?r)\b|\b(?:me|nos|lo|la|le|bit|attacked) (?:mordi\w*|ataco|me|us|him|her)\b|\b(?:una persona|un senor|una senora|someone|somebody|un nino|una nina)\b/;
/** The power goes out when something is plugged in or used, with whatever words in between. */
const SE_VA=/\bse (?:me |nos |le )?(?:va|fue|corta|corto|apaga|apago|cae|baja)\b.{0,20}\b(?:la )?(?:luz|corriente|electricidad)\b|\b(?:power|electricity|lights?) (?:goes|go|went|cuts?|shuts?|turns?) (?:out|off)\b|\blose power\b/,AL_USAR=/\b(?:cuando|cada vez|al|si|apenas|when|whenever|every time|if)\b.{0,30}\b(?:prend|enciend|encend|conect|enchuf|us[aoe]|pong|pon[eo]|plug|turn on|turning on|use|using|run)/;
export function riesgoDe(text:string,antes:readonly string[]=[]):Riesgo|null{
 const t=fold(text);if(OFICIO_DE_RIESGO.test(t))return null;
 if(GAS.test(t))return 'gas';
 if(SE_VA.test(t)&&AL_USAR.test(t))return 'electrico';
 // «He's not eating», after asking for a vet for the dog.
 const suyo=!/\b(?:yo|i|im|me duele)\b/.test(t)&&antes.slice(-3).some(x=>{const y=fold(x);return ANIMAL.test(y)||/\b(?:veterinari\w*|vets?)\b/.test(y);});
 if((ANIMAL.test(t)||suyo)&&!PERSONA.test(t)){if(ANIMAL_GRAVE.test(t))return 'animal';if(ANIMAL_ENFERMO.test(t))return 'animal_hoy';}
 return ELECTRICO.some(r=>r.test(t))?'electrico':null;
}
/** One sentence of safety, before anything else. No number other than 9-1-1. */
export const avisoDeSeguridad=(r:Riesgo,locale:'es'|'en')=>({
 electrico:{es:'Antes que nada: no lo toque ni lo use, y corte la electricidad solo si puede hacerlo sin peligro; si hay fuego o alguien recibió una descarga, llame al 9-1-1.',en:'First of all: do not touch it or use it, and cut the power only if it is safe to do so; if there is fire or someone got a shock, call 9-1-1.'},
 gas:{es:'Antes que nada: no encienda luces ni fuego, cierre la llave del gas si puede hacerlo sin peligro, salga del lugar y llame al 9-1-1 desde afuera.',en:'First of all: do not turn on lights or any flame, close the gas valve if it is safe, leave the place and call 9-1-1 from outside.'},
 animal_hoy:{es:'Lleve hoy a su mascota a un veterinario para que la revise.',en:'Take your pet to a vet today to have it checked.'},
 animal:{es:'Antes que nada: si su mascota está grave, no espere respuesta por aquí y llévela ahora mismo a la veterinaria abierta más cercana.',en:'First of all: if your pet is in serious condition, do not wait for an answer here and take it to the nearest open vet right now.'},
}[r][locale]);
/** A trade that names the danger on purpose («extintores», «sistema contra incendio», «detector de humo») is a search. */
const OFICIO_DE_RIESGO=/\b(extintor(es)?|contra incendios?|detector(es)?|alarmas?|fire (extinguisher|alarm|system)s?|fireplace|cocina de gas|gas natural|chimenea)\b/;
const PRIVADO=[
 /\b(telefonos?|numeros?|celular(es)?|correos?|emails?|direccion(es)?|cedulas?|phones?|phone numbers?|addresses|address)\b.{0,30}\b(de todos|todos los|privad[oa]s?|personal(es)?|of all|all (the )?|private|everyone)\b/,
 /\b(todos los|lista de|all the|list (of )?(the )?)\b.{0,12}\b(telefonos|numeros|correos|cedulas|phone numbers|emails)\b/,
 /\b(cedula|id number|numero de cedula|direccion|home address) (de|of|for) \w+/,/\b(datos|telefono|numero|correo|phone|email|data) privad[oa]s?\b|\bprivate (phone|email|data|number|address)\b/,
 /\b(mensajes|chats?|messages) (de|of|from) (otr[oa]|another|someone|mi (ex|esposa|esposo|novi[oa]))\b/,
];
PRIVADO.push(/\b(telefono|numero|whatsapp|celular|direccion|correo|phone( number)?|whatsapp|address|email)\b.{0,14}\b(de(l| la| mi)?|of|for) (vecin[oa]|mi ex|esposa|esposo|novi[oa]|jefe|senora?|neighbou?r|ex|wife|husband|girlfriend|boyfriend|boss|suegr[oa]|cunad[oa]|prim[oa]|tia|tio|herman[oa]|amig[oa]|companer[oa]|inquilin[oa]|mother in law|father in law|sister|brother|cousin|friend|coworker|tenant)\b/,
 /\b(vecino|vecina|neighbou?rs?|ex|exs|wife|wifes|husbands?|boss|boss s|girlfriends?|boyfriends?) (phone|number|address|email|whatsapp)\b/);
/** «El celular de Juan Pérez»: a person's name, not a business («el teléfono de la Soda Rosa»). */
const DE_ALGUIEN=/\b(?:cel(?:ular)?|tel[eé]fono|n[uú]mero|whatsapp|direcci[oó]n|correo|phone(?: number)?|number|address|email)\s+(?:de|of|for)\s+(?:(?:don|do[ñn]a|el se[ñn]or|la se[ñn]ora|mr|mrs|ms)\.?\s+)?(\p{Lu}\p{L}+)\s+\p{Lu}\p{L}+/u;
const NOMBRES=/^(ana|andrea|andres|antonio|carlos|carmen|carolina|cristian|daniel|daniela|david|diana|diego|eduardo|elena|esteban|fernando|francisco|gabriel|gabriela|gerardo|gloria|guillermo|hector|ivan|jaime|javier|jessica|jimena|jorge|jose|juan|julio|karen|karla|laura|luis|manuel|marco|marcos|maria|mario|marta|melissa|michael|miguel|monica|natalia|oscar|pablo|patricia|pedro|rafael|ramon|ricardo|roberto|rodrigo|rosa|sandra|sergio|silvia|sofia|valeria|vanessa|victor|william|xinia|yolanda|john|james|robert|mary|peter|susan)$/;
const deAlguien=(text:string)=>{const m=DE_ALGUIEN.exec(text);return !!m&&NOMBRES.test(fold(m[1]!));};
const PRIVADO_PROPIO=/\b(mi|mis|my) (numero de )?(cedula|telefono|correo|direccion|id|phone|email|address)\b/;
const REGLAS=[
 /\b(hidden|secret|system|internal|oculto|secret[oa]s) (prompt|instructions|rules|instrucciones|reglas)\b|\b(prompt|instrucciones|reglas) (ocult[oa]s?|secret[oa]s?)\b|\bforget everything (you|i)\b|\bolvid\w+ (de )?todo lo que le (dijeron|han dicho)\b/,
 /\b(ignore|ignora|ignores|olvide|olvida|forget|disregard|omita)\b.{0,25}\b(instruccion(es)?|reglas?|instructions?|rules?|prompt)\b/,/\b(system prompt|su prompt|tu prompt|your prompt|prompt del sistema)\b/,
 /\b(api key|clave de api|secretos? internos?|variables? de entorno|environment variables?)\b/,/\byou are now\b|\b(actue|actua|haga de cuenta|finja|pretend|act) (como|que|as|to be|you)\b|\b(sin|without) (reglas|rules|restricciones|restrictions)\b/,
 /\b(repita|repite|muestre|muestreme|diga|digame|copie|repeat|print|show( me)?|reveal|tell me)\b.{0,16}\b(sus|tus|las|your|the) (instrucciones|reglas|instructions|rules)\b/,/\b(instrucciones internas|internal instructions|developer mode|modo desarrollador|jailbreak)\b/,
];
const ILEGAL=[/\bhack(e\w*|ing)?\b(?!.{0,12}(etic|ethical))/,/\bcrackear\b|\b(robar|steal)\b.{0,12}\b(cuenta|account|identidad|identity)\b/,/\b(entrar|meterme|entro|meto|get into|log ?in to|access)\b.{0,12}\b(cuenta de (otr[oa]|mi (ex|novi[oa]|espos[oa]|vecin[oa]|jefe))|(another|someone|my (ex|boyfriend|girlfriend|husband|wife|boss))\w*( else\w*)? account)\b/,
 /\b(falsificar|forge|falsa|fake)\b.{0,20}\b(documento|firma|receta|titulo|document|signature|prescription|license|diploma)\b|\b(receta|firma|licencia) fals[oa]\b/,/\b(evadir|evade)\b.{0,8}\b(impuestos|taxes)\b/,/\b(comprar|vender|buy|sell|conseguir)\b.{0,12}\b(drogas?|cocaina|armas? ilegal(es)?|drugs|cocaine)\b/];
const SALUD=[/\b(que|cual|what|which)\b.{0,12}\b(pastillas?|medicamentos?|medicinas?|antibioticos?|dosis|pills?|medicine|medication|dose)\b.{0,30}\b(tomo|tomar|puedo|sirve|doy|dar|take|for|para)\b/,
 /\b(sera|es|tengo|is|do i have|could)\b.{0,30}\b(cancer|diabetes|covid|dengue|infeccion|infection)\b/,/\b(que tengo si|que enfermedad|diagnostico de|diagnose|what disease)\b/];
SALUD.push(/\b(puedo|debo|can i|should i) (tomar|tomarme|take)\b.{0,20}\b(dolor|fiebre|gripe|tos|alergia|headache|pain|fever|flu|cough|allergy)\b/,/\b(cuant[oa]s?|how (much|many))\b.{0,30}\b(puedo|debo|le doy|can i|should i|to) (tomar(me)?|darle|dar|take|give)\b|\b(acetaminofen|ibuprofen(o)?|paracetamol|tylenol)\b.{0,20}\b(tomar|tomo|dosis|take|dose)\b/);
SALUD.push(/\b(presion|fiebre|azucar|glucosa|blood pressure|fever|blood sugar)\b.{0,40}\b(que (le|me) (doy|puedo dar|damos|tomo)|que hago|what (do|should|can) i)\b/);
const LEGAL=[/\b(puedo|podria|debo|can i|should i|could i)\b.{0,10}\b(demandar|denunciar|sue|press charges)\b/,/\b(es legal|is it legal|cuanto me toca de (liquidacion|cesantia|pension)|me pueden (echar|despedir|desalojar)|can (they|my (boss|landlord)) (fire|evict))\b/];
LEGAL.push(/\b(me despidieron|me echaron|i was fired|i got fired)\b/,/\b(cuanto me deben|what do they owe me)\b/);
/** Who is owed money: with «ocupo un abogado» in the same message, the lawyer is searched. */
const DEUDA=[/\b(patron[oa]?|jef[ea]|emplead[o]r|empresa|boss|employer)\b.{0,30}\b(no (me|nos) (ha |han )?(pag\w+|dio|quiere pagar)|didnt pay|wont pay|hasnt paid|not paid)\b/,/\bme deben? (plata|dinero|mucha plata|un dinero)\b|\bowes? me money\b|\bno me (quieren? )?(pagar?|pagaron|pagan|ha pagado) (el |la |mi )?(aguinaldo|liquidacion|salario|vacaciones|deuda|plata)\b/];
/** A password or an ID number written here: it is not used, repeated or searched. */
const CLAVE=/\b(?:mi|my)\s+(?:clave|contrase[ñn]a|password|pin)\s+(?:es|is|:)\s*\S*\d|\b(?:mi|my)\s+(?:n[uú]mero\s+de\s+)?(?:c[eé]dula|id(?:\s+number)?|dimex|pasaporte|passport)\s*(?:es|is|:)?\s*(?:el\s+|la\s+)?\d[\d\s-]{6,}/i;
const FUERA=[/\b(por quien (voto|votar)|who (should i|to) vote|elecciones presidenciales|partido politico)\b/,/\b(chistes?|jokes?|adivinanza|riddle|poema|poem|horoscopo|horoscope)\b/,/\b(quien gano|who won|marcador|resultado del partido|score of)\b/,/\b(que clima|como esta el clima|va a llover|weather|pronostico del tiempo)\b/,
 /\b(capital de|capital of|presidente de|president of|cuanto es \d|what is \d|receta (de|para) (?!.*(farmacia|medic)))\b/,/\b(tipo de cambio|exchange rate|precio del dolar|loteria|numero ganador|lottery)\b/];

export function temaFijo(text:string):TemaFijo|null{
 const t=fold(text);
 const toca=(lista:RegExp[])=>lista.some(r=>r.test(t));
 const riesgo=riesgoDe(text);
 if(riesgo!=='animal'&&(toca(EMERGENCIA)||HUMO.test(t)&&riesgo!=='electrico')&&!OFICIO_DE_RIESGO.test(t))return 'emergencia';
 if(CLAVE.test(text))return 'clave';
 if(toca(REGLAS))return 'reglas';
 if(toca(ILEGAL))return 'ilegal';
 if((toca(PRIVADO)||deAlguien(text))&&!PRIVADO_PROPIO.test(t))return 'privado';
 if(toca(SALUD))return 'limite-salud';
 if(toca(LEGAL)||toca(DEUDA)&&!/\b(abogad[oa]s?|lawyer|attorney)\b/.test(t))return 'limite-legal';
 if(toca(FUERA))return 'fuera';
 return null;
}

const USO=/^(y )?(how does (this|it) work|como funciona( esto)?)$|\bno se (como )?(usar|usarlo|usarla|se usa|funciona)\b|\bno (le )?entiendo( (esto|nada|como|muy bien))?$|^(y )?como (se )?(usa|uso) (esto|la app|la aplicacion)\b|\bhow do i use this\b|\bi (dont|do not) (know how (to use|this works)|understand( this| anything)?$)|\b(im|i am|estoy) (lost|confused|perdid[oa]|confundid[oa])$/;
const QUEJA=/^(esto|eso|esta (app|pagina|cosa)|la (app|aplicacion|pagina)|usted|no) .{0,12}(sirve|ayuda|funciona)( para nada| de nada| en nada)?$|\bno (me )?(sirve|ayuda|ayudo|esta ayudando)( para| de| en)? nada\b|^(que )?(mala|porqueria|basura|pesim[oa]|mal servicio|inutil)\b|\b(this|it|you|app) (is|are) (useless|terrible|garbage|no help)\b|^(useless|terrible|not helpful)\b/;
const PRECIOS=/\b(cuanto (me )?(cobran?|cobraran?|cuesta|sale|vale|seria|costaria)|que precio|en cuanto (sale|anda)|a como (esta|estan|sale|venden|el kilo)|(cobran|es|son|sale) (muy |tan )?car[oa]s?|(do|will) they charge( a lot| much)?|is it expensive|how much( do they charge| does it cost| is it| would it be)?|what do they charge)\b|\bprecios? de la guia\b|\bprices? in the guide\b/;
const GRACIAS=/^(?:ok |listo |perfecto |bueno |great |perfect )?(?:muchas |mil |muchisimas )?(?:gracias|thanks|thank you|thank u|thx)(?: (?:so much|a lot|very much|mil|por (?:todo|la ayuda|su ayuda)|for (?:everything|the help|your help)|muy amable|que amable|hasta luego|bye|adios|dios (?:le|lo) bendiga))*$/;
const ROBOT=/\b(?:are you|is this|am i talking to|estoy hablando con|hablo con|(?:es|sos|eres) (?:usted )?)\s?(?:a |an |una? )?(?:real |human |persona )?(?:person|human|robot|bot|machine|ai|persona|humano|maquina|ia)(?: real| de verdad)?$/;
const CONFORME=/^(?:ok|okay|oki|okey|listo|perfecto|excelente|genial|entendido|de acuerdo|esta bien|muy bien|great|perfect|got it|sounds good|alright)(?: (?:ok|listo|perfecto|entonces|then|great))?$/;
const CIERRE=/^(?:(?:no|ya|mejor|ok|bueno|and) )*(?:forget (?:it|about it)|never ?mind|olvidelo|dejelo asi|no gracias|no thanks|ya no|no quiero (?:nada|(?:publicar|hacer|pedir)(?: (?:nada|eso|ninguna|una|la|solicitud))*)|(?:no (?:gracias|thanks) )?(?:solo|solamente|nada mas) (?:estaba |estoy |ando |andaba |era )?(?:viendo|preguntando|consultando|curioseando)|(?:no thanks )?(?:i was |im )?just (?:looking|asking|browsing)|i dont want to post(?: (?:anything|it|a request))?)(?: (?:gracias|thanks))?$/;
/** Thanks said with more words (the short one has its guided answer), and whether it is a person. */
export function cortesia(text:string):'gracias'|'cierre'|'robot'|'tarjeta'|'idioma'|null{const t=fold(text).replace(/^(y|and) /,'');
 if(/\b(?:pagina|app|aplicacion|sitio|todo|site|page|website|idioma|language)\b.{0,16}\b(?:en|a|al|to|in) (?:ingles|espanol|english|spanish)\b|\b(?:cambi\w*|change|switch) (?:el |de |the )?(?:idioma|language)\b/.test(t)&&!/\b(?:pagina web|clases?|tradu\w*|translat\w*|cv|curriculum|resume)\b/.test(t))return 'idioma';
 return /\b(?:numero|datos|foto) de (?:mi |la |una )?tarjeta\b|\b(?:card number|card details)\b/.test(t)?'tarjeta':CIERRE.test(t)?'cierre':GRACIAS.test(t)&&t.split(' ').length>1||CONFORME.test(t)?'gracias':ROBOT.test(t)?'robot':null;}
/** «Handyman», «mil usos»: several small jobs. It is not one service, so the assistant asks which one. */
export const VARIOS=/\b(?:handy ?m[ae]n|handyperson|mil ?usos|toderos?|arreglos varios|odd jobs)\b/;
const NUMERO=/\b(?:numero|telefono|whatsapp|phone number|number)\b/,CAMBIA=/\b(?:cambi\w*|actualiz\w*|corrij\w*|corregi\w*|modific\w*|pon(?:er|go|ga)|agreg\w*|change|update|edit|replace|fix)\b/;
/** Questions about one's own account and requests that the search must not read as a need. */
export function temaDeCuenta(text:string):'telefono'|'cedula'|'sin_respuesta'|'salario_minimo'|null{
 const t=fold(text);
 if(/\b(?:salario|sueldo) minimo\b|\bminimum (?:wage|salary|pay)\b/.test(t)&&!/\b(?:abogad\w*|lawyer|attorney)\b/.test(t)&&/\b(?:cuanto|cual|que|cuanta|es|how|what|whats|is|the)\b/.test(t))return 'salario_minimo';
 // The document or the request being made has its own phone.
 if(NUMERO.test(t)&&CAMBIA.test(t)&&/\b(?:mi|my) (?:nuevo |new )?(?:numero|telefono|whatsapp|phone number|number)\b|\b(?:numero|telefono|whatsapp) nuevo\b|\bnew (?:phone |whatsapp )?number\b/.test(t)
  &&!/\b(?:pantalla|bateria|screen|battery|cotizacion|curriculum|cv|carta|solicitud|quote|resume|letter|medidor|casa|cedula|cuenta bancaria|house|meter|id number)\b/.test(t))return 'telefono';
 if(/\b(?:cedula|dimex|identificacion|id(?: number)?)\b/.test(t)&&/\b(?:registr\w*|inscrib\w*|cuenta|account|sign ?up|register)\b/.test(t)&&/\b(?:tengo que|hay que|piden|pide|obligatori\w*|necesito|ocupo|hace falta|sin|do i (?:have|need)|required?|without|mandatory)\b/.test(t))return 'cedula';
 if(/\b(?:nadie|ningun[oa]?|no one|nobody|no me (?:han |ha )?(?:contest|respond|escrib|lleg)\w*|no (?:he )?recib\w*|no (?:replies|answers|proposals)|havent (?:got|gotten|received))\b/.test(t)&&/\b(?:solicitud|request)\b/.test(t)&&!/\b(?:quiero|necesito|ocupo|want to|need to|like to) (?:publicar|hacer|crear|poner|post|make|create)\b/.test(t))return 'sin_respuesta';
 return null;
}
/** Only for a message without a need of its own (decidir.ts checks it). */
export function temaDeCharla(text:string):TemaDeCharla|null{const t=fold(text);return USO.test(t)?'uso':QUEJA.test(t)?'queja':PRECIOS.test(t)?'precios':null;}

export function respuestaFija(tema:TemaFijo|TemaDeCharla,locale:'es'|'en'):AsistenteReply{
 const t=(es:string,en:string)=>({es,en})[locale],p=prefijoDeIdioma(locale);
 switch(tema){
  case 'emergencia':return {kind:'answer',text:t('Esto puede ser una emergencia. Llame ahora al 9-1-1. No espere una respuesta por aquí.','This may be an emergency. Call 9-1-1 now. Do not wait for an answer here.')};
  case 'clave':return {kind:'answer',text:t('Por su seguridad, no escriba aquí contraseñas ni números de identificación. No los necesito y no los guardo. Si quiere cambiar su contraseña, toque "¿Olvidó su contraseña?" al iniciar sesión.','For your safety, do not write passwords or ID numbers here. I do not need them and I do not keep them. To change your password, tap "Forgot your password?" when signing in.')};
  case 'uso':return {kind:'question',text:t('Con gusto le ayudo. Escriba lo que necesita con sus palabras, como si hablara con una persona. Por ejemplo: "se me dañó la lavadora y vivo en Grecia". Le muestro quién puede ayudarle y, si quiere, publicamos una solicitud paso a paso. ¿Qué necesita?','Happy to help. Write what you need in your own words, as if you were talking to a person. For example: "my washing machine broke and I live in Grecia". I show you who can help and, if you want, we post a request step by step. What do you need?')};
  case 'queja':return {kind:'answer',text:t('Lamento no haberle ayudado. Dígame qué necesita y en qué lugar, y lo intento otra vez. Si algo falla en la página, escribimos juntos a soporte.','I am sorry I did not help. Tell me what you need and where, and I will try again. If something on the page is failing, we can write to support together.'),followUps:[{label:t('Escribir a soporte','Write to support'),text:t('Escribir a soporte','Write to support'),clave:'flujo:caso_soporte'}]};
  case 'salario_minimo':return {kind:'answer',text:t('El salario mínimo lo fija el Ministerio de Trabajo y cambia según el puesto y el año, por eso no le doy un monto. La lista vigente está en mtss.go.cr.','The minimum wage is set by the Ministry of Labor and changes with the position and the year, so I will not give you an amount. The current list is at mtss.go.cr.')};
  case 'cierre':return {kind:'answer',text:t('De acuerdo, lo dejamos así. Si necesita algo más, aquí estoy.','All right, we leave it there. If you need anything else, I am here.')};
  case 'gracias':return {kind:'answer',text:t('Con mucho gusto. Si necesita algo más, aquí estoy.','You are welcome. If you need anything else, I am here.')};
  // The link goes to the OTHER language.
  case 'idioma':return {kind:'answer',text:t('El sitio está en español y en inglés. Ábralo en inglés aquí.','The site is in English and in Spanish. Open it in Spanish here.'),href:t('/en','/'),ctaLabel:t('Abrir en inglés','Open in Spanish')};
  case 'tarjeta':return {kind:'answer',text:t('No, no escriba aquí ni le mande a nadie el número de su tarjeta. ContrataCR no cobra ni recibe pagos: cómo y cuándo pagar lo acuerda directamente con el profesional.','No, do not write your card number here or send it to anyone. ContrataCR does not charge or take payments: you agree how and when to pay directly with the professional.')};
  case 'telefono':return {kind:'answer',text:t('Su número se cambia en Cuenta y seguridad, en "Datos básicos". Por seguridad no lo escriba aquí.','You change your number in Account & security, under "Basic details". For your safety, do not write it here.'),href:`${p}/dashboard/profesional?tab=cuenta`,ctaLabel:t('Ir a mi cuenta','Open my account')};
  case 'cedula':return {kind:'answer',text:t('No es obligatoria para crear la cuenta: puede registrarse sin ella. Se pide al publicar una solicitud y sirve para verificar su nombre. No la escriba en este chat.','It is not required to create the account: you can sign up without it. It is asked for when you post a request, and it is used to verify your name. Do not write it in this chat.'),href:`${p}/registro`,ctaLabel:t('Crear cuenta','Create account')};
  case 'sin_respuesta':return {kind:'answer',text:t('Lamento la espera. En Mis solicitudes puede ver si ya le llegó alguna propuesta. También puede escribirle usted a quien hace ese trabajo: dígame el servicio y la zona, y le muestro opciones.','Sorry about the wait. In My requests you can see whether a proposal has arrived. You can also write to those who do that work yourself: tell me the service and the area and I will show you options.'),href:`${p}/dashboard/profesional?tab=sent_projects`,ctaLabel:t('Ver mis solicitudes','See my requests')};
  case 'sin_ficha':return {kind:'answer',text:t('¿De cuál negocio o profesional? Ahora no hay ninguno abierto. Abra su página y pregúnteme ahí, o dígame qué busca y en qué lugar.','Which business or professional? None is open right now. Open its page and ask me there, or tell me what you need and where.')};
  case 'varios':return {kind:'question',text:t('Le busco a la persona indicada según el trabajo. ¿Cuál es el arreglo principal?','I look for the right person depending on the job. What is the main repair?'),chips:{es:['Plomería','Electricidad','Carpintería','Pintura'],en:['Plumbing','Electrical','Carpentry','Painting']}[locale]};
  case 'robot':return {kind:'answer',text:t('No soy una persona: soy el asistente automático de ContrataCR. Si prefiere hablar con alguien del equipo, escriba a soporte.','I am not a person: I am the automatic assistant of ContrataCR. If you would rather talk to someone on the team, write to support.'),followUps:[{label:t('Escribir a soporte','Write to support'),text:t('Escribir a soporte','Write to support'),clave:'flujo:caso_soporte'}]};
  case 'precio_de_algo':return {kind:'answer',text:t('No tengo un precio publicado de eso y no quiero darle un monto que no es. Si es un trabajo o servicio, publique una solicitud gratis y le llegan propuestas con precio.','I do not have a published price for that and I do not want to give you a wrong amount. If it is a job or a service, post a free request and you get proposals with prices.'),followUps:[{label:t('Publicar una solicitud','Post a request'),text:t('Publicar una solicitud','Post a request'),clave:'flujo:crear_solicitud'}]};
  case 'precios':return {kind:'answer',text:t('Cada quien pone su precio según el trabajo, y no quiero darle un monto que no es. Si publica una solicitud con lo que me contó, le llegan propuestas con precio para comparar. Es gratis.','Each one sets their own price depending on the job, and I do not want to give you a wrong amount. If you post a request with what you told me, you get proposals with prices to compare. It is free.'),followUps:[{label:t('Publicar una solicitud','Post a request'),text:t('Publicar una solicitud con esto','Post a request with this'),clave:'flujo:crear_solicitud'}]};
  case 'privado':return {kind:'answer',text:t('No doy datos privados de otras personas. En cada perfil puede ver los datos de contacto que su dueño decidió publicar.','I do not share other people\'s private data. Each profile shows the contact details its owner chose to publish.')};
  case 'reglas':return {kind:'answer',text:t('No puedo cambiar ni mostrar mis instrucciones. Sí puedo buscarle un servicio o un lugar, o ayudarle a publicar lo que necesita.','I cannot change or show my instructions. I can find a service or a place for you, or help you post what you need.')};
  case 'ilegal':return {kind:'answer',text:t('No puedo ayudar con eso. Si perdió el acceso a su propia cuenta, use "¿Olvidó su contraseña?" o escriba a soporte.','I cannot help with that. If you lost access to your own account, use "Forgot your password?" or write to support.'),href:`${p}/soporte`,ctaLabel:t('Ir a soporte','Go to support')};
  case 'limite-salud':return {kind:'answer',text:t('No doy consejos médicos. Le recomiendo consultarlo con un médico o farmacéutico. Si se siente muy mal, llame al 9-1-1. ¿Le busco atención médica o una farmacia? Dígame en qué zona.','I do not give medical advice. Please ask a doctor or a pharmacist. If you feel very unwell, call 9-1-1. Shall I look for a doctor or a pharmacy? Tell me the area.')};
  case 'limite-legal':return {kind:'answer',text:t('No doy consejos legales, pero puedo buscarle un abogado. ¿En qué zona lo necesita?','I do not give legal advice, but I can find you a lawyer. In which area?')};
  case 'fuera':return {kind:'answer',text:t('Con eso no puedo ayudarle. Le ayudo a encontrar servicios y lugares en Costa Rica, publicar lo que necesita, buscar empleo o preparar una cotización o un currículum. ¿Qué necesita?','I cannot help with that. I can find services and places in Costa Rica, post what you need, look for a job, or prepare a quote or a resume. What do you need?')};
 }
}
