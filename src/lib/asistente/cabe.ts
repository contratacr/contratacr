import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {getCategoryLabel} from '@/lib/data/categories';
import {lugarSolo} from '@/lib/asistente/completar';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';

/**
 * DOES THAT CATEGORY DO WHAT THEY ASK FOR (25-Dec-2026, round 45). A list or a price is only given when the ACTION and the THING fit the category,
 * whoever chose it (rules, model or the memory of the chat): a piano to be tuned is not a music class, a broken surfboard is not a spa nor a
 * bicycle shop, and the price of a class is not the price of the tuning. One gate before every list and every price. Pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
export type Hacer='reparar'|'alquilar'|'comprar';
const HACER:[Hacer,RegExp][]=[
 // «Afinar» also of a piano; «restaurante» is not «restaurar».
 ['reparar',/\b(?:repar(?!ti)\w*|repair\w*|arregl(?:ar|a|e|en|an|o|arl\w+|em\w+)|fix(?:ed|es|ing)?|afin(?:ar|a|e|en|an|arl\w+|ador\w*|acion)|tun(?:e|ed|er|ing)(?! (?:in|into)\b)|restaur(?:ar|a|e|en|arl\w+|acion)|restor(?:e|es|ing|ation)|refurbish\w*|restring\w*|encord\w+|(?:se (?:me |le |nos )?)?(?:quebr|rompi|dan)(?:o|aron|ad[oa]s?|ado)|broke|broken|snapped|cracked)\b/],
 // Looked for, not lived in: «the flat I rent», «a rental car with a flat tyre» rent nothing.
 ['alquilar',/\b(?:(?:donde|quien|alguien que|quiero|queria|quisiera|necesito|necesitamos|ocupo|ocupamos|busco|puedo|para|a|y) (?:\w+ ){0,3}?(?:alquil|rent)(?:ar|e|en|an|arl\w+)|donde (?:\w+ ){0,2}(?:alquilo|rento)|alquilad[oa]s?|se alquilan?|en alquiler|(?:where|who|can|could|to|want|need|looking|anyone|someone|somebody) (?:\w+ ){0,3}?rent(?! (?:is|was|this|my)\b)|for rent|to rent|renting)\b/],
 ['comprar',/\b(?:compr(?:ar|o|arl\w+|amos)|venden|vendan|se venden?|en venta|buy|buying|sells?|for sale)\b/],
];
export const queHacer=(text:string):Set<Hacer>=>{const t=fold(text);return new Set(HACER.filter(([,r])=>r.test(t)).map(([h])=>h));};
const CLASES=/^(?:Clases de |Entrenamiento (?!canino)|Escuelas?|Colegios|Universidades|Centros educativos|Kinder|Tutorias|Capacitacion|Preparacion universitaria|Academias|Coaching|Yoga)/;
const SON_CLASES=/\b(?:clases?|lecci\w*|lessons?|class(?:es)?|aprend\w*|learn\w*|ensen\w*|teach\w*|profes?\w*|cursos?|courses?|coach|entrena\w*|train\w*|instructor\w*|tutor\w*|escuela|academia|school)\b/;
/** Where one goes to be, eat, move or be looked after: nothing is repaired nor rented there. */
const SE_VISITA=/^(?:Gimnasios?|CrossFit|Artes marciales|Centros deportivos|Spa|Aguas termales|Atracciones|Playas|Parques|Volcanes|Cataratas|Miradores|Cuevas|Balnearios|Zoologicos|Museos|Galerias|Restaurantes|Sodas|Cafeterias|Bares|Pubs|Masajes|Bronceado)/;
const ALQUILA=/^(?:Alquiler|Bienes raices|Casas y apartamentos|Hospedaje|Hotel|Cabina|Hostel|Hostal|Airbnb|Moteles|Lugares para acampar|Transporte|DJ|Sistemas de audio|Venta de|Organizacion|Decoracion|Tiendas?|Moda|Operador|Tours|Agencia|Fletes|Mudanzas|Articulos|Deportes|Pesca|Ferreterias|Construccion|Maestro|Maquinaria|Equipo medico|Catering|Animacion|Produccion|Audio|Floristeria|Costura)/;
/** Categories of one thing only: that thing has to be in what they said. */
const DE_UNA_COSA:[RegExp,RegExp][]=[
 [/^(?:Mecanica de bicicletas|Accesorios para bicicletas|Tiendas de bicicletas)/,/\b(?:bicis?|bicicletas?|bikes?|ebikes?|bicycles?|cicl\w+|cycl\w+|mtb|scooters?|patinetas?|monopatin\w*)\b/],
 [/^(?:Zapateria|Reparacion de (?:zapatos|calzado)|Calzado|Venta de calzado)/,/\b(?:zapat\w*|calzado|botas?|botines?|tenis|sandalias?|tacon(?:es)?|suelas?|plantillas?|cueros?|bolsos?|carteras?|fajas?|cinturon(?:es)?|valijas?|maletas?|mochilas?|billeteras?|monturas?|albardas?|shoes?|boots?|sneakers?|sandals?|heels?|soles?|leather|bags?|purses?|handbags?|belts?|luggage|suitcases?|backpacks?|wallets?|saddles?|cobblers?|cierres?|zippers?)\b/],
 [/^Relojeria/,/\b(?:reloj\w*|watch\w*|clocks?|pulseras?|joyas?|jewel\w*|pilas?|batter\w*)\b/],
 [/^(?:Mecanica de motos|Talleres de motos)/,/\b(?:motos?|motociclet\w*|motorcycles?|motorbikes?|scooters?|cuadraciclos?|atvs?|quads?|mopeds?|vespas?)\b/],
 [/^(?:Alquiler de vehiculos|Alquiler de carros)/,/\b(?:carros?|autos?|vehiculos?|cars?|vehicles?|motos?|motorcycles?|scooters?|suv|4x4|vans?|busetas?|microbus\w*|buses|bus|camion\w*|trucks?|pick ?ups?|jeeps?|rent a car|cuadraciclos?|atvs?|quads?|golf carts?|limusinas?|limos?|limousines?|automovil\w*|sedan|convertible|wheels|manejar|drive|driving)\b/],
];
const QUITAR_TATUAJE=/\b(?:quit\w*|borr\w*|elimin\w*|remov\w*|get rid of|erase|laser) (?:\w+ ){0,3}(?:tatuajes?|tattoos?)\b|\b(?:tatuajes?|tattoos?) (?:\w+ ){0,2}(?:remov\w*|off|quitar\w*|borrar\w*|laser)\b/;
/** What is sprayed is a pest: these are caught and taken away by others. */
const NO_SE_FUMIGA=/\b(?:culebras?|serpientes?|snakes?|murcielagos?|mapaches?|raccoons?|iguanas?|cocodrilos?|crocodiles?|monkeys?|zorros? pelon(?:es)?|zorrillos?|possums?)\b/;
/** They want them alive: spraying is the opposite. */
export const SIN_MATAR=/\b(?:(?:no|sin) (?:(?:las?|los?|quiero|queremos|quisiera|hay que|que|q|me) ){0,4}(?:matar\w*|maten)|(?:dont|do not|without|not|rather not|didnt) (?:\w+ ){0,3}(?:kill|killing|harm|harming)|(?:rescat|reubic|salv)(?:ar|e|en)(?:l[oa]s?)?|relocat\w*|humanely|(?:sacar|llevar)(?:las|los|se las|se los) viv[oa]s)\b/;
/** The category by its Spanish name, whatever the way it was named. */
const llano=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'');
export const nombreDe=(que:string):string=>{const id=getCategoryLabel(que,'es');return llano(id!==que?id:(objetivoDe(que,'es')??objetivoDe(que,'en'))?.etiqueta.es??que);};
const nombrada=(text:string,l:'es'|'en')=>{const o=objetivoDe(text,l);return o?llano(o.etiqueta.es):null;};

