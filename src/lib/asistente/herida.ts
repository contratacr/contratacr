/**
 * SOMEBODY IS HURT AND THERE IS NO DANGER LEFT AROUND THEM (26-Dec-2026, round 52): a fall, bleeding, a burn, choking, a faint, a seizure, a pain in
 * the chest, a house on fire. «This may be an emergency, call 9-1-1» was said again to every question. The first answer says 9-1-1 and the one thing
 * that matters, and each question after it («do I sit her up?», «water?», «a painkiller?») gets its own answer. Only what MedlinePlus says
 * (docs/asistente/rondas.md, round 52); where it says nothing, the careful one. No diagnosis. Pure.
 * Round 53 adds a stroke, a crash and somebody in the water, the breaths of CPR, and lying on the side for who breathes and does not answer.
 */
type L='es'|'en';type Par=Record<L,string>;
export type Lesion='caida'|'sangre'|'quemadura'|'atraganto'|'sin_sentido'|'convulsion'|'pecho'|'fuego'|/** Round 53. */'derrame'|'transito'|'ahogado';
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\bq\b/g,'que');
const w=(x:string)=>new RegExp(`\\b(?:${x})\\b`);
const ANIMAL=w('perr\\w*|gat[oa]s?|gatit\\w*|mascotas?|cachorr\\w*|conej\\w*|caballos?|vacas?|gallinas?|dogs?|pupp\\w*|cats?|kittens?|pets?|horses?');
const PERSONA=w('hij\\w*|nin[oa]s?|bebe\\w*|chiquit\\w*|chiquill\\w*|guila\\w*|niet\\w*|herman\\w*|abuel\\w*|mama|papa|tata|espos\\w*|marido|vecin\\w*|senor[a]?|muchach\\w*|companer\\w*|trabajador\\w*|peon|ti[oa]|prim[oa]|amig[oa]|suegr[oa]|cunad[oa]|alguien|persona|son|daughter|baby|kids?|child|toddler|boy|girl|brother|sister|mom|dad|father|mother|grand\\w+|wife|husband|uncle|aunt|neighbou*r|roommate|friend|worker|guy|man|woman|someone|somebody|he|she|hes|shes|me|my|i|mi|tengo|siento|estoy|im');
/** Told of another day, or somebody is being looked for: a search or a story, nobody is waiting on the floor. */
const NO_ES_AHORA=w('quien (?:trata|ve|atiende|limpia|arregla|repara|hace|instala|pone)|especialista|neurolog\\w*|busco|buscamos|ocupo|ocupamos|recomiend\\w*|cita|citas|fisioterap\\w*|terapia|rehabilit\\w*|abogad\\w*|demand\\w*|indemniz\\w*|seguro|poliza|incapacidad|ayer|anteayer|antier|anoche|(?:la |el )?(?:semana|mes|ano) pasad[oa]|hace (?:\\w+ )?(?:dias?|semanas?|mes|meses|anos?)|cicatriz|curs[oa]|clases|curriculum|looking for|recommend\\w*|appointment|physical therap\\w*|therapist|lawyer|attorney|insurance|yesterday|last (?:night|week|month|year)|(?:days?|weeks?|months?|years?) ago|scar|course|class|classes|cuid(?:e|en|ar\\w*|ador\\w*)|enfermer\\w*|caregiver|nurse|needs? care|historia de|pelicula|movie'),
 /** It passed. */ESTA_BIEN=w('(?:pero |y )?(?:ya )?(?:esta|estoy|se siente|me siento) (?:muy |super |ya )?(?:bien|mejor)|no (?:fue|es) (?:nada|grave)|(?:is|im|i am|hes|shes) (?:fine|ok|okay|all right|alright|better)');
