/**
 * «NOTED» THAT USES WHAT WAS NOTED (26-Dec-2026, round 53). «Noted: "I have the paint"» sent everybody to post a request and nothing changed. Now it
 * says what that detail changes (the price, who to ask, when) and that the list stays the same, and puts it in a message ready to copy for whoever
 * they choose. Nothing is sent nor saved: the person writes. Pure.
 */
type L='es'|'en';type Par=Record<L,string>;
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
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
 [FECHA,{es:'No veo la agenda de nadie: pregúnteles si pueden para esa fecha.',en:'I cannot see anyone\'s calendar: ask them whether they can make that date.'}],
 [MATERIAL,{es:'No todos trabajan con ese material: pregúntelo antes de contratar.',en:'Not everyone works with that material: ask before you hire.'}],
];
/** A detail of the job that names another trade by its words («yo compro la pintura», «el portón mide 4 metros»): it goes on being the same need. */
export const esDatoDelTrabajo=(text:string):boolean=>{const t=fold(text);return !/[?¿]/.test(text)&&t.split(' ').length<=12&&!/\b(?:busco|ocupo|necesito|quien|alguien|looking|need|who|someone|cuanto|how much)\b/.test(t)&&(DE_LO_MIO.test(t)||MIDE.test(t)||/^(?:la pared|las paredes|the walls?|it is a|its a|es una? pared)\b/.test(t)&&MATERIAL.test(t));};
const YA_DICHO=/^(?:Anotado|Noted)(?: también| too)?: "([^"]{2,90})"/;
/** «Ok, paseme alguien», «the second one»: they want to be put in touch, and that is done by them. */
const QUIERE_CONTACTO=/^(?:(?:ok|okay|bueno|dale|listo|entonces|y|and|so|si|yes|sure|great) )*(?:pas[ae]me|mandeme|deme|comuniqueme|pongame en contacto|put me in touch|connect me|hook me up|contact(?:e|en)?(?:me|los|lo|la| them| him| her)?\b|(?:el|la|the) (?:primer[oa]?|segund[oa]|tercer[oa]?|first|second|third)\b)/;
/** «No gracias, mejor uno que polarice casas»: another need, not a detail of this one. */
const OTRA=/^no (?:gracias|thanks?)\b|\bmejor un[oa]? (?:que|q|para|pa|de)\b/;
/** Something they ask, and not something they tell. */
/** «What should I write to them», «q le pongo en el mensaje» (folded). */
export const PIDE_MENSAJE=/^(?:(?:ok|bueno|y|and|so|entonces) )*(?:(?:what|how) (?:should|do|can|would) i (?:write|say|tell|put|word|message)\b|(?:que|q) (?:mensaje )?(?:les? )?(?:pongo|escribo|digo|mando|puedo (?:poner|escribir|decir))(?:les?)?\b)(?!.*\b(?:solicitud|request|perfil|profile|resena|review|anuncio)\b)/;
const PREGUNTA=/^(?!(?:(?:y|and|pero|but) )?tienen? (?:\d+|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|much[oa]s?|bastantes?|poc[oa]s?|como|miedo|alerg\w*) (?!(?:de )?(?:experiencia|garantia|parqueo|precio)))(?:(?:ok|okay|bueno|y|and|pero|but|entonces|so) )*(?:cada cuanto|cuant[oa]s?|cuando|como|cual|donde|tienen?|hay|traen|pueden|podrian?|se puede|si no|si prefiero|que pasa|sera\w*|mejor (?:del?|la|el) .* o |que es mejor|how|when|what|which|where|can|could|do|does|is|are|will|would|should|what if)\b(?! \d)|\b(?:se puede|o yo (?:pongo|llevo|compro))$/;
/** The first line of the message, in the words they asked with: «clases de guitarra» is not «music lessons» for who reads it. null = they add nothing
 *  to the category. `que`: the category of the list. */
