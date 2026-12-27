import {fold} from '@/lib/asistente/flujos/leer';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';

/** ROUND 62. Five matters that took the wrong way because one word of theirs is also a trade: damp on a wall, something to study, a worker who
 *  broke something, how whoever offers gets found, and «now find me one». Each lasts while they keep asking about it. Rules only; never a price,
 *  a length or a date that nobody gave. */
type L='es'|'en';
type Contexto={antes:readonly string[];dichos:readonly string[];lista:{que:string;hay:boolean}|null;documento:boolean;/** The place said in this message, and its words. */lugar:string;frase:string;ofrece:boolean;l:L};
type Respuesta={caso:string;texto?:string;que?:string;lugar?:string;/** Search it now. */lista?:boolean;/** The id of a checked answer. */verificada?:string;copia?:'zonaDeQuienOfrece';registro?:boolean;/** Who does it, one tap away. */boton?:string;herramienta?:string};
export type DelCaso=Respuesta|{caso:string;di:string};
const f=(x:string)=>fold(x).replace(/['’]/g,'').replace(/[^a-z0-9ñ ]+/g,' ').replace(/\s+/g,' ').trim();

// ---- Damp. The facts are of the guide of the EPA (epa.gov/mold, read on 2026-12-26).
const MOHO=/\b(?:moho|mold|mould|mildew)\b|\b(?:hongos?|humedad|manchas? negras?|damp|black (?:spots?|stains?))\b(?=.*\b(?:pared\w*|techo|cielo|cuarto|bano|closet|casa|sala|cocina|esquina|walls?|ceiling|bath\w*|bedroom|room|closet|basement|house|shower)\b)/;
/** Damp in the whole house, with no stain told (round 83). */
const HUMEDA=/\b(?:casa|cuarto|apartamento|apto|closet|sala|paredes|house|home|room|bedroom|apartment|walls?)\b.*\b(?:humedad|humed[oa]s?|damp|humid|moisture|condensation|sudan)\b|\b(?:humedad|damp|humid|moisture|condensation)\b.*\b(?:casa|cuarto|apartamento|apto|closet|sala|paredes?|house|home|room|bedroom|apartment|walls?)\b/;
const NO_MOHO=/\b(?:(?:las|mis|sus|de) unas|pies?|piel|comida|pan|queso|perr[oa]|gat[oa]|carro|toenails?|nails?|skin|foot|feet|food|bread|cheese|dog|cat|car|quien|who|busco|necesito|ocupo|i need|looking for|cuanto|how much|empresa|company|remov\w*|limpieza de|impermeabiliz\w*)\b/;
const PELIGRO=/\b(?:peligros\w*|dangerous|danger|harmful|toxic\w*|hace dano|dan(?:a|ino)|enferm\w*|sick|alergi\w*|allerg\w*|(?:is it|es) (?:bad|safe|malo)|asma|asthma)\b/,CLORO=/\b(?:cloro|bleach|vinagre|vinegar|como (?:se |lo |la )?(?:quit\w*|limpi\w*)|se quita|how (?:do|can) i (?:clean|remove|get rid)|clean it)\b/,VUELVE=/\b(?:vuelve\w*|sale otra vez|siempre sale|comes? back|came back|keeps? coming|returns?)\b/,CAUSA=/\b(?:sera|es por|huele|smells?|is it (?:from|the)|por que|why|que lo causa|what causes)\b/;
const SI=/^(?:si|yes|yeah|sure|claro|dale|ok|okay|por favor|please)(?: (?:si|please|por favor|gracias|thanks|busquelo|busqueme|claro|dale))*$/;
const QUIEN=/^(?:buscar|find an?) \w+$|\b(?:quien|who|a quien|alguien|someone|busqueme|consigame|find me)\b/;
const DE_MOHO:Record<'abre'|'humeda'|'peligro'|'cloro'|'vuelve'|'causa',Record<L,string>>={
 humeda:{es:'Suele venir de una fuga, de agua que entra por el techo o las paredes, o de poca ventilación. Fíjese si empeora cuando llueve o si hay un baño o un tubo de ese lado. Mientras tanto abra las ventanas al bañarse y al cocinar, y seque lo mojado en uno o dos días para que no salga moho. Hay que corregir de dónde viene el agua. ¿Quiere que le busque quién la revise?',en:'It usually comes from a leak, from water getting in through the roof or the walls, or from poor ventilation. See whether it gets worse when it rains, or whether there is a bathroom or a pipe on that side. In the meantime open the windows when you shower or cook, and dry what is wet within a day or two so mold does not grow. Where the water comes from has to be fixed. Do you want me to find someone to check it?'},
 abre:{es:'Suele salir por humedad: una fuga, una filtración o poca ventilación. Si la mancha mide menos de un metro cuadrado, por lo general la puede limpiar usted con agua y detergente, y secar bien. Lo importante es corregir la humedad; si no, vuelve a salir. ¿Quiere que le busque quién la revise?',en:'It usually comes from damp: a leak, water getting in or poor ventilation. If it covers less than about 10 square feet, you can usually clean it yourself with detergent and water, and dry it well. What matters is fixing the damp, or it comes back. Do you want me to find someone to check it?'},
 peligro:{es:'Puede dar alergias y empeorar el asma, así que no lo deje avanzar. Mantenga ventilado, no lo raspe en seco y use guantes y mascarilla al limpiarlo. Si alguien en la casa tiene síntomas, consulte a un médico. ¿Quiere que le busque quién revise la humedad?',en:'It can cause allergies and make asthma worse, so do not let it spread. Keep the room ventilated, do not scrape it dry, and wear gloves and a mask to clean it. If someone at home has symptoms, ask a doctor. Do you want me to find someone to check the damp?'},
 cloro:{es:'No hace falta cloro: en superficies duras sirven el agua y el detergente, y secar bien. Use guantes y mascarilla. Si usa cloro, nunca lo mezcle con amoníaco ni con otros limpiadores, porque suelta gases tóxicos. Y si no se corrige la humedad, vuelve a salir.',en:'Bleach is not needed: on hard surfaces, detergent and water work, and then dry it well. Wear gloves and a mask. If you use bleach, never mix it with ammonia or other cleaners, because it gives off toxic fumes. And if the damp is not fixed, it comes back.'},
 vuelve:{es:'Si vuelve, la humedad sigue ahí: limpiar solo quita la mancha. Hay que encontrar de dónde viene el agua, por ejemplo un tubo, el techo o la pared de afuera. ¿Quiere que le busque quién lo revise?',en:'If it comes back, the damp is still there: cleaning only takes the stain away. The source of the water has to be found, for example a pipe, the roof or the outside wall. Do you want me to find someone to check it?'},
 causa:{es:'Lo más común es que sea humedad, pero lo confirma quien lo revise. Fíjese si hay un tubo, un baño o una pared exterior de ese lado, y si empeora cuando llueve. ¿Quiere que le busque quién lo revise?',en:'Damp is the most common reason, but whoever checks it has to confirm it. See whether there is a pipe, a bathroom or an outside wall on that side, and whether it gets worse when it rains. Do you want me to find someone to check it?'},
};

// ---- No power in only one part of the home (round 83). How to reset a breaker: Southern California Edison (sce.com, «Resetting Circuit Breakers», read on
// 2026-12-27). With a burnt smell, sparks or water it is an emergency, and limites.ts answers before.
const PARTE_CASA='(?:cuartos?|habitacion(?:es)?|dormitorio|sala|cocina|bano|cochera|piso|lado|parte|mitad|room|bedroom|kitchen|bathroom|living room|garage|floor|side|part|half)',SIN_LUZ='(?:(?:se (?:me |nos )?)?(?:fue|va|corto|quede sin|quedo sin)(?: la)? (?:luz|corriente|electricidad)|no (?:hay|tengo|tiene|llega) (?:luz|corriente|electricidad)|sin (?:luz|corriente|electricidad)|(?:no|lost|without) (?:power|electricity)|(?:power|electricity|lights?) (?:is |are |went |just went |goes |keeps going )?(?:out|off|gone))';
const LUZ_PARTE=new RegExp(`\\b${SIN_LUZ} (?:en|in) (?:la|el|los|las|mi|un|una|the|my|one) (?:\\w+ )?${PARTE_CASA}\\b|\\b${SIN_LUZ}\\b.{0,24}\\b(?:solo|solamente|nada mas|una?|media|only|just|one|half)\\b.{0,16}\\b${PARTE_CASA}\\b|\\b(?:solo|solamente|only|just)\\b.{0,16}\\b${PARTE_CASA}\\b.{0,24}\\b${SIN_LUZ}\\b|\\b(?:one|half|part|un|una|media) (?:of )?(?:the |my |la |mi )?(?:${PARTE_CASA}|house|casa)\\b.{0,16}\\b${SIN_LUZ}\\b`),NO_LUZ=/\b(?:busco|necesito|ocupo|electricista|electrician|need|looking for|barrio|calle|vecin\w*|neighbo\w*|street|ventana|window)\b/;
const VOLVIO=/\b(?:(?:se )?(?:vuelve|volvio|sigue|otra vez|de nuevo)\b.*\b(?:baj\w*|salt\w*|brinc\w*|apag\w*|dispar\w*|igual|sin)|(?:se )?(?:baja|salta|brinca|dispara) (?:otra vez|de nuevo)|(?:trip\w*|went off|goes off|off) again|keeps tripping|still (?:no|out|off|nothing)|sigue (?:igual|sin)|no (?:funciono|sirvio|paso nada)|didnt work|nada)\b/,NINGUNO=/\b(?:ningun\w*|todos (?:los breakers )?(?:estan )?(?:arriba|encendidos|bien)|none|all (?:(?:of them|the breakers) )?(?:are )?(?:on|fine|up)|nothing tripped|looks? fine)\b/;
const PELIGRA=/\b(?:agua|mojad\w*|inund\w*|quemad\w*|humo|chispas?|chisporr\w*|calient\w*|water|wet|flood\w*|burn\w*|smoke|spark\w*|hot|buzz\w*)\b/;
const DE_LUZ:Record<'abre'|'vuelve'|'ninguno'|'peligro',Record<L,string>>={
 abre:{es:'Si solo es una parte de la casa, puede ser un breaker que se bajó. Apague las luces y desenchufe lo que hay ahí. En la caja, busque el que quedó en apagado o a medias, páselo del todo a apagado y después a encendido. Si se baja otra vez, no insista: lo revisa un electricista. Si hay agua, chispas, calor u olor a quemado, no toque la caja. ¿Quiere que le busque un electricista?',en:'If it is only one part of the home, a breaker may have tripped. Turn off the lights and unplug what is there. In the breaker box, look for the one that is off or halfway, move it fully to off and then to on. If it trips again, do not keep trying: an electrician has to check it. If there is water, sparks, heat or a burning smell, do not touch the box. Do you want me to find an electrician?'},
 peligro:{es:'No toque la caja, los enchufes ni los aparatos de esa parte. Si hay agua en el piso, no la pise. Que nadie entre ahí hasta que lo revise un electricista. Si hay humo, fuego o chispas, salgan todos y llame al 9-1-1 desde afuera. ¿Quiere que le busque un electricista?',en:'Do not touch the breaker box, the outlets or the appliances on that side. If there is water on the floor, do not step in it. Keep everybody out of there until an electrician checks it. If there is smoke, fire or sparks, get everyone out and call 9-1-1 from outside. Do you want me to find an electrician?'},
 vuelve:{es:'Entonces no lo suba más. Puede haber demasiados aparatos en ese circuito, un cable o un enchufe dañado, o un corto, y eso lo tiene que encontrar un electricista. Deje ese breaker abajo mientras tanto. ¿Quiere que le busque uno?',en:'Then do not reset it again. There may be too many things on that circuit, a damaged cord or outlet, or a short, and an electrician has to find it. Leave that breaker off in the meantime. Do you want me to find one?'},
 ninguno:{es:'Entonces no es solo el breaker, y no conviene abrir nada: tiene que revisarlo un electricista. ¿Quiere que le busque uno?',en:'Then it is not just the breaker, and it is better not to open anything: an electrician has to check it. Do you want me to find one?'},
};

// ---- The whole neighbourhood is dark (round 84): it is the network, and not a job for an electrician. Both companies have «Reporte de averías» on their
// own page (grupoice.com and cnfl.go.cr/averias, read on 2026-12-27). No phone is given: none was read there.
const BARRIO='(?:barrio|cuadra|calle|vecindario|urbanizacion|residencial|pueblo|zona|neighbou{0,1}rhood|street|block|area|town)',VECINOS='(?:los vecinos|las vecinas|la vecina|el vecino|(?:the |my )?neighbou{0,1}rs?)',HAY_APAGON=/\b(?:hay|hubo|es|there is|theres|we have) (?:un |una |a )?(?:apagon|power outage|blackout)\b|^(?:un )?(?:apagon|power outage|blackout)$/;
const TODO_BARRIO=new RegExp(`\\b(?:tod[oa]|enter[oa]|whole|entire|all)\\b.{0,8}\\b${BARRIO}\\b|\\b${BARRIO} (?:enter[oa]|complet[oa])\\b|\\ben (?:el|la|mi) (?:barrio|cuadra|vecindario|urbanizacion|residencial)\\b|\\ben (?:mi|nuestra) calle\\b|\\bin (?:the|my|our) neighbou{0,1}rhood\\b|\\bon (?:my|our) (?:street|block)\\b|\\b(?:ni|tampoco|neither|nor)\\b.{0,24}\\b${VECINOS}|${VECINOS}.{0,16}\\b(?:tampoco|igual|either|too)\\b`),SE_FUE=new RegExp(`\\b(?:${SIN_LUZ}|se fue la luz|(?:lost|has no|have no) (?:power|electricity))\\b`),SOLO_CASA=new RegExp(`\\b(?:solo|solamente|only|just)\\b.{0,16}\\b(?:casa|house|home|apartamento|apartment)\\b|${VECINOS} (?:si|do|have)\\b`);
const DE_BARRIO:Record<'abre'|'quien'|'casa',Record<L,string>>={
 abre:{es:'Si se fue en todo el barrio, le toca a la compañía eléctrica de su zona y no a un electricista: puede ser el ICE, la CNFL u otra, y el nombre sale en el recibo de la luz. Repórtelo ahí: el ICE y la CNFL tienen "Reporte de averías" en su página. Si vuelve en el barrio y en su casa no, ahí sí lo revisa un electricista.',en:'If the whole neighborhood is out, it is up to the electricity company of your area and not an electrician: it may be ICE, CNFL or another one, and the name is on your electricity bill. Report it there: ICE and CNFL have "Reporte de averías" (outage reports) on their websites. If it comes back in the neighborhood but not in your home, then an electrician should check it.'},
 quien:{es:'La compañía eléctrica de su zona: el nombre sale en el recibo de la luz. En la página del ICE y en la de la CNFL se reporta en "Reporte de averías". Cuándo vuelve solo lo saben ellos.',en:'The electricity company of your area: the name is on your electricity bill. On the ICE and CNFL websites you report it under "Reporte de averías". Only they know when it will be back.'},
 casa:{es:'Entonces no parece del barrio, y lo revisa un electricista. ¿Quiere que le busque uno?',en:'Then it does not look like the neighborhood, and an electrician should check it. Do you want me to find one?'},
};
const SOLO_MIA:Record<L,string>={es:'Solo mi casa está sin luz',en:'Only my home has no power'};
// The same with the water (round 85): the network is of the AyA, of an ASADA or of the municipality, and the bill says which. No phone is given.
const SE_FUE_AGUA=/\b(?:(?:se (?:me |nos )?)?(?:fue|va|corto|cortaron|quitaron|quede sin|quedo sin|quedamos sin)(?: el)? agua|no (?:hay|tengo|tenemos|tiene|tienen|llega|cae|sale)(?: el)? agua|sin agua|agua (?:se fue|no llega)|(?:no|lost(?: the)?|without|have no|has no|out of) (?:running )?water|water (?:is |went |has been |got )?(?:out|off|gone|cut|shut off)|(?:dont|doesnt|do not|does not) have (?:any )?water)\b(?! (?:caliente|leak|heater|pressure))/;
const AGUA_BARRIO:typeof DE_BARRIO={
 abre:{es:'Si se fue en todo el barrio, le toca a quien le da el agua y no a un fontanero: puede ser el AyA, la ASADA de su comunidad o la municipalidad, y el nombre sale en el recibo del agua. Repórtelo ahí y pregunte cuándo vuelve. Si vuelve en el barrio y en su casa no, ahí sí lo revisa un fontanero.',en:'If the whole neighborhood is out, it is up to whoever supplies your water and not a plumber: it may be AyA, the local ASADA (community water association) or the municipality, and the name is on your water bill. Report it there and ask when it will be back. If it comes back in the neighborhood but not in your home, then a plumber should check it.'},
 quien:{es:'A quien le da el agua: el AyA, la ASADA de su comunidad o la municipalidad, según lo que diga su recibo. Cuándo vuelve solo lo saben ellos.',en:'Whoever supplies your water: AyA, the local ASADA (community water association) or the municipality, whichever is on your bill. Only they know when it will be back.'},
 casa:{es:'Entonces no parece del barrio. Revise que la llave de paso esté abierta; si lo está, lo revisa un fontanero. ¿Quiere que le busque uno?',en:'Then it does not look like the neighborhood. Check that the main shut-off valve is open; if it is, a plumber should check it. Do you want me to find one?'},
};
const REDES=[
 {caso:'luz',se:(x:string)=>SE_FUE.test(x)||LUZ_PARTE.test(x),todos:(x:string)=>TODO_BARRIO.test(x)&&SE_FUE.test(x)&&!SOLO_CASA.test(x)||HAY_APAGON.test(x),tx:DE_BARRIO,mia:SOLO_MIA,boton:{es:'Buscar electricista',en:'Find an electrician'},oficio:{es:'electricista',en:'electrician'}},
 {caso:'agua',se:(x:string)=>SE_FUE_AGUA.test(x),todos:(x:string)=>TODO_BARRIO.test(x)&&SE_FUE_AGUA.test(x)&&!SOLO_CASA.test(x),tx:AGUA_BARRIO,mia:{es:'Solo mi casa está sin agua',en:'Only my home has no water'},boton:{es:'Buscar fontanero',en:'Find a plumber'},oficio:{es:'fontanero',en:'plumber'}},
] as const;

// ---- A dog sprayed by a skunk (round 83). Cornell University, College of Veterinary Medicine (vet.cornell.edu, «What to do when your dog gets skunked», read on 2026-12-27).
const ZORRILLO=/\b(?:skunk\w*|zorrillos?|zorros? hediond\w*|mofetas?)\b/,ANIMAL=/\b(?:perr\w*|gat[oa]s?|mascota|cachorr\w*|dogs?|pupp\w*|cats?|kittens?|pets?)\b/,MORDIO=/\b(?:mordi\w*|muerde|arano|herida|bit|bite|bitten|scratched|wound)\b/,OJOS=/\b(?:ojos?|cara|boca|eyes?|face|mouth)\b/,DEBIL=/\b(?:debil|decaid\w*|no (?:quiere )?com\w*|vomit\w*|encias|weak|letharg\w*|not eating|wont eat|gums|throwing up)\b/;
const DE_ZORRILLO:Record<'abre'|'vet',Record<L,string>>={
 abre:{es:'Déjelo afuera y use guantes. Si le cayó en la cara, enjuáguele los ojos con agua fresca. Para el olor: un litro de agua oxigenada al 3 %, 1/4 de taza de bicarbonato y 1 o 2 cucharaditas de jabón de platos. Mézclelo en el momento, frótelo sin tocar los ojos, espere 5 minutos y enjuague bien. No lo guarde: en un envase cerrado puede reventar. Llévelo ya al veterinario si le cayó en los ojos o la boca, si lo mordió, o si en 1 a 3 días está débil o no come. ¿Le busco una veterinaria?',en:'Keep the dog outside and wear gloves. If it got in the face, rinse the eyes with cool water. For the smell: 1 quart of 3% hydrogen peroxide, 1/4 cup of baking soda and 1 or 2 teaspoons of dish soap. Mix it right then, rub it in away from the eyes, wait 5 minutes and rinse well. Do not store it: in a closed container it can burst. Go to a vet right away if it got in the eyes or mouth, if the skunk bit, or if in 1 to 3 days the dog is weak or not eating. Shall I look for a vet?'},
 vet:{es:'Eso lo tiene que ver un veterinario ya. Si le cayó en los ojos, enjuáguelos con agua fresca mientras llega. Una mordida de un animal silvestre puede transmitir la rabia: si también mordió o arañó a una persona, que la atiendan hoy mismo. ¿En qué provincia o cantón le busco una veterinaria?',en:'A vet has to see that right away. If it got in the eyes, rinse them with cool water on the way. A bite from a wild animal can transmit rabies: if it also bit or scratched a person, a doctor has to see them today. In which province or canton should I look for a vet?'},
};

// ---- Something to study: not the professionals of that trade.
const PARIENTE='(?:mi|my) (?:\\w+ )?(?:hij[oa]|sobrin[oa]|niet[oa]|herman[oa]|espos[oa]|novi[oa]|son|daughter|nephew|niece|grandson|granddaughter|brother|sister|kid|wife|husband)';
const ESTUDIA=new RegExp(`\\b(?:(?:quiere|quiero|quisiera|le gustaria|me gustaria|piensa|va a|wants? to|would like to|id like to) (?:estudiar|sacar la carrera de|study|major in)|${PARIENTE} (?:\\w+ )?(?:quiere ser|wants to (?:be|become)))\\b(?! (?:ingles|frances|idiomas|matematicas?|guitarra|piano|para|with|con|for|mas|better|english|spanish|math|un examen))`);
const DURA=/\b(?:cuanto (?:tiempo )?(?:dura|es|tarda)|cuantos anos|how long|how many years)\b/,PAGA=/\b(?:becas?|scholarships?|financial aid|no (?:puede|puedo|podemos|tiene|tengo) (?:para )?(?:pagar\w*|plata|dinero|con que)|(?:cant|cannot|couldnt) (?:afford|pay)|cuanto (?:cuesta|cobran|vale)|how much)\b/,DONDE=/\b(?:donde|adonde|where|(?:hay|is there|are there|any) (?:\w+ )?(?:escuelas?|universidad\w*|schools?|colleges?|universit\w*|centros?)|schools?|universidad\w*)\b/;
const DE_ESTUDIO:Record<'abre'|'dura'|'paga',Record<L,string>>={
 abre:{es:'Puedo mostrarle centros educativos. Llame y pregunte si dan esa carrera, si está autorizada, cuánto dura y qué piden para entrar. ¿En qué provincia o cantón?',en:'I can show you schools. Call and ask whether they teach that, whether the program is authorized, how long it takes and what they ask for to get in. In which province or canton?'},
 dura:{es:'Depende del centro y del título, así que no le doy un número que no es. Pregunte cuánto dura con las prácticas incluidas y si hay horario de noche. ¿En qué provincia o cantón le muestro centros educativos?',en:'It depends on the school and on the degree or license, so I do not want to give you a wrong number. Ask how long it takes with the practice included, and whether there are evening classes. In which province or canton should I show you schools?'},
 paga:{es:'Pregunte en cada centro por becas y por pagos en partes. La Universidad de Costa Rica, por ejemplo, tiene una beca según la situación económica de la familia, y CONAPE da préstamos para estudiar. Los requisitos cambian, así que confírmelos con ellos.',en:'Ask each school about scholarships and paying in installments. The University of Costa Rica, for example, has a scholarship based on family income, and CONAPE gives loans to study. The requirements change, so confirm them there.'},
};

// ---- Put out of the home they rent. What the law says is for a lawyer; what to keep and who to call is not.
const CASERO='(?:landlord|landlady|casero|casera|duen[oa](?: de (?:la casa|la casa donde alquilo|el apartamento|del apartamento))?|arrendador|arrendadora)';
const SACAN=new RegExp(`\\b${CASERO}\\b.*\\b(?:wants? (?:me|us) out|kick\\w* (?:me|us) out|evict\\w*|(?:told|asked|telling|asking) (?:me|us) to (?:leave|move out)|(?:me|nos) (?:quiere|esta|va a) (?:sacar|sacando|echar|echando|desalojar)|(?:me|nos) (?:saca|echa|desaloja|pidio (?:la casa|el apartamento|que (?:me vaya|desocupe|salga)))|quiere que (?:me vaya|nos vayamos|desocupe|salga))\\b|\\b(?:im being evicted|me (?:quieren|van a|estan) (?:desalojar|desalojando|sacar de la casa|sacando de la casa))\\b`);
const PERMITE=/\b(?:(?:is (?:that|it|this)|es|eso es) (?:allowed|legal|permitido)|(?:can|could) (?:he|she|they) (?:do|legally)|(?:lo |eso )?(?:puede|pueden) hacer(?:lo)?|tiene derecho|se puede)\b/,SIN_PAPEL=/\b(?:(?:never|didnt|did not|no|nunca) (?:\w+ ){0,2}(?:sign\w*|firm\w*)|(?:no|sin|without|dont have) (?:\w+ ){0,3}(?:contrato|contract|lease))\b/,LLEVAR=/\b(?:(?:what|que|cuales) (?:\w+ ){0,4}(?:bring|take|llevo|llevar\w*|papeles|documents))\b/;
const DE_DESALOJO:Record<'abre'|'permite'|'papel',Record<L,string>>={
 abre:{es:'Si se puede o no, y con cuánto plazo, se lo tiene que decir un abogado: depende de su caso. Mientras tanto no firme nada que no entienda, pida por escrito lo que le están diciendo y guarde los recibos de pago y los mensajes. ¿En qué provincia o cantón le busco un abogado?',en:'Whether that is allowed, and with how much notice, is for a lawyer to say: it depends on your case. In the meantime do not sign anything you do not understand, ask for what they are telling you in writing, and keep the payment receipts and the messages. In which province or canton should I look for a lawyer?'},
 permite:{es:'Eso se lo tiene que confirmar un abogado con los detalles de su caso; yo no se lo puedo asegurar. No se vaya ni firme nada solo porque se lo pidieron, y consulte hoy mismo. ¿En qué provincia o cantón le busco uno?',en:'A lawyer has to confirm that with the details of your case; I cannot say for sure. Do not leave or sign anything only because they asked, and get advice today. In which province or canton should I look for one?'},
 papel:{es:'Dígaselo así al abogado. Aunque no haya contrato firmado, junte lo que muestre que usted alquila ahí: recibos, transferencias, mensajes y desde cuándo vive ahí. Él le dice qué vale en su caso.',en:'Tell the lawyer just that. Even with no signed contract, gather what shows that you rent there: receipts, transfers, messages and since when you live there. The lawyer will tell you what counts in your case.'},
};

// ---- A worker who broke something at home.
const TRABAJA='(?:cleaner|cleaning lady|housekeeper|maid|nanny|babysitter|gardener|plumber|painter|electrician|contractor|handyman|movers?|muchacha|empleada|senora que limpia|ninera|jardinero|fontanero|plomero|pintor|electricista|albanil|contratista|los de la mudanza)';
const ROMPIO=new RegExp(`\\b${TRABAJA}\\b(?: \\w+){0,3} (?:broke|damaged|scratched|cracked|stained|ruined|rompio|quebro|dano|rayo|mancho|rompieron|quebraron|danaron)\\b|\\b(?:rompio|quebro|dano|mancho) .*\\b${TRABAJA}\\b`),OTRA_COSA=/\b(?:escrib\w*|mensaje|write|message|text|busco|busque\w*|otr[oa]|another|someone else|reparar|arregl\w*|repair|fix|resena|review)\b/;
const DEBE_PAGAR=/\b(?:should (?:she|he|they)|(?:does|do) (?:she|he|they) have to|who pays|(?:tiene|tienen|deberia|debe) que? ?pagar\w*|debe pagar\w*|quien paga|le cobro|se lo cobro|charge (?:her|him|them))\b/,COMO_DECIR=/\b(?:how (?:do|should|can) i (?:bring it up|tell|say|talk|ask)|what (?:do|should) i (?:say|tell)|como (?:se )?(?:lo |le )?(?:digo|hablo|menciono|toco)|que le digo)\b/;
const DE_DANO:Record<'abre'|'paga'|'decir',Record<L,string>>={
 abre:{es:'Qué pena. Tome una foto hoy y pregúntele con calma qué pasó, antes de hablar de plata. Si trabaja con una empresa, avise también ahí: puede que respondan por los daños.',en:'I am sorry. Take a photo today and ask calmly what happened, before talking about money. If they work for a company, tell the company too: it may cover damage.'},
 paga:{es:'Eso no lo puedo decidir yo: depende de cómo pasó y de lo que hayan acordado. Un accidente pequeño a veces se deja pasar o se divide; si valía bastante, muestre cuánto cuesta reponerlo y pónganse de acuerdo. No se lo rebaje del pago sin hablarlo antes.',en:'I cannot decide that: it depends on how it happened and on what you agreed. A small accident is sometimes let go or split; if it was worth a lot, show what it costs to replace and agree on it together. Do not take it out of their pay without talking first.'},
 decir:{es:'En privado y sin acusar. Puede decirle:\n"Vi que se rompió algo y quería preguntarle qué pasó. ¿Cómo lo podemos resolver?"\nDespués escuche, y dejen por mensaje lo que acuerden.',en:'In private and without accusing. You can say:\n"I saw that something got broken and I wanted to ask you what happened. How can we sort it out?"\nThen listen, and leave what you agree on in a message.'},
};

// ---- The noise of a neighbour: not the vet of that dog.
const RUIDO=/\b(?:vecin[oa]s?|neighbou?rs?|inquilin[oa]s?|tenants?|roommates?|(?:los|the people|people) (?:de arriba|upstairs))\b.*\b(?:ladra\w*|bark\w*|ruido|noise|noisy|musica|music|bulla|fiestas?|parties|loud)\b|\b(?:ladra\w*|bark\w*|ruido|noise|musica|music|bulla|loud)\b.*\b(?:vecin[oa]s?|neighbou?rs?|inquilin[oa]s?|tenants?)\b/,QUE_HAGO=/\b(?:que (?:puedo |debo )?(?:hacer|hago)|what (?:can|should|do) i do|a quien (?:llamo|le digo)|who (?:do|can) i (?:call|tell)|denunci\w*|report)\b/,ESCRIBO=/\b(?:(?:le|les) escribo|escribo algo|mensaje|write (?:them|him|her|something)|message|que le digo|what do i say)\b/;
const DE_RUIDO:Record<'abre'|'decir',Record<L,string>>={
 abre:{es:'Empiece por hablarlo con calma: puede que no sepan que se oye. Anote los días y las horas. Si sigue, la denuncia por ruido se pone en el Ministerio de Salud. ¿Le armo un mensaje?',en:'Start by talking about it calmly: they may not know it can be heard. Write down the days and times. If it goes on, noise complaints are filed with the Ministry of Health. Shall I write a message?'},
 decir:{es:'Puede copiar este y mandarlo usted:\n"Hola. Le escribo por el ruido de las noches, que se oye hasta mi casa y no me deja dormir. ¿Me ayuda a buscar una solución? Muchas gracias."',en:'You can copy this one and send it yourself:\n"Hello. I am writing about the noise at night: it can be heard in my house and I cannot sleep. Could you help me find a solution? Thank you very much."'},
};

// ---- Whoever offers: how they get work here.
const LLEGAN=/\b(?:(?:me|nos) (?:lleguen|llegan|salgan|salen|encuentr\w*|contact\w*|llamen|contrat\w*|busquen)|(?:conseguir|consigo|tener|encontrar|encuentro|buscar) (?:mas )?(?:client\w*|trabajos|camarones)|(?:people|clients?|customers?) (?:find|contact|hire|reach|call) me|find me here|get (?:more )?(?:clients?|customers?|jobs|work))\b/,CUESTA=/^(?:(?:y|and|ok|but|pero) )*(?:eso |esto |it |that |is it |does (?:it|that) )?(?:cuesta|cost|cobran|free|es gratis|tiene costo|cuanto (?:cuesta|vale|cobran)|how much (?:is it|does (?:it|that) cost))(?: algo| anything| money)?$/,CEDULA=/\b(?:cedula|dimex|identificacion|id card|passport|pasaporte|my id)\b/,FOTO=/\b(?:que|cual|what|which)\b.*\b(?:fotos?|photos?|pictures?)\b/,SOLO_EN=/\b(?:(?:solo |solamente |nada mas |only |just )(?:trabajo|work|cubro|atiendo|cover)|(?:trabajo|work|atiendo|cubro) (?:solo|solamente|nada mas|only|just))\b/;
const DE_OFRECER:Record<'llegan'|'foto',Record<L,string>>={
 llegan:{es:'Cree su perfil gratis, elija su servicio y marque las zonas donde trabaja: así le encuentran quienes buscan ahí. También puede ver las solicitudes de clientes y mandarles su propuesta. Las fotos reales de sus trabajos y las reseñas ayudan a que le escojan.',en:'Create your free profile, choose your service and mark the areas you work in: that is how people searching there find you. You can also see client requests and send them your proposal. Real photos of your work and reviews help them choose you.'},
 foto:{es:'De perfil, una suya de frente, reciente y con buena luz, o el logo de su negocio. Aparte, agregue fotos reales de trabajos que usted haya hecho; no use fotos de internet.',en:'For the profile, a recent one of you facing the camera in good light, or the logo of your business. Then add real photos of jobs you have done; do not use photos from the internet.'},
};

// ---- «Now find me one in Santa Ana»: the last trade they named, when no list was shown.
const UNO=/^(?:(?:ok|okay|bueno|entonces|y|and|so|now|ahora(?: si)?|ya|listo|then|please|por favor|can you|could you|me puede) )*(?:busque(?:me)?|ocupo|necesito|quiero|busco|i need|i want|looking for|consiga(?:me)?|encuentre(?:me)?|muestre(?:me)?|recomiende(?:me)?|find(?: me)?|get me|show me|recommend(?: me)?) (?:a )?(?:un[oa]s?|alguien|one|someone|some)\b(?! (?:que|para|who|to|for)\b)/;
const PIENSA=/\b(?:thinking (?:about|of) (?:hiring|getting)|pensando en (?:contratar|buscar)|quiza contrate|might hire|considering hiring)\b/;
const PIENSA_TEXTO:Record<L,string>={es:'Vaya con calma. Puedo decirle qué preguntar antes de contratar, o buscarle a alguien cuando esté listo. ¿Para qué trabajo es y en qué zona?',en:'No rush. I can tell you what to ask before hiring, or find you someone when you are ready. What is the job, and in which area?'};
const BUENO=/^(?:(?:ah|ok|ya) )*bueno$/,COBRO_DESPUES=/\b(?:(?:me|nos) (?:va a |van a |vaya a )?(?:lleg\w*|cobr\w*|sal\w*)(?: \w+){0,3} (?:cobro|cargo|despues|luego)|(?:charged?|bill(?:ed)?|fee) (?:me )?(?:later|after\w*)|surprise (?:charge|bill|fee))\b/,PUBLICO=/^(?:(?:ok|bueno|entonces|y|then|so|and|listo) )*(?:(?:ya )?(?:publico|voy a publicar|quiero publicar|mejor publico)|(?:ill|i will|let me|i want to) post) (?:lo|el trabajo|la solicitud|the|my|it|a)\b(?!.*\b(?:empleo|vacante|puesto|promocion|job opening|vacancy|promotion|resena|review)\b)/;
const HABLA_DE_COSTO=/\b(?:comision|gratis|cobr\w*|cuesta|plata|commission|free|fee|charge\w*|cost)\b/;

/** Somebody already hired, a neighbour, the owner of the home: it has its checked answer here. */
export const tieneSuCaso=(x:string):boolean=>{const t=f(x);return RUIDO.test(t)||SACAN.test(t)||MOHO.test(t)&&!NO_MOHO.test(t)||ROMPIO.test(t)&&!OTRA_COSA.test(t);};
export function delCaso(texto:string,o:Contexto):DelCaso|null{
 if(texto.length>220)return null;
 const t=f(texto),l=o.l,a=o.antes.slice(-6).map(f),en=l==='es'?'en':'in';
 const lugar=o.lugar||'',dichoAntes=o.antes.slice(-5).map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean)??'';
 const ofrece=o.ofrece||o.dichos.slice(-3).some(d=>Object.values(DE_OFRECER).some(x=>x[l]===d));
 /** They already said where: it is not asked again. */
 const sinZona=(x:string)=>lugar||dichoAntes?x.replace(/ (?:¿En qué|In which) [^?]*\?$/,''):x;
 // The matter that is open: the last one of theirs that began one.
 const abre=(x:string):'moho'|'estudio'|'dano'|'desalojo'|'ruido'|'luz'|'zorrillo'|null=>ZORRILLO.test(x)&&ANIMAL.test(x)?'zorrillo':LUZ_PARTE.test(x)&&!NO_LUZ.test(x)?'luz':RUIDO.test(x)&&!/\b(?:busco|ocupo|necesito|i need|looking for|entrenador\w*|trainer|escrib\w*|mensaje|write|message|redact\w*)\b/.test(x)?'ruido':SACAN.test(x)?'desalojo':(MOHO.test(x)||HUMEDA.test(x))&&!NO_MOHO.test(x)?'moho':ESTUDIA.test(x)?'estudio':ROMPIO.test(x)&&!OTRA_COSA.test(x)?'dano':null;
 const ahora=o.documento?null:abre(t),i=a.findLastIndex(x=>!!abre(x)),tema=ahora??(i>=0&&!o.documento?abre(a[i]!):null);
 const corto=t.split(' ').length<=14;
 if(tema==='moho'&&corto&&(!o.lista?.hay||ahora)){
  const ultima=Object.values(DE_MOHO).some(x=>x[l]===o.dichos.at(-1)&&/\?$/.test(x[l]));
  if(!ahora&&(QUIEN.test(t)||ultima&&(SI.test(t)||!!lugar))){const z=lugar||dichoAntes;return {caso:'moho_quien',di:`${l==='es'?'impermeabilización':'waterproofing'}${z?` ${en} ${z}`:''}`};}
  const que=PELIGRO.test(t)?'peligro':CLORO.test(t)?'cloro':VUELVE.test(t)?'vuelve':!ahora&&(CAUSA.test(t)||/\b(?:humedad|damp)\b/.test(t)||ultima&&/\b(?:pared|patio|techo|tubo|bano|llueve|lluvia|afuera|wall|roof|pipe|bathroom|rains?|outside)\b/.test(t))?'causa':ahora?/\b(?:moho|mold|mould|mildew|hongos?|manchas?|spots?|stains?)\b/.test(t)||!HUMEDA.test(t)?'abre':'humeda':null;
  if(que)return {caso:`moho_${que}`,texto:DE_MOHO[que][l],boton:l==='es'?'Buscar quién revise la humedad':'Find someone to check the damp'};
 }
 // The neighbourhood: before the breaker, that is of one home.
 if(!o.documento&&t.split(' ').length<=24){
  const ult=o.dichos.at(-1)??'';
  for(const r of REDES){
   const {tx}=r,dijeBarrio=ult===tx.abre[l]||ult===tx.quien[l],suya=r.se(t)||dijeBarrio||a.slice(-2).some(r.se);
   if(r.todos(t)||a.slice(-2).some(r.se)&&TODO_BARRIO.test(t)&&/\b(?:tampoco|igual|ni|either|neither|nor|too|tod[oa]|whole)\b/.test(t)&&!SOLO_CASA.test(t))return {caso:`${r.caso}_barrio`,texto:tx.abre[l],boton:r.mia[l]};
   if(suya&&SOLO_CASA.test(t)&&(dijeBarrio||a.slice(-2).some(x=>r.se(x)||r.todos(x))))return {caso:`${r.caso}_casa`,texto:tx.casa[l],boton:r.boton[l]};
   if(ult===tx.casa[l]&&(SI.test(t)||QUIEN.test(t)||!!lugar)){const z=lugar||dichoAntes;return {caso:`${r.caso}_quien`,di:`${r.oficio[l]}${z?` ${en} ${z}`:''}`};}
   if(dijeBarrio&&(QUIEN.test(t)||/\b(?:quien|a donde|donde|cuando|numero|telefono|llam\w*|report\w*|who|where|when|number|phone|call)\b/.test(t)))return {caso:`${r.caso}_barrio_quien`,texto:tx.quien[l],boton:r.mia[l]};
  }
 }
 if((tema==='luz'||tema==='zorrillo')&&t.split(' ').length<=24){
  const T=tema==='luz'?DE_LUZ:DE_ZORRILLO,/* A long answer comes back cut in the history. */ultima=Object.values(T).some(x=>x[l].slice(0,60)===(o.dichos.at(-1)??'').slice(0,60)),oficio=tema==='luz'?l==='es'?'electricista':'electrician':l==='es'?'veterinaria':'vet',boton=l==='es'?tema==='luz'?'Buscar electricista':'Buscar veterinaria':tema==='luz'?'Find an electrician':'Find a vet';
  if(!ahora&&(!o.lista?.hay||ultima)&&(QUIEN.test(t)||ultima&&(SI.test(t)||!!lugar))){const z=lugar||dichoAntes;return {caso:`${tema}_quien`,di:`${oficio}${z?` ${en} ${z}`:''}`};}
  if(tema==='zorrillo'&&(ahora||ultima&&corto)&&(MORDIO.test(t)||DEBIL.test(t)||OJOS.test(t)))return {caso:'zorrillo_vet',texto:sinZona(DE_ZORRILLO.vet[l]),boton};
  if(tema==='luz'&&(ahora||ultima)&&PELIGRA.test(t))return {caso:'luz_peligro',texto:DE_LUZ.peligro[l],boton};
  if(ahora)return tema==='luz'?{caso:'luz_parte',texto:DE_LUZ.abre[l],boton}:{caso:'zorrillo',texto:DE_ZORRILLO.abre[l],boton};
  if(tema==='luz'&&ultima&&corto){if(VOLVIO.test(t))return {caso:'luz_vuelve',texto:DE_LUZ.vuelve[l],boton};if(NINGUNO.test(t))return {caso:'luz_ninguno',texto:DE_LUZ.ninguno[l],boton};}
 }
 if(tema==='estudio'&&corto){
  const donde=lugar||(DONDE.test(t)?dichoAntes:''),que='centros educativos';
  if(DURA.test(t))return {caso:'estudio_dura',texto:sinZona(DE_ESTUDIO.dura[l]),que};
  if(PAGA.test(t)&&!ahora)return {caso:'estudio_paga',texto:DE_ESTUDIO.paga[l],que};
  if(donde&&(ahora||DONDE.test(t)||!o.lista?.hay))return {caso:'estudio_donde',que,lugar:donde,lista:true};
  if(ahora||DONDE.test(t)&&!o.lista?.hay)return {caso:'estudio',texto:DE_ESTUDIO.abre[l],que};
 }
 if(tema==='ruido'&&corto){
  if(!ahora&&(ESCRIBO.test(t)||(SI.test(t)||QUE_HAGO.test(t))&&o.dichos.at(-1)===DE_RUIDO.abre[l]))return {caso:'ruido_decir',texto:DE_RUIDO.decir[l]};
  if(ahora||QUE_HAGO.test(t))return {caso:'ruido',texto:DE_RUIDO.abre[l]};
 }
 if(tema==='desalojo'&&t.split(' ').length<=24){
  if(!ahora&&LLEVAR.test(t))return {caso:'desalojo_llevar',verificada:'tra_llevar'};
  if(!ahora&&(QUIEN.test(t)||/\b(?:abogad[oa]s?|lawyers?)\b/.test(t)||!!lugar&&t.split(' ').length<=4)){const z=lugar||dichoAntes;return {caso:'desalojo_quien',di:`${l==='es'?'abogado':'lawyer'}${z?` ${en} ${z}`:''}`};}
  if(SIN_PAPEL.test(t))return {caso:'desalojo_papel',texto:DE_DESALOJO.papel[l]};
  if(ahora||PERMITE.test(t))return {caso:'desalojo',texto:sinZona(DE_DESALOJO[ahora?'abre':'permite'][l])};
 }
 if(tema==='dano'&&corto){
  if(ahora&&!DEBE_PAGAR.test(t)&&!COMO_DECIR.test(t))return {caso:'dano',texto:DE_DANO.abre[l]};
  if(DEBE_PAGAR.test(t))return {caso:'dano_paga',texto:DE_DANO.paga[l]};
  if(COMO_DECIR.test(t))return {caso:'dano_decir',texto:DE_DANO.decir[l]};
 }
 if(ofrece&&!o.documento){
  if(LLEGAN.test(t))return {caso:'ofrece_llegan',texto:DE_OFRECER.llegan[l],registro:true};
  if(CUESTA.test(t))return {caso:'ofrece_cuesta',verificada:'sit_gratis'};
  if(CEDULA.test(t)&&/\b(?:tengo|hay|piden|poner|dar|have|need|put|ask|show)\b/.test(t))return {caso:'ofrece_cedula',verificada:'cta_cedula'};
  if(FOTO.test(t))return {caso:'ofrece_foto',texto:DE_OFRECER.foto[l],registro:true};
  if(lugar&&SOLO_EN.test(t))return {caso:'ofrece_zona',copia:'zonaDeQuienOfrece',registro:true};
 }
 if(UNO.test(t)&&!o.lista?.hay){
  // What the assistant itself searched does not count: only what they said.
  for(const x of [...o.antes.slice(-6)].reverse()){if(certezaDe(x,l)!=='segura'&&!/\b(?:como (?:escojo|elijo|se (?:si|cual))|how (?:do|can|should) i (?:choose|pick|know|find))\b/.test(f(x)))continue;const que=objetivoDe(x,l)?.etiqueta[l];if(que)return {caso:'uno',di:`${que}${lugar?` ${en} ${lugar}`:''}`};}
 }
 if(PIENSA.test(t)&&!lugar)return {caso:'piensa',texto:PIENSA_TEXTO[l]};
 if(!o.documento&&COBRO_DESPUES.test(t)&&[...a.slice(-3)].some(x=>HABLA_DE_COSTO.test(x)))return {caso:'sin_cobro',texto:l==='es'?'No. ContrataCR no le cobra por buscar, publicar ni contratar, ni ahora ni después. Lo único que paga es el trabajo, directamente a quien lo hace.':'No. ContrataCR does not charge you for searching, posting or hiring, now or later. The only thing you pay is the job, directly to whoever does it.'};
 if(BUENO.test(t)&&o.dichos.length&&!/[?¿]\s*$/.test(o.dichos.at(-1)!.trim())&&!o.documento)return {caso:'bueno',texto:l==='es'?'Con gusto. Si necesita algo más, aquí estoy.':'You are welcome. If you need anything else, I am here.'};
 if(!o.documento&&PUBLICO.test(t))return {caso:'publico',herramienta:'crear_solicitud'};
 return null;
}
