import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {sinComillas} from '@/lib/asistente/plegar';
/**
 * THE FIRST MESSAGE OF A CASE (27-Dec-2026, round 79). «Pedí dos pizzas y llegó solo una» got a list of pizzerias, «mi hijo faltó a la escuela», tutors, and
 * «un carro me tapa la cochera», parking lots: the noun of the story was read as what they look for. Who tells what happened with somebody, and asks for
 * nobody, gets what to do now and the offer to write the message. Each rule is what happened, never the noun. Pure.
 */
type L='es'|'en';
export type ClaveDeCaso='casoPedido'|'casoCobro'|'casoCita'|'casoEscuela'|'casoCochera'|'casoLlave'|'casoAlguien'|'casoVarado';
export type CasoCon={clave:ClaveDeCaso;/** A trade that also solves it. */busca?:string;/** Another one, and nobody to write to. */tambien?:string}|{hecho:string};
const llano=unaVezPorTexto((x:string)=>sinComillas(x).replace(/[^a-z0-9ñ]+/g,' ').trim(),200);
/** They ask for somebody, a place or a price: that is a search, whatever they tell with it. */
const PIDE=/\b(?:busc(?:o|a|amos|ando)|(?:ocup|necesit)(?:o|amos|aria) (?:un[oa]?s?|alguien|a alguien|quien|ayuda de|contratar)|quien|quienes|donde|recomiend\w*|cuanto (?:cuesta|cobran?|sale|vale)|precio|alguien que|looking for|need (?:an?|someone|somebody)|someone (?:to|who)|who|where|find|hire|how much|recommend\w*|anyone|abogad[oa]|lawyer|attorney)\b/;
const PREGUNTA_QUE_HACE=/\b(?:que (?:hago|puedo hacer|debo hacer|le digo)|como le digo|what (?:do|can|should) i (?:do|say))\b/;
const GENTE='(?:vecin[oa]s?|jef[ea]|suegr[oa]|cunad[oa]|herman[oa]|prim[oa]|amig[oa]s?|companer[oa]s?|novi[oa]|espos[oa]|mama|papa|ti[oa]|abuel[oa]|sobrin[oa]|casero|casera|neighbo(?:ur|r)s?|boss|coworkers?|colleague|roommate|friends?|cousins?|brothers?|sisters?|mom|mother|dad|father|aunt|uncle|landlord|landlady|girlfriend|boyfriend|husband|wife)';
const HIJO='(?:hij[oa]s?|nin[oa]s?|chiquit[oa]s?|guila|son|daughter|kids?|child|children|boy|girl)',CLASE='(?:escuela|cole|colegio|kinder|clases?|lecciones|school|class|kindergarten|daycare)';
const COSA='(?:pizzas?|pedido|orden|comida|paquete|encomienda|almuerzo|cena|hamburguesas?|sushi|pollo|queque|torta|flores|order|food|package|parcel|delivery|meal|lunch|dinner|burgers?|cake|flowers)';
const MAL_LLEGO='(?:fri[oa]s?|tarde|equivocad[oa]s?|incomplet[oa]s?|mal|malo|quebrad[oa]s?|dan[ae]d[oa]s?|vencid[oa]s?|abiert[oa]s?|otra cosa|sin \\w+|faltando|solo (?:un[oa]?|media|la mitad|dos|\\d+)|cold|late|wrong|incomplete|broken|damaged|open|missing|without|only (?:one|two|half|\\d+))';
/** A reservation made here is moved in its own page. */
const CITA='(?:cita|consulta|appointment|clase|lesson)';
const REGLAS:[RegExp,CasoCon][]=[
 // Charged twice. How much is fair is a question about prices, and it is not here.
 [/\b(?:me|nos) (?:cobr(?:o|aron)|debit(?:o|aron)|hicieron (?:dos|doble) cobros?)\b.{0,30}\b(?:(?:dos|2|tres|3) veces|doble|de mas|otra vez)\b|\b(?:doble cobro|cobro doble)\b|\b(?:charged|billed) (?:me|us|my card)\b.{0,24}\b(?:twice|double|two times|again|too much|extra)\b|\bdouble charged?\b/,{clave:'casoCobro'}],
 // What was ordered or bought did not come right.
 [new RegExp(`\\b(?:pedi|pedimos|ordene|ordenamos|encargue|ordered)\\b.{0,60}\\b(?:(?:me |nos |solo )?(?:lleg(?:o|aron)|trajeron|mandaron|vino|vinieron|entregaron)|came|arrived|got|sent|delivered)\\b.{0,30}\\b${MAL_LLEGO}\\b`),{clave:'casoPedido'}],
 [new RegExp(`\\b(?:la|el|las|los|mi|the|my) ${COSA}\\b.{0,24}\\b(?:(?:me |nos )?lleg(?:o|aron)|vino|vinieron|came|arrived|was|were)\\b.{0,24}\\b${MAL_LLEGO}\\b`),{clave:'casoPedido'}],
 [new RegExp(`\\b(?:pedi|ordene|encargue|compre|ordered|bought)\\b.{0,60}\\b(?:nunca (?:me )?(?:llego|vino)|no (?:me |nos )?(?:ha llegado|llego|llega|han entregado)|never (?:came|arrived|got here)|hasnt (?:come|arrived)|didnt (?:come|arrive))\\b|\\b(?:mi|el|la|my|the) ${COSA} (?:nunca (?:me )?(?:llego|vino)|no (?:me |nos )?(?:ha llegado|llego)|never (?:came|arrived)|hasnt (?:come|arrived)|didnt (?:come|arrive))\\b`),{clave:'casoPedido'}],
 [/\b(?:compre|compramos|me vendieron|bought|they sold me)\b.{0,70}\b(?:otra talla|talla (?:equivocada|mas \w+)|me quedan? (?:chic[oa]s?|grandes?|apretad[oa]s?|pequen[oa]s?)|se (?:me )?(?:quemo|dano|rompio|quebro|despego|jodio)|(?:no|dejo de|ya no) (?:sirve|funciona|servir|funcionar|enciende|prende)|vino (?:mal|malo|mala|quebrad[oa]|danad[oa])|wrong size|(?:another|different|bigger|smaller) size|too (?:small|big|tight)|(?:burn(?:ed|t)|burned) (?:out|up)|broke|stopped working|(?:does|did|do)nt work|defective)\b/,{clave:'casoPedido'}],
 // The child who was not at school, or will not be.
 [new RegExp(`\\b(?:mi|mis|my|our|el|la|los) ${HIJO}\\b.{0,24}\\b(?:falt(?:o|aron|a)|no (?:fue|fueron|pudo ir|va a ir|puede ir|va a poder ir|asistio)|missed|(?:cant|couldnt|didnt|wont|cannot|will miss) ?(?:go|make it|be at|attend)?)\\b.{0,24}\\b${CLASE}\\b`),{clave:'casoEscuela'}],
 // What they cannot go to, or have to move.
 [new RegExp(`\\b(?:se me (?:olvido|paso|fue)|no (?:voy a poder|puedo|podre|pude|alcanzo a|llego a) (?:ir|llegar|asistir)?|falte|perdi|(?:tengo que|debo|quiero|ocupo|necesito|hay que) (?:mover|cambiar|cancelar|correr|pasar|reprogramar|posponer))\\b.{0,20}\\b(?:a |con )?(?:la|mi|una|el) ${CITA}\\b|\\b(?:(?:i )?(?:missed|forgot(?: about)?)|(?:have|need|want|got) to (?:move|cancel|reschedule|change|postpone|miss)|(?:cant|cannot|wont|couldnt) (?:make(?: it to)?|go to|get to|attend))\\b.{0,8}\\b(?:my|the|our) (?:\\w+ ){0,3}${CITA}\\b`),{clave:'casoCita'}],
 [new RegExp(`\\b(?:no (?:voy a poder|puedo|podre) (?:ir|llegar|asistir)|(?:i )?(?:cant|cannot|wont|wont be able to|am not able to) (?:make it|go|come|attend|be able to go))\\b.{0,16}\\b(?:boda|cumpleanos|cumple|fiesta|reunion|matrimonio|bautizo|entrevista|trabajo|brete|wedding|birthday|party|meeting|interview|baptism|shower|work|dinner)\\b`),{clave:'casoCita'}],
 [/\b(?:me toca|tengo que|tengo|have to|i have) (?:exponer|(?:una )?exposicion|(?:un )?examen|present|(?:a |an )?(?:presentation|exam))\b.{0,40}\b(?:no (?:voy a poder|puedo|podre)|(?:cant|cannot|wont) (?:make|go|be|do))\b/,{clave:'casoCita'}],
 // The car in front of the gate.
 [/\b(?:carro|auto|moto|camion|vehiculo|vecin[oa]s?)\b.{0,40}\b(?:tap(?:a|an|o|aron|ando)|bloque\w+|obstruy\w+|estorb\w+|se (?:parque\w+|estacion\w+)|parque\w+)\b.{0,20}\b(?:cochera|garaje|garage|porton|entrada|salida)\b|\b(?:car|truck|motorcycle|neighbo(?:ur|r)s?|someone|somebody)\b.{0,40}\b(?:block(?:s|ing|ed)?|parks?|parked|parking)\b.{0,20}\b(?:driveway|garage|gate|entrance)\b/,{clave:'casoCochera'}],
 // «Mi carro no sale de la cochera»: it does not start or it is stuck, and they look for no parking (round 81).
 [/\b(?:mi|el|la|my|the|our) (?:\w+ )?(?:carro|auto|moto|vehiculo|camion|car|truck|motorcycle|van)\b.{0,24}\b(?:no (?:me )?(?:sale|quiere salir|arranca|enciende|prende|se mueve)|(?:esta |quedo |is |got )?(?:varad[oa]|atascad[oa]|pegad[oa]|atorad[oa]|stuck)|(?:wont|doesnt|cant|will not) (?:get out|come out|start|move|leave))\b.{0,30}\b(?:cochera|garaje|parqueo|garage|driveway|parking(?: lot)?)\b|\b(?:no (?:puedo|logro|he podido) sacar|(?:cant|cannot|couldnt) get)\b.{0,8}\b(?:mi|el|la|my|the) (?:carro|auto|moto|vehiculo|car|truck|motorcycle|van)\b.{0,16}\b(?:cochera|garaje|parqueo|garage|driveway|parking(?: lot)?)\b|\b(?:carro|auto|moto)\b.{0,30}\b(?:cochera|garaje|parqueo)\b.{0,16}\b(?:varad[oa]|no (?:arranca|enciende|prende))\b|\b(?:carro|auto|moto|car|truck)\b.{0,8}\b(?:no (?:arranca|enciende|prende)|wont start)\b.{0,24}\b(?:cochera|garaje|parqueo|garage|driveway)\b/,{clave:'casoVarado',busca:'mecanica automotriz',tambien:'servicio de grua'}],
 // The key of somebody else.
 [new RegExp(`\\b(?:perdi|se me (?:perdio|perdieron|extravio|quedo)|deje botad[oa]s?)\\b.{0,12}\\bllaves?\\b.{0,24}\\b(?:del|de la|de mi|de un|de una|de los) (?:\\w+ ){0,3}${GENTE}\\b|\\b(?:i )?lost\\b.{0,8}\\b(?:my|the) ${GENTE} (?:\\w+ ){0,2}keys?\\b`),{clave:'casoLlave',busca:'cerrajeria'}],
 // Somebody of theirs.
 [new RegExp(`\\b(?:mi|my) ${GENTE}\\b.{0,60}\\b(?:quiere|pide|insiste|wants?|asks?|keeps asking)\\b.{0,60}\\b(?:(?:y|pero|and|but) (?:yo |i )?(?:no (?:quiero|puedo|me sirve)|dont want|do not want|cant|cannot))\\b`),{clave:'casoAlguien'}],
 [new RegExp(`\\b(?:se me (?:olvido|paso)|olvide|i forgot)\\b.{0,16}\\b(?:cumpleanos|cumple|aniversario|birthday|anniversary)\\b|\\b(?:i forgot) (?:my|our) (?:\\w+ ){1,2}(?:birthday|anniversary)\\b`),{clave:'casoAlguien'}],
 [new RegExp(`\\b(?:mi|my|el|la|the) (?:${GENTE}|duen[oa](?: de la casa| del apartamento)?)\\b.{0,30}\\b(?:no (?:hizo|hace) (?:su|nada)|(?:no|nunca) (?:me |nos )?(?:quiere (?:devolver|pagar|arreglar)|devuelve|devolvio|paga|pago|arregla)|(?:wont|didnt|doesnt|refuses to|never) (?:do|does|did|return|returned|give back|gave back|pay|paid|fix|fixed))\\b`),{clave:'casoAlguien'}],
];
/** Who already did the job, and it was left bad: that same one, not another. */
const HECHO=/\b(?:el|la|un|una|the) ([a-z]{5,}) (?:que vino )?(?:me|nos|le) (?:dej(?:o|aron)|hizo|hicieron)\b.{0,40}\b(?:mal|igual|peor|fatal|horrible|a medias|sin terminar|manchad\w*|torcid\w*|gotean\w*)\b/;
const HECHO_EN=/\bthe ([a-z]{5,}(?: [a-z]{5,})?) (?:left|did|made)\b.{0,40}\b(?:unfinished|halfway|half done|a mess|worse|crooked|badly|bad job|terrible|still (?:leaking|broken))\b/;
export function casoCon(text:string,l:L):CasoCon|null{
 const t=llano(text);if(t.split(' ').length<4||t.length>320||PIDE.test(t)||/[?¿]/.test(text)&&!PREGUNTA_QUE_HACE.test(t))return null;
 const r=REGLAS.find(([re])=>re.test(t));if(r)return r[1];
 const h=(l==='es'?HECHO:HECHO_EN).exec(t);return h?{hecho:h[1]!}:null;
}
/** After the offer, «sí» is that. */
export const aceptaEscribir=(text:string):boolean=>/^(?:(?:si|dale|claro|ok|okay|bueno|va|yes|yeah|sure|please|por favor|porfa|gracias|thanks|hagalo|escribalo|escribamelo|ayudeme|do it|write it|help me|go ahead) ?)+$/.test(llano(text));
const FIN:Record<ClaveDeCaso,Record<L,string>>={
 casoVarado:{es:'Mi carro no sale de donde está. ¿Me puede ayudar, por favor?',en:'My car is stuck where it is. Could you help me, please?'},
 casoPedido:{es:'¿Cómo me lo pueden resolver?',en:'How can you fix this for me?'},
 casoCobro:{es:'¿Me lo pueden revisar y devolverme lo que sobra?',en:'Can you check it and give me back the extra charge?'},
 casoCita:{es:'Disculpe el inconveniente, y gracias por entender.',en:'I am sorry for the trouble, and thank you for understanding.'},
 casoEscuela:{es:'Gracias por tomarlo en cuenta.',en:'Thank you for taking it into account.'},
 casoCochera:{es:'Hay un carro que me tapa la cochera. Si es suyo, ¿lo puede mover, por favor? Gracias.',en:'There is a car blocking my driveway. If it is yours, could you move it, please? Thank you.'},
 casoLlave:{es:'Se me perdió su llave y quería avisarle de una vez. Disculpe. ¿Prefiere sacar una copia o cambiar la cerradura?',en:'I lost your key and wanted to tell you right away. I am sorry. Do you prefer to make a copy or to change the lock?'},
 casoAlguien:{es:'Quería hablarle de algo con calma: [qué pasó]. Le pido [lo que necesita]. Gracias.',en:'I wanted to talk to you about something calmly: [what happened]. I ask you to [what you need]. Thank you.'},
};
/** Without the model: their own sentence and one that asks for the way out. null = it is too long to be one. */
export function mensajeDelCaso(c:ClaveDeCaso,dicho:string,l:L):string|null{
 const hola=l==='es'?'Buenas.':'Hello.',fin=FIN[c][l];if(c==='casoCochera'||c==='casoLlave'||c==='casoAlguien')return `${hola} ${fin}`;
 const x=dicho.replace(/["“”]/g,'').replace(/[\s,;:.!?¿¡]+(?:y )?(?:qu[eé] (?:hago|puedo hacer|debo hacer|le digo)|what (?:do|can|should) i (?:do|say))\W*$/i,'').replace(/^\s*(?:hola|buenas|hi|hello)\b[\s,.!]*/i,'').replace(/\s+/g,' ').replace(/[\s.,;:!?]+$/,'').trim();
 // A date counted from the purchase is not «ago»: the sentence goes as they wrote it.
 return x.length<8||x.length>240?null:`${hola} ${x.charAt(0).toUpperCase()}${x.slice(1).replace(/\bi\b/g,'I')}. ${fin}`;
}
