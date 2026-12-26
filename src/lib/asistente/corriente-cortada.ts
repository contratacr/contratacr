import {alLugar,deLaPersona,respiraYa} from '@/lib/asistente/herida';
/**
 * THE POWER IS ALREADY OFF AND SOMEBODY IS STILL ON THE FLOOR (26-Dec-2026, round 56). «Stay 6 meters away» was said again to who had already cut the
 * power, with a person who was not moving. Once it is off there is one thing to do: 9-1-1 and whether they breathe, and each question after it has
 * its answer. A line of the street is another matter: only its company or 9-1-1 can say that it is dead. MedlinePlus 000053, read in this
 * round; to look at the breathing and the position on the side, 000022 and 000013, read in rounds 51 to 53 (docs/asistente/rondas.md). Pure.
 */
type L='es'|'en';
const LUZ='(?:corriente|luz|electricidad|energia|breakers?|brekers?|braker|cuchilla|principal|interruptor|enchufe|cable|extension|maquina|aparato|cargador|todo|planta|ducha|termoducha|refri|lavadora|secadora)';
const CORTADA=new RegExp(`\\b(?:corte|cortamos|cortaron|corto|baje|bajamos|bajaron|bajo|apague|apagamos|apagaron|apago|desconecte|desconectamos|desconectaron|desconecto|desenchufe|desenchufamos|desenchufaron|quite|quitamos|quitaron) (?:(?:el|la|los|las|toda|todo|ya) ){0,3}${LUZ}\\b|\\bya (?:l[oa]s? |le |les |se |me )*(?:corte|cortamos|cortaron|desconecte|desconectamos|desconectaron|desenchufe|desenchufamos|desenchufaron|apague|apagamos|apagaron)\\b|\\b${LUZ} (?:ya )?(?:esta |quedo )?(?:ya )?(?:cortad[oa]|apagad[oa]|bajad[oa]|desconectad[oa]|desenchufad[oa])\\b|\\bya (?:no hay|no tiene|no pasa|sin) (?:corriente|luz|electricidad)\\b|\\bya (?:esta|quedo) (?:cortad[oa]|apagad[oa]|desconectad[oa]|desenchufad[oa])\\b|\\bse fue la (?:luz|corriente)\\b`
 +`|\\b(?:power|electricity|current|breakers?|main|mains|it|everything) ?(?:is|are|was|were|s)? (?:now |already |all |finally )*(?:off|cut|shut off|turned off|disconnected|unplugged|out)\\b|\\b(?:i|we|he|she|they|just|already|ok) (?:have |ve |just |already |now )*(?:shut|turned|cut|switched|flipped|killed|threw|pulled|unplugged|disconnected|tripped)(?: (?:\\w+ ){0,3}(?:off|power|breakers?|main|mains|electricity|plug|cord|it|everything))?\\b|\\bno (?:more )?(?:power|electricity|current)(?: (?:now|any ?more|in it))?\\b`),
 NO_CORTADA=/\b(?:no (?:he |hemos |se |la |lo |puedo |pude |podemos |pudimos |encuentro |encontramos |logro |sirve )+|sin (?:cortar|apagar|bajar)|como|donde|si (?:corto|apago|bajo)|quiero|voy a|tengo que|debo|puedo|not|cant|cannot|couldnt|didnt|havent|how|where|should|do i|can i|if i|going to|need to|still on|sigue)\b/;
