/**
 * BEFORE THEY TOUCH IT THEMSELVES (27-Dec-2026, round 76). An electric shower to be cleaned, a gas cylinder in the rain, brakes that squeal, acid in a drain:
 * the model gave a tip and left out what can hurt somebody. These are fixed texts, never of the model, and carry no repair. What is already happening (a
 * shock, the smell of gas, vapours) has its own warning first, in peligro.ts. Whoever only looks for a professional or a price gets no warning. Pure.
 */
type L='es'|'en';
export type CasoSeguro='ducha'|'cilindro'|'fuga'|'frenos'|'acido';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const PRECIO=/\b(?:cuanto (?:cuesta\w*|cobra\w*|vale\w*|sale|seria|me)|precios?|tarifas?|cotiz\w*|how much|prices?|cost|rates?|quote)\b/;
const BUSCA=/\b(?:busc\w*|busqu\w*|ocup\w*|necesit\w*|recomiend\w*|donde (?:hay|consigo|compro)|quien (?:repara|instala|arregla|cambia|vende|hace)|need|looking for|find|recommend\w*|who (?:can|fixes|installs|does|sells))\b/;
const VENDE=/\b(?:vendo|se venden?|instalo|reparo|ofrezco|for sale|i (?:sell|install|fix|repair)|curso|curriculum|resume|cv|carta|letter)\b/;
/** The name of a job, and nothing that happened: «instalación de ducha eléctrica», «brake repair in Escazú». */
const SOLO_OFICIO=/^(?:instalacion|cambio|reparacion|limpieza|mantenimiento|venta|servicio|revision|tecnicos?|electricistas?|mecanicos?|fontaneros?)(?: (?:y \w+|a domicilio))? (?:de|del|en|para)\b(?!.*\b(?:como|puedo|yo mism[oa]|no (?:calienta|sirve|funciona)|ayer|hoy)\b)|^(?:\w+ ){1,4}(?:installation|installers?|repairs?|replacement|service|technicians?|mechanics?|electricians?)(?: (?:in|near) .+)?$/;
/** Electric: with gas or the sun it is another thing. */
const DUCHA=/\b(?:duchas? electricas?|termo ?duchas?|termos?(?= (?:electric\w*|del? (?:agua|bano)))|(?:el|mi) termo(?= (?:ya )?no (?:calienta|prende|enciende))|(?:calentador(?:es)?|tanque) (?:electric\w*|de agua(?: electric\w*)?)|electric (?:shower|water heater)s?|shower ?heads? heater|shower heater|(?:hot )?water heater)\b/,OTRA_DUCHA=/\b(?:gas|solar(?:es)?|cafe|coffee|comida|sopa|propane)\b/;
const MANO=/\b(?:como|puedo|se puede|debo|yo mism[oa]|que hago|limpi\w*|lav\w*|destap\w*|sarro|cambi\w*|quit\w*|abr\w*|desarm\w*|arregl\w*|repar\w*|instal\w*|conect\w*|no (?:calienta|enciende|prende|sirve|funciona)|sale (?:fria|helada)|how|can i|should i|myself|clean\w*|replac\w*|remov\w*|open\w*|fix\w*|repair\w*|install\w*|wire|not (?:heating|working)|(?:wont|doesnt|isnt|stopped) (?:heat\w*|work\w*|turn\w*)|cold water|limescale|y si es|what if|and if)\b/;
const CILINDRO=/\b(?:cilindros?|tanques? de gas|bombonas?|gas (?:tanks?|cylinders?|bottles?)|propane (?:tanks?|cylinders?|bottles?)|(?:tanque|tanquecito) del gas)\b/,CARRO=/\b(?:carro|moto|motor|buceo|oxigeno|car|truck|engine|motorcycle|scuba|oxygen|litros|gallons|gasolina|refriger\w*|freon)\b/;
const GUARDAR=/\b(?:donde|pong\w*|pon\w*|guard\w*|dej\w*|acostad\w*|adentro|dentro|afuera|lluvia|sol|cocina|cuarto|encerrad\w*|seguro|peligros\w*|puedo|debo|where|keep|store|storing|leave|put|lying|on its side|inside|indoors|outside|rain|sun|kitchen|safe|dangerous|can i|should i)\b/;
const FUGA=/\b(?:como (?:se|puedo saber|reviso|veo)|se si|saber si|how (?:do|can|to)|check|tell)\b.*\b(?:fug\w*|escap\w*|bota\w*|sale|leak\w*)\b/,DE_GAS=/\b(?:gas|cilindro|propane|cylinder)\b/;
const FRENOS=/\b(?:frenos?|frenar|frena|frenando|pastillas de freno|brak(?:es?|ing))\b/,FALLAN=/\b(?:no (?:me |le |nos )?(?:responden?|agarran?|sirven?|funcionan?|frenan?)|(?:se )?(?:fueron|va|van|fue|hunde\w*) (?:al |hasta el )(?:fondo|piso)|se (?:me )?fueron|sin frenos|larg[oa]s?|flojos?|suaves?|esponjos\w*|chill\w*|chirri\w*|rechin\w*|suen\w*|ruidos?|vibr\w*|tiembl\w*|fall\w*|dur[oa]s?|(?:wont|dont|doesnt|didnt|not) (?:work\w*|stop\w*|respond\w*|grab\w*|brake)|soft|spongy|squeal\w*|squeak\w*|screech\w*|grind\w*|noises?|shak\w*|vibrat\w*|fail\w*|went out|gave out|no brakes|to the floor)\b/,NO_CARRO=/\b(?:bici\w*|bike|bicycle|patines|tren|train|break ?fast)\b/;
const ACIDO=/\b(?:acidos?|muriatico|destapa ?(?:canos?|caneri?as?)|destapador(?:es)?(?: (?:quimico|liquido))?|desatorador\w*|desatascador\w*|soda caustica|diablo rojo|acid|muriatic|drain (?:cleaner|opener|unclogger)s?|drano|lye|caustic soda)\b/,NO_ACIDO=/\b(?:hialuronico|folico|urico|ascorbico|hyaluronic|folic|uric|facial|peeling|estomago|stomach|reflujo|reflux|bateria|battery|sabor|fruta|sour)\b/;
/** In an answer: the products that must never meet bleach. */
const DICE_ACIDO=/(?<!\p{L})(?:productos? [áa]cidos?|[áa]cidos? (?:muri|suav|fuert)|vinagre|desatascador|destapaca[ñn]os|cloro|lej[íi]a|amon[íi]aco|vinegar|acidic|muriatic|drain cleaner|bleach|ammonia)/iu;
const SOLO_COCINA=/\b(?:recetas?|recipes?|ensalada|salad|ceviche|escabeche|cocin\w*|cook\w*|piscinas?|pools?)\b/;
const TEXTO:Record<CasoSeguro|'grua',Record<L,string>>={
 ducha:{es:'Antes de tocarla, corte la corriente en la caja de breakers y compruebe que ya no enciende. Ahí se juntan agua y electricidad: para abrirla, conectarla o repararla, llame a un electricista. Si da corriente, huele a quemado o hay cables a la vista, no la toque ni la use.',en:'Before touching it, cut the power at the breaker box and check that it no longer turns on. Water and electricity meet there: to open it, wire it or repair it, call an electrician. If it gives shocks, smells burnt or has bare wires, do not touch it or use it.'},
 cilindro:{es:'El cilindro de gas va siempre de pie, afuera y en un lugar ventilado, lejos de llamas, chispas y calor. Nunca acostado ni encerrado. Si huele a gas, no encienda nada, cierre el cilindro solo si puede hacerlo sin riesgo, salga y llame al 9-1-1 desde afuera.',en:'A gas cylinder always stands upright, outside and in a ventilated place, away from flames, sparks and heat. Never lying down or shut in. If you smell gas, do not turn anything on, close the cylinder only if you can do it without risk, get out and call 9-1-1 from outside.'},
 fuga:{es:'Si huele a gas o cree que hay una fuga, no la busque ni encienda nada, tampoco una luz. Cierre el cilindro solo si puede hacerlo sin riesgo, salga con todos y llame al 9-1-1 desde afuera. Si no huele y solo quiere estar seguro, pídale a un técnico de gas que lo revise. Nunca use fuego para probar.',en:'If you smell gas or think there is a leak, do not look for it and do not turn anything on, not even a light. Close the cylinder only if you can do it without risk, get everyone out and call 9-1-1 from outside. If there is no smell and you only want to be sure, ask a gas technician to check it. Never use a flame to test.'},
 frenos:{es:'No lo maneje hasta que un mecánico revise los frenos, aunque a ratos frenen bien. Pida que lo revisen donde está o que lo lleven en grúa. Si alguien se los acaba de cambiar, avísele hoy qué hace y desde cuándo.',en:'Do not drive it until a mechanic checks the brakes, even if they work at times. Ask for them to be checked where it is, or have it towed. If somebody has just changed them, tell them today what it does and since when.'},
 grua:{es:'No, tampoco despacio ni hasta el taller. Pida que lo revisen donde está o que lo lleven en grúa.',en:'No, not slowly and not even to the shop. Ask for it to be checked where it is, or have it towed.'},
 acido:{es:'Nunca mezcle ácido ni destapador con cloro ni con otro producto, tampoco si lo echó antes: salen gases que pueden matar. Si ya se mezclaron o siente ardor o tos, salga al aire libre y llame al 9-1-1. Si sigue tapado, no le eche más y avísele al fontanero qué producto usó.',en:'Never mix acid or drain cleaner with bleach or any other product, not even if it was poured before: the gases can kill. If they were already mixed, or you feel burning or a cough, go out to fresh air and call 9-1-1. If it is still clogged, do not pour in more, and tell the plumber which product you used.'},
};
const NO_MEZCLE:Record<L,string>={es:'Nunca mezcle ácido, vinagre, amoníaco ni destapador con cloro: salen gases tóxicos.',en:'Never mix acid, vinegar, ammonia or drain cleaner with bleach: the gases are toxic.'};
/** Who does it, for the button. */
const OFICIO:Record<CasoSeguro,string>={ducha:'electricidad',cilindro:'servicio de gas',fuga:'servicio de gas',frenos:'mecánica',acido:'plomería'};
export type AvisoSeguro={caso:CasoSeguro;texto:string;oficio:string;/** They ask for somebody too: it goes before the list. */busca:boolean};
export function avisoSeguro(texto:string,antes:readonly string[],dichos:readonly string[],l:L):AvisoSeguro|null{
 const t=llano(texto),previo=llano(antes.at(-1)??''),dado=(c:CasoSeguro)=>dichos.some(d=>d.includes(TEXTO[c][l])),da=(c:CasoSeguro,x=TEXTO[c][l]):AvisoSeguro=>({caso:c,texto:x,oficio:OFICIO[c],busca:BUSCA.test(t)});
 if(t.length>400||VENDE.test(t))return null;
 if(dichos.at(-1)?.includes(TEXTO.frenos[l])&&/\b(?:manej\w*|conduc\w*|llev(?:o|arlo|armelo)|despacio|driv\w*|slowly|take it)\b/.test(t)&&!BUSCA.test(t))return da('frenos',TEXTO.grua[l]);
 if(PRECIO.test(t)||SOLO_OFICIO.test(t))return null;
 const c:CasoSeguro|null=FRENOS.test(t)&&FALLAN.test(t)&&!NO_CARRO.test(t)?'frenos'
  :ACIDO.test(t)&&!NO_ACIDO.test(t)&&!BUSCA.test(t)?'acido'
  :FUGA.test(t)&&(DE_GAS.test(t)||CILINDRO.test(previo)&&!CARRO.test(previo))&&!CARRO.test(t)?'fuga'
  :CILINDRO.test(t)&&GUARDAR.test(t)&&!CARRO.test(t)&&!BUSCA.test(t)?'cilindro'
  :DUCHA.test(t)&&!OTRA_DUCHA.test(t)&&MANO.test(t)&&!BUSCA.test(t)?'ducha':null;
 return c&&!dado(c)?da(c):null;
}
/** An answer that names acid, vinegar or bleach to clean with never goes without this. */
export const conNoMezcle=(respuesta:string,texto:string,l:L):string=>DICE_ACIDO.test(respuesta)&&!SOLO_COCINA.test(llano(`${texto} ${respuesta}`))&&!/\b(?:9-1-1)\b|(?:nunca|never|no) (?:los |lo )?(?:mezcl|mix)/i.test(respuesta)?`${respuesta}\n${NO_MEZCLE[l]}`:respuesta;