const DE_ALTO='(?:techos?|tejado|escalera\\w*|gradas?|andamios?|arbol|palo|balcon|terraza|segundo piso|tercer piso|poste|tapia|muro|ventana|caballo|moto|bici\\w*|roof|ladder|stairs?|steps|scaffold\\w*|tree|balcony|second floor|third floor|window|horse|motorcycle|motorbike|bike)';
const CAYO=/\b(?:se (?:me |nos )?(?:cayo|resbalo|rodo)|me (?:cai|resbale)|fell|slipped|took a (?:bad )?fall|se (?:vino|fue) (?:abajo )?de)\b/,DESDE=new RegExp(`\\b(?:se (?:me |nos )?(?:cayo|resbalo|rodo)|me (?:cai|resbale)|fell|slipped)\\b(?: \\w+){0,5} (?:de|del|desde|por|en|off|from|down|out of|on) (?:\\w+ ){0,2}${DE_ALTO}\\b`);
const GRAVE_CAIDA=/\bno (?:se |le |me )?(?:puede|puedo|aguanta|logra)? ?(?:mover|mueve|para|parar\w*|levanta\w*|caminar?|siente|siento)\b|\b(?:cant|cannot|couldnt|isnt able to|not able to) (?:move|feel|get up|stand|walk)\b|\b(?:duele|dolor|lastim\w*|golpe\w*|pego|hurts?|pain|hit|banged)\b.{0,24}\b(?:cuello|espalda|columna|cabeza|cadera|neck|back|spine|head|hip)\b|\b(?:neck|back|hip|head) (?:really |also |badly )?(?:hurts?|is hurting|is killing)\b/;
const GOLPE_CABEZA=/\b(?:golpe\w*|pego|lastimo|hit|banged|bumped)\b.{0,24}\b(?:cabeza|head)\b.*\b(?:vomit\w*|confund\w*|mare\w*|no (?:se )?(?:acuerda|recuerda|despierta)|habla raro|throwing up|threw up|confused|dizzy|sleepy|passed out)\b/;
const SANGRE=/\b(?:sangra\w* (?:mucho|muchisimo|bastante|demasiado|feo)|(?:mucha|bastante|demasiada|un monton de|chorros? de) sangre|(?:sangre|sangrado|hemorragia) (?:que )?no (?:le |me |se )?(?:para|quita|corta|deja)|no (?:me |le |se (?:me |le )?)?(?:para|deja|quita|corta) (?:de (?:salir |sangrar )?)?(?:la |el )?(?:sangre|sangrado|sangrar|hemorragia)|no (?:para|deja) de sangrar|bleed\w* (?:a lot|badly|heavily|so much|everywhere)|(?:a lot|lots) of blood|blood everywhere|(?:wont|cant|doesnt|not|isnt) stop(?:ping)?(?: the)? bleed\w*|bleeding (?:that )?(?:wont|doesnt|isnt) stop\w*)\b/;
const QUEMADO=/\b(?:(?:se|me) (?:me |le |nos )?(?:quemo|queme|quemaron)|(?:burn(?:ed|t)|scalded)) (?:\w+ ){0,3}(?:manos?|brazos?|caras?|piernas?|pies?|dedos?|espalda|pecho|panza|cuerpo|hands?|arms?|face|legs?|foot|feet|fingers?|back|chest|body|myself|himself|herself)\b|\b(?:quemo|queme) con (?:\w+ )?(?:aceite|agua|cafe|sopa|acido|la plancha|la olla|el sarten|fuego)\b|\b(?:le|me|se le|se me) cayo (?:\w+ )?(?:aceite|agua|sopa|cafe|manteca) (?:\w+ )?(?:hirviendo|caliente)\b|\b(?:hot|boiling) (?:oil|water|coffee|soup) (?:\w+ ){0,3}(?:on|over) (?:his|her|my|him|me|the baby)\b/;
const QUEMADURA_GRAVE=/\b(?:cara|cuello|genitales|todo el (?:brazo|cuerpo)|toda la (?:pierna|espalda|mano)|muy (?:feo|grave|grande)|horrible|electric\w*|corriente|acido|quimic\w*|bebe\w*|face|neck|whole|badly|really bad|severe|electric\w*|acid|chemical\w*|baby|toddler)\b/;
const ATRAGANTO=/\b(?:se (?:me |nos |esta |estan )*(?:atragant\w*|ahog\w* con)|(?:esta )?atragantad[oa]|(?:is |are |hes |shes |im |started )?choking(?! hazard)|choked on|(?:se le|se me|tiene|tengo) (?:\w+ ){0,6}en la garganta y no|se le (?:atoro|quedo|fue) (?:\w+ ){0,5}en la garganta|se (?:le )?atoro con|no (?:puede|logra) (?:respirar|tragar) (?:\w+ ){0,4}(?:comida|carne|hueso|moneda|uva|confite))\b/;
const SIN_SENTIDO=/\b(?:se (?:me |nos )?(?:acaba de )?desmay(?:o|ar)|desmayad[oa]|inconsciente|no (?:se )?(?:despierta|reacciona|responde ni)|perdio el conocimiento|no respira|unconscious|unresponsive|passed out|fainted|(?:wont|isnt|not) (?:wak\w*(?: up)?|breath\w*))\b/;
const CONVULSION=/\b(?:convulsion\w*|ataque epileptic\w*|seizures?|seizing)\b/;
const PECHO=/\b(?:dolor(?:es)?|duele|aprieta|apretad[oa]|presion|punzad\w*)\b.{0,30}\bpecho\b|\b(?:chest) (?:pain|pressure|tightness|hurts)\b|\b(?:pain|pressure|tight\w*) in (?:his |her |my |the )?chest\b|\b(?:esta dando un infarto|dio un infarto|having a heart attack)\b/;
const FUEGO=/\b(?:se (?:nos |me |le )?(?:esta |estan )?(?:quem(?:a|o|ando|aron)|incendi(?:a|o|ando))|(?:agarro|cogio|prendio) fuego|(?:hay|se prendio) (?:un )?(?:fuego|incendio) en|incendio en) (?:\w+ ){0,3}(?:casa|cocina|cuarto|bodega|local|edificio|apartamento|sala|rancho|techo)\b|\b(?:house|kitchen|apartment|building|room|home|garage|roof) (?:is |just |caught )?(?:on |caught )?fire\b|\bfire in (?:the|my|our) (?:house|kitchen|apartment|building|room|garage)\b/;
/** A game, a colour, a way of speaking. */
const FIGURA=/\b(?:mano de (?:pintura|obra)|pecho del? pie|temprano|la alarma|para (?:el cole|la escuela|ir a)|for school|early|muero de|me muero por|to die for|rojo sangre|sangre de toro|blood (?:red|orange)|(?:partido|final|susto) de infarto|de la risa|laughing|ventas?|for sale|precios?|on sale|team|party|verguenza|deudas?|debts?|paperwork|emails?|bills|in work|en trabajo|vaso de agua)\b/;
/** A stroke, by its name or by its signs (MedlinePlus 000726: the face, an arm, the speech). Never a spill nor the eye. */
const DERRAME=/\b(?:derrame cerebral|(?:un|otro) derrame(?! (?:de (?!sangre)|en el ojo|ocular|quimic\w*))|embolia|ictus|acv|(?:accidente|evento) cerebro ?vascular|(?:hav(?:e|ing)|had|has|suffer\w*|with|be|was|its) (?:a |another )?(?:mini )?stroke)\b|\b(?:boca|cara|rostro|face|mouth)\b.{0,24}\b(?:torcid\w*|torcio|chuec\w*|caid[oa]|cayo|paraliz\w*|droop\w*|lopsided|twisted|numb|sagging)\b|\b(?:torcio|tuerce|cayo|paralizo|durmio|droop\w*)\b.{0,16}\b(?:boca|cara|rostro|face|mouth)\b|\b(?:medio|la mitad del|un lado del|one side of (?:his|her|the)|half (?:of )?(?:his|her)) (?:cuerpo|body)\b|\b(?:de repente|de pronto|suddenly|all of a sudden)\b.{0,20}\b(?:no (?:puede|podia|logra) (?:hablar|mover|ver)|habla (?:raro|enredado)|(?:cant|cannot|couldnt) (?:speak|talk|move|see))\b|\b(?:habla enredado|arrastra las palabras|slurr\w*)\b/;
/** A crash or somebody run over: only with a person hurt, a dented car is a job for a shop. */
const ATROPELLO=/\b(?:atropell(?:o|aron|ad[oa]s?|e)|(?:hit|struck|run over|ran over) by a (?:car|truck|bus|van|motorcycle|motorbike|taxi)|(?:got|been|was) run over|ran (?:him|her|them|over))\b/,CHOQUE=/\b(?:choc(?:o|aron|amos|ar|ando)|choque|accidente|se estrell\w*|estrello|volc(?:o|aron|amos|ado)|crash\w*|collision|wreck\w*|(?:car|bike|motorcycle|road|traffic) accident|(?:car|truck|motorcycle|motorbike|bike) hit)\b/;
const LASTIMADO=/\b(?:tirad[oa]s?|herid[oa]s?|prensad[oa]s?|atrapad[oa]s?|sangra\w*|sangre|inconsciente|lastimad[oa]s?|golpead[oa]s?|no (?:se )?(?:mueve\w*|responde\w*|despierta\w*|respira\w*|siente\w*|puede (?:mover|salir|levantar)\w*)|en el suelo|en la calle|on the (?:ground|road|floor|street)|hurt|injured|trapped|pinned|bleeding|unconscious|not (?:moving|breathing|responding)|(?:cant|cannot) (?:move|feel|get up|get out|breathe)|lying)\b/;
const DE_LA_CALLE=w('motociclist\\w*|motorizad\\w*|ciclist\\w*|peaton\\w*|chofer|conductor\\w*|pasajer\\w*|gente|personas|heridos?|riders?|drivers?|passengers?|cyclists?|bikers?|pedestrians?|people');
/** Under water, or just out of it. «Se ahogó el carro» and «ahogado en deudas» are neither. */
const DEL_AGUA=/\b(?:piscina|rio|mar|playa|poza|laguna|lago|quebrada|catarata|tina|estanque|jacuzzi|olas?|la corriente|en el agua|del agua|al agua|nadando|pool|river|ocean|sea|beach|lake|creek|waterfall|tub|waves?|the water|rip current|swimming)\b/;
const EN_AGUA=/\b(?:(?:esta|estan) ahogando|ahogandose|(?:is|are|hes|shes|theyre) drowning|(?:se l[oa]s? |l[oa]s? )(?:esta )?(?:llev\w*|arrastr\w*|jal\w*) (?:la corriente|el rio|el mar|una ola|las olas)|no (?:puede|logra) salir del (?:agua|rio|mar)|(?:being |getting |got )?(?:swept|pulled|dragged) (?:away|out)(?! (?:of|from))|caught in (?:a|the) (?:rip|current)|cant (?:swim|get out of the water))\b/;
const AHOGADO=/\b(?:ahog(?:o|a|ad[oa]|aba)(?! con)|(?:almost |nearly )?drown\w*)\b/,SE_AHOGA_OTRA_COSA=/\b(?:carro|motor|moto|celular|telefono|planta\w*|matas?|zacate|car|engine|phone|plants?|garden|lawn|laptop|computadora|ropa|salvavidas|lifeguard)\b/;
/** Still in the water. */
const sigueEnAgua=(t:string)=>EN_AGUA.test(t)&&!/\b(?:ya (?:l[oa] )?(?:sac\w*|salio)|got (?:him|her|them) out|pulled (?:him|her|them) out)\b/.test(t);
const deAgua=(t:string)=>!SE_AHOGA_OTRA_COSA.test(t)&&(/\bdrown\w*\b(?! (?:in|with|under) (?!(?:the|a|an|our|my|his|her|their|deep) ))/.test(t)||DEL_AGUA.test(t)&&(EN_AGUA.test(t)||AHOGADO.test(t)||SIN_SENTIDO.test(t)||/\b(?:flotando|floating)\b/.test(t)));
const deTransito=(t:string)=>(PERSONA.test(t)||DE_LA_CALLE.test(t))&&(ATROPELLO.test(t)||CHOQUE.test(t)&&LASTIMADO.test(t));
/** What happened to somebody, read from that message. null = nothing of this. */
export function lesionDe(text:string):Lesion|null{
 const t=fold(text);if(!t||t.split(' ').length>60||ANIMAL.test(t)||FIGURA.test(t)||NO_ES_AHORA.test(t)||!PERSONA.test(t)&&!DE_LA_CALLE.test(t)&&!/\bdrown\w*\b/.test(t)&&!/\b(?:se|le|me)\b/.test(t))return FUEGO.test(t)&&!NO_ES_AHORA.test(t)&&!FIGURA.test(t)?'fuego':null;
 if(deAgua(t)&&!/\bahog\w* con\b/.test(t))return 'ahogado';
 if(ATRAGANTO.test(t))return 'atraganto';
 if(DERRAME.test(t))return 'derrame';
 if(CONVULSION.test(t))return 'convulsion';
 if(deTransito(t))return 'transito';
 if(CAYO.test(t)&&GRAVE_CAIDA.test(t)||DESDE.test(t)&&PERSONA.test(t)&&!ESTA_BIEN.test(t)&&!SANGRE.test(t)||GOLPE_CABEZA.test(t))return 'caida';
 if(SANGRE.test(t))return 'sangre';
 if(QUEMADO.test(t))return 'quemadura';
 if(FUEGO.test(t))return 'fuego';
 if(SIN_SENTIDO.test(t))return 'sin_sentido';
 return PECHO.test(t)?'pecho':null;
}
const YA:Par={es:'Llame ya al 9-1-1. ',en:'Call 9-1-1 now. '},AUN:Par={es:'Si todavía no ha llamado al 9-1-1, llame ya. ',en:'If you have not called 9-1-1 yet, call now. '},/** They said they called. */LLAMO:Par={es:'Siga lo que le digan en el 9-1-1. ',en:'Follow what 9-1-1 tells you. '};
/** What matters most of each one, after «call 9-1-1 now» and when nothing else answers. */
const CLAVE:Record<Lesion,Par>={
 caida:{es:'Deje a la persona en la posición en que quedó, sin moverle la cabeza ni el cuello, y que no se siente ni se levante. No le dé nada de comer ni de beber y quédese a su lado.',en:'Leave them in the position they are in, without moving the head or the neck, and do not let them sit up or stand. Give them nothing to eat or drink and stay with them.'},
 sangre:{es:'Presione firme sobre la herida con una tela limpia, sin quitarla para mirar. Si se empapa, ponga otra encima. No saque nada que esté clavado.',en:'Press firmly on the wound with a clean cloth and do not lift it to look. If it soaks through, put another one on top. Do not pull out anything stuck in it.'},
 quemadura:{es:'No quite la ropa pegada a la piel ni reviente ampollas. Cubra con una tela limpia y seca, sin cremas, hielo ni remedios caseros, y no le dé nada de comer ni de beber.',en:'Do not remove clothes stuck to the skin or break any blisters. Cover it with a clean, dry cloth, with no creams, ice or home remedies, and give them nothing to eat or drink.'},
 atraganto:{es:'Si puede toser o hablar, deje que tosa. Si no puede y tiene más de un año: 5 golpes firmes entre los omóplatos y 5 compresiones hacia adentro y arriba, sobre el ombligo. Repita y siga lo que le indique el 9-1-1.',en:'If they can cough or talk, let them cough. If they cannot and are over one year old: 5 firm blows between the shoulder blades, then 5 thrusts inward and upward above the navel. Repeat and follow what 9-1-1 tells you.'},
 sin_sentido:{es:'Fíjese si la persona respira y dígaselo a quien le atienda: si no respira, le guían para presionar el pecho. No le dé nada de comer ni de beber y no la deje sola.',en:'Check whether they are breathing and tell the operator: if they are not, you will be guided to press on the chest. Give them nothing to eat or drink and do not leave them alone.'},
 convulsion:{es:'No sujete a la persona ni le meta nada en la boca. Aparte lo que pueda golpearla, proteja la cabeza y póngala de lado. Quédese hasta que despierte bien o llegue la ayuda.',en:'Do not hold them down or put anything in their mouth. Move away whatever could hurt them, protect the head and turn them on their side. Stay until they are fully awake or help arrives.'},
 pecho:{es:'Que la persona se siente y descanse, con la ropa floja, y no la deje sola. No espere a ver si se le pasa.',en:'Have them sit down and rest, with loose clothing, and do not leave them alone. Do not wait to see if it goes away.'},
 derrame:{es:'Puede ser un derrame y cada minuto cuenta, aunque se le pase. Diga a qué hora empezó. No le dé nada de comer ni de beber, ni pastillas, tampoco aspirina. Que esté cómoda, con la cabeza apoyada, y no la deje sola.',en:'It may be a stroke and every minute counts, even if it goes away. Say what time it started. Give them nothing to eat or drink and no pills, not even aspirin. Keep them comfortable, with the head supported, and do not leave them alone.'},
 transito:{es:'No mueva a la persona ni le quite el casco, salvo que ahí corra peligro inmediato, como fuego. Apaguen los motores y avisen a los otros carros sin ponerse en peligro. Si sangra, presione con una tela limpia. No le dé nada de comer ni de beber.',en:'Do not move them or take off a helmet, unless they are in immediate danger there, such as fire. Turn off the engines and warn other cars without putting yourselves at risk. If they bleed, press with a clean cloth. Give them nothing to eat or drink.'},
 ahogado:{es:'Vea si respira. Si no respira, póngala boca arriba en algo firme: el 9-1-1 le guía para darle respiración y presionar el pecho. No le apriete la panza para sacarle el agua. Si respira, quítele la ropa mojada, abríguela y no la deje sola.',en:'Check whether they are breathing. If not, lay them on their back on something firm: 9-1-1 will guide you to give breaths and press on the chest. Do not press on the belly to get the water out. If they breathe, take off wet clothes, keep them warm and stay with them.'},
 fuego:{es:'Salgan todos ahora, sin recoger nada, y llame desde afuera. No vuelva a entrar por nadie ni por nada: diga en el 9-1-1 quién falta.',en:'Everyone gets out now, without picking anything up, and call from outside. Do not go back in for anyone or anything: tell 9-1-1 who is missing.'},
};
/** Still in the water: whoever jumps in can drown too. */
const DESDE_LA_ORILLA:Par={es:'No se tire al agua si no tiene entrenamiento de rescate. Desde la orilla, acérquele un palo o una cuerda, o tírele algo que flote. No le quite la vista de encima y dígale al 9-1-1 el lugar exacto.',en:'Do not go into the water unless you are trained in rescue. From the shore, reach out with a pole or a rope, or throw something that floats. Keep your eyes on them and tell 9-1-1 the exact place.'};
/** A burn that nobody said is serious: water first, and when it is for 9-1-1. */
const QUEMADURA_LEVE:Par={es:'Ponga la quemadura bajo agua fría del tubo, no helada, al menos 5 minutos, y cúbrala con una tela limpia. Llame al 9-1-1 si es más grande que la palma de la mano, se ve profunda o no está seguro. En la cara, la mano o el pie, o si es un niño o una persona mayor, que la vea hoy un médico.',en:'Hold the burn under cool running water, not iced, for at least 5 minutes, and cover it with a clean cloth. Call 9-1-1 if it is bigger than the palm of the hand, looks deep or you are not sure. On the face, hand or foot, or if it is a child or an older person, have a doctor see it today.'};
/** The same, when who writes is who is hurt. */
const CLAVE_YO:Partial<Record<Lesion,Par>>={
 caida:{es:'No se mueva ni trate de levantarse, y mantenga quietos la cabeza y el cuello. No coma ni beba nada. Ponga el teléfono en altavoz y, si puede, pida que alguien se quede con usted.',en:'Do not move or try to get up, and keep your head and neck still. Do not eat or drink anything. Put the phone on speaker and, if you can, ask someone to stay with you.'},
 quemadura:{es:'No se quite la ropa pegada a la piel ni reviente ampollas. Cubra con una tela limpia y seca, sin cremas, hielo ni remedios caseros, y no coma ni beba nada.',en:'Do not remove clothes stuck to your skin or break any blisters. Cover it with a clean, dry cloth, with no creams, ice or home remedies, and do not eat or drink anything.'},
 pecho:{es:'Siéntese y descanse, con la ropa floja, y pida que alguien se quede con usted. No espere a ver si se le pasa.',en:'Sit down and rest, with loose clothing, and ask someone to stay with you. Do not wait to see if it goes away.'},
};
/** Next door. */
const FUEGO_DE_OTRO:Par={es:'No entre ni se acerque. Si el fuego puede pasar a donde usted está, salgan todos y esperen lejos. Diga en el 9-1-1 si puede haber alguien adentro.',en:'Do not go in or get close. If the fire can reach where you are, everyone gets out and waits well away. Tell 9-1-1 if there may be someone inside.'},DE_OTRO=/\b(?:vecin\w*|al lado|de enfrente|neighbou?r\w*|next door|across the street)\b/;
const YO=/\b(?:me (?:cai|resbale|corte|queme|duele|aprieta|sale|cayo)|(?:tengo|siento) (?:\w+ ){0,4}(?:dolor|presion|pecho)|no (?:me )?puedo|i (?:fell|cut|burn(?:ed|t)|have|cant|cannot|slipped)|im (?:having|bleeding)|my (?:chest|back|neck|hand|arm|leg|foot|finger|head|hip))\b/;
/** Whether who writes is who is hurt. */
const suyo=(contado:string)=>YO.test(fold(contado))&&!/\b(?:mi|my) (?:hij\w*|niet\w*|herman\w*|abuel\w*|mama|papa|espos\w*|marido|suegr\w*|ti[oa]|prim[oa]|son|daughter|baby|brother|sister|mom|dad|father|mother|grand\w+|wife|husband)\b/.test(fold(contado));
const NO_RESPIRA=/\b(?:no (?:esta |me |le )?(?:respira\w*|respirando)|dejo de respirar|(?:not|isnt|stopped|wasnt) breathing|(?:wont|cant|doesnt|does not) breathe)\b/,
 /** They breathe, and do not answer. */SOLO_RESPIRA=/\b(?:respira\w*|breath\w*)\b.*\b(?:no (?:me |le |se |nos )*(?:contest\w*|respond\w*|reaccion\w*|despiert\w*)|inconsciente|desmayad[oa]|dormid[oa]|(?:wont|not|doesnt|isnt|cant) (?:\w+ )?(?:wak\w*|respond\w*|answer\w*|react\w*)|unconscious|unresponsive|passed out|out cold)\b|\b(?:no (?:me |le |se |nos )*(?:contest\w*|respond\w*|reaccion\w*|despiert\w*)|inconsciente|desmay\w*|(?:wont|not|doesnt|isnt|cant) (?:\w+ )?(?:wak\w*|respond\w*|answer\w*|react\w*)|unconscious|unresponsive|passed out|fainted)\b.*\b(?:si |pero |esta |but |is |hes |shes |still )+(?:\w+ )?(?:respira\w*|breath\w*)\b/;
