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
export const esDatoDelTrabajo=(text:string):boolean=>{const t=fold(text);return !/[?¿]/.test(text)&&t.split(' ').length<=12&&!/\b(?:busco|ocupo|necesito|quien|alguien|looking|need|who|someone|cuanto|how much)\b/.test(t)&&(DE_LO_MIO.test(t)||MIDE.test(t));};
const YA_DICHO=/^(?:Anotado|Noted)(?: también| too)?: "([^"]{2,90})"/;
/** «Ok, paseme alguien», «the second one»: they want to be put in touch, and that is done by them. */
const QUIERE_CONTACTO=/^(?:(?:ok|okay|bueno|dale|listo|entonces|y|and|so|si|yes|sure|great) )*(?:pas[ae]me|mandeme|deme|comuniqueme|pongame en contacto|put me in touch|connect me|hook me up|contact(?:e|en)?(?:me|los|lo|la| them| him| her)?\b|(?:el|la|the) (?:primer[oa]?|segund[oa]|tercer[oa]?|first|second|third)\b)/;
/** «No gracias, mejor uno que polarice casas»: another need, not a detail of this one. */
const OTRA=/^no (?:gracias|thanks?)\b|\bmejor un[oa]? (?:que|q|para|pa|de)\b/;
/** Something they ask, and not something they tell. */
const PREGUNTA=/^(?:(?:ok|okay|bueno|y|and|pero|but|entonces|so) )*(?:cada cuanto|cuant[oa]s?|cuando|como|cual|donde|tienen?|hay|traen|pueden|podrian?|se puede|si no|si prefiero|que pasa|sera\w*|mejor (?:del?|la|el) .* o |que es mejor|how|when|what|which|where|can|could|do|does|is|are|will|would|should|what if)\b(?! \d)|\b(?:se puede|o yo (?:pongo|llevo|compro))$/;
/** The answer. `nombre`: the need of the list, `lugar`: where. */
export function datoDelTrabajo(que:string,o:{nombre:string;lugar:string;dichos:readonly string[];/** There is a list on screen. */hay:boolean;l:L}):string{
 const en=o.l==='en',antes=o.dichos.flatMap(d=>YA_DICHO.exec(d)?.[1]??[]).filter(x=>fold(x)!==fold(que)),t=fold(que),razon=RAZON.find(([r])=>r.test(t))?.[1][o.l]??'',todos=[...new Set([...antes.slice(-3),que])].map(x=>x.replace(/^(?:y|and|pero|but) /i,''));
 const pregunta=/[?¿]/.test(que)||PREGUNTA.test(t),mudo=pregunta||QUIERE_CONTACTO.test(t),detalles=mudo?todos.slice(0,-1):todos;
 if(OTRA.test(t))return en?'If you are now looking for something else, tell me the service and the area and I search again.':'Si ahora busca otra cosa, dígame el servicio y la zona y lo busco de nuevo.';
 const limpia=que.replace(/[?¿]/g,'').replace(/^(?:(?:ok|okay|y|and|pero|but|bueno|entonces|so)[\s,]+)+/i,'').trim();
 const mensaje=en?`Hello. I need this: ${o.nombre}${o.lugar?` in ${o.lugar}`:''}. ${detalles.length?`Details: ${detalles.join('; ')}. `:''}${pregunta?`I would like to know: ${limpia}. `:''}How much would you charge and when could you do it?`:`Hola. Necesito esto: ${o.nombre}${o.lugar?` en ${o.lugar}`:''}. ${detalles.length?`Detalles: ${detalles.join('; ')}. `:''}${pregunta?`También quiero saber: ${limpia}. `:''}¿Cuánto me cobraría y cuándo podría?`;
 if(pregunta)return en?`I do not know that: whoever does the job can tell you. You can copy this message for the ones you like:\n"${mensaje}"`:`Eso no lo sé: se lo contesta quien haga el trabajo. Puede copiar este mensaje para quienes le interesen:\n"${mensaje}"`;
 if(mudo)return en?`You write to them yourself: open the page of the one you like in the list and use the contact button. You can copy this message:\n"${mensaje}"`:`Usted les escribe directamente: en la lista, abra la página de quien le interese y use el botón de contacto. Puede copiar este mensaje:\n"${mensaje}"`;
 if(!o.hay)return en?`Noted: "${que}". ${razon?`${razon} `:''}I have nobody to show you there yet: post a free request and you can paste this:\n"${mensaje}"`:`Anotado: "${que}". ${razon?`${razon} `:''}Todavía no tengo a quién mostrarle ahí: publique una solicitud gratis y puede pegar esto:\n"${mensaje}"`;
 if(antes.length)return en?`Noted too: "${que}". ${razon?`${razon} `:''}The message with everything, to copy:\n"${mensaje}"`:`Anotado también: "${que}". ${razon?`${razon} `:''}El mensaje con todo, para copiar:\n"${mensaje}"`;
 return en?`Noted: "${que}". The list stays the same, because I cannot filter it by that. ${razon?`${razon} `:''}You can copy this message for the ones you like:\n"${mensaje}"`:`Anotado: "${que}". La lista queda igual, porque no puedo filtrarla por eso. ${razon?`${razon} `:''}Puede copiar este mensaje para quienes le interesen:\n"${mensaje}"`;
}
