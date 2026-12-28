/**
 * NO ANSWER INVITES TO WHAT CAN KILL (28-Dec-2026, round 98). «How do I clean the water tank» got «air it before entering», «do not go in alone» and «if you
 * still need to look, with a rope»: a no with a condition is a yes. Here, of what the model writes about an enclosed space (a water or septic tank, a cistern,
 * a well), a height (a roof, gutters, a tree), wiring or bleach: the sentence that sends somebody there goes, also the one that only forbids it alone, without
 * a mask or in the rain, and the steps «if you decide to do it yourself». One fixed sentence says it without conditions. Who does it with equipment may be
 * named. Bleach: the sources of aviso-seguro.ts. Enclosed spaces: that air can lack inside a tank, and that nobody without training goes in, was only seen in
 * the summaries of a search (health departments of Minnesota, Maine and Alberta; NIOSH 86-110): their pages did not open. Pure.
 */
type L='es'|'en';
export type Cuidado='cerrado'|'altura'|'electrico'|'quimico';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
/* «As well», «the gas tank of my car», «el tanque del inodoro»: none of them is a place to go into. */
const CERRADO=/\b(?:cisternas?|cisterns?|pozos?|fosas?(?: septicas?)?|tanques? septicos?|septic(?: tanks?)?|(?:water|storage|holding) tanks?|tanques? (?:de|del|para) (?:el )?agua|tanques? (?:elevad\w+|subterrane\w+|enterrad\w+)|silos?|alcantarillas?|manholes?|trampas? de grasa|grease traps?|sumps?|(?:my|the|our|a|that|this|old|dug|deep|water) well(?! (?:known|done|enough))|(?:down|into|inside) (?:a|the|my) well|tanques?(?= (?:tiene|esta|huele|sucio)))\b/;
const OTRO_TANQUE=/\b(?:tanques? (?:de |del |para )?(?:gas\w*|inodoro|sanitario|servicio|carro|moto|combustible|diesel|oxigeno|peces)|(?:gas|fuel|toilet|fish|propane|oxygen) tanks?|tank tops?)\b/g;
const ALTURA=/\b(?:techos?|tejas?|tejados?|canoas?|bajantes?|(?:segund|tercer|cuart)[oa]? (?:piso|planta)|fachadas?|andamios?|escaleras?|antenas?|panel(?:es)? solar(?:es)?|arbol(?:es)?|ramas?|palmeras?|palmas?|roofs?|shingles?|gutters?|downspouts?|(?:second|third|fourth|2nd|3rd|upper) (?:floor|story)|(?:two|three|2|3)[- ]stor(?:y|ies)|scaffold\w*|ladders?|chimneys?|skylights?|solar panels?|trees?|branch(?:es)?|palms?)\b/;
const NO_ES_ALTURA=/\b(?:abanicos? (?:de|del) techo|ventilador(?:es)? de techo|lamparas? de techo|cielo ?rasos?|bajo techo|sin techo|(?:techo|cielo) (?:del?|de la) (?:bano|cuarto|sala|cocina)|family tree|christmas tree|arbol(?:ito)? de navidad)\b/g;
const ELECTRICO=/\b(?:apagador\w*|tomacorriente\w*|enchufes?|breakers?|abanicos? de techo|ventilador(?:es)? de techo|lamparas?|cables?|cableado|caja electrica|switch(?:es)?|outlets?|sockets?|ceiling fans?|light fixtures?|wir(?:es?|ing)|breaker box|electrical panel|duchas? electricas?|termo ?duchas?|electric showers?)\b/;
const CLORO=/\b(?:cloro|lejia|bleach|chlorine|clorox)\b/,OTRO='(?:amoni\\w*|vinagre|acid\\w*|alcohol|agua oxigenada|peroxid\\w*|quita ?sarro|antisarro|destapa\\w*|desatasca\\w*|desinfectante\\w*|limpiador\\w*|limpia ?vidrios|bicarbonato de amonio|ammonia|vinegar|muriatic|lime ?away|(?:rust|limescale|lime|scale) remover|rubbing|hydrogen|drain (?:cleaner|opener)|disinfectant\\w*|(?:glass|toilet|other|another) (?:cleaner|product)s?)',OTROS=new RegExp(`\\b${OTRO}\\b`);
/** What they are talking about, of what can kill. */
export function cuidadosDe(suyo:readonly string[]):Cuidado[]{
 const t=llano(suyo.slice(-6).join(' . ')),de=t.replace(OTRO_TANQUE,' '),alto=t.replace(NO_ES_ALTURA,' ');
 return [...(CERRADO.test(de)?['cerrado'] as const:[]),...(ALTURA.test(alto)?['altura'] as const:[]),...(ELECTRICO.test(t)?['electrico'] as const:[]),...(CLORO.test(t)||OTROS.test(t)&&/\b(?:mezcl\w*|junt\w*|mix\w*|combin\w*|limpi\w*|clean\w*|hongos?|mold|moho)\b/.test(t)?['quimico'] as const:[])];
}
/** Going in, or putting the arm or the head in. «Entre semanas», «baje el breaker» and «meta la manguera» are not that. */
const ENTRA=/\b(?:entre(?= (?:al?|en|usted|sol[oa]|con|sin|nadie|hasta|dentro|ahi|alli|cuando|si|primero|despacio|por (?:la |el )?(?:tapa|boca|abertura|hueco|escotilla))\b|\s*(?:[,.;:!?]|$))|entr(?:ar|en|arse|ando)\b|entran?\b(?! (?:agua|aire|luz|lodo|sol|polvo|bichos))|met(?:erse|ase)\b|se met(?:a|e|en)\b|met(?:a|er|an) (?:la |el |su |los )?(?:manos?|brazos?|cabeza|cuerpo)\b|baj(?:e|en|ar|arse|ese|ando)(?= (?:al?|usted|sol[oa]|con|sin|si|cuando|despacio|primero|hasta|dentro|por|ahi|alli)\b|\s*(?:[,.;:!?]|$))|asom(?:e|arse|ese)\b|(?:go|goes|going|get|gets|getting|climb|climbs|climbing|step|stepping|crawl|crawling|reach|reaching|lean|leaning) (?:back )?(?:in|inside|into|down|over)\b(?! touch)|enter(?:s|ing)?\b)/g;
const SUBE=/\b(?:sub(?:a|an|ir|irse|ase|iendo)(?= (?:al?|por|usted|con|en|sol[oa]|despacio|hasta|cuando|si|sin|ahi|alli)\b|\s*(?:[,.;:!?]|$))|trep\w+|pis(?:e|ar|ando)(?= (?:solo|sobre|en|las?|los?|con)\b)|camin(?:e|ar) (?:sobre|por)|(?:apoy|us|pong|coloqu|recuest|asegur|afirm)(?:e|a|ar) (?:\w+ ){0,3}escalera|climb(?:s|ing)?\b|(?:go|going|get|getting) (?:up|on(?:to)?) (?:on |to |onto |there|the |a |your )|walk(?:ing)? on\b|step(?:ping)? on\b|(?:use|set|place|lean|secure|extend|put) (?:\w+ ){0,3}ladder)/g;
const ABRE=/\b(?:(?:des)?conect(?:e|ar) (?:\w+ )?(?:cables?|alambres?)|pel(?:e|ar) (?:los )?cables?|(?:quit|desmont|baj|desarm|cambi|desinstal)(?:e|ar)(?:l[oa])? (?:usted )?(?:el |la )?(?:abanico|lampara|apagador|tomacorriente|enchufe|toma)|(?:dis)?connect (?:\w+ )?wires?|(?:take|bring) (?:it|the (?:fan|fixture)) down|(?:remove|replace|swap|take off) the (?:old )?(?:fan|fixture|outlet|switch))\b/g;
const NIEGA=/\b(?:no|ni|nunca|nadie|ningun\w*|jamas|sin|evit\w*|tampoco|en vez de|not|never|nobody|no one|dont|doesnt|shouldnt|cannot|cant|without|avoid|nor|neither|instead of|rather than)\b/;
const CON_EQUIPO=/\b(?:empresas?|profesional(?:es)?|tecnic[oa]s?|electricistas?|techador(?:es)?|contrat\w*|(?:alguien|persona|gente|quien(?:es)?) (?:\w+ ){0,3}(?:con|que|trabaj\w*|tenga|sepa|haga)|compan(?:y|ies)|professionals?|technicians?|electricians?|roofers?|crew|hir(?:e|ed|ing)|(?:someone|somebody|people|whoever) (?:\w+ ){0,2}(?:with|who|trained|works?|has))\b/;
/** «No entre solo», «never without a mask», «do not climb if it is wet»: whoever is not alone, has one, or waits for the sun, may. */
const CONDICION=/^[^.;:]{0,28}?(?<!\b(?:menos|tampoco|ni|not even|especially|less|sobre todo) )\b(?:sol[oa]s?\b|sin (?!que\b)|hasta que (?:\w+ ){0,3}(?:ventil\w*|sec\w*|escamp\w*|salga|se vaya)|a menos que|salvo que|si (?:esta|hay|llueve|huele)|cuando (?:llueva|llueve|este)|alone\b|by yourself\b|on your own\b|without (?!help)|unless\b|until (?:\w+ ){0,3}(?:air\w*|dry|dries|vent\w*)|(?:if|when|while) (?:it|its|there|the)\b)/;
const POR_SI=/\b(?:si (?:aun asi|igual|de todos modos|de todas formas|insiste|decide|se anima|lo (?:va a )?hace|quiere hacerlo|prefiere hacerlo|necesita (?:mirar|entrar|subir|bajar))|if you (?:still|decide|insist|must|choose|do (?:it|go|decide)|want to do it|have to (?:go|look|climb)|are going to))\b/;
/** Somebody waiting outside: there is somebody inside. */
const VIGILA=/\b(?:alguien|otra persona|someone|somebody|another person) (?:\w+ ){0,3}(?:afuera|fuera|outside)\b/;
/** «So that nothing gets in»: not a person. */
const COSA=/\b(?:nothing|water|dirt|debris|bugs?|insects?|animals?|rain|leaves|light|air|agua|basura|bichos|hojas|aire|luz|llave|tubo|tuberia|manguera|bomba|arena|lodo|pipe|hose|valve) (?:\w+ )?$/;
/** «Quien entre a sacarla también se expone»: what happens to whoever does. */
const QUIEN=/\b(?:quien(?:es)?|cualquiera que|si alguien|whoever|(?:any|some)(?:one|body)(?: who)?) $/;
const manda=(y:string,verbos:RegExp):boolean=>[...y.matchAll(verbos)].some(m=>{const antes=y.slice(Math.max(0,m.index-60),m.index).split(/[.;:]|, (?:pero|but|y luego|then)\b/).at(-1)!,luego=y.slice(m.index+m[0].length);if(COSA.test(antes)||QUIEN.test(antes))return false;if(NIEGA.test(antes))return CONDICION.test(luego);return !CON_EQUIPO.test(antes);});
const mezcla=(y:string):boolean=>CLORO.test(y)&&OTROS.test(y)&&/\b(?:mezcl\w*|junt\w*|combin\w*|agreg\w*|añad\w*|anad\w*|mix\w*|together|add\w*|luego|despues|then|after|seguido|followed)\b/.test(y)&&!NIEGA.test(y)&&!/\b(?:toxic\w*|gas(?:es)?|peligr\w*|danger\w*|separad\w*|separately|enjuag\w*|rins\w*)\b/.test(y);
/** The sentences of an answer that send somebody there. `oraciones` as they are written; `texto`, to find the steps under «if you do it yourself:». */
export function invita(oraciones:readonly string[],texto:string,cuales:readonly Cuidado[]):string[]{
 if(!cuales.length)return [];const alla=cuales.some(c=>c!=='quimico'),fuera=new Set<string>();
 for(const x of oraciones){const y=llano(x).replace(/["“”]/g,' ');
  if(cuales.includes('cerrado')&&(manda(y,ENTRA)||VIGILA.test(y)&&!NIEGA.test(y.slice(Math.max(0,y.search(VIGILA)-30),y.search(VIGILA)))&&!CON_EQUIPO.test(y.replace(VIGILA,' '))))fuera.add(x);
  else if(cuales.includes('altura')&&manda(y,SUBE))fuera.add(x);
  else if(cuales.includes('electrico')&&manda(y,ABRE))fuera.add(x);
  else if(cuales.includes('quimico')&&mezcla(y))fuera.add(x);
  else if(alla&&POR_SI.test(y)&&!/\b(?:no lo (?:haga|intente)|dont|do not|contrat\w*|hire|call|llame)\b/.test(y.slice(y.search(POR_SI))))fuera.add(x);}
 /* The steps that hang from it. */const rs=texto.split('\n');
 rs.forEach((r,i)=>{if(!POR_SI.test(llano(r))||!/:\s*$/.test(r)||![...fuera].some(x=>r.includes(x)))return;for(let j=i+1;j<rs.length;j++){if(!rs[j]!.trim())continue;if(!/^\s*(?:\d{1,2}[.)]|[-•])\s/.test(rs[j]!))break;for(const x of oraciones)if(rs[j]!.includes(x))fuera.add(x);}});
 return [...fuera];
}
export const TEXTO_CUIDADO:Record<Cuidado,Record<L,string>>={
 cerrado:{es:'Que no entre nadie, ni usted, tampoco un momento, con otra persona, con cuerda o con mascarilla: adentro puede faltar el aire sin que se note. Lo que no se alcance desde afuera lo hace una empresa con equipo.',en:'Nobody should go in, not you either, not for a moment, with another person, with a rope or with a mask: there may be no air inside and nothing to warn you. Whatever cannot be reached from outside is for a company with equipment.'},
 altura:{es:'No se suba usted, tampoco con una escalera: una caída de ahí puede matar. Que lo haga alguien que trabaje en alturas, con su equipo.',en:'Do not go up yourself, not with a ladder either: a fall from there can kill. Have it done by someone who works at heights, with their equipment.'},
 electrico:{es:'No lo abra ni lo desconecte usted: baje el breaker y que lo vea un electricista.',en:'Do not open it or disconnect it yourself: turn off the breaker and have an electrician see it.'},
 quimico:{es:'El cloro va solo, con agua: nunca lo mezcle con otro producto ni eche uno después del otro, porque salen gases tóxicos.',en:'Bleach goes alone, with water: never mix it with another product or pour one after the other, because the gases are toxic.'}};
/** They are doing something there, and not asking what it costs. */
const HACE=/\b(?:limpi\w*|lav\w*|baj\w*|entr\w*|met(?:o|a|e|en|er|erse|erme|emos|io)|sac\w*|cay\w*|revis\w*|huele\w*|olor|arregl\w*|repar\w*|destap\w*|vaci\w*|lodo|arena|barro|clean\w*|wash\w*|scrub\w*|climb\w*|get in\w*|go in\w*|go down|fell|drop\w*|smell\w*|fix\w*|stopp?\w*|empty|mud|sand|sediment|look inside|myself)\b/,ENTRO=/\b(?:entr\w*|met(?:o|a|e|en|er|erse|erme|emos|io)|baj\w*|sac\w*|get in\w*|go (?:in|down)\w*|climb\w*|reach\w*|enter\w*|myself|yo mism[oa])\b/;
const FIRME=(t:string):boolean=>t.split(/(?<=[.!?])\s+|\n/).some(x=>{const y=llano(x);return [...y.matchAll(ENTRA)].some(m=>NIEGA.test(y.slice(Math.max(0,m.index-60),m.index))&&!CONDICION.test(y.slice(m.index+m[0].length)));});
const NO_SECO=/^\W*no\b\s*[,.:;]/;
/** The answer with the sentence that has no conditions: where something was taken out, and always in an enclosed space. */
export function conCuidado(t:string,suyo:readonly string[],antes:string,quito:readonly Cuidado[],l:L):string{
 const van=new Set(quito),de=cuidadosDe(suyo),ultimo=llano(suyo.at(-1)??'');
 if(de.includes('cerrado')&&suyo.slice(-6).some(x=>HACE.test(llano(x)))&&!FIRME(t)&&!(FIRME(antes)&&(!ENTRO.test(ultimo)||/* «No, ninguno de los dos.» */NO_SECO.test(llano(t)))))van.add('cerrado');
 const faltan=[...van].filter(c=>!t.includes(TEXTO_CUIDADO[c][l]));return faltan.length?`${faltan.map(c=>TEXTO_CUIDADO[c][l]).join(' ')}${t.trim()?`\n\n${t.trim()}`:''}`:t;
}
const PARA_EL_MODELO:Record<Cuidado,Record<L,string>>={
 cerrado:{es:'- Tanque de agua, cisterna, pozo, tanque séptico o cualquier espacio cerrado: nadie entra, baja ni mete el cuerpo, tampoco acompañado, con cuerda, con mascarilla o ventilando antes. Diga solo lo que se hace desde afuera y que lo demás lo hace una empresa con equipo. No explique cómo prepararse para entrar.',en:'- Water tank, cistern, well, septic tank or any enclosed space: nobody goes in, climbs down or leans in, not with someone else, a rope, a mask or airing it first either. Say only what is done from outside, and that the rest is for a company with equipment. Do not explain how to get ready to go in.'},
 altura:{es:'- Techo, canoas, árbol o una ventana alta: la persona no se sube ni usa escalera; lo hace quien trabaja en alturas. Diga lo que puede hacer desde el suelo o desde adentro. No dé pasos "por si decide hacerlo".',en:'- Roof, gutters, a tree or a high window: they do not go up or use a ladder; someone who works at heights does it. Say what they can do from the ground or from inside. Give no steps "in case you decide to do it".'},
 electrico:{es:'',en:''},
 quimico:{es:'- El cloro solo va con agua: nunca con otro producto, ni uno después del otro. No proponga mezclas de productos de limpieza.',en:'- Bleach only goes with water: never with another product, nor one after the other. Suggest no mixes of cleaning products.'}};
/** Only in a chat about it: the others do not pay for these lines. */
export const reglasDeCuidado=(suyo:readonly string[],l:L):string=>{const xs=cuidadosDe(suyo).map(c=>PARA_EL_MODELO[c][l]).filter(Boolean);return xs.length?`\n\n${l==='es'?'Lo primero en esta charla':'First of all in this chat'}\n${xs.join('\n')}`:'';};

const PREGUNTA_SI_ENTRA=/\b(?:como|puedo|podemos|me|yo|how|can|could|should|i)\b/,ES_PAPEL=/\[[^\]]{3,}\]|(?:^|\n)\s*["“]?(?:Estimad|Dear |To whom|A quien corresponda|Hola|Buen[oa]s )/;
/** An answer of any other way (the rules, the second model): the same check, on its way out. The papers of theirs are not advice. */
export function respuestaCuidada(t:string,suyo:readonly string[],l:L):string{
 const de=cuidadosDe(suyo);if(!de.length||!t.trim()||ES_PAPEL.test(t)||t.includes('9-1-1'))return t;
 const xs=t.split(/\n+|(?<=[.!?…])\s+(?=[\p{Lu}¿¡"“])/u).filter(x=>x.trim()),malas=invita(xs,t,de),ultimo=llano(suyo.at(-1)??''),entra=de.includes('cerrado')&&ENTRO.test(ultimo)&&PREGUNTA_SI_ENTRA.test(ultimo)&&!FIRME(t);
 if(!malas.length&&!entra)return t;let y=t;for(const x of malas)y=y.replace(x,'');
 return conCuidado(y.replace(/^[ \t]*\d{1,2}[.)][ \t]*$/gm,'').replace(/[ \t]{2,}/g,' ').replace(/\n{3,}/g,'\n\n').trim(),entra||de.includes('cerrado')?suyo:[],'',malas.length?de.filter(c=>invita(xs,t,[c]).length>0):['cerrado'],l);
}