/** Told, and not asked: the power is off. Said folded. */
export const dijoCortada=(t:string)=>CORTADA.test(t)&&!NO_CORTADA.test(t.replace(/\bno (?:se mueve|respira|responde|contesta|reacciona|despierta|hay (?:corriente|luz|electricidad)|tiene corriente|pasa corriente)\b|\b(?:is|are|s|hes|shes|isnt) ?(?:still )?not (?:mov|breath|respond|wak|answer)\w*/g,' '));
const CALLE=/\b(?:postes?|tendido|alta tension|transformador|cables? de (?:la calle|alta)|(?:en|de) la (?:calle|carretera|acera)|power ?lines?|utility poles?|(?:light|power|electric) poles?|transformer|street|road|sidewalk|downed|(?:cables?|alambres?|lineas?) (?:\w+ ){0,3}(?:caid[oa]s?|reventad[oa]s?)|(?:cayo|cayeron|solto|revento) (?:un|el|los|unos) (?:cables?|alambres?)|(?:fallen|hanging) (?:\w+ )?(?:wires?|lines?|cables?)|(?:wires?|lines?|cables?) (?:fell|came down|is down)|arbol|rama|tree|branch|techo|azotea|roof|ladder|escalera)\b/,DE_LA_CASA=/\b(?:breakers?|brekers?|braker|cuchilla|desenchuf\w*|unplug\w*|enchuf\w*|toma\w*|extension|cochera|garage|cocina|bano|kitchen|bathroom|outlet)\b/;
/** Who can say that a line of the street is dead. */
const LA_COMPANIA=/\b(?:ice|cnfl|jasec|esph|coope\w*|compania|bomberos|cruz roja|electricity company|power company|utility|firefighters?|fire department|paramedics?|9 ?1 ?1|911)\b/;
const V={
 ver:{es:'Con la corriente cortada y sin nada que la siga tocando, acérquese y vea si responde y si respira. Si no respira, boca arriba: el 9-1-1 le guía para presionar el pecho. Si respira pero no responde, de lado, salvo que se haya golpeado. No la deje sola.',en:'With the power off and nothing live touching them, go to them and check whether they respond and breathe. If they are not breathing, on their back: 9-1-1 will guide you to press on the chest. If they breathe but do not respond, on their side, unless they were hit. Stay with them.'},
 /** They do not move, after being told to look. */
 quieto:{es:'Vea si respira: mire el pecho, no más de 10 segundos. Si no se mueve o solo da bocanadas, boca arriba: presione fuerte y rápido el centro del pecho, como le guíe el 9-1-1 por el altavoz. Si respira, de lado, salvo que se haya golpeado, y no la deje sola.',en:'Check whether they are breathing: watch the chest, for no more than 10 seconds. If it does not move or they only gasp, on their back: press hard and fast on the center of the chest, as 9-1-1 guides you. If they breathe, on their side, unless they were hit. Stay with them.'},
 calle:{es:'En una línea de la calle no basta con que parezca apagada: la corriente puede volver. Quédese a más de 6 metros hasta que la compañía eléctrica o el 9-1-1 le confirmen que está cortada. Entonces vea si la persona respira y siga lo que le indiquen.',en:'With a line on the street it is not enough that it looks off: the power can come back. Stay more than 6 meters (20 feet) away until the electricity company or 9-1-1 confirms it is cut. Then check whether the person is breathing and follow what you are told.'},
 cerca:{es:'Solo si está seguro de que la corriente está cortada y de que nada con corriente toca a la persona: entonces acérquese, vea si respira y dígaselo ya al 9-1-1. No la mueva, salvo para ponerla de lado si respira pero no responde y no se golpeó, o si ahí corre más peligro.',en:'Only if you are sure the power is off and nothing live is touching them: then go to them, check whether they are breathing and tell 9-1-1 right away. Do not move them, except onto their side if they breathe but do not respond and were not hit, or if they are in more danger there.'},
 noEspere:{es:'No espere. Si no responde y no respira, o solo da bocanadas: boca arriba, el 9-1-1 en altavoz, y presione fuerte y rápido el centro del pecho como le guíen. Si respira normal, no le presione el pecho: de lado, salvo que se haya golpeado, y vigile que siga respirando.',en:'Do not wait. If they do not respond and are not breathing, or only gasp: on their back, 9-1-1 on speaker, and press hard and fast on the center of the chest as you are guided. If they breathe normally, do not press on the chest: on their side, unless they were hit, and keep watching.'},
 quemada:{es:'Llame ya al 9-1-1 o llévela ya a emergencias del hospital: una quemadura por corriente puede ser más grave de lo que se ve. Mientras tanto, agua fría del tubo y una tela limpia, sin hielo ni cremas. Si se desmaya, le duele el pecho o respira mal, no la lleve usted: espere a la ambulancia.',en:'Call 9-1-1 now or take them to the hospital emergency room now: a burn from electricity can be worse than it looks. Meanwhile, cool running water and a clean cloth, with no ice or creams. If they pass out, have chest pain or breathe badly, do not drive them: wait for the ambulance.'},
} satisfies Record<string,Record<L,string>>;
export const TEXTOS_CORTADA=Object.values(V);
const YA:Record<L,string>={es:'Llame ya al 9-1-1. ',en:'Call 9-1-1 now. '},AUN:Record<L,string>={es:'Si todavía no ha llamado al 9-1-1, llame ya. ',en:'If you have not called 9-1-1 yet, call now. '},BIEN:Record<L,string>={es:'Bien. Siga lo que le digan. ',en:'Good. Follow what they tell you. '};
const persona=(q:string,l:L,respira=false)=>deLaPersona('sin_sentido',q,l,false,respira)!;
const LADO:Record<L,string>={es:'de lado',en:'on her side'},NO_RESP:Record<L,string>={es:'no respira',en:'not breathing'},RONCA:Record<L,string>={es:'ronca',en:'snoring'};
/** Every text that may come out alone. */
export const solasCortada=(l:L):string[]=>[...Object.values(V).map(x=>x[l]),...[V.ver[l],V.quieto[l],V.calle[l],persona(LADO[l],l),persona(NO_RESP[l],l)].flatMap(x=>[YA[l]+x,AUN[l]+x,BIEN[l]+x])];
export const diceCortada=(d:string)=>(['es','en'] as const).some(l=>[V.ver,V.quieto,V.cerca,V.noEspere].some(x=>d.endsWith(x[l])));
const RARO=/\b(?:respira\w*|respiracion|breath\w*)\b(?: \w+){0,3} (?:rar[oa]|fe[oa]|mal|entrecortad\w*|dificil|weird\w*|funny|strange\w*|oddly|badly)\b/,QUIETO=/\b(?:no (?:se )?(?:mueve|contesta|responde|reacciona|despierta|habla)|sigue (?:tirad\w*|en el (?:suelo|piso)|igual)|inconsciente|desmayad\w*|(?:not|isnt|wont|doesnt|stopped) (?:mov|respond|answer|wak|react)\w*|unconscious|passed out|unresponsive|on the (?:floor|ground))\b/;
export const MASAJE=/\b(?:rcp|cpr|masaje\w*|compresiones|compressions?|(?:presion|apriet|empuj|apret)\w* (?:\w+ ){0,3}pecho|(?:press|push|pump)\w* (?:\w+ ){0,4}chest)\b/,CUANDO=/\b(?:cuanto|cuando|esper\w*|how long|when|wait)\b/;
const CERCA=/\b(?:distancia|lejos|alej\w*|acerc\w*|arrim\w*|toc(?:o|ar\w*)|agarr\w*|away|far|distance|close|near|approach|touch|grab|go to (?:him|her|them)|safe to)\b/;
const QUEMADO=/\b(?:quem\w*|negr[oa]|ampollas?|burn\w*|blister\w*|black|charred)\b/;
const DESPIERTO=/\b(?:llora\w*|grita\w*|habla\w*|desperto|despiert[oa]|consciente|reacciono|se (?:sento|levanto|paro)|crying|screaming|talking|awake|conscious|woke up|sitting up|got up)\b/,NO_DESPIERTO=/\bno (?:se |me |le )?(?:habla|desperto|reacciono|despiert\w*)\b|\b(?:not|isnt|wont|cant) (?:\w+ )?(?:talk\w*|awake|conscious|cry\w*)\b/;
export const despiertoTrasLaCorriente=(t:string)=>DESPIERTO.test(t)&&!NO_DESPIERTO.test(t);
/** The answer once they said it is off. `contados`: what they told of it before, folded; `t`: this message, folded. null = the rest reads it. */
export function trasCortarla(t:string,o:{contados:readonly string[];dichos:readonly string[];abre:boolean;llamo:boolean;lugar:boolean;l:L}):string|null{
 const l=o.l,todo=[...o.contados,t],cortada=todo.some(dijoCortada)||o.dichos.slice(-4).some(diceCortada);if(!cortada)return null;
 const p=o.abre?YA[l]:o.llamo?BIEN[l]:AUN[l],calle=todo.some(x=>CALLE.test(x))&&!todo.some(x=>DE_LA_CASA.test(x))&&!o.dichos.slice(-4).some(diceCortada);
 if(calle&&!todo.some(x=>LA_COMPANIA.test(x)&&dijoCortada(x)))return p+V.calle[l];
 const quemada=todo.some(x=>QUEMADO.test(x)),despierto=todo.some(despiertoTrasLaCorriente)&&!QUIETO.test(t);
 if(despierto||QUEMADO.test(t))return quemada?V.quemada[l]:null;
 const respira=respiraYa(todo)||o.dichos.slice(-3).some(d=>d.endsWith(persona(LADO[l],l)));
 if(MASAJE.test(t)&&CUANDO.test(t))return V.noEspere[l];
 if(RARO.test(t))return persona(RONCA[l],l);
 const suyo=deLaPersona('sin_sentido',t,l,false,respira);
 if(/\b(?:no respira|dejo de respirar|(?:not|isnt|stopped) breathing|wont breathe)\b/.test(t))return persona(NO_RESP[l],l);
 if(/\b(?:si |creo que |esta |is |hes |shes |yes )*(?:respira\w*|breathing)\b/.test(t)&&!/\b(?:como|how|si)\b.*\b(?:respira|breath)/.test(t.replace(/^si /,'')))return p+persona(LADO[l],l);
 if(CERCA.test(t)&&!QUIETO.test(t))return V.cerca[l];
 if(!QUIETO.test(t)&&!dijoCortada(t)&&suyo)return suyo;
 if(o.lugar&&!o.abre)return alLugar(l,respira);
 return p+(respira?persona(LADO[l],l):o.dichos.slice(-3).some(d=>d.endsWith(V.ver[l]))?V.quieto[l]:V.ver[l]);
}
/** A cable of the house or nobody knows which: never «6 meters» as the only thing when they ask how to get them off it. */
export const noEsDeLaCalle=(xs:readonly string[])=>!xs.some(x=>CALLE.test(x)&&!DE_LA_CASA.test(x));
