/**
 * «NOTED» THAT USES WHAT WAS NOTED (26-Dec-2026, round 53). «Noted: "I have the paint"» sent everybody to post a request and nothing changed. Now it
 * says what that detail changes (the price, who to ask, when) and that the list stays the same, and puts it in a message ready to copy for whoever
 * they choose. Nothing is sent nor saved: the person writes. Pure.
 */
import {palabras as fold} from '@/lib/asistente/plegar';
import {cuentaAlgo,esPregunta} from '@/lib/asistente/es-pregunta';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
type L='es'|'en';type Par=Record<L,string>;
const NUM='(?:\\d+|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|diez|doce|quince|veinte|two|three|four|five|six|seven|eight|ten|twelve)';
const COSAS='(?:pinturas?|material\\w*|aparatos?|equipos?|repuestos?|ceramicas?|porcelanatos?|piezas?|telas?|lamparas?|madera|cemento|grifo|llaves?|inodoro|calentador|herramientas|paints?|parts?|tiles?|units?|equipment|fabric|lamps?|wood|cement|faucet|toilet|heater|tools)';
/** Their own materials: «yo pongo la pintura», «I already have the tiles». */
const DE_LO_MIO=new RegExp(`^(?:(?:y|and|pero|but|ya|yo|es que|i|we|ive|weve|already|have|will|ill|well) )*(?:l[oa]s? )?(?:compro|compre|compramos|pongo|ponemos|tengo|tenemos|llevo|doy|got|have|bought|buy|provide|supply|bring) (?:yo )?(?:(?:ya|already|all|todo|todos|el|la|los|las|mi|mis|the|my|our|own) )*${COSAS}\\b`);
const MEDIDA=new RegExp(`\\b${NUM} (?:x|por|by) ${NUM}\\b|\\b${NUM} (?:\\w+ )?(?:metros?|mts?|m2|hectareas?|pulgadas?|pies|varas|meters?|metres?|feet|ft|inch(?:es)?|acres?|cuartos?|habitacion(?:es)?|banos?|pisos?|plantas?|plazas?|personas?|invitados|sillas?|sillones|ventanas?|puertas?|bedrooms?|bathrooms?|rooms?|stor(?:y|ies)|floors?|people|guests|seats?|windows?|doors?)\\b`);
const MIDE=new RegExp(`^(?:(?:y|and|el|la|los|las|mi|the|my|it|its|es|como|un|una|\\w{3,12}) ){0,4}(?:mide|miden|son|es de|measures?|is|are|tiene|tienen|has)\\b.{0,20}\\b${NUM} (?:metros?|mts?|m2|hectareas?|pulgadas?|pies|meters?|metres?|feet|ft|acres?)\\b`);
const MARCA=/\b(?:samsung|lg|mabe|whirlpool|frigidaire|sony|panasonic|atlas|electrolux|bosch|general electric|midea|daikin|carrier|apple|iphone|xiaomi|huawei|motorola|lenovo|dell|hp|asus|acer|epson|toyota|nissan|hyundai|kia|honda|mazda|suzuki|mitsubishi|ford|chevrolet|isuzu|bmw|mercedes|volkswagen|jeep|yamaha|marca|modelo|brand|model)\b/;
const MATERIAL=/\b(?:madera|cuero|metal\w*|hierro|acero|inoxidable|aluminio|vidrio|concreto|cemento|bloque|gypsum|tela|marmol|granito|cuarzo|bambu|plastico|ceramica|wood\w*|leather|metal|iron|steel|stainless|alumin\w+|glass|concrete|brick|drywall|fabric|marble|granite|quartz|bamboo|plastic)\b/;
const EDAD=/\b(?:anos|anitos|meses|years? old|months? old|principiante\w*|desde cero|avanzad\w*|beginners?|advanced|never done|nunca (?:ha|he|lo)|nin[oa]s?|kids?|child(?:ren)?)\b/,FECHA=/\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|fin de semana|(?:mon|tues|wednes|thurs|fri|satur|sun)day|weekend|para (?:el|la|esta|este)|hoy|manana|today|tonight|tomorrow|enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre)\b/;
const RAZON:[RegExp,Par][]=[
 [/\b(?:ingles|english|espanol|spanish|frances|french|aleman|german)\b/,{es:'No todos los perfiles dicen el idioma: pregúntelo de primero.',en:'Not every profile says the language: ask that first.'}],
 [/\b(?:factura|invoice|recibo|receipt)\b/,{es:'Pídala antes de aceptar el precio.',en:'Ask for it before you accept the price.'}],
 [/\b(?:en linea|online|virtual|videollamada|video call|zoom|remot\w*)\b/,{es:'Pregúnteles si atienden en línea.',en:'Ask them whether they work online.'}],
 [DE_LO_MIO,{es:'Entonces pídales solo el precio de la mano de obra.',en:'So ask them for the price of the labor only.'}],
 [MARCA,{es:'No todos trabajan todas las marcas: pregúntelo de primero.',en:'Not everyone works with every brand: ask that first.'}],
 [EDAD,{es:'Pregúnteles si atienden esa edad o ese nivel.',en:'Ask them whether they take that age or level.'}],
 [MEDIDA,{es:'Eso sí cambia el precio: dígalo desde el primer mensaje.',en:'That does change the price: say it in the first message.'}],
 [/^(?:(?:es|seria|tipo|como|it is|its) )?(?:a|at) (?:las? )?\d{1,2}(?: \d\d)?(?: (?:de la|am|pm|in the|en punto)\b.*)?$/,{es:'No veo la agenda de nadie: pregúnteles si pueden a esa hora.',en:'I cannot see anyone\'s calendar: ask them whether they can make that time.'}],
 [FECHA,{es:'No veo la agenda de nadie: pregúnteles si pueden para esa fecha.',en:'I cannot see anyone\'s calendar: ask them whether they can make that date.'}],
 [MATERIAL,{es:'No todos trabajan con ese material: pregúntelo antes de contratar.',en:'Not everyone works with that material: ask before you hire.'}],
];
/** What they already did about it: «ya cerré la llave» asks for no locksmith. */
const YA_PROBE=/^(?:(?:ya|i|we|yo|already|ive|weve|and|y|pero|but) )*(?:le |lo |la )?(?:cerre|cerramos|apague|apagamos|desconecte|desenchufe|revise|revisamos|reinicie|cambie|limpie|probe|closed|shut|turned off|unplugged|checked|restarted|reset|cleaned|tried|replaced)\b/;
/** «La llave da vuelta pero no abre»: the door, not the hours of a place. */
const NO_ABRE=/\b(?:llave|puerta|porton|cerradura|candado|key|door|lock|gate)\b.{0,30}\b(?:no (?:abre|cierra|gira|entra)|(?:wont|doesnt|does not|not) (?:open|close|turn))\b/;
/** «On the beach», «es en el patio»: where at their place, after asking for a service. */
const EN_QUE_LUGAR=/^(?:(?:y|and|pero|but) )*(?:(?:es|seria|va|it is|its|itll be|it would be) )?(?:en|on|at|in|by|frente a|a la orilla de) (?:the |la |el |una? |a |mi |my )?(?:beach|playa|jardin|garden|patio|backyard|yard|finca|farm|azotea|rooftop|terraza|terrace|salon|iglesia|church|oficina|office|balcon|balcony|cochera|garage|segundo piso|second floor)$/;
/** A detail of the job that names another trade by its words («yo compro la pintura», «el portón mide 4 metros»): it goes on being the same need. */
export const esDatoDelTrabajo=(text:string):boolean=>{const t=fold(text);return !/[?¿]/.test(text)&&t.split(' ').length<=12&&!/\b(?:busco|ocupo|necesito|quien|alguien|looking|need|who|someone|cuanto|how much)\b/.test(t)&&(YA_PROBE.test(t)||NO_ABRE.test(t)||DE_LO_MIO.test(t)||MIDE.test(t)||EN_QUE_LUGAR.test(t)||/^(?:la pared|las paredes|the walls?|it is a|its a|es una? pared)\b/.test(t)&&MATERIAL.test(t));};
const YA_DICHO=/^(?:Anotado|Noted)(?: también| too)?: "([^"]{2,90})"/;
/** «Ok, paseme alguien», «the second one»: they want to be put in touch, and that is done by them. */
const QUIERE_CONTACTO=/^(?:(?:ok|okay|bueno|dale|listo|entonces|y|and|so|si|yes|sure|great) )*(?:pas[ae]me|(?:ponga|comunique|contacte)(?:me|nos) con|mandeme|deme|comuniqueme|pongame en contacto|put me in touch|connect me|hook me up|contact(?:e|en)?(?:me|los|lo|la| them| him| her)?\b|(?:el|la|the) (?:primer[oa]?|segund[oa]|tercer[oa]?|first|second|third)\b)/;
/** «No gracias, mejor uno que polarice casas»: another need, not a detail of this one. */
const OTRA=/^no (?:gracias|thanks?)\b|\bmejor un[oa]? (?:que|q|para|pa|de)\b/;
/** Something they ask, and not something they tell. */
/** «What should I write to them», «q le pongo en el mensaje» (folded). */
export const PIDE_MENSAJE=/^(?:(?:ok|bueno|y|and|so|entonces) )*(?:(?:me )?(?:puede )?(?:ayud\w*|help me)(?: \w+){0,3} (?:mensaje|texto|message)\b|(?:what|how) (?:should|do|can|would) i (?:write|say|tell|put|word|message)\b|(?:que|q) (?:mensaje )?(?:les? )?(?:pongo|escribo|digo|mando|puedo (?:poner|escribir|decir))(?:les?)?\b|(?:(?:me )?(?:da|deme|dame|haga\w*|escrib\w*|redact\w*|arm\w*|prepar\w*|pase\w*|mande\w*|quiero|ocupo|necesito|puede (?:darme|hacerme|escribirme))) (?:\w+ )?(?:algo (?:para|pa|que) (?:escribir\w*|mandar\w*|decir\w*|poner\w*)|(?:el |un |ese )?(?:mensaje|texto)\b|lo que (?:les? )?(?:mando|escribo|digo|pongo))|(?:(?:can|could) you )?(?:give me|write(?: me)?|make(?: me)?|send me|i need|i want) (?:the |a |that )?(?:message|text)\b|(?:(?:can|could) you )?(?:write|give)(?: me)? something (?:(?:that )?i can |to )(?:send|say|text|tell|write)\b)(?!.*\b(?:solicitud|request|perfil|profile|resena|review|anuncio|soporte|support|carta|empleo)\b)/;
/** Round 58: said to this assistant or asked about the site («o sea que ustedes no mandan a nadie», «y si después quiero cambiar la zona», «que le pregunto antes de contratar», «que sea amable»): none of it goes in a message to a stranger. */
export const NO_ES_DEL_TRABAJO=/^(?:(?:y|and|pero|but|entonces|so|ok|bueno) )*(?:o sea|osea|es decir|(?:so )?you (?:guys )?(?:dont|do not|only)|(?:si|if|what if) (?:despues|luego|later|yo|i)\b|que (?:l[eo]s? )?(?:pregunto|digo|pido|escribo)\b|what (?:do|should) i (?:ask|say)|a cuant[oa]s\b|(?:ayud\w*|help me)(?: a| to| con| with)? (?:escrib\w*|redact\w*|write|eso|esto|that|it)\b|(?:que )?sea (?:mas )?(?:amable|cort[oa]|formal|breve|firme)|(?:hag\w*|make it|make that) (?:mas |more )?(?:amable|cort[oa]|formal|firme|polite|short\w*|firm\w*|nicer|kinder)|mas (?:amable|cort[oa]|formal|firme|breve)$|(?:hag\w*|escrib\w*|dem\w*|write|make|give) (?:me )?(?:una |a |the |la )?(?:lista|list)\b|(?:add|agreg\w*|ponga\w*) (?:one|un[oa]|otr[oa]|another)(?: pregunta| question)? (?:about|de|sobre)\b)|\bustedes\b/;
const PREGUNTA=/^(?!(?:(?:y|and|pero|but) )?tienen? (?:\d+|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|much[oa]s?|bastantes?|poc[oa]s?|como|miedo|alerg\w*|adecuacion\w*|problemas?|fugas?|golpes?|goteras?|humedad|comejen|ruidos?|autismo|asma|diabetes|alzheimer|demencia|parkinson|cancer|epilepsia|down|presion|artritis|vertigo|paralisis|discapacidad\w*)(?: |$)(?!(?:de )?(?:experiencia|garantia|parqueo|precio)))(?:(?:ok|okay|bueno|y|and|pero|but|entonces|so) )*(?:cada cuanto|cuant[oa]s?|cuando|como|cual|donde|tienen?|hay|traen|pueden|podrian?|se puede|si no|si prefiero|que pasa|sera\w*|mejor (?:del?|la|el) .* o |que es mejor|how|when|what|which|where|can|could|do|does|is|are|will|would|should|what if)\b(?! \d)|\b(?:se puede|o yo (?:pongo|llevo|compro))$/;
/** «Mandar un sillón a Limón»: what is moved and where it goes, though its best known word is the sofa. */
export const LLEVA_A=/\b(?:mandar|llevar|mover|trasladar|enviar|jalar|pasar|move|send|haul|take|ship|transport)\b.{2,60} (?:a|hasta|to) (?!(?:la|mi|the|my) )[a-z]/;
/** The first line of the message, in the words they asked with: «clases de guitarra» is not «music lessons» for who reads it. null = they add nothing
 *  to the category. `que`: the category of the list. */