/** The message that need comes from: this one, or the one before that named it when this one only adds something. */
function deDonde(que:string,text:string,antes:readonly string[],l:'es'|'en'):string{
 if(certezaDe(text,l)||queHacer(text).size)return text;
 const z=lugarEnFrase(text),corto=!!lugarSolo(text,l)||!!z||fold(text).split(' ').length<=8;if(!corto)return text;
 const suyo=antes.findLast(x=>nombrada(x,l)===que&&(certezaDe(x,l)||queHacer(x).size));
 return suyo??(lugarSolo(text,l)?antes.at(-1)??text:text);
}
/** `trabajo`: what has to be done as the reader of categories wrote it; it only counts against, never in favour. */
export function cabe(que:string,text:string,antes:readonly string[],l:'es'|'en',trabajo=''):boolean{
 const cat=nombreDe(que),dice=deDonde(cat,text,antes,l),t=fold(dice),hacer=queHacer(dice);
 // They asked for it by its name, and for nothing to be done to a thing.
 const porNombre=nombrada(dice,l)===cat&&certezaDe(dice,l)==='segura';
 if(/^Fumigacion/.test(cat)&&SIN_MATAR.test(fold([...antes.slice(-2),text].join(' '))))return false;
 if(porNombre&&!hacer.size)return true;
 if(CLASES.test(cat)&&(hacer.size||!SON_CLASES.test(t)&&!porNombre&&queHacer(trabajo).has('reparar'))&&!SON_CLASES.test(t))return false;
 if(SE_VISITA.test(cat)&&(!porNombre||/* «Reparación de motoguadañas» was read as the name of a spa. */hacer.has('reparar'))&&!t.includes(fold(cat).split(' ')[0].replace(/e?s$/,''))&&(hacer.has('reparar')||hacer.has('alquilar')))return false;
 if(hacer.has('alquilar')&&!porNombre&&!hacer.has('comprar')&&!ALQUILA.test(cat))return false;
 if(/^(?:Fumigacion|Limpieza)/.test(cat)&&!porNombre&&NO_SE_FUMIGA.test(t))return false;
 // Taken off with a laser by a doctor, not at the hairdresser.
 if(/^(?:Belleza|Salones|Barberia|Peluqueria|Unas|Maquillaje|Cejas|Tatuajes)/.test(cat)&&QUITAR_TATUAJE.test(fold([...antes.slice(-3),text].join(' ')))&&!porNombre)return false;
 const cosa=porNombre?null:DE_UNA_COSA.find(([c])=>c.test(cat))?.[1];
 return !cosa||cosa.test(fold([...antes.slice(-4),text].join(' ')));
}
