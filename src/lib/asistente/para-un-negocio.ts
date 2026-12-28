import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {objetivoDe} from '@/lib/asistente/objetivo';

/**
 * WHAT IS LOOKED FOR, AND FOR WHOM. A message that names a kind of business often wants something else: a service FOR it («videos para mi
 * hotel»), something INSIDE it («the sink in my cafe»), premises or equipment to open one, a job in one, a table in one. The rules read the
 * parts of the sentence (thing + for/of/in + whose + business), never whole phrases. What is not certain keeps the way it had. Pure.
 */
/** Same letters and same length, so a position here is the same position in the text. */
export const llano=unaVezPorTexto((t:string)=>[...t.normalize('NFC')].map(c=>c.normalize('NFD')[0]!.toLowerCase()).join('').replace(/[’´`]/g,"'"));
const DE_COMIDA='restaurantes?|restaurants?|rest(?:a|)urant\\w{0,2}|sodas?|soditas?|cafeterias?|coffee ?shops?|pizzerias?|marisquerias?|heladerias?|panaderias?|pastelerias?|reposterias?|baker(?:y|ies)|bares|pubs?';
const LARGOS='sal(?:on|ones) de belleza|(?:beauty|hair|nail) salons?|locales comerciales|local comercial|(?:dental|vet|medical) clinics?|clinicas? (?:dental(?:es)?|veterinarias?|medicas?)|consultorios? (?:dental(?:es)?|medicos?|de \\w+)|talleres mecanicos|taller(?: mecanico| de \\w+)?|(?:repair|auto|body) shops?|hardware stores?|tiendas? de (?:\\w+ de )?\\w+|estudios? de (?:yoga|tatuajes?|danza|baile|pilates)|(?:yoga|dance|tattoo|pilates) studios?|car ?wash(?:es)?|barber ?shops?|(?:surf|pet|flower|gift|book|clothing|bike|shoe|coffee|candy|toy|jewelry) (?:shops?|stores?)';
const CORTOS=`${DE_COMIDA}|hoteles|hotels?|hotelitos?|hosteles|hostels?|hostal(?:es)?|cabinas|ferreterias?|farmacias?|pharmac(?:y|ies)|supermercados?|supermarkets?|minisupers?|pulperias?|pulpes?|abastecedores|veterinarias?|barberias?|spas?|gimnasios?|gyms?|lavacars?|tiendas?|stores?|boutiques?|clinicas?|clinics?|consultorios?|floristerias?|librerias?|carnicerias?|verdulerias?|joyerias?|opticas?|negocios?|negocitos?|emprendimientos?|empresas?|business(?:es)?|compan(?:y|ies|ias?)|shops?`;
/** These are also a drink, a bar of steel or a room: a business only with an article or an owner. */
const CON_DUENO='cafes?|bar|salon|super|local|academia|taller';
export const NEGOCIO=`(?:${LARGOS}|${CORTOS})`,SUYO="(?:mis?|nuestr[oa]s?|my|our)",DE_ALGUIEN="(?:un[oa]?s?|el|la|los|las|an?|the|algun[oa]?s?|some|any|su|sus|his|her|their)";
const ADJ='(?:(?:pequen[oa]s?|nuev[oa]s?|gran|small|new|little|big|local|busy|tiny|own|propi[oa]) )?',ADJ_TRAS='(?: (?:pequen[oa]s?|nuev[oa]s?|propi[oa]s?|grandes?|familiar(?:es)?|artesanal(?:es)?)(?![\\w]))?';
const COSA_DEL_NEGOCIO=`(?:(?:(?:el|la|los|las|the|unos|unas) )?(?:personal|empleados?|cocina|bano|banos|cuartos|habitaciones|bodega|entrada|fachada|areas? verdes?|lobby|staff|employees|kitchen|bathrooms?|rooms|lobby of|front) (?:del?|of|at|in|en)(?: ${SUYO}| ${DE_ALGUIEN})? ${ADJ})`;
const NOMBRE_DEL=`(?:${SUYO} ${ADJ}(?:${NEGOCIO}|${CON_DUENO})|${COSA_DEL_NEGOCIO}?(?:${DE_ALGUIEN} ${ADJ}(?:${NEGOCIO}|${CON_DUENO})|${ADJ}${NEGOCIO}))(?![\\w])${ADJ_TRAS}(?:'s)?`;
/** «para mi hotel», «de la soda», «en una veterinaria», «del local». */
const REL=new RegExp(`(?<![\\w])(para|pa|for|del?|of|from|en|in|at|al?|to)\\s+(?:(?:abrir|poner|montar|open|start) )?(${NOMBRE_DEL})(?: (?:kitchen|lobby|bathroom))?`,'g');
/** «Remodelar un consultorio», «fumigar la soda», «paint our shop»: the business is what gets the work. */
const DIRECTO=new RegExp(`(?<![\\w])((?:pint|remodel|limpi|fumig|decor|rotul|asegur|constru|repar|arregl|promocion|anunci|asesor)\\w*|paint(?:ing)?|clean(?:ing)?|remodel(?:ing)?|fumigat\\w*|renovat\\w*|promot\\w*|insur\\w*|decorat\\w*) (${NOMBRE_DEL})`,'g');
/** «Restaurant near a hotel»: the second one only says where. */
const AL_LADO=new RegExp(`(?<![\\w])(?:near|next to|close to|cerca del?|junto al?|frente al?|a la par del?) ${NOMBRE_DEL}`);
const HAY=new RegExp(`(?<![\\w])(?:${NEGOCIO}|${SUYO} (?:${CON_DUENO})|(?:un|el|a|the|del|al) (?:${CON_DUENO}))(?![\\w])`);
export const hayNegocio=(t:string)=>HAY.test(llano(t));
/** Who works on premises: with them «en una veterinaria» is where the work is, not what is looked for. */
export const EN_EL_SITIO=new Set(('plomeria electricidad electricidad_industrial pintura carpinteria ebanisteria techos pisos impermeabilizacion fumigacion control_plagas cerrajeria aire_acondicionado refrigeracion calentadores bombas_agua ventanas_puertas vidrieria soldadura herreria gypsum servicio_gas instalacion_y_certificacion_de_red_de_gl reparacion_electrodomesticos reparacion_computadoras reparacion_impresoras '
 +'reparacion_de_plantas_electricas cortinas_y_persianas electromecanica jardineria paisajismo limpieza limpieza_oficinas limpieza_piscinas limpieza_post_construccion limpieza_de_tanques_septicos desinfeccion lavado_alfombras lavado_muebles lavanderia construccion maestro_obras remodelacion ingenieria_civil ingenieria_electrica ingenieria_mecanica ingenieria_industrial arquitectura topografia '
 +'sistemas_contra_incendio mantenimiento_de_extintores camaras_seguridad guardas_seguridad alarmas monitoreo_alarmas cctv control_acceso redes_internet soporte_tecnico desarrollo_web contabilidad auditoria asesoria_tributaria legal consultoria recursos_humanos capacitacion_empresarial marketing_digital publicidad diseno_grafico produccion_video fotografia traduccion rotulacion muralismo '
 +'drenajes_y_alcantarillados portones_electricos domotica pulido_de_concreto microcemento instalaciones_y_armado_de_muebles tapiceria gestoria_tramites corredor_seguros instalacion_de_canoas ascensores_y_escaleras_electricas cesped_sintetico mensajeria').split(' '));
/** Something is broken: the message is about the thing and not about the place it is in. */
const FALLA=/\b(?:no (?:me |nos )?(?:sirven?|funcionan?|enfrian?|calientan?|cierran?|abren?|prenden?|encienden?|llega|sale|carga)|gote\w*|filtr\w+|tap(?:o|ad[oa]s?|aron)|quebr\w*|dan(?:o|ad[oa]s?|aron)|jodi\w*|malograd\w*|despeg\w*|desprend\w*|parpade\w*|suena\w*|se (?:fue|cayo|rompio|pego)|rot[oa]s?|leak\w*|broke\w*|stopped|fell|clogged|not work\w*|(?:does|wont|doesn)\W?\w* (?:work|close|open|turn)|flicker\w*|crack\w*|busted)\b/;
/** What a customer goes to such a place for: the place stays. */
const DEL_CLIENTE=/\b(?:com(?:er|ida)|almorz\w*|cen(?:ar|a)|desayun\w*|almuerzo|tomar|hosped\w*|dormir|noches?|reserv\w*|apart(?:ar|e)|cita|cupo|eat\w*|dinner|lunch|breakfast|drinks?|stay\w*|book\w*|appointment|table for|mesa para)\b/;
/** «Fotos de restaurantes», «el horario de la farmacia», «el teléfono del hotel»: what is seen of a place (condiciones.ts). */
const SE_VE=/(?<![\w])(?:fotos?|imagenes|menus?|horarios?|hours|precios?|prices?|resenas?|reviews?|telefonos?|numeros?|phone|whatsapp|direccion|ubicacion|address|location|nombres?|names?|lista|list|duen[oa]s?|owners?|promocion\w*|descuentos?|deals?|parqueos?|parking|tipos?|kinds?|catalogo|recomend\w*)(?: (?:y|and) \w+)? $/;
/** What comes before the business when it is what they look for. */
const PIDE="(?:(?:hola|buenas|buenos dias|mae|please|por favor|busco|buscamos|ocupo|ocupamos|necesito|necesitamos|quiero|queremos|quisiera|hay|algun[oa]?|un[oa]?s?|el|la|los|las|an?|the|i|im|we|need|want|looking for|find|is there|any|some|donde|where|que|me|recomiend\\w+|buen[oa]s?|good|nice|best|mejor(?:es)?|barat[oa]s?|cheap) )*";
const CABEZA=new RegExp(`^${PIDE}(${NEGOCIO}|cafes?|bar)((?: (?:barat[oa]s?|economic[oa]s?|bonit[oa]s?|cheap|nice|good|buen[oa]s?|familiar(?:es)?))?)\\s+(?:(?:que|q|k|with|con|y con|that|which)(?: (?:teng\\w*|tien\\w*|has|have|tuvier\\w*|sea|hay\\w*|is))?|has|have)\\s+`);
const SITIO=/\s(?:en|in|near|cerca|por|around|at)\s(?!(?:vivo|linea|familia|front|pareja)\b)|[.?!;]/;
/** What they tell of the past (a résumé), or who a document is for: nothing is looked for. */
const CUENTA=/\b(?:trabaje|remember|recuerdo|(?:me|no) acuerdo|fui|estuve|fueron|hice|\d+ (?:anos?|years?)(?! nuev)|i worked|worked (?:at|in|as)|i was an?)\b|^\W*(?:es|era|seria|it is|it was|its|it's) (?:para|for)\b/;
/** One message is read many times in the same answer. */
const cache=new Map<string,string>();
/** What is left without each business is read in full, and that asks this again. A message names one or two; one that repeats «tienda de a»
 *  fifteen times would never end. */
const MAX_LECTURAS=3;let dentro=0,lecturas=0;
/** The message without the business it is for or in; the same text when the business is what they look for. */
export function sinElNegocio(text:string):string{
 if(text.length>400||CUENTA.test(llano(text)))return text;
 const ya=cache.get(text);if(ya!==undefined)return ya;
 if(!dentro)lecturas=0;
 if(lecturas>MAX_LECTURAS)return text;
 // Set first: reading what is left asks this again.
 cache.set(text,text);if(cache.size>60)cache.delete(cache.keys().next().value!);
 dentro++;
 try{
  const r=quitar(text);
  // Cut short inside another message: read again when it comes alone.
  if(dentro>1&&lecturas>MAX_LECTURAS)cache.delete(text);else cache.set(text,r);
  return r;
 }finally{dentro--;}
}
/** «Hotel con piscina», «restaurante que acepte sinpe»: the list is not filtered by that, and the answer says so. */
export const pideDetalle=(text:string)=>CABEZA.test(llano(text))&&sinElNegocio(text)!==text;
/** «Remodelar mi casa para poner una soda»: that trade, and not how to list the soda. */
export const esUnServicioPara=(text:string)=>{const q=sinElNegocio(text),o=q===text?null:objetivoDe(q);return !!o?.servicio&&EN_EL_SITIO.has(o.servicio);};
function quitar(text:string):string{
 const t=llano(text);if(t.length!==text.length||!HAY.test(t)&&!new RegExp(`(?<![\\w])${SUYO} (?:${CON_DUENO})(?![\\w])`).test(t))return text;
 // The place itself, with something it has: «hotel con piscina», «gym with a sauna». What it has is not a trade.
 const m=CABEZA.exec(t);
 if(m){
  const desde=m[0].length,cola=t.slice(desde),fin=SITIO.exec(` ${cola}`),hasta=fin?desde+fin.index-1:t.length,tiene=text.slice(desde,Math.max(desde,hasta));
  const o=objetivoDe(tiene),suya=objetivoDe(m[1]!);
  if(!o||!suya||o.pagina&&o.pagina.section===suya.pagina?.section||hasta<=desde)return text;
  const i=m[0].search(new RegExp(`${m[1]!.replace(/[()?]/g,'')}`))+m[1]!.length+m[2]!.length;
  return `${text.slice(0,i)}${text.slice(hasta)}`.trim();
 }
 const lado=AL_LADO.exec(t);
 if(lado&&++lecturas<=MAX_LECTURAS){const queda=`${text.slice(0,lado.index)}${text.slice(lado.index+lado[0].length)}`.replace(/\s+/g,' ').trim();if(objetivoDe(queda))return queda;}
 // Cleaning a shop or an office has its own category (objetivo.ts): the place says which.
 if(/\b(?:limpi\w*|aseo|clean(?:ing)?|cleaner)\b.{0,14}\b(?:local(?:es)? comercial(?:es)?|tiendas?|negocio|empresa|mi local|shop|store|business|company)\b/.test(t))return text;
 for(const re of [REL,DIRECTO]){
  re.lastIndex=0;
  for(const x of t.matchAll(re)){
   const directo=re===DIRECTO,i=directo?x.index+x[1]!.length:x.index,fin=x.index+x[0].length,antes=t.slice(0,i).replace(/\s*$/,' '),rel=directo?'para':x[1]!;
   if(!/\p{L}{2}/u.test(antes))continue;
   const suyo=new RegExp(`(?<![\\w])${SUYO} `).test(x[2]!);
   // «Quien le hace la página a una veterinaria»: done to it, with «le». «Cerca a un hotel» is only where.
   const seLoHacen=/^(?:a|al)$/.test(rel)&&/(?<![\w])les? (?!llev(?!\w* (?:la |las |los )?(?:contabilidad|conta|cuentas|libros|planillas?|facturacion|impuestos)))\w/.test(antes);
   if(!suyo&&SE_VE.test(antes)||/^(?:a|al|to)$/.test(rel)&&!suyo&&!directo&&!seLoHacen)continue;
   const queda=`${text.slice(0,i)} ${text.slice(fin)}`.replace(/\s+/g,' ').replace(/ ([,.?!])/g,'$1').trim(),q=llano(queda);
   if(!/[a-z]{3}/.test(q.replace(new RegExp(`^${PIDE}`),'')))continue;
   if(!suyo&&DEL_CLIENTE.test(q))continue;
   if(++lecturas>MAX_LECTURAS)return text;
   const o=objetivoDe(queda),sitio=!!o?.servicio&&EN_EL_SITIO.has(o.servicio);
   if(sitio||suyo&&(o||rel==='para'||rel==='for'||FALLA.test(q))||/^(?:para|pa|for)$/.test(rel)&&!directo||!directo&&FALLA.test(q)&&!!antes.trim())return queda;
  }
 }
 // «Restaurant kitchen hood needs cleaning»: in English the business goes first.
 const en=new RegExp(`(?<![\\w])(${NEGOCIO}) (?=(?:kitchen|lobby|equipment|sign|website|floor|roof|walls?|pool|hood|fridges?|menu design|accounting|bookkeeping|cleaning|laundry|uniforms?|logo)\\b)`).exec(t);
 if(en){const queda=`${text.slice(0,en.index)}${text.slice(en.index+en[0].length)}`.trim(),o=objetivoDe(queda);if(o?.servicio&&EN_EL_SITIO.has(o.servicio))return queda;}
 return text;
}