const clave=(k:Lesion,contado:string,l:L):string=>(k==='fuego'&&DE_OTRO.test(fold(contado))?FUEGO_DE_OTRO:k==='ahogado'&&sigueEnAgua(fold(contado))?DESDE_LA_ORILLA:k==='sin_sentido'&&NO_RESPIRA.test(fold(contado))?T.respiracion:k==='sin_sentido'&&SOLO_RESPIRA.test(fold(contado))?T.lado:suyo(contado)&&CLAVE_YO[k]||CLAVE[k])[l];
const T={
 boca:{es:'No. No le dé nada de comer, de beber ni pastillas, salvo que se lo indiquen en el 9-1-1.',en:'No. Give them nothing to eat or drink and no pills, unless 9-1-1 tells you to.'},
 bocaPecho:{es:'No le dé nada de comer ni de beber. Si un médico ya le recetó algo para ese dolor, ayúdele a tomarlo; la aspirina, solo si se lo indican en el 9-1-1.',en:'Give them nothing to eat or drink. If a doctor already prescribed something for that pain, help them take it; aspirin, only if 9-1-1 tells you to.'},
 bocaAtraganto:{es:'No le dé agua ni comida: puede empeorar. ',en:'Give them no water or food: it can make it worse. '},
 bocaQuemadura:{es:'Si la quemadura es grande o profunda, no le dé nada de comer ni de beber, y llame al 9-1-1. Cualquier medicamento, pregúnteselo a un médico o farmacéutico.',en:'If the burn is large or deep, give them nothing to eat or drink, and call 9-1-1. For any medicine, ask a doctor or a pharmacist.'},
 tomo:{es:'Dígales en el 9-1-1 qué tomó, cuánto y a qué hora, y no le dé nada más, salvo que se lo indiquen. No la deje sola.',en:'Tell 9-1-1 what they took, how much and at what time, and give them nothing else unless you are told to. Do not leave them alone.'},
 tardan:{es:'Eso se lo dicen en el 9-1-1: aquí no puedo verlo. Quédese en la línea o vuelva a llamar si empeora, y mientras tanto no deje sola a la persona.',en:'9-1-1 can tell you that: I cannot see it from here. Stay on the line or call again if it gets worse, and do not leave the person alone meanwhile.'},
 paso:{es:'Qué bueno. Que lo valore hoy un médico, aunque ya se sienta mejor. Si vuelve a empeorar, llame al 9-1-1.',en:'Good to hear. Have a doctor check it today, even if it feels better. If it gets worse again, call 9-1-1.'},
 empapado:{es:'No lo quite: ponga otra tela limpia encima y siga presionando firme, sin levantarla para mirar. Si no para, dígaselo al 9-1-1.',en:'Do not take it off: put another clean cloth on top and keep pressing firmly, without lifting it to look. If it does not stop, tell 9-1-1.'},
 bocaYo:{es:'No coma ni beba nada ni tome pastillas, salvo que se lo indiquen en el 9-1-1.',en:'Do not eat or drink anything or take pills, unless 9-1-1 tells you to.'},
 moverYo:{es:'No. No se mueva ni trate de levantarse: si se lastimó el cuello o la espalda, puede empeorarlo. Quédese quieto y espere a la ambulancia, salvo que ahí corra más peligro.',en:'No. Do not move or try to get up: if your neck or back is hurt, it can make it worse. Stay still and wait for the ambulance, unless you are in more danger there.'},
 mover:{es:'No. No siente, levante ni acomode a la persona: si se lastimó el cuello o la espalda, moverla puede empeorarlo. Solo muévala si ahí corre más peligro, y espere a la ambulancia.',en:'No. Do not sit them up, lift them or reposition them: if the neck or back is hurt, moving them can make it worse. Move them only if they are in more danger there, and wait for the ambulance.'},
 moverOtro:{es:'Si respira pero no responde, póngala de lado, con la rodilla de arriba doblada, y vigile que siga respirando. Si está despierta y débil, boca arriba con las piernas en alto. Si se golpeó la cabeza, el cuello o la espalda, no la mueva.',en:'If they breathe but do not respond, turn them on their side, with the top knee bent, and keep checking their breathing. If they are awake and weak, on their back with the legs raised. If they hit the head, neck or back, do not move them.'},
 lado:{es:'Si respira pero no responde, póngala de lado, con la rodilla de arriba doblada y la cabeza un poco hacia atrás, y no la deje sola. Si se golpeó la cabeza, el cuello o la espalda, no la mueva. Vigile que siga respirando: si deja de hacerlo, póngala boca arriba y dígaselo al 9-1-1.',en:'If they breathe but do not respond, turn them on their side, with the top knee bent and the head tilted back a little, and stay with them. If they hit the head, neck or back, do not move them. Keep checking: if they stop breathing, turn them on their back and tell 9-1-1.'},
 piernas:{es:'Solo si está despierta y débil, y no se golpeó: boca arriba, con las piernas unos 30 cm en alto. Si respira pero no responde, mejor de lado, y vigile que siga respirando.',en:'Only if they are awake and weak, and were not hit: on their back, with the legs raised about 30 cm (12 inches). If they breathe but do not respond, on their side is better, and keep checking their breathing.'},
 respiracion:{es:'Si no responde ni respira normal, boca arriba y el 9-1-1 en altavoz: 30 compresiones fuertes y rápidas en el centro del pecho, 2 respiraciones, y repita. Para darlas: cabeza atrás, mentón arriba, nariz tapada, y sople hasta que suba el pecho. Si respira o se mueve, no lo haga.',en:'If they do not respond or breathe normally, on their back and 9-1-1 on speaker: 30 hard, fast pushes on the center of the chest, 2 breaths, and repeat. For the breaths: head back, chin up, nose pinched, and blow until the chest rises. If they breathe or move, stop.'},
 empeora:{es:'Vuelva a llamar al 9-1-1 de una vez y diga qué cambió. Si deja de responder pero respira, póngala de lado, salvo que se haya golpeado. Si deja de respirar, boca arriba y presione el centro del pecho como le indiquen.',en:'Call 9-1-1 again right away and say what changed. If they stop responding but breathe, turn them on their side, unless they were hit. If they stop breathing, on their back and press on the center of the chest as you are told.'},
 cobija:{es:'Sí, puede taparla con una cobija o un abrigo para que no se enfríe, sin moverla. No le dé nada de comer ni de beber.',en:'Yes, you can cover them with a blanket or a coat to keep them warm, without moving them. Give them nothing to eat or drink.'},
 hora:{es:'Sí, importa mucho: el tratamiento depende de cuánto tiempo ha pasado. Diga en el 9-1-1 a qué hora empezó, o cuándo la vio bien por última vez, y no espere a ver si se le pasa.',en:'Yes, it matters a lot: the treatment depends on how much time has passed. Tell 9-1-1 what time it started, or when you last saw them well, and do not wait to see if it goes away.'},
 bocaDerrame:{es:'No. No le dé comida, agua ni pastillas, tampoco aspirina ni las que toma siempre: puede costarle tragar y, según el tipo de derrame, la aspirina puede empeorarlo. Solo lo que le indiquen en el 9-1-1.',en:'No. Give them no food, water or pills, not even aspirin or the ones they always take: swallowing may be hard and, depending on the kind of stroke, aspirin can make it worse. Only what 9-1-1 tells you.'},
 moverDerrame:{es:'Ayúdele a sentarse o a acostarse cómoda, con la cabeza apoyada, y que no camine. Si respira pero no responde, póngala de lado. Si se cayó y se golpeó, no la mueva.',en:'Help them sit or lie down comfortably, with the head supported, and do not let them walk. If they breathe but do not respond, turn them on their side. If they fell and hit themselves, do not move them.'},
 mejoroDerrame:{es:'Sí, vayan igual al hospital: aunque se le quite, puede volver, y sigue siendo una emergencia. Si todavía no ha llamado al 9-1-1, llame ya y diga a qué hora empezó.',en:'Yes, they still need the hospital: even if it goes away it can come back, and it is still an emergency. If you have not called 9-1-1 yet, call now and say what time it started.'},
 moverTransito:{es:'No, no la mueva, salvo que ahí corra peligro inmediato, como fuego. Si no queda otra, muévala con la cabeza, el cuello y la espalda en línea. Mientras llega la ambulancia, que alguien avise a los otros carros sin ponerse en peligro.',en:'No, unless they are in immediate danger there, such as fire. If there is no other way, move them keeping the head, neck and back in line. Until the ambulance arrives, have someone warn other cars without putting themselves at risk.'},
 gasolina:{es:'Apaguen el motor, que nadie fume ni encienda nada, y aléjense los que puedan caminar. Si no hay fuego, no mueva a quien está herido. Si empieza a quemarse, sáquelo solo si puede hacerlo sin quemarse usted, con la cabeza y el cuello quietos. Dígaselo ya al 9-1-1.',en:'Turn off the engine, nobody smokes or lights anything, and those who can walk move away. If there is no fire, do not move whoever is hurt. If it starts to burn, pull them out only if you can do it without getting burned, keeping the head and neck still. Tell 9-1-1 now.'},
 sangreCabeza:{es:'Presione firme con una tela limpia, sin moverle la cabeza ni quitarle el casco. Si el hueso se ve hundido o quebrado, no presione: solo cúbrala. Si se empapa, ponga otra tela encima.',en:'Press firmly with a clean cloth, without moving the head or taking off a helmet. If the bone looks sunken or broken, do not press: only cover it. If it soaks through, put another cloth on top.'},
 sinSentir:{es:'No la mueva ni deje que se levante: puede tener lastimada la espalda o el cuello. Sosténgale la cabeza como quedó, sin enderezarla, y dígaselo al 9-1-1.',en:'Do not move them or let them get up: the back or neck may be hurt. Hold the head as it is, without straightening it, and tell 9-1-1.'},
 panza:{es:'No. No le apriete la panza para sacarle el agua: puede vomitar y ahogarse más. Si no respira, lo que ayuda es darle respiración y presionar el pecho, y el 9-1-1 le guía paso a paso.',en:'No. Do not press on the belly to get the water out: they can vomit and choke. If they are not breathing, what helps is giving breaths and pressing on the chest, and 9-1-1 guides you step by step.'},
 motor:{es:'Sí, apaguen los motores para que no haya fuego. Si el carro quedó inestable, no se metan debajo ni lo muevan. No mueva a quien está herido y siga lo que le diga el 9-1-1.',en:'Yes, turn off the engines so there is no fire. If the car is unstable, do not get under it or move it. Do not move whoever is hurt and follow what 9-1-1 tells you.'},
 ahogadoBien:{es:'Qué bueno que ya respira. Que la vea hoy un médico aunque se sienta bien: los pulmones pueden complicarse después. Quítele la ropa mojada y abríguela. Si le cuesta respirar, está confundida o muy decaída, llame al 9-1-1.',en:'Good that they are breathing. Have a doctor see them today even if they feel fine: the lungs can get worse later. Take off wet clothes and keep them warm. If breathing is hard, or they are confused or very drowsy, call 9-1-1.'},
 moverPecho:{es:'Que se quede sentada y quieta, y que no camine. Siga lo que le digan en el 9-1-1.',en:'Keep them sitting and still, and do not let them walk. Follow what 9-1-1 tells you.'},
 moverPechoYo:{es:'Mejor sentado y quieto: no camine ni haga esfuerzo. Siga lo que le digan en el 9-1-1.',en:'It is better to stay sitting and still: do not walk or strain. Follow what 9-1-1 tells you.'},
 vomito:{es:'Gírela de lado moviendo la cabeza, el cuello y el cuerpo a la vez, sin torcerle el cuello, para que no se ahogue. Dígaselo al 9-1-1.',en:'Turn them on their side, moving the head, neck and body as one, without twisting the neck, so they do not choke. Tell 9-1-1.'},
 quitar:{es:'No le quite el casco ni nada que obligue a moverle la cabeza o el cuello. Déjela quieta y espere a la ambulancia.',en:'Do not take off a helmet or anything that means moving the head or the neck. Keep them still and wait for the ambulance.'},
 quitarQuemadura:{es:'No quite la ropa que esté pegada a la piel. Lo demás se lo quita quien la atienda.',en:'Do not remove clothes that are stuck to the skin. Whoever treats them will take care of the rest.'},
 presionar:{es:'Sí: presione firme con una tela limpia y no la quite para mirar. Si se empapa, ponga otra encima. Si hay algo clavado, no lo saque ni presione sobre eso.',en:'Yes: press firmly with a clean cloth and do not lift it to look. If it soaks through, put another one on top. If something is stuck in the wound, do not pull it out or press on it.'},
 sangra:{es:'Presione firme sobre la herida con una tela limpia y no la quite para mirar. Si se empapa, ponga otra encima. Si hay algo clavado, no lo saque ni presione sobre eso.',en:'Press firmly on the wound with a clean cloth and do not lift it to look. If it soaks through, put another one on top. If something is stuck in it, do not pull it out or press on it.'},
 amarrar:{es:'Primero presione firme con una tela limpia, sin quitarla. Amarrar por encima es solo si presionando no para y se lo indican en el 9-1-1: ellos le dicen dónde y cómo.',en:'First press firmly with a clean cloth, without lifting it. Tying above the wound is only if pressing does not stop it and 9-1-1 tells you to: they will say where and how.'},
 rcp:{es:'Dígale al 9-1-1 si responde y si respira: si no respira, le guían paso a paso para presionar el centro del pecho. Si respira, tose o se mueve, no se lo haga.',en:'Tell 9-1-1 whether they respond and breathe: if they are not breathing, you will be guided step by step to press on the center of the chest. If they breathe, cough or move, do not do it.'},
 aguaCara:{es:'No le eche agua ni le dé palmadas para despertarla. Vea si respira y dígaselo al 9-1-1.',en:'Do not throw water on them or slap them to wake them up. Check whether they are breathing and tell 9-1-1.'},
 dormir:{es:'No la deje sola ni se quede esperando a que se le pase: si cuesta despertarla, está confundida o vomita, dígaselo al 9-1-1.',en:'Do not leave them alone or wait for it to pass: if they are hard to wake, confused or vomiting, tell 9-1-1.'},
 traslado:{es:'No la lleve usted por su cuenta: espere a la ambulancia, salvo que el 9-1-1 le indique otra cosa.',en:'Do not drive them yourself: wait for the ambulance, unless 9-1-1 tells you otherwise.'},
 agua:{es:'Agua fría del tubo sí, no helada, al menos 5 minutos, si la quemadura es pequeña. Si es grande o profunda, no la meta en agua fría: cúbrala con una tela limpia y seca y llame al 9-1-1.',en:'Cool running water yes, not iced, for at least 5 minutes, if the burn is small. If it is large or deep, do not put it in cold water: cover it with a clean, dry cloth and call 9-1-1.'},
 remedio:{es:'No. No le ponga pasta de dientes, mantequilla, aceite, hielo, cremas ni remedios caseros. Cúbrala con una tela limpia y seca.',en:'No. Do not put toothpaste, butter, oil, ice, creams or home remedies on it. Cover it with a clean, dry cloth.'},
 ampolla:{es:'No. No las reviente ni las toque: cúbralas con una tela limpia y seca.',en:'No. Do not break or touch them: cover them with a clean, dry cloth.'},
 golpes:{es:'Sí, si no puede toser ni hablar y tiene más de un año: inclínela hacia adelante y dé 5 golpes firmes entre los omóplatos con la palma; luego 5 compresiones hacia adentro y arriba, sobre el ombligo. Repita. Con un bebé, espere lo que le indique el 9-1-1.',en:'Yes, if they cannot cough or talk and are over one year old: lean them forward and give 5 firm blows between the shoulder blades with your palm, then 5 thrusts inward and upward above the navel. Repeat. With a baby, follow what 9-1-1 tells you.'},
 dedos:{es:'No meta los dedos a ciegas en la boca: puede empujarlo más adentro. ',en:'Do not put your fingers blindly in the mouth: you can push it further in. '},
 sujetar:{es:'No la sujete ni le meta nada en la boca. Proteja la cabeza, aparte lo que pueda golpearla y póngala de lado.',en:'Do not hold them down or put anything in their mouth. Protect the head, move away whatever could hurt them and turn them on their side.'},
 entrar:{es:'No vuelva a entrar: por nadie ni por nada. Quédese afuera y diga en el 9-1-1 quién falta y dónde puede estar.',en:'Do not go back in, for anyone or anything. Stay outside and tell 9-1-1 who is missing and where they may be.'},
 apagar:{es:'No se quede a apagarlo: salga y llame al 9-1-1 desde afuera. A lo eléctrico y al aceite no les eche agua.',en:'Do not stay to put it out: get out and call 9-1-1 from outside. Never throw water on oil or anything electrical.'},
 vienen:{es:'Bien. Quédese con la persona y siga lo que le digan. Si empeora antes de que lleguen, vuelva a llamar.',en:'Good. Stay with them and follow what you are told. If they get worse before help arrives, call again.'},
 vienenFuego:{es:'Bien. Quédense afuera y lejos hasta que lleguen, y no dejen que nadie entre.',en:'Good. Stay outside and well away until they arrive, and do not let anyone go in.'},
} satisfies Record<string,Par>;
const LEVE_RESTO=T.agua;
/** Only where they are, after the first answer: what matters most again, and that the place is for whoever answers the phone. */
const primera=(k:Lesion,l:L)=>CLAVE[k][l].split(/(?<=\.) /)[0]!,EL_LUGAR:Par={es:' Dígales ese lugar con las señas exactas: yo no les puedo avisar.',en:' Tell them that place with exact directions: I cannot alert them for you.'};
const conLugar=(k:Lesion,l:L,/** Still in the water: from the shore, not whether they breathe. */agua=false)=>AUN[l]+(agua?DESDE_LA_ORILLA[l].split(/(?<=\.) /).slice(0,2).join(' '):primera(k,l))+EL_LUGAR[l];
type Duda='vienen'|'vomito'|'tomo'|'tardan'|'paso'|'empapado'|'boca'|'agua_cara'|'agua'|'remedio'|'ampolla'|'amarrar'|'presionar'|'rcp'|'golpes'|'dedos'|'sujetar'|'quitar'|'traslado'|'dormir'|'mover'|'entrar'|'apagar';
const DUDAS:[Duda,RegExp][]=[
 ['vienen',/\b(?:ya (?:l[oa]s? |les? )?(?:llame|llamamos|marque|avise)|(?:i|we)(?: have|ve)? (?:already |just )?called|ya vien\w+|vienen? en camino|viene la (?:ambulancia|cruz roja)|(?:ambulance|help) is (?:coming|on (?:the|its) way)|(?:theyre|they are) (?:coming|on (?:the|their) way))\b/],
 ['tomo',/\bya (?:le |se |me )?(?:l[oa]s? )?(?:di|dimos|tomo|tome|tomamos)\b|\b(?:i|we)(?: have|ve)? (?:already |just )?(?:gave|given|took)\b|\b(?:he|she) (?:already |just )?took\b/],
 ['tardan',/\bcuanto (?:\w+ ){0,2}(?:dur\w*|tard\w*|esper\w*|falta)\b|\bhow long\b/],
 ['paso',/^(?!.*\b(?:puede|puedo|puedes|le doy|dejo|can|should|will|pero|but|no)\b)(?:.*\b(?:ya (?:se )?(?:lo |la |le |me )?(?:paro|quito|paso|salio|desperto|reacciono|respira|escupio|calmo|esta bien|estoy bien)|(?:it|he|she|they|the bleeding) (?:has )?(?:stopped|came out|woke up|coughed it (?:up|out))|(?:its|it is) over|(?:is|im|hes|shes|feels?) (?:fine|ok|okay|better) now)\b)/],
 ['empapado',/\b(?:empap\w*|(?:lo |la )?cambi(?:o|ar\w*)|soak\w*|change (?:it|the (?:cloth|towel|bandage)))\b/],
 ['vomito',/\b(?:vomit\w*|throw\w* up|threw up|puk\w*)\b/],
 ['agua_cara',/\b(?:ech\w*|tir\w*|moj\w*|throw|splash|pour)\b.{0,16}\b(?:agua|water)\b.{0,20}\b(?:cara|encima|face)\b|\b(?:sacud\w*|cachetad\w*|palmad\w* en la cara|slap|shake)\b/],
 ['dedos',/\b(?:met\w*|saco|sacar\w*|put|stick|pull)\b.{0,24}\b(?:dedos?|garganta|fingers?|throat|(?:it|that) out)\b/],
 ['golpes',/\b(?:golp\w*|palmad\w*|pego|darle en|espalda|heimlich|apriet\w* (?:la panza|el estomago|la barriga)|hit|pat|slap|back blows?|(?:his|her) back|abdom\w*)\b/],
 ['sujetar',/\b(?:sujet\w*|agarr\w*|sosten\w*|lengua|cuchara|hold (?:him|her|them)(?: down)?|restrain|tongue|spoon|in (?:his|her|their) mouth)\b/],
 ['ampolla',/\b(?:ampollas?|revient\w*|revent\w*|blisters?|pop)\b/],
 ['remedio',/\b(?:pasta|mantequilla|margarina|aceite|hielo|crema\w*|sabila|miel|cafe|tomate|clara de huevo|vinagre|toothpaste|butter|oil|ice|creams?|aloe|honey|ointment|vinegar)\b/],
 ['boca',/\b(?:doy|damos|darle|darles|dele|tomar\w*|tome|toma|beber?|bebe algo|comer|give|drink|eat|take|have)\b.{0,24}\b(?:agua|algo|leche|te|cafe|suero|jugo|azucar|comida|pastillas?|acetaminofen|ibuprofeno|aspirina|calmante|medicin\w*|medicamento\w*|water|something|anything|milk|tea|juice|sugar|food|pills?|painkillers?|ibuprofen|tylenol|aspirin|medicine)\b|\b(?:pastillas?|calmante|acetaminofen|ibuprofeno|aspirina|painkillers?|ibuprofen|tylenol|aspirin)\b|\bcan (?:he|she|they|i) (?:drink|eat)\b|\bpuede (?:tomar|beber|comer)\b/],
 ['amarrar',/\b(?:amarr\w*|torniquete\w*|faja|tie|tourniquet|belt)\b/],
 ['presionar',/\b(?:apriet\w*|apret\w*|presion(?:o|a|e|ar\w*|amos)|tap(?:o|ar\w*)|toalla|trapo|pano|venda\w*|press(?:ing)?|(?:put|apply|keep) (?:\w+ )?pressure|towel|cloth|bandage|cover)\b/],
 ['rcp',/\b(?:rcp|respiracion|reanim\w*|boca a boca|masaje|compresiones|cpr|mouth to mouth|chest compressions?|resuscitat\w*)\b/],
 ['agua',/\b(?:agua|water|tubo|tap|sink|ducha|shower)\b/],
 ['entrar',/\b(?:(?:me )?(?:meto|entro|devuelvo|regreso)|vuelvo|(?:puedo|podemos) (?:entrar|volver|sacar\w*|ir)|(?:i|we) go (?:back|in)|go back|get (?:my|the|our)|saco (?:las|los|el|la|mis)|sacar (?:las|los|el|la|mis))\b/],
 ['apagar',/\b(?:apag\w*|extintor|extinguisher|put it out|balde|manguera|hose|bucket|tap\w* con)\b/],
 ['quitar',/\b(?:quit\w*|sac\w*|remove|take off|take (?:his|her|the)|pull (?:it|that) out)\b/],
 ['traslado',/\b(?:l[oa] (?:llevo|llevamos)|llevarl[oa]|(?:en (?:el |mi )?carro|al hospital|a emergencias|a la clinica)|drive (?:him|her|them)|(?:to the )?(?:hospital|er|emergency room))\b/],
 ['dormir',/\b(?:dorm\w*|duerm\w*|despiert\w*|descans\w*|sleep\w*|wake|rest|nap)\b/],
 ['mover',/\b(?:muev\w*|mov[eoi]\w*|levant\w*|sient[oa]|sentar\w*|acuest\w*|acost\w*|acomod\w*|enderez\w*|carg\w*|jal\w*|arrastr\w*|volte\w*|par(?:o|ar)\w*|camin\w*|almohada|move|lift|sit|lay|get (?:him|her|them)? ?up|stand|carry|drag|roll|turn (?:him|her|them)|walk|pillow|straighten)\b/],
];
const BOCA=DUDAS.find(([x])=>x==='boca')![1],TRASLADO=DUDAS.find(([x])=>x==='traslado')![1],MOVER=DUDAS.find(([x])=>x==='mover')![1],LLAMO_YA=DUDAS[0]![1];
const MEJOR=/\b(?:ya (?:se )?(?:le |lo |la |me )?(?:paso|quito|pasaron|quitaron|siente mejor|esta mejor|esta bien|habla)|se le (?:quito|paso)|(?:se siente|esta) (?:mejor|bien)|(?:getting|feels?|feeling|is|hes|shes|looks) (?:\w+ )?(?:better|fine|ok|okay|normal)|went away|(?:it|they) (?:has |have )?(?:stopped|passed))\b/;
/** What each of the three of round 53 is asked. null = the table of all of them. */
function propias(k:Lesion,t:string):Par|null{
 if(k==='derrame'){
  if(MEJOR.test(t))return T.mejoroDerrame;
  if(BOCA.test(t)||/\b(?:pastillas?|pills?|medicin\w*|medicament\w*)\b/.test(t))return T.bocaDerrame;
  if(!/\b(?:tard\w*|esper\w*|lleg\w*|wait|arrive|get here)\b/.test(t)&&/\b(?:a que hora|que hora|la hora|desde cuando|cuando (?:empezo|comenzo)|empezo|comenzo|started?|what time|when it|hace (?:como )?(?:\w+ )?(?:horas?|minutos?|rato|ratito)|(?:hours?|minutes?) ago)\b/.test(t))return T.hora;
  return !TRASLADO.test(t)&&MOVER.test(t)&&!NO_RESPIRA.test(t)&&!SOLO_RESPIRA.test(t)?T.moverDerrame:null;
 }
 if(k==='transito'){
  if(/\b(?:gasolina|combustible|diesel|fuego|incendi\w*|humo|quem\w*|gas(?:oline)?|fuel|fire|smoke|burn\w*|leaking)\b/.test(t))return T.gasolina;
  if(/\b(?:apag\w*|turn (?:it |the \w+ )?off|shut)\b/.test(t))return T.motor;
  if(/\b(?:casco|helmet)\b/.test(t))return T.quitar;
  if(/\bno (?:se )?(?:siente|puede mover|mueve)\b|\b(?:cant|cannot|doesnt) (?:feel|move)\b/.test(t))return T.sinSentir;
  if(/\b(?:sangr\w*|bleed\w*|blood)\b/.test(t)&&/\b(?:cabeza|frente|head|forehead)\b/.test(t))return T.sangreCabeza;
  if(/\b(?:sangr\w*|bleed\w*|blood)\b/.test(t)&&!/\b(?:amarr\w*|torniquete|tie|tourniquet)\b/.test(t))return /\b(?:apriet\w*|presion\w*|press|como|how|que hago|what)\b/.test(t)?T.presionar:T.sangra;
  if(/\b(?:calle|acera|orilla|carretera|pista|road|street|sidewalk|side of)\b/.test(t)&&!COBIJA.test(t)||MOVER.test(t)&&!TRASLADO.test(t)&&!COBIJA.test(t)||/\b(?:sac[oa]\w*|sacar\w*|pull (?:him|her|them)|get (?:him|her|them) out)\b/.test(t))return T.moverTransito;
 }
 if(k==='ahogado'){
  if(NO_RESPIRA.test(t))return T.respiracion;
  if(/\b(?:panza|estomago|barriga|abdomen|belly|stomach|heimlich)\b|\b(?:sac\w*|bot\w*|get|pump|push)\b.{0,16}\b(?:el agua|the water)\b/.test(t))return T.panza;
  if(/\b(?:me (?:tiro|meto|lanzo)|nado|nadar|swim|jump in|go (?:in|after|into)|cuerda|mecate|soga|palo|rama|flotador|salvavidas|rope|pole|branch|float\w*|life (?:jacket|ring))\b/.test(t))return DESDE_LA_ORILLA;
  if(!SOLO_RESPIRA.test(t)&&(MEJOR.test(t)||/\b(?:ya |now |hes |shes |is |esta )+(?:\w+ )?(?:respira\w*|tos\w*|breath\w*|cough\w*|desperto|awake|llor\w*|crying)\b/.test(t)))return T.ahogadoBien;
  if(/\b(?:ya )?(?:salio|l[oa] sac(?:aron|amos|ue)|(?:got|pulled) (?:him|her|them) out|(?:hes|shes|is) out)\b/.test(t)&&!SOLO_RESPIRA.test(t))return CLAVE.ahogado;
 }
 return null;
}
const COBIJA=/\b(?:cobij\w*|manta|sabana|abrig\w*|(?:l[oa] |la |lo )tap(?:o|amos)|taparl[oa]|blankets?|jacket|coat|cover (?:him|her|them)|warm)\b/;
/** The answer of a question about somebody hurt: also used while a danger with somebody hurt is open (peligro.ts). null = none of the table. */
export function deLaPersona(k:Lesion,text:string,l:L,yo=false):string|null{
 const t=fold(text),d=DUDAS.filter(([,r])=>r.test(t)).map(([x])=>x);
 if(!LLAMO_YA.test(t)){const x=propias(k,t);if(x)return x[l];}
 // Breathing, or not: before anything else that is said of them.
 if(k!=='fuego'&&k!=='atraganto'&&k!=='quemadura'&&!yo){
  if(NO_RESPIRA.test(t)||/\b(?:boca a boca|(?:aire|soplo|soplar\w*) (?:por|en) la boca|respiracion(?:es)?|mouth to mouth|(?:rescue )?breaths?|(?:presion|apriet|empuj)\w* (?:\w+ ){0,3}pecho|(?:press|push|pump) (?:\w+ ){0,4}chest)\b/.test(t)&&!/\b(?:cuesta|dificultad|trouble|short(?:ness)? of|le falta)\b/.test(t))return T.respiracion[l];
  if(k!=='convulsion'&&(SOLO_RESPIRA.test(t)||/\b(?:de lado|posicion de (?:recuperacion|seguridad|lado)|on (?:his|her|their|the) side|recovery position)\b/.test(t)&&!/\bvomit\w*\b/.test(t)))return (k==='caida'||k==='transito'?T.moverOtro:T.lado)[l];
  if(k!=='caida'&&k!=='transito'&&k!=='pecho'&&k!=='convulsion'&&/\b(?:levant\w*|sub\w*|alz\w*|elev\w*|raise|lift|prop|put)\b.{0,16}\b(?:piernas|pies|legs|feet)\b/.test(t))return T.piernas[l];
  if(/\b(?:empeor\w*|se pon\w* peor|(?:gets?|getting) worse)\b/.test(t))return T.empeora[l];
  if(k!=='sangre'&&COBIJA.test(t))return T.cobija[l];
  if(/\b(?:doctor|medico|clinica|hospital)\b/.test(t)&&MEJOR.test(t))return T.paso[l];
 }
 for(const x of d){
  if(x==='vienen')return /\b(?:electricista|plomero|tecnico|electrician|plumber)\b/.test(t)?null:(k==='fuego'?T.vienenFuego:T.vienen)[l];
  if(x==='tomo'){if(k==='fuego')continue;return T.tomo[l];}
  if(x==='tardan'){if(k==='fuego')return T.vienenFuego[l].replace(/^(?:Bien|Good)\. /,'');return T.tardan[l];}
  if(x==='paso'){if(k==='fuego')continue;return T.paso[l];}
  if(x==='empapado'){if(k==='sangre')return T.empapado[l];continue;}
  if(k==='fuego'){if(x==='entrar')return T.entrar[l];if(x==='apagar'||x==='agua')return T.apagar[l];continue;}
  if(x==='boca')return k==='atraganto'?T.bocaAtraganto[l]+CLAVE.atraganto[l]:(k==='pecho'?T.bocaPecho:k==='quemadura'?T.bocaQuemadura:yo?T.bocaYo:T.boca)[l];
  if(k==='atraganto'){if(x==='golpes'||x==='sujetar')return T.golpes[l];if(x==='dedos')return T.dedos[l]+CLAVE.atraganto[l];}
  if(k==='quemadura'){if(x==='remedio')return T.remedio[l];if(x==='ampolla')return T.ampolla[l];if(x==='agua'||x==='agua_cara')return T.agua[l];if(x==='quitar')return T.quitarQuemadura[l];if(x==='presionar')return T.remedio[l].replace(/^No\. /,'');continue;}
  if(k==='convulsion'&&(x==='sujetar'||x==='dedos'||x==='mover'))return T.sujetar[l];
  if(x==='vomito')return T.vomito[l];
  if(x==='agua_cara')return T.aguaCara[l];
  if(x==='amarrar')return T.amarrar[l];
  if(x==='presionar')return T.presionar[l];
  if(x==='rcp')return T.rcp[l];
  if(x==='traslado')return T.traslado[l];
  if(x==='quitar'&&(k==='caida'||k==='sin_sentido'||k==='transito'))return T.quitar[l];
  if(x==='dormir')return T.dormir[l];
  if(x==='mover')return (k==='caida'?yo?T.moverYo:T.mover:k==='pecho'?yo?T.moverPechoYo:T.moverPecho:T.moverOtro)[l];
 }
 return null;
}
const gravedad=(k:Lesion,contado:string):boolean=>k!=='quemadura'||QUEMADURA_GRAVE.test(fold(contado));
/** Every text of here: they stay alone, with no list and no buttons under them. */
export const solasDeHerida=(l:L):string[]=>[...[...Object.values(CLAVE),...Object.values(CLAVE_YO),FUEGO_DE_OTRO,DESDE_LA_ORILLA,T.respiracion,T.lado].flatMap(x=>[YA[l]+x[l],AUN[l]+x[l],LLAMO[l]+x[l]]),...(Object.keys(CLAVE) as Lesion[]).map(k=>conLugar(k,l)),conLugar('ahogado',l,true),DESDE_LA_ORILLA[l],QUEMADURA_LEVE[l],LEVE_RESTO[l],...Object.values(T).map(x=>x[l]),T.remedio[l].replace(/^No\. /,''),T.vienenFuego[l].replace(/^(?:Bien|Good)\. /,''),T.bocaAtraganto[l]+CLAVE.atraganto[l],T.dedos[l]+CLAVE.atraganto[l]];
/** Those that can answer about somebody who was shocked (peligro.ts puts before them that there is no contact left). */
export const delHerido=(l:L):string[]=>[T.boca,T.moverOtro,T.lado,T.piernas,T.respiracion,T.cobija,T.quitar,T.presionar,T.amarrar,T.rcp,T.aguaCara,T.dormir,T.traslado,T.vienen,T.paso,T.tardan,T.tomo,T.vomito].map(x=>x[l]);
/** What was being talked about, by what was answered: the message that told it may be out of the history already. */
const TIPICA:[Lesion,Par[]][]=[['caida',[T.mover,T.moverYo,T.quitar,T.vomito]],['sangre',[T.presionar,T.amarrar,T.empapado]],['quemadura',[QUEMADURA_LEVE,T.agua,T.remedio,T.ampolla,T.quitarQuemadura,T.bocaQuemadura]],['atraganto',[T.golpes]],['convulsion',[T.sujetar]],['pecho',[T.moverPecho,T.moverPechoYo,T.bocaPecho]],['fuego',[FUEGO_DE_OTRO,T.entrar,T.apagar,T.vienenFuego]],['derrame',[T.hora,T.bocaDerrame,T.moverDerrame,T.mejoroDerrame]],['transito',[T.moverTransito,T.gasolina,T.sangreCabeza,T.sinSentir,T.motor,T.sangra]],['ahogado',[DESDE_LA_ORILLA,T.panza,T.ahogadoBien]],['sin_sentido',[T.respiracion,T.lado,T.piernas,T.cobija,T.rcp,T.aguaCara,T.traslado,T.dormir,T.moverOtro,T.boca,T.bocaYo,T.vienen]]];
export function lesionDicha(dichos:readonly string[]):{k:Lesion;yo:boolean}|null{
 const u=dichos.at(-1);if(!u||!(['es','en'] as const).some(l=>solasDeHerida(l).includes(u)))return null;
 const rs=[...dichos].reverse(),de=(d:string,xs:readonly (Par|undefined)[])=>xs.some(x=>!!x&&(d.endsWith(x.es)||d.endsWith(x.en))),yo=rs.some(d=>de(d,[...Object.values(CLAVE_YO),T.moverYo,T.moverPechoYo,T.bocaYo]));
 for(const d of rs)for(const k of Object.keys(CLAVE) as Lesion[])if(de(d,[CLAVE[k],CLAVE_YO[k]])||d===conLugar(k,'es')||d===conLugar(k,'en')||k==='ahogado'&&(d===conLugar(k,'es',true)||d===conLugar(k,'en',true)))return {k,yo};
 for(const [k,ts] of TIPICA)if(rs.some(d=>de(d,ts)))return {k,yo};
 return null;
}
/** They thank, or talk about something else. */
const OTRO_TEMA=/\b(?:cambiando de tema|por cierto|otra (?:cosa|pregunta)|by the way|another (?:thing|question)|precios?|cuanto (?:cuesta|cobran|vale|sale)|how much|solicitud\w*|cuenta|perfil|resena\w*|empleos?|account|profile|reviews?|jobs?|restaurante|hotel)\b/,CORTESIA=/^(?:(?:muchas |mil |ok |okay |bueno |listo |thank you|thanks|gracias|perfecto|bye|adios|dios (?:le|lo) (?:pague|bendiga))[ ,]*)+(?:so much|a lot)?$/,PIDE=/\b(?:busco|ocupo|necesito|quiero|recomiend\w*|donde|quien|looking for|need|find|where|who|hospital\w*|clinica\w*|farmacia\w*|clinics?|pharmac\w*)\b/,LLAMAR=/\b(?:a quien|quien) (?:llamo|aviso)\b|\bwho (?:do|should) i call\b/;
/** Whether the message opens one, or goes on with the one that is open. `certera`: whether it names a trade for certain. */
export function enHerida(text:string,o:{antes:readonly string[];/** What was answered. */dichos:readonly string[];certera:()=>boolean;/** The message is only a place. */lugar?:boolean;/** A danger of peligro.ts in that message: it was said there. */peligro:(t:string)=>boolean;l:L}):{texto:string;k:Lesion;abre:boolean;/** Nobody said it is serious: where to be seen goes under it. */leve?:true}|null{
 const previas=o.antes.slice(-5),i=previas.findLastIndex(x=>!o.peligro(x)&&!!lesionDe(x)),dicha=i<0?lesionDicha(o.dichos):null,antes=i<0?dicha?.k??null:lesionDe(previas[i]!),nueva=o.peligro(text)?null:lesionDe(text);
 // Told of a stroke, a crash or the water, «she is bleeding» or «he is not breathing» is of the same one: its own answer.
 if(antes&&nueva&&nueva!==antes&&(antes==='derrame'||antes==='transito'||antes==='ahogado')){const x=deLaPersona(antes,text,o.l,false);if(x)return {k:antes,abre:false,texto:x};}
 // The same one told again («I fell, my back hurts» and then «it hurts a lot, do I move?») goes on: the question has its answer.
 if(nueva&&nueva!==antes)return gravedad(nueva,text)?{k:nueva,abre:true,texto:YA[o.l]+clave(nueva,text,o.l)}:{k:nueva,abre:true,texto:QUEMADURA_LEVE[o.l],leve:true};
 if(!antes||i>=0&&previas.slice(i+1).some(x=>o.peligro(x))||o.peligro(text))return null;
 const t=fold(text),n=t.split(' ').length,k=antes,contado=i<0?'':previas[i]!,yo=i<0?!!dicha?.yo:suyo(contado);
 if(n>24||CORTESIA.test(t)||OTRO_TEMA.test(t)||ANIMAL.test(t)&&k!=='fuego'||i>=0&&previas.slice(i+1).some(x=>OTRO_TEMA.test(fold(x))||PIDE.test(fold(x))&&!LLAMAR.test(fold(x))&&!deLaPersona(k,x,o.l)))return null;
 const suya=deLaPersona(k,text,o.l,yo);if(suya&&!/\b(?:busco|ocupo|recomiend\w*|looking for)\b/.test(t))return {k,abre:false,texto:suya};
 if(!nueva&&!LLAMAR.test(t)&&(PIDE.test(t)||o.certera()))return null;
 const llamo=previas.slice(-3).some(x=>DUDAS[0]![1].test(fold(x)))||o.dichos.slice(-3).some(d=>d===T.vienen[o.l]||d===T.vienenFuego[o.l]);
 // It had passed, and there is no question in what they say now.
 if(o.dichos.at(-1)===T.paso[o.l]&&!nueva)return null;
 // Only where they are, once the first thing was said: it is for whoever answers the phone, and the same text is not said again.
 if(o.lugar&&!llamo&&!yo&&k!=='fuego'&&gravedad(k,contado)&&o.dichos.some(d=>d.startsWith(YA[o.l])))return {k,abre:false,texto:conLugar(k,o.l,k==='ahogado'&&(sigueEnAgua(fold(contado))||o.dichos.at(-1)===YA[o.l]+DESDE_LA_ORILLA[o.l]))};
 // Anything else they tell («in Quepos», «she is 80»): the one that matters, and whether they called.
 return {k,abre:false,texto:gravedad(k,[contado,text].join(' '))||i<0&&k!=='quemadura'?(llamo?LLAMO:AUN)[o.l]+(contado?clave(k,contado,o.l):(yo&&CLAVE_YO[k]||CLAVE[k])[o.l]):QUEMADURA_LEVE[o.l]};
}