export function conSusPalabras(antes:readonly string[],que:string,lugar:string,l:L,/** Whether that message is of the same category; null = no category is read in it. */esDeEsto:(x:string)=>boolean|null):string|null{
 // Only who opens by asking for the work: a detail, a document or «anyone cheaper?» makes no first line.
 antes=antes.map(x=>x.replace(/(?<!\p{L})(k)(?=ier|ien)/giu,(k:string)=>k==='K'?'Qu':'qu').replace(/(?<!\p{L})(n)ese(?=sit)/giu,'$1ece'));
 const HOLA=/^(?:(?:hola|buenas|buenos|buen|tardes|noches|dias|dia|hi|hello|hey|oiga|oigan|disculpe|perdon|pura|vida|por|favor|porfa|porfavor|please|mae|good|morning|afternoon|evening|y|and|bueno|ok|mejor) )+/;
 const ABRE=/^(?:(?:ando |estoy |estamos )?busc(?:o|amos|ando)|ocup(?:o|amos)|necesit(?:o|amos)|quier(?:o|emos)|quisiera|me gustaria|me urge|quien|alguien|clases?|lecciones|(?:mi|se me|se nos|tengo|tenemos|me|nos) .*\b(?:ocup\w*|quien|necesit\w*|quiero|alguien)|(?:i|we|id|ill|im|my) .*\b(?:need|want|look\w*|like|learn|someone|find)|looking for|find me|need|want|who (?:can|could|does|do|\w+s)|someone|somebody|\w+ (?:lessons?|classes))\b/;
 const NO=/\b(?:cuanto|how much|precio|price|solicitud|request|cuenta|account|perfil|profile|telefono|phone|abiert\w*|open|cotiz\w*|quote|curriculum|cv|resume|carta|letter|empleo|job|aplicar|apply|pedirle\w*|curso de|ina|licenciatura|barat\w*|cheap\w*|lo mismo|the same|otr[oa]|another|mejor calific\w*|should i|me puede buscar)\b/;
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
 return frase?`${frase}${ya?'':`${/[a-z]/i.test(frase)?', ':''}${l==='en'?'in':'en'} ${lugar}`}. `:null;
}
/** The answer. `nombre`: the need of the list, `lugar`: where. */
export function datoDelTrabajo(que:string,o:{nombre:string;lugar:string;dichos:readonly string[];/** There is a list on screen. */hay:boolean;l:L;/** The need in their own words (conSusPalabras). */pedido?:string|null}):string{
 const en=o.l==='en',antes=o.dichos.flatMap(d=>YA_DICHO.exec(d)?.[1]??[]).filter(x=>fold(x)!==fold(que)),t=fold(que),razon=RAZON.find(([r])=>r.test(t))?.[1][o.l]??'',todos=[...new Set([...antes.slice(-3),que])].map(x=>x.replace(/^(?:y|and|pero|but) /i,''));
 const pregunta=!PIDE_MENSAJE.test(t)&&(/[?¿]/.test(que)||PREGUNTA.test(t)),mudo=pregunta||QUIERE_CONTACTO.test(t)||PIDE_MENSAJE.test(t),detalles=mudo?todos.slice(0,-1):todos;
 if(OTRA.test(t))return en?'If you are now looking for something else, tell me the service and the area and I search again.':'Si ahora busca otra cosa, dígame el servicio y la zona y lo busco de nuevo.';
 const limpia=que.replace(/[?¿]/g,'').replace(/^(?:(?:ok|okay|y|and|pero|but|bueno|entonces|so)[\s,]+)+/i,'').trim();
 const mensaje=en?`Hello. ${o.pedido||`I need this: ${o.nombre}${o.lugar?` in ${o.lugar}`:''}. `}${detalles.length?`Details: ${detalles.join('; ')}. `:''}${pregunta?`I would like to know: ${limpia}. `:''}How much would you charge and when could you do it?`:`Hola. ${o.pedido||`Necesito esto: ${o.nombre}${o.lugar?` en ${o.lugar}`:''}. `}${detalles.length?`Detalles: ${detalles.join('; ')}. `:''}${pregunta?`También quiero saber: ${limpia}. `:''}¿Cuánto me cobraría y cuándo podría?`;
 if(pregunta)return en?`I do not know that: whoever does the job can tell you. You can copy this message for the ones you like:\n"${mensaje}"`:`Eso no lo sé: se lo contesta quien haga el trabajo. Puede copiar este mensaje para quienes le interesen:\n"${mensaje}"`;
 if(mudo)return en?`You write to them yourself: open the page of the one you like in the list and use the contact button. You can copy this message:\n"${mensaje}"`:`Usted les escribe directamente: en la lista, abra la página de quien le interese y use el botón de contacto. Puede copiar este mensaje:\n"${mensaje}"`;
 if(!o.hay)return en?`Noted: "${que}". ${razon?`${razon} `:''}I have nobody to show you there yet: post a free request and you can paste this:\n"${mensaje}"`:`Anotado: "${que}". ${razon?`${razon} `:''}Todavía no tengo a quién mostrarle ahí: publique una solicitud gratis y puede pegar esto:\n"${mensaje}"`;
 if(antes.length)return en?`Noted too: "${que}". ${razon?`${razon} `:''}The message with everything, to copy:\n"${mensaje}"`:`Anotado también: "${que}". ${razon?`${razon} `:''}El mensaje con todo, para copiar:\n"${mensaje}"`;
 return en?`Noted: "${que}". The list stays the same, because I cannot filter it by that. ${razon?`${razon} `:''}You can copy this message for the ones you like:\n"${mensaje}"`:`Anotado: "${que}". La lista queda igual, porque no puedo filtrarla por eso. ${razon?`${razon} `:''}Puede copiar este mensaje para quienes le interesen:\n"${mensaje}"`;
}