export function conSusPalabras(antes:readonly string[],que:string,lugar:string,l:L,/** Whether that message is of the same category; null = no category is read in it. */esDeEsto:(x:string)=>boolean|null):string|null{
 // Only who opens by asking for the work: a detail, a document or «anyone cheaper?» makes no first line.
 antes=antes.map(x=>x.replace(/(?<!\p{L})(k)(?=ier|ien)/giu,(k:string)=>k==='K'?'Qu':'qu').replace(/(?<!\p{L})(n)ese(?=sit)/giu,'$1ece'));
 const HOLA=/^(?:(?:hola|buenas|buenos|buen|tardes|noches|dias|dia|hi|hello|hey|oiga|oigan|disculpe|perdon|pura|vida|por|favor|porfa|porfavor|please|mae|good|morning|afternoon|evening|y|and|bueno|ok|mejor) )+/;
 const ABRE=/^(?:(?:ando |estoy |estamos )?busc(?:o|amos|ando)|ocup(?:o|amos)|necesit(?:o|amos)|quier(?:o|emos)|quisiera|me gustaria|me urge|quien|alguien|clases?|lecciones|(?:mi|se me|se nos|tengo|tenemos|me|nos) .*\b(?:ocup\w*|quien|necesit\w*|quiero|alguien)|(?:i|we|id|ill|im|my) .*\b(?:need|want|look\w*|like|learn|someone|find)|looking for|find me|need|want|who (?:can|could|does|do|\w+s)|someone|somebody|\w+ (?:lessons?|classes))\b/;
 const NO=/\bquien (?:paga|responde|tiene|la|lo|decide|firma)\b|\bwho (?:pays|decides|signs)\b|\b(?:cuanto|how much|precio|price|solicitud|request|cuenta|account|perfil|profile|telefono|phone|abiert\w*|open|cotiz\w*|quote|curriculum|cv|resume|carta|letter|empleo|job|aplicar|apply|pedirle\w*|curso de|ina|licenciatura|barat\w*|cheap\w*|lo mismo|the same|otr[oa]|another|mejor calific\w*|should i|me puede buscar)\b/;
 const x=[...antes].reverse().find(y=>{const t=fold(y).replace(HOLA,'');if(y.length>160||t.split(' ').length<2||!ABRE.test(t)||NO.test(t))return false;const de=esDeEsto(y);return de===true||de===null&&t.split(' ').length>=5&&!/\b(?:venir|venga|viene|hoy|manana|come|today|tomorrow|now)\b/.test(t);});if(!x)return null;
 let q=x.replace(/["“”]/g,'').replace(/[¿?¡!]+/g,' ').replace(/\s+/g,' ').trim();
 for(let i=0;i<4;i++)q=q.replace(/^(?:hola|buenas(?: tardes| noches)?|buenos d[ií]as|buen d[ií]a|hi|hello|hey|oiga|oigan|disculpe|perd[oó]n|pura vida|por favor|porfa(?:vor)?|please|mae|good (?:morning|afternoon|evening)|y|and|bueno|ok|mejor|pero|but)(?![\p{L}])[\s,.:;]*/iu,'').replace(/[\s,.;]+(?:por favor|porfa(?:vor)?|please|gracias|thanks|thank you)[\s.]*$/iu,'').trim();
 q=q.replace(/[\s.,;]+$/,'');
 // What is left once the asking, the place and the trade itself are out: nothing, and the category says it better.
 const raiz=(w:string)=>w.slice(0,4),suyas=new Set(fold(`${que} ${lugar}`).split(' ').map(raiz)),RELLENO=/^(?:busco|buscamos|buscando|ocupo|ocupamos|necesito|necesitamos|quiero|quisiera|ando|estoy|un|una|unos|unas|el|la|los|las|de|del|en|por|para|que|quien|alguien|me|mi|casa|servicio|servicios|buen|buena|barat\w*|urgente|cerca|aqui|recomiend\w*|favor|i|need|an|find|looking|for|in|the|my|someone|somebody|who|want|good|cheap|near|to|service|services|please|at|on|and|y|\w{1,2}|\w+(?:ista|ero|era|dor|dora|or|er)s?)$/;
 const dice=fold(q).split(' ').filter(w=>!RELLENO.test(w)&&!suyas.has(raiz(w)));if(!dice.length)return null;
 const lugarEscrito=lugar.split(',')[0]!.trim();if(lugarEscrito){const w=q.split(' '),k=lugarEscrito.split(' ').length;for(let i=0;i+k<=w.length;i++)if(fold(w.slice(i,i+k).join(' '))===fold(lugarEscrito)){const cola=/[,.;]$/.exec(w[i+k-1]!)?.[0]??'';w.splice(i,k,lugarEscrito+cola);break;}q=w.join(' ');}
 const M=q.charAt(0).toUpperCase()+q.slice(1),m=q.charAt(0).toLowerCase()+q.slice(1),t=fold(q),ya=!lugar||fold(q).includes(fold(lugar.split(',')[0]!));
 const frase=l==='en'
  ?/^(?:i|im|we|were|my|our|there|id|ive)\b/.test(t)?M:/^(?:need|want)\b/.test(t)?`I ${m}`:/^looking for\b/.test(t)?`I am ${m}`:/^(?:find|get|show)(?: me)? /.test(t)?`I am looking for ${m.replace(/^(?:find|get|show)(?: me)? /i,'')}`:/^who (?:can |could )/.test(t)?`I am looking for someone who can ${m.replace(/^who (?:can|could) /i,'')}`:/^who /.test(t)?`I am looking for someone ${m}`:/^(?:can|could|do|does|is|are|where|what|how)\b/.test(t)?null:`I am looking for ${m}`
  :/^(?:busco|buscamos|ocupo|ocupamos|necesito|necesitamos|quiero|queremos|quisiera|ando|estoy|estamos|me|nos|tengo|tenemos|mi|se|hay)\b/.test(t)&&!/^(?:hay alguien|hay quien|me (?:pueden?|recomiend\w*|ayud\w*))\b/.test(t)?M:/^alguien\b/.test(t)?`Busco a ${m}`:/^quien\b/.test(t)?`Busco ${m.replace(/^qui[eé]n/i,'quien')}`:/^(?:donde|como|cual|que|puedo|pueden?|me|hay)\b/.test(t)?null:/^(?:reparar|arreglar|aprender|hacer|poner|instalar|pintar|limpiar|cambiar|cortar|chapear)\b/.test(t)?`Necesito ${m}`:`Busco ${m}`;
 return frase?`${frase}${ya?'':`${/[a-z]/i.test(frase)?', ':''}${LLEVA_A.test(t)?l==='en'?'from':'desde':l==='en'?'in':'en'} ${lugar}`}. `:null;
}
/** The message that was already shown to copy: how it asked and its details. A long answer comes back cut, so a detail with no end is left out. */
export function borradorDicho(dichos:readonly string[]):{pedido:string;detalles:string[]}|null{
 for(const d of [...dichos].reverse()){
  const m=/"(?:Hola|Hello)\. ([\s\S]*)$/.exec(d);if(!m)continue;
  const x=m[1]!,i=x.search(/(?:Detalles|Details): /),fin=x.search(/ (?:También quiero saber|I would like to know|¿Cuánto me cobraría|How much would you charge)/),pedido=x.slice(0,i>=0?i:fin>=0?fin:0).trim();
  if(!pedido)continue;
  const lista=i<0?[]:x.slice(i,fin>i?fin:undefined).replace(/^(?:Detalles|Details): /,'').replace(/\.\s*$/,'').split('; ');
  return {pedido,detalles:fin>i?lista:lista.slice(0,-1)};
 }
 return null;
}
const RELLENO=/^(?:busco|buscamos|buscando|ocupo|ocupamos|necesito|necesitamos|quiero|quisiera|ando|estoy|estamos|soy|somos|vivo|vivimos|es|un|una|unos|unas|el|la|los|las|de|del|en|por|para|que|quien|alguien|me|mi|servicio|servicios|buen|buena|cerca|aqui|favor|mejor|entonces|otro|otra|porfa|porfavor|hola|buenas|tardes|dias|noches|gracias|si|no|ok|bueno|i|im|we|were|live|need|an|find|looking|for|in|the|my|someone|somebody|who|want|good|near|to|service|services|please|at|on|and|hi|hello|yes|thanks|\w{1,2})$/;
/** Said with no list yet, or before the search was understood: the problem itself («el inodoro no baja»), and what is around the place. Questions, the
 *  zone alone and what is already in the message are not repeated. `deOtra`: whether that message opened another need. */
export function loContado(antes:readonly string[],o:{que:string;lugar:string;ya:readonly string[];deOtra:(x:string)=>boolean}):string[]{
 const raiz=(w:string)=>w.slice(0,4),desde=antes.findLastIndex(x=>/\b(?:busco|ocupo|necesito|quiero|looking for|i need|i want|find)\b/.test(fold(x))&&o.deOtra(x))+1,out:string[]=[];
 /* A document being dictated, their own phone or email, and a zone that is another one now: none of it goes to a stranger. */
 const NO_VA=/\b(?:curriculum|cv|hoja de vida|cotiza\w*|proforma|resume|cover letter|carta|quotes?|estimate|eso es todo|solo eso|thats all|finish it|asi esta bien|(?:ay )?no se$|dont know)\b/,CONTACTO=/@|(?<!\d)[2-8]\d{3}[\s-]?\d{4}(?!\d)/,SOLO_LUGAR=/^(?:(?:ok|y|and|mejor|estoy|estamos|vivo|es|im|its) )*(?:en|in|por|cerca de|near|de) (?!.* (?:a|to|hasta) )/;
 for(const x of antes.slice(desde)){
  const t=fold(x),n=t.split(' ').length;
  if(x.length>150||n<2||NO_VA.test(t)||CONTACTO.test(x)||n<=7&&SOLO_LUGAR.test(t)&&lugarEnFrase(x)||/[?¿"“”]/.test(x)||PREGUNTA.test(t)||esPregunta(x)||cuentaAlgo(x)&&antes.length>1||NO_ES_DEL_TRABAJO.test(t)||PIDE_MENSAJE.test(t)||QUIERE_CONTACTO.test(t)||OTRA.test(t)||/\b(?:cuant[oa]s?|cual|precio|cobran?|how much|telefono|whatsapp|(?:primer[oa]?|segund[oa]|tercer[oa]?|second|first)(?! (?:piso|planta|nivel|cuarto|floor|story))|that one|es[ea] (?:de|que|man|senor)|solicitud|request|mensaje|message|lista|perfil|profile|abiert\w*|open|contratacr|app|cuenta|account|gracias|thanks|deme|digame|muestreme|show me|give me|ver mas|mas opciones|trabaj[ao]s? los|do they|can they)\b/.test(t))continue;
  const lugar=lugarEnFrase(x)?.lugar.etiqueta??'',fuera=new Set(fold(`${o.que} ${o.lugar} ${lugar}`).split(' ').map(raiz)),dicho=new Set(fold([...o.ya,...out].join(' ')).split(' ').map(raiz));
  const suyo=t.split(' ').filter(w=>!RELLENO.test(w)&&!fuera.has(raiz(w)));
  // «Ocupo un dentista en Cartago»: the trade, already in the first line.
  if(suyo.length===1&&/(?:ista|er[oa]|og[oa]|ist)$/.test(suyo[0]!)&&/\b(?:busco|ocupo|necesito|quiero|need|looking)\b/.test(t))continue;
  if(!suyo.length||suyo.every(w=>dicho.has(raiz(w))))continue;
  out.push(x.replace(/\s+/g,' ').replace(/^(?:(?:hola|buenas(?: tardes| noches)?|buenos d[ií]as|hi|hello|hey|mae|mire|vea|es que|y|and|pero|but|bueno|ok)(?!\p{L})[\s,.:;]*)+/iu,'').replace(/[\s.,;!]+$/,'').trim());
 }
 return out.filter(Boolean).slice(-4);
}
const GENTE='(?:personas?|gente|invitad[oa]s|adultos|people|guests|persons|pax)',N_FINAL=new RegExp(`^(?:(?:y|and|pero|but|mejor|perdon|sorry|ahora|now|al final|en realidad|actually|serian|ya) )*(?:son|somos|seriamos|seremos|eramos|van a ser|vamos a ser|vamos|van|its|it is|it will be|were|we are|well be|we will be|make it|theyre|there will be) (?:como )?(\\d{1,4}|${NUM})(?: (${GENTE}))?(?: (?:al final|en total|total|now|in total|mejor|nada mas|instead|after all|actually|ahora))?$`);
/** «Mejor 4 mesas», «actually 4 tables»: how many of the same thing. */
const OTRA_CUENTA=new RegExp(`^(?:(?:no|ay|perdon|sorry|bueno|ok|y|and|ahora|al final|en realidad|wait) )*(?:mejor|actually|make it|que sean|serian|son|rather|better|al final|en realidad)(?: (?:son|que sean|serian|make it|its))? (\\d{1,4}|${NUM}) (\\w{3,}?)(?: (?:mejor|instead|en total|in total|please|por favor))?$`);
export const esOtraCuenta=(x:string):boolean=>OTRA_CUENTA.test(fold(x));
/** «Somos 95 al final», after «para 80 personas»: the number is another one, and the message says only that. */
export function conOtraCantidad(textos:readonly string[],nuevo:string):{textos:string[];cambio:boolean}{
 const c=OTRA_CUENTA.exec(fold(nuevo));if(c){const raizDe=c[2]!.replace(/e?s$/,''),una=new RegExp(`(?<![\\d.,])(?:\\d{1,4}|${NUM})(?= ${raizDe}(?:e?s)?(?![a-z]))`,'i');if(textos.some(x=>una.test(x)))return {textos:textos.map(x=>x.replace(una,c[1]!)),cambio:true};}
 const m=N_FINAL.exec(fold(nuevo)),re=new RegExp(`(?<![\\d.,])(?:\\d{1,4}|${NUM})(?= ${GENTE}(?![a-z]))`,'i');if(!m||!textos.some(x=>re.test(x)))return {textos:[...textos],cambio:false};
 return {textos:textos.map(x=>x.replace(re,m[1]!)),cambio:true};
}
/** Round 57: «write the message, and mention the allergy»: what they asked to say is said. The words they used for it before if there are any; if not,
 *  what they just asked, as they wrote it. null = they asked for nothing in particular. */
export function pidioIncluir(texto:string,antes:readonly string[]):string|null{
 const m=/(?<!\p{L})(?:menci[oó]n(?:e|ale|[aá]ndo(?:le)?|ar(?:le)?)|incluy(?:a|ale|endo)|incluir|agr[eé]g(?:ue|uele|ar(?:le)?)|a[nñ][aá]d(?:a|ale|ir)|p[oó]ng(?:a|ale)(?= (?:que|lo de|la |el ))|(?:que )?diga(?:les?)?(?= (?:que|lo de))|d[ií]gales?(?= (?:que|lo de))|sin olvidar|mention(?:ing)?|includ(?:e|ing)|add(?= (?:that|the|my|our|about|in))|say(?= (?:that|we|i |it))|tell (?:them|him|her)(?= (?:that|about|we|i |it))|with)\s+(?:(?:tambi[eé]n|also|in|about|that|que|lo de(?:l| la| los| las)?)\s+)*([\s\S]{3,140})$/iu.exec(texto.trim());
 const dice=m?.[1]?.replace(/["“”¿?]/g,'').replace(/[\s.,;!]+(?:por favor|please|gracias|thanks)?[\s.,;!]*$/iu,'').trim();if(!dice||/^(?:everything|todo|all (?:of )?(?:that|this)|eso|esto|that|this|it|un saludo|in spanish|en espa)/i.test(dice))return null;
 const PALABRA=/^(?:el|la|los|las|mi|mis|su|sus|un|una|the|my|our|his|her|a|an|de|del|of|for|para|date|fecha)$/,claves=fold(dice).split(' ').filter(w=>w.length>3&&!PALABRA.test(w)).map(w=>w.slice(0,5));
 const antesDicho=claves.length&&dice.split(' ').length<=4?[...antes].reverse().find(x=>!/[?¿]/.test(x)&&x.length<=150&&!PIDE_MENSAJE.test(fold(x))&&claves.every(k=>fold(x).split(' ').some(w=>w.startsWith(k)))):null;
 return antesDicho?antesDicho.trim().replace(/[\s.,;!]+$/,''):/^the (?:\w+ )?\w+$/i.test(dice)?`${dice.replace(/^the /i,'the ')} [which one]`:/^(?:la|el) (?:\p{L}+ )?\p{L}+$/iu.test(dice)?`${dice} [cuál]`:dice;
}
/** The answer. `nombre`: the need of the list, `lugar`: where. */
/** «Agréguele que vivo en un segundo piso», «es que es nervioso»: what goes in the message is what comes after. */
const sinOrden=(x:string)=>{const y=x.replace(/^(?:(?:y|and|ok|bueno|tambi[eé]n|also|please|por favor)[\s,]+)*(?:agr[eé]g(?:ue|uele|uen|ar(?:le)?)|p[oó]ngale|a[nñ][aá]dale|incl[uú]yale|d[ií]gales?|mencion(?:e|ele)|add|mention|include|tell (?:them|him|her)|es que|is that)\s+(?:(?:que|that)\s+)?/i,'').trim();const z=y.replace(/^que (?=(?:mi|mis|yo|hay|tengo|tenemos|somos|soy|vivo|vivimos)(?!\p{L}))/iu,'');return z.split(/\s+/).length>=2?z:x;};
export function datoDelTrabajo(que:string,o:{nombre:string;lugar:string;dichos:readonly string[];/** There is a list on screen. */hay:boolean;l:L;/** The need in their own words (conSusPalabras). */pedido?:string|null;/** What they told before (loContado). */contado?:readonly string[];/** What they asked the message to say (pidioIncluir). */incluir?:string|null;/** The message in the other language than the chat. */en?:{l:L;nombre:string}}):string{
 const en=o.l==='en',hubo=borradorDicho(o.dichos),antes=[...new Map([...(hubo?.detalles??[]),...(o.contado??[]),...o.dichos.flatMap(d=>YA_DICHO.exec(d)?.[1]??[])].map(x=>[fold(x),x])).values()].filter((x,_i,xs)=>!NO_ES_DEL_TRABAJO.test(fold(x))&&fold(x)!==fold(que)&&!(/…$/.test(x)&&[que,...xs].some(y=>y!==x&&y.startsWith(x.slice(0,-1))))),t=fold(que),razon=RAZON.find(([r])=>r.test(t)&&!(r===EDAD&&/repara|repair|mecanic|mechanic|electrodomestic|appliance/.test(fold(o.nombre))))?.[1][o.l]??'',listo=(x:string)=>sinOrden(x.replace(/^(?:y|and|pero|but) /i,'')),/* The same detail, noted once and told once, counts once. */todos=[...[...new Map(antes.map(x=>[fold(listo(x)),listo(x)])).values()].slice(-6),listo(que)];
 const pregunta=!PIDE_MENSAJE.test(t)&&(/[?¿]/.test(que)||PREGUNTA.test(t)),mudo=pregunta||QUIERE_CONTACTO.test(t)||PIDE_MENSAJE.test(t),sueltos=[...(mudo?todos.slice(0,-1):todos),...(o.incluir&&!todos.slice(0,mudo?-1:undefined).some(x=>fold(x).includes(fold(o.incluir!)))?[o.incluir]:[])],propio=o.pedido||(hubo&&!/^(?:Necesito esto|I need this):/.test(hubo.pedido)?`${hubo.pedido} `:'');
 const numero=[que,...antes].map(x=>({x,...conOtraCantidad([propio,...sueltos.filter(y=>y!==x)],x)})).find(x=>x.cambio),pedido=numero?numero.textos[0]!:propio,detalles=[...new Map((numero?numero.textos.slice(1):sueltos).map(x=>[fold(x),x])).values()].filter(x=>!(pedido&&fold(pedido).includes(fold(x))));
 if(OTRA.test(t))return en?'If you are now looking for something else, tell me the service and the area and I search again.':'Si ahora busca otra cosa, dígame el servicio y la zona y lo busco de nuevo.';
 const ajeno=o.en&&detalles.length?en?' Your details stay as you wrote them: translate them before you send it.':' Sus detalles quedan como los escribió: tradúzcalos antes de enviarlo.':'',limpia=que.replace(/[?¿]/g,'').replace(/^(?:(?:ok|okay|y|and|pero|but|bueno|entonces|so)[\s,]+)+/i,'').trim();
 const otroIdioma=o.en,msgEn=otroIdioma?otroIdioma.l==='en':en,nombre=otroIdioma?.nombre||o.nombre,abre=otroIdioma?'':pedido;
 const mensaje=msgEn?`Hello. ${abre||`I need this: ${nombre}${o.lugar?` in ${o.lugar}`:''}. `}${detalles.length?`Details: ${detalles.join('; ')}. `:''}${pregunta?`I would like to know: ${limpia}. `:''}How much would you charge and when could you do it?`:`Hola. ${abre||`Necesito esto: ${nombre}${o.lugar?` en ${o.lugar}`:''}. `}${detalles.length?`Detalles: ${detalles.join('; ')}. `:''}${pregunta?`También quiero saber: ${limpia}. `:''}¿Cuánto me cobraría y cuándo podría?`;
 if(pregunta)return en?`I do not know that: whoever does the job can tell you. You can copy this message for the ones you like:\n"${mensaje}"`:`Eso no lo sé: se lo contesta quien haga el trabajo. Puede copiar este mensaje para quienes le interesen:\n"${mensaje}"`;
 if(mudo)return en?`You write to them yourself: open the page of the one you like in the list and use the contact button. You can copy this message:\n"${mensaje}"${ajeno}`:`Usted les escribe directamente: en la lista, abra la página de quien le interese y use el botón de contacto. Puede copiar este mensaje:\n"${mensaje}"${ajeno}`;
 if(!o.hay)return en?`Noted: "${que}". ${razon?`${razon} `:''}I have nobody to show you there yet: post a free request and you can paste this:\n"${mensaje}"`:`Anotado: "${que}". ${razon?`${razon} `:''}Todavía no tengo a quién mostrarle ahí: publique una solicitud gratis y puede pegar esto:\n"${mensaje}"`;
 if(antes.some(x=>!(pedido&&fold(pedido).includes(fold(x)))))return en?`Noted too: "${que}". ${razon?`${razon} `:''}The message with everything, to copy:\n"${mensaje}"`:`Anotado también: "${que}". ${razon?`${razon} `:''}El mensaje con todo, para copiar:\n"${mensaje}"`;
 return en?`Noted: "${que}". The list stays the same, because I cannot filter it by that. ${razon?`${razon} `:''}You can copy this message for the ones you like:\n"${mensaje}"`:`Anotado: "${que}". La lista queda igual, porque no puedo filtrarla por eso. ${razon?`${razon} `:''}Puede copiar este mensaje para quienes le interesen:\n"${mensaje}"`;
}
