import {unaVezPorTexto,unaVezConTodo} from '@/lib/asistente/una-vez';
import {sinCondiciones} from '@/lib/asistente/condiciones';
import {ALL_CATEGORIES,getAllCategories,getCategoryLabel,getCustomCategories,normalizeText,resolveStrongCategoryIntent,versionDelCatalogo} from '@/lib/data/categories';
import {VERTICAL_VOCABULARY,type DirectoryVertical} from '@/lib/directory/vertical-vocabulary';
import {CATEGORY_TREE} from '@/lib/directory/category-tree';
import {TREE_SECTIONS,headingRows,placeRowHref,placeRowLabel,treeServicePlace,type Bilingual,isMixedSection,mainRowOf,SECTION_LABELS,type TreeRow} from '@/lib/directory/group-tree';
import {placeOfWord} from '@/lib/search/named-place';
import {PLACE_SUBCATEGORIES} from '@/lib/directory/place-subcategories';
import {LEGACY_BUSINESS_CATEGORIES,businessIdsForView,businessLinksForCategory} from '@/lib/directory/service-business-sections';
import {SERVICE_ID_ALIASES,canonicalServiceId} from '@/lib/data/service-id-aliases';
import {SERVICE_SEARCH_ALIASES} from '@/lib/data/service-search-aliases';

/**
 * What the person needs → ONE category (docs/asistente/plan.md, «Una sola búsqueda»). People only know categories: whether the
 * ones listed there are professionals or businesses is ours to know, so an objective carries both sides (`servicio` for the
 * profiles, `vistas` for the places) and one name. The words come from the data the site already keeps (catalogue names and
 * keywords, the category tree, the section vocabulary); only Costa Rican sayings that are in none of them are listed here.
 * Pure: no server, network or model.
 */
export type Vista={section:string;filtro:Record<string,string>;/** Only places whose own text names this service (a hardware store for plumbing). */texto?:string};
export type Objetivo={servicio:string|null;vistas:Vista[];etiqueta:Bilingual;/** Page with all of them. */pagina:{section:string;query:string}|null};

const fold=unaVezPorTexto((t:string)=>normalizeText(t).replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim());
/** Plural and gender endings off: «ferreterías» = «ferretería», «plomera» = «plomero». A word of four letters keeps its vowel:
 *  «mesa» is not «mes» and «tala» is not «tal». */
/** Also small forms: «perrito» = «perro». */
/** «Renta» is a tax and «rent» is not; «termita» is not a small form of «term». */
const raiz=(w:string)=>w.length<4||w==='renta'?w:/^termitas?$/.test(w)?'termit':w.replace(/(?<=.{4})it([oa]s?)$/,'$1').replace(/(?<=[^aeiou])es$/,'').replace(/s$/,'').replace(/(?<=.{3}[^e])[oa]$/,'');
/** «Uñas» keeps its ñ (it is not the article «unas»); without the ñ it counts when nothing follows it but a place. */
const conUnas=(t:string)=>t.replace(/u(?:ñ|n\u0303)as?/gi,'unhas').replace(/(^|\b(?:de|hacer|hacerme|ponerme|para|busco|ocupo)\s+|^\s*)unas(?=\s*$|\s+(?:en|acrilicas|acrílicas|por|cerca)\b)/gi,'$1unhas');
/** «Book me a flight» is not about books, and moving boxes are not a boxing gym. */
const sinReserva=(t:string)=>t.replace(/\bboxes\b/gi,'cartons').replace(/(\b(?:we|i|you|they|to|let'?s|will|can|us|he|she|and)\s+)split\b/gi,'$1shared').replace(/\bbook(?=\s+(?:me|us|an?|my|the|it|him|her|them)\b)/gi,'reserve');
/** Articles and «my» change nothing: «bañar un perrito», «bañar al perro» and «bañar a mi perro» are the same need. «A/C» keeps its a. */
const ARTICULO=/^(?:a|al|el|la|los|las|un|una|unos|unas|mi|mis|su|sus|the|an|my|our)$/;
const sinArticulos=(w:string[])=>{const r=w.filter((x,i)=>!ARTICULO.test(x)||x==='a'&&w[i+1]==='c');return r.length?r:w;};
const clave=unaVezPorTexto((t:string)=>sinArticulos(fold(conUnas(t)).replace(/\bstores?\b/g,'shop').replace(/\bcall centers?\b/g,'callcenter').replace(/\bdel\b/g,'de').split(' ').filter(Boolean)).map(raiz).join(' '),200);

/** Sayings that no list of the site has. A service id, or `section?filter` of the category tree. */
const DICHOS:Record<string,string[]>={
 aire_acondicionado:['ac','aire','aires','a c','minisplit','split','ac repair','air conditioner','air conditioning','clima'],
 plomeria:['plomeria','tubo','bota agua','botando agua','se sale el agua','water leak','leak detection','pipe','fontanero','fontaneria','fuga','fuga de agua','tuberia','tubo roto','grifo','faucet','leaking faucet','caneria','desatorar','destaquear','inodoro','lavatorio','plumber','leaking pipe','clogged drain','toilet'],
 electricidad:['se fue la luz','no hay luz','luz parpadea','lights flicker','electricista','corto circuito','cortocircuito','abanico','abanico de techo','ventilador de techo','ceiling fan','instalar lampara','instalar lamparas','apagador','apagadores','breaker','tomacorriente','enchufe','sin luz','electrician','power outlet','wiring'],
 mecanica:['clutch','embrague','tubo de escape','mufla','muffler','exhaust pipe','mecanico','arreglar el carro','cambio de aceite','cambiar el aceite','aceite del carro','frenos','brakes','brake pads','fix the brakes','oil change','mecanico de motos','taller de motos','mechanic','car repair','fix my car','motorcycle repair'],
 cambio_llantas:['llanta','pinchazo','ponchado','flat tire','tires'],
 hojalateria:['enderezado','enderezar','chapista','pintura de carro','choque','body shop'],
 grua:['remolque','tow truck','towing'],
 gypsum:['cielo raso','cielorraso','durock','tablayeso','drywall'],
 limpieza:['limpieza','cleaning','servicio de limpieza','cleaning service','limpieza de airbnb','airbnb cleaning','muchacha','empleada domestica','domestica','limpiar la casa','limpiar mi casa','limpie la casa','aseo','house cleaning','cleaning lady','clean my house','housekeeper','maid','cleaner'],
 jardineria:['zacate','chapear','chapee','chapea','chapia','chapie','jardin','cortar el zacate','gardener','gardening','lawn','mow'],
 legal:['abogado','divorcio','pension alimentaria','lawyer','attorney'],
 notaria:['escritura','traspaso','notary','constituir una sociedad','crear una sociedad','abrir una sociedad','hacer una sociedad','formar una sociedad','inscribir una sociedad','set up a company','setting up a company','open a company','register a company','incorporate a company'],
 topografia:['topografo','surveyor','land surveyor','plano catastrado','medir un terreno','medir un lote'],
 enfermeria:['enfermera','enfermero','nurse','home nurse'],
 pestanas:['laminado de cejas','brow lamination'],
 depilacion:['depilacion de ceja','perfilado de ceja','sacar ceja','sacarse ceja','sacarme ceja','eyebrow wax','eyebrow waxing','eyebrow threading','depilacion de axila','depilacion con cera','waxing','bikini wax','laser hair removal'],
 medicina_domicilio:['doctor','medico','medico a domicilio','physician'],
 odontologia:['dentista','muela','calza','dentist','diente','tooth','teeth','toothache','dental crown','tooth crown','crown fell','corona dental','corona de diente','root canal','endodoncia','tratamiento de nervio','dental filling','resina dental','blanqueamiento dental','teeth whitening','implante dental','dental implant','cordal','cordales','wisdom tooth','wisdom teeth'],
 medico_especialista:['oftalmologo','oftalmologa','ophthalmologist',/* Round 93: where Oftalmología is not approved yet; there it is of that one (below). */'oculista','oculistas','eye doctor','eye surgeon','medico de ojos','medico de los ojos','doctor de los ojos','especialista en ojos','cirugia de cataratas','operacion de cataratas','operar cataratas','operarme de cataratas','operar de cataratas','cataract surgery','dermatologist','gynecologist',/* Round 72: the guide has their prices. */'urologo','urologa','urologist','otorrino','otorrinolaringologo','otorrinolaringologa','ent doctor','ear nose and throat','otolaryngologist','ortopedista','orthopedist','orthopedic','traumatologo','traumatologa','neurologo','neurologa','neurologist','gastroenterologo','gastroenterologa','gastroenterologist','un gastro','al gastro','endocrinologo','endocrinologa','endocrinologist','colonoscopia','colonoscopy','gastroscopia','gastroscopy','endoscopia','endoscopy','vasectomia','vasectomy'],
 cardiologia:['cardiologo','cardiologa','cardiologist'],
 psicologia:['psicologo','ansiedad','psychologist','therapist'],
 carpinteria:['carpintero','armar muebles','arme muebles','furniture assembly','mueblero','mueble de cocina','crown molding','carpenter'],
 pintura:['quien pinta','la pintada','una pintada','pintada de','me pinten','me pinte','pinten la casa','pinte la casa','pintarme','paint','pintor','pintar','house painter','painter','paint my house'],
 cerrajeria:['lock doesnt work','lock doesn t work','lock does not work','lock is broken','broken lock','door lock','cerrajero','llave','chapa','cerradura','locksmith','locked out'],
 reparacion_electrodomesticos:['refri','oven','stove','horno electrico','refrigeradora','lavadora','secadora','microondas','cocina electrica','tele','televisor','smart tv','appliance repair','washing machine','fridge','electrodomestico'],
 reparacion_computadoras:['compu','computadora','laptop','portatil','pc','computer repair','computer','my computer'],
 reparacion_celulares:['cel','celular','bateria de telefono','bateria de celular','phone battery','telefono quebrado','pantalla del cel','pantalla del celular','pantalla del telefono','pantalla de mi telefono','pantalla de mi celular','pantalla de mi cel','pantalla de samsung','pantalla de xiaomi','pantalla de huawei','pantalla de motorola','samsung screen','iphone','phone repair','phone screen'],
 transporte_privado:['chofer','taxi','pirata','que me lleve','taxi al aeropuerto','taxi to the airport','ride to the airport','ride from the airport','taxi from the airport','airport transfer','airport pickup','transporte del aeropuerto','taxi del aeropuerto','transporte desde el aeropuerto','transporte al aeropuerto','llevar al aeropuerto','airport shuttle','driver','shuttle'],
 mudanzas:['pasarme de casa','pasando de casa','paso de casa','pasarnos de casa','cambio de casa','cambiarme de casa','mudarme','mudarnos','me mudo','nos mudamos','im moving','i am moving','moving to a new house','moving house','trasteo','pasteo','mudar','movers','moving company','move my furniture','mover muebles','movers'],
 fletes:['flete','acarreo','camion'],
 fumigacion:['fumigar','ants in my kitchen','ants all over','full of ants','ants in the house','ants everywhere','hormigas en la cocina','lleno de hormigas','llena de hormigas','plaga de hormigas','fumigador','cucaracha','comejen','termita','chinche','plaga','raton','pest control','cockroaches','termites','avispa','avispero','panal de avispas','murcielago','wasp','wasps','wasp nest','hornet nest','bats in the attic','bats in my roof'],
 techos:['techo','gotera','canoa','zinc','roof','roofer','roof is leaking','leaking roof'],
 herreria:['porton','verja','reja','herrero'],
 soldadura:['soldador','soldar','welder'],
 cuidado_infantil:['ninera','cuidar nino','cuidar a mis hijos','cuidar a mi hijo','cuidar bebe','cuidar al bebe','cuida al bebe','cuide al bebe','cuidar a mi bebe','cuide a mi bebe','cuida a mi bebe','cuide a mis hijos','cuide a mi hijo','watch my kids','watch my baby','cuido de nino','babysitter','nanny'],
 cuidado_adultos:['cuidadora','adulto mayor','take care of him','take care of my husband','take care of my wife','take care of my mom','take care of my dad','take care of my mother','take care of my father','cuide a mi mama','cuide a mi papa','cuide a mi abuela','cuide a mi abuelo','cuidar a mi mama','cuidar a mi papa','cuidar a mi abuela','cuidar a mi abuelo','cuidar a mi abuelita','cuidar a mi abuelito','cuidar a un adulto','caregiver','elder care'],
 idiomas:['ingles','clases de ingles','profe de ingles','spanish classes','spanish lessons','english classes'],
 matematicas:['mate','matematica','fisica','quimica','math','math tutor'],
 // A site without that category: the tutors.
 tutorias:['mate','matematica','math','math tutor','tutor','tutoria','profe','clases particulares','repaso'],
 cuido_mascotas:['paseador','pasear al perro','pasear a mi perro','cuidar al perro','cuidar a mi perro','cuide a mi perro','cuida a mi perro','cuide al perro','cuidar a mi gato','cuide a mi gato','dog walker','walk my dog','pet sitter'],
 peluqueria_canina:['banar al perro','banar a mi perro','grooming','peluqueria para perro','dog groomer','pet grooming'],
 unhas:['uñas acrilicas','manicure','pedicure','acrilica','nail salon','nail','uñas','gelx','gel x'],
 maestro_obras:['maestro de obra'],
 construccion:['albanil','contratista','construir','tapia','chorrear','chorrea','contrapiso','builder','contractor'],
 remodelacion:['remodelar','remodel','renovation'],
 limpieza_piscinas:['piscina','picina','pool cleaning','pool'],
 contabilidad:['contador','declaracion','hacienda','planilla','accountant','bookkeeper'],
 fotografia:['fotografo','photographer'],
 fotografia_eventos:['fotografo de boda','fotografo para boda','fotografo para quinceano','fotografo para quince ano','wedding photographer'],
 videografia:['camarografo','video de boda','videographer','cameraman'],
 panaderias:['queque','queque de cumpleano','pastel','repostera','reposteria','birthday cake','wedding cake','cake'],
 camaras_seguridad:['camara','camara de seguridad','security camera'],
 clases_manejo:['curso de manejo','escuela de manejo','driving course','aprender a manejar','ensene a manejar','ensenar a manejar','clases de manejo','teach me to drive','teach my mom to drive','learn to drive','learning to drive','driving lessons','driving instructor','driving school'],
 redes_internet:['internet','wifi','router','telefono fijo','linea fija','linea telefonica','landline','phone jack','phone line'],
 desarrollo_web:['web designer','web design','pagina web','sitio web','pagina de internet','website'],
 masajes:['masaje','masajista','massage','drenaje linfatico','lymphatic drainage'],
 calentadores:['calentador','tanque de agua caliente','water heater'],
 bombas_agua:['bomba de agua','bomba','hidroneumatico','water pump'],
 cercas_electricas:['cerca electrica'],
 tapiceria:['tapicero','tapizar','sillon'],
 costura_y_arreglos_de_ropa:['costurera','modista','arreglar ropa','ruedo','hem','hemmed','hemming','tailor','clothes alterations'],
 corredor_seguros:['car insurance','auto insurance','home insurance','house insurance','health insurance','life insurance','travel insurance','insurance broker','insurance'],
 vidrieria:['cerrar con vidrio','cerrar la terraza con vidrio','cerrar el balcon con vidrio','vidrio de ventana','vidrio quebrado','quebro vidrio','cambiar vidrio','window glass','broken window','broken glass'],
 catering:['bocas para fiesta','comida para fiesta','comida para evento','bocadillo'],
 decoracion:['decorador','decoradora','decoracion de fiesta','party decorator'],
 dj_sonido:['dj','musica','musica en vivo','musica para fiesta','musico','musicos','live music','discomovil','sonido para fiesta'],
 organizacion_eventos:['salon de eventos','salon para eventos','salon para fiestas','salon de fiestas','alquiler de salon','lugar para eventos','lugar para una fiesta','event venue','party venue','baby shower','te de canastilla','canastilla','organizar una fiesta','organizar una boda','wedding planner','event planner'],
 alquiler_mobiliario:['toldo','sillas para fiesta','mesas y sillas','sillas y mesas','inflable','party rental'],
 animacion_infantil:['payaso','pintacarita','clown'],
 poda_arboles:['cortar un arbol','podar','tree trimming','tree removal'],
 peluqueria:['corte de pelo','corte de hombre','corte de mujer','corte de caballero','corte de dama','corte de nino','cortar el pelo','haircut','hairdresser','hair salon'],
 optometria:['examen de la vista','eye doctor','eye exam'],
 musica:['clases de guitarra','clases de piano','clases de canto','guitar lessons','piano lessons'],
 sistemas_contra_incendio:['extintor','fire extinguisher','sistema contra incendio'],
 traduccion:['traductor','translator','traducir','translate documents','translate a document','translation'],
 lavado_muebles:['lave muebles','lave los muebles','lave sillones','lave el sillon','lavar sillones','lavar los sillones','lavar el sillon','lavar muebles','sofa cleaning'],
 pisos:['tile installer','tile installation','tiler','tile setter','flooring installer','enchapador','instalador de pisos'],
 fisioterapia:['fisio','physio','physical therapy','physical therapist','physiotherapist'],
 zapateria:['arreglar zapatos','arregle zapatos','repare zapatos','reparar zapatos','reparen zapatos','fix my shoes','arreglar unos zapatos','zapatero','shoe repair'],
 diseno:['disenador de interiores','interior designer','interior design'],
 bienes_raices:['casa en alquiler','alquilar una casa','alquiler de casa','comprar una casa','comprar casa','casa en venta','apartamento en alquiler','alquilar un apartamento','buy a house','rent a house','house for rent','house for sale','rent an apartment','apartment for rent','real estate','realtor'],
 nutricion:['nutricionista','dietitian'],
 refrigeracion:['commercial fridges','commercial refrigerators','camaras frias','camara fria','cuarto frio','camara de refrigeracion','refrigeradora comercial','commercial fridge','commercial refrigerator','walk in cooler','walk in freezer'],
 rotulacion:['rotulo','letrero','store sign','shop sign'],
 marketing_digital:['social media manager','community manager'],
 produccion_video:['video promocional','videos promocionales','hacer videos','hace videos','promotional video','promo video'],
 diseno_grafico:['logo design','diseno de logo','disenar menu','diseno de menu','menu design'],
 ingenieria_electrica:['ingeniero electrico','ing electrico','plano electrico','electrical engineer'],
 lavanderia:['lavado de manteles','lavar manteles','lavado de sabanas','lavar sabanas','lavado de ropa de cama','dry cleaner','dry cleaning','dry clean','lavado en seco','tintoreria'],
 '@gimnasios?kind=sports_centre':['cancha','cancha de futbol','alquilar una cancha','soccer field','tennis court'],
 '@tours':['tour de pesca','pesca deportiva','sportfishing','sport fishing','fishing tour','fishing charter','snorkeling','canopy','zip line','rafting'],
 '@hospedaje':['donde dormir','dormir','hospedaje','hospedarme','quedarme a dormir','place to sleep','to sleep','place to stay','somewhere to stay','where to stay'],
 '@restaurantes':['comer','almorzar','cenar','donde como','casado','buffet','where to eat','eat','dinner','lunch','breakfast'],
 '@restaurantes?cuisine=japonesa':['sushi','ramen'],
 '@restaurantes?cuisine=pizza':['pizza','pizzeria'],
 '@restaurantes?cuisine=mariscos':['marisqueria','ceviche','seafood'],
 '@restaurantes?cuisine=china':['comida china','chino','arroz cantones','chinese food'],
 '@restaurantes?cuisine=mexicana':['taco','burrito','mexican food'],
 '@restaurantes?cuisine=vegetariana':['comida vegetariana','vegano','vegetariano','vegan','vegetarian','vegetarian restaurant'],
 '@restaurantes?cuisine=hamburguesas':['hamburguesa','burger'],
 '@restaurantes?cuisine=pollo':['pollo frito','pollo a la lena','fried chicken'],
 '@restaurantes?cuisine=carnes':['parrillada','steakhouse','barbecue'],
 '@restaurantes?soda=1':['soda'],
 '@cafes?kind=bar':['bar','cantina','tomar algo','birra','cerveza','cocktail','nightlife'],
 '@cafes?kind=cafe':['cafecito','coffee','coffee shop'],
 '@cafes?kind=bakery':['bread','panaderia','pan','bakery'],
 '@cafes?kind=ice_cream':['helado','ice cream'],
 '@tiendas?kind=florist':['flores','ramo de flores','flowers','florist'],
 '@tiendas?kind=copyshop':['copias','sacar copias','fotocopias','imprimir','print documents','photocopies','copies'],
 '@mercados-y-carnicerias?kind=natural':['tienda organica','productos organicos','organic food','organic food store','health food store'],
 '@veterinarias?kind=veterinary':['consulta veterinaria','visita veterinaria','cita veterinaria','vet visit','vet checkup'],
 '@veterinarias?kind=pet_shop':['comida al perro','comida al gato','comida del perro','comida del gato','alimento para perro','alimento para gato','comida para perro','comida para gato','dog food','cat food','tienda de mascotas','pet store'],
 '@ferreterias?kind=hardware,building_materials,diy,trade':['cemento','cement','materiales de construccion','building materials'],
 '@pulperias?kind=pulperia':['pulpe','abastecedor'],
 '@supermercados':['super','grocery store','groceries'],
 '@gasolineras':['bomba de gasolina','echar gasolina','gas station'],
 '@bancos?kind=atm':['cajero','atm'],
 '@bancos?kind=bank':['bank'],
 '@talleres?kind=repair':['repair shop','auto shop','taller'],
 '@talleres?kind=motorcycle_repair':['taller de moto'],
 '@tiendas?kind=shoes':['tienda de zapato','comprar zapato','shoe store'],
 '@tiendas?kind=second_hand':['ropa americana','thrift store'],
 '@transporte?kind=car_rental':['rent a car','car rental','alquiler de carro','alquilar un carro'],
};

/** Things a need is about, not the need itself («polarizar los vidrios del carro»): they only count when nothing else does. */
const OBJETOS:Record<string,string[]>={mecanica:['carro','moto','car','motorcycle'],organizacion_eventos:['fiesta','boda','quinceano','party','wedding'],psicologia:['terapia','therapy'],fotografia:['foto','photos'],jardineria:['jardin','garden']};

type Destino={servicio?:string;fila?:Vista&{es:string;en:string}};
type Entrada={clave:string;/** As written, to compare misspellings. */texto:string;palabras:number;prioridad:number;destino:Destino};
const SECCIONES=new Set(TREE_SECTIONS);
const FILAS=CATEGORY_TREE.flatMap(h=>headingRows(h)).flatMap(row=>{
 const href=placeRowHref(row,TREE_SECTIONS);if(!href||!row.section)return [];
 const [,query='']=href.split('?');
 return [{row,label:placeRowLabel(row),vista:{section:row.section,filtro:Object.fromEntries(new URLSearchParams(query))} as Vista,href}];
});
/** A section that mixes categories (Tours y museos) has no row: what is said of all of it still opens its page. */
const MEZCLAS=TREE_SECTIONS.filter(isMixedSection).map(section=>({row:{key:`p-${section}`,y:'',section} as TreeRow,label:SECTION_LABELS[section]!,vista:{section,filtro:{}} as Vista,href:`/${section}`}));
const filaDe=(ref:string)=>FILAS.find(f=>f.href===`/${ref}`)??MEZCLAS.find(f=>f.href===`/${ref}`);
const comoDestino=(ref:string):Destino|null=>{
 if(!ref.startsWith('@'))return {servicio:ref};
 const f=filaDe(ref.slice(1));return f?{fila:{...f.vista,...f.label}}:null;
};
/** Words of a name that say nothing alone: «Tiendas de zapatos» is not «tienda». */
const partesDeNombre=(label:string)=>[label,...label.split(/\s*,\s*|\s+(?:y|e|and|o)\s+/)].filter(p=>fold(p).length>2);
/** Section words that inside a sentence nearly always say something else. */
const MUY_SUELTAS=new Set(['tienda','shop','center','centro','comer','electronica','delivery','a domicilio','casa','cuarto','ice','aya','ins','ina','caja','la caja','cena','parque','park','cita','menu','regular','gas','pintura','cemento','hogar','house','home','diseno','servicio','service','tecnologia','diseño','consulta','control','personal','especialista','lessons','classes','clase','academia','lavado','alquiler','venta','reparacion','repair','rental','instalacion','equipo','agencia','centro','boda','fiesta'].map(clave));

/** The group of each category, once per catalogue, like the index: getAllCategories() builds every one again on each call. */
let grupos:{de:object;por:Map<string,string>}|null=null;
export function gruposDelCatalogo():Map<string,string>{
 const de=getCustomCategories();if(grupos?.de!==de)grupos={de,por:new Map(getAllCategories().map(c=>[c.id,c.groupId]))};
 return grupos.por;
}
let indice:{de:object;entradas:Map<string,Entrada>;/** The whole name of a category, as the lists show it. */nombres:Map<string,Destino>;cosas:Set<string>;/** The first word of each phrase, with the most words a phrase of it has. */largo:Map<string,number>;max:number}|null=null;
function terminos(){
 // One array per catalogue: getAllCategories() makes new objects on every call, and the index was built again each time.
 const de=getCustomCategories();if(indice?.de===de&&indice.entradas.size)return indice;
 const catalogo=getAllCategories();
 const entradas=new Map<string,Entrada>(),nombres=new Map<string,Destino>(),nombra=(n:string,d:Destino)=>{const k=fold(n);if(k&&!nombres.has(k))nombres.set(k,d);};
 const pon=(texto:string,prioridad:number,destino:Destino|null)=>{
  if(!destino)return;
  const c=clave(texto);if(c.length<2||(prioridad<3&&MUY_SUELTAS.has(c)))return;
  const previa=entradas.get(c);if(previa&&previa.prioridad>=prioridad)return;
  entradas.set(c,{clave:c,texto:fold(texto),palabras:c.split(' ').length,prioridad,destino});
 };
 const ids=new Set(catalogo.map(c=>c.id));
 for(const [ref,frases] of Object.entries(DICHOS))if(ref.startsWith('@')||ids.has(ref))for(const f of frases)pon(f,4,comoDestino(ref));
 for(const [id,cosas] of Object.entries(OBJETOS))if(ids.has(id))for(const c of cosas){const k=clave(c);entradas.set(k,{clave:k,texto:fold(c),palabras:1,prioridad:9,destino:{servicio:id}});}
 const cosas=new Set(Object.values(OBJETOS).flat().map(clave));
 for(const c of catalogo){
  const negocio=LEGACY_BUSINESS_CATEGORIES[canonicalServiceId(c.id)];
  // A category that IS a kind of place («Farmacias») opens that place view, with its profiles inside.
  const f=negocio?FILAS.find(x=>x.row.legacy?.includes(canonicalServiceId(c.id)))??filaDe(negocio.section):undefined;
  const d:Destino=f?{fila:{...f.vista,...f.label}}:{servicio:c.id};
  for(const n of [c.label,getCategoryLabel(c.id,'en')]){nombra(n,d);pon(n,3,d);if(!f)for(const p of partesDeNombre(n))pon(p,2,d);}
  // «verduras» of the old «Carnicerías y verdulerías» is a greengrocer's.
  for(const k of c.keywords??[]){const propia=f&&placeOfWord(k,f.vista.section,TREE_SECTIONS),x=propia&&FILAS.find(y=>y.href===propia.href);pon(k,1,x?{fila:{...x.vista,...x.label}}:d);}
 }
 // DICHOS and the keywords were written with the first list of services. What was approved later has its own name and phrases, and there they are of that
 // one: the dermatologist is not «Médico especialista», nor the motorcycle mechanic the one of cars.
 const primeros=new Set(ALL_CATEGORIES.map(c=>c.id));
 for(const c of getCustomCategories())if(!primeros.has(c.id)&&canonicalServiceId(c.id)===c.id)for(const n of [c.label,getCategoryLabel(c.id,'en'),...(SERVICE_SEARCH_ALIASES[c.id]??[])]){
  const k=clave(n),e=entradas.get(k);if((e?.prioridad===4||e?.prioridad===1)&&e.destino.servicio&&primeros.has(e.destino.servicio))entradas.set(k,{...e,destino:{servicio:c.id}});
 }
 // A duplicate is hidden and its people are found by the live service: its name and phrases bring to that one («quiropodia» → Podología).
 for(const [repetida,viva] of Object.entries(SERVICE_ID_ALIASES))if(ids.has(viva)&&!ids.has(repetida)){
  pon(repetida.replace(/_/g,' '),1,{servicio:viva});for(const f of SERVICE_SEARCH_ALIASES[repetida]??[])pon(f,1,{servicio:viva});
 }
 for(const f of FILAS){
  // The row of a whole section is its best name; two rows may share a word («Masajes»): the service keeps it (priority 3).
  const d:Destino={fila:{...f.vista,...f.label}};
  for(const n of [f.label.es,f.label.en]){nombra(n,d);pon(n,2.5,d);for(const p of partesDeNombre(n))pon(p,2,d);}
  for(const a of PLACE_SUBCATEGORIES.find(s=>s.key===f.row.link)?.aliases??[])pon(a,2,d);
 }
 for(const [section,palabras] of Object.entries(VERTICAL_VOCABULARY) as [DirectoryVertical,readonly string[]][]){
  if(!SECCIONES.has(section))continue;
  // Each word names one category of the section («aeropuerto», not Transporte), or its main business (owner 2026-12-26). Tours has none loaded yet.
  const mezcla=isMixedSection(section),f=mezcla&&section!=='tours'?FILAS.find(x=>x.row===mainRowOf(section)):filaDe(section);
  for(const w of palabras){const propia=mezcla?placeOfWord(w,section,TREE_SECTIONS):null,x=(propia&&FILAS.find(y=>y.href===propia.href))||f;if(x)pon(w,1.5,{fila:{...x.vista,...x.label}});}
 }
 const largo=new Map<string,number>();for(const k of entradas.keys()){const w=k.split(' ');largo.set(w[0]!,Math.max(largo.get(w[0]!)??0,w.length));}
 indice={de,entradas,nombres,cosas,largo,max:6};
 return indice;
}

/** `a` is a narrower view of the whole section `b`. */
const masEstrecha=(a:Entrada,b:Entrada)=>!!a.destino.fila&&a.destino.fila.section===b.destino.fila?.section&&Object.keys(a.destino.fila.filtro).length>0&&!Object.keys(b.destino.fila.filtro).length;
/** Longest known phrase of the text; the same length is decided by how sure its source is, then by which comes first. A whole
 *  section gives way to a narrower view of it in the same text: «dónde como sushi» is sushi, not any restaurant. */
function frase(text:string,conObjetos=false):Entrada|null{
 const {entradas}=terminos();if(FRASES.de!==entradas||FRASES.ya.size>=60)FRASES={de:entradas,ya:new Map()};
 const k=`${conObjetos?1:0}${text}`;let e=FRASES.ya.get(k);if(e===undefined){e=leerFrase(text,conObjetos);FRASES.ya.set(k,e);}
 return e;
}
/** The same text is looked up from many rules in one answer. It belongs to that index: with another one it starts again. */
let FRASES:{de:unknown;ya:Map<string,Entrada|null>}={de:null,ya:new Map()};
function leerFrase(text:string,conObjetos:boolean):Entrada|null{
 const {entradas,cosas,largo,max}=terminos(),w=clave(text).split(' ');
 let mejor:Entrada|null=null;
 for(let n=Math.min(max,w.length);n>=1;n--){
  let deEste:Entrada|null=null;
  for(let i=0;i+n<=w.length;i++){
   if((largo.get(w[i]!)??0)<n)continue;
   const k=w.slice(i,i+n).join(' '),e=!conObjetos&&cosas.has(k)?undefined:entradas.get(k);
   if(!e||(mejor&&!masEstrecha(e,mejor)))continue;
   if(!deEste||masEstrecha(e,deEste)||(e.prioridad>deEste.prioridad&&!masEstrecha(deEste,e)))deEste=e;
  }
  if(deEste){mejor=deEste;const f=mejor.destino.fila;if(!f||Object.keys(f.filtro).length)return mejor;}
 }
 return mejor;
}

function distancia(a:string,b:string,max:number){
 if(Math.abs(a.length-b.length)>max)return max+1;
 let fila=Array.from({length:b.length+1},(_,j)=>j);
 for(let i=1;i<=a.length;i++){const nueva=[i];for(let j=1;j<=b.length;j++)nueva[j]=Math.min(fila[j]!+1,nueva[j-1]!+1,fila[j-1]!+(a[i-1]===b[j-1]?0:1));fila=nueva;}
 return fila[b.length]!;
}
/** The verb or adjective of a known trade: «polarizar» → «polarizado», «cuidando» → «cuidado». Seven letters in common. */
let familias:{de:object;por:Map<string,Entrada[]>}|null=null;
function mismaFamilia(text:string):Entrada|null{
 const {entradas}=terminos();
 // By their first seven letters, which they must share: only those few are compared.
 if(familias?.de!==entradas){familias={de:entradas,por:new Map()};for(const e of entradas.values())if(e.palabras===1&&e.clave.length>=7){const k=e.clave.slice(0,7),v=familias.por.get(k);if(v)v.push(e);else familias.por.set(k,[e]);}}
 let mejor:Entrada|null=null,comun=6;
 for(const w of fold(text).split(' '))if(w.length>=8&&!/^(servic|profesional|professional|registradora|mostrador)/.test(w))for(const e of familias.por.get(w.slice(0,7))??[]){
  let n=0;while(n<w.length&&n<e.clave.length&&w[n]===e.clave[n])n++;
  if(n>comun&&n>=e.clave.length-3){comun=n;mejor=e;}
 }
 return mejor;
}
/** Well-written words that are one letter away from another trade: «printing» is not «painting». */
const BIEN_ESCRITAS=/^(?:printing|printer|printers|prints|mostrador|mostradores|tortillas?|registradora|registradoras|platos|messages?|messaging)$/;
/** The trade closest to each word, read once per list of terms. Bounded: it only saves time. */
let cercanas:{de:object;por:Map<string,{e:Entrada;d:number}|null>}|null=null;
/** One misspelled word («electrisista», «ferreteía»): same first letter, one letter off, or two from nine letters on. */
function conError(text:string):Entrada|null{
 let mejor:{e:Entrada;d:number}|null=null;
 for(const palabra of fold(text).split(' ')){
  if(palabra.length<6||BIEN_ESCRITAS.test(palabra))continue;
  const max=palabra.length>=9?2:1,entradas=terminos().entradas,supera=(x:{e:Entrada;d:number},y:{e:Entrada;d:number}|null)=>!y||x.d<y.d||x.d===y.d&&x.e.prioridad>y.e.prioridad;
  if(cercanas?.de!==entradas||cercanas.por.size>=2000)cercanas={de:entradas,por:new Map()};
  let suya=cercanas.por.get(palabra);
  if(suya===undefined){
   suya=null;
   for(const e of entradas.values()){
    if(e.palabras!==1||e.texto[0]!==palabra[0]||e.texto.length<6)continue;
    const d=distancia(palabra,e.texto,max);if(d<=max&&supera({e,d},suya))suya={e,d};
   }
   cercanas.por.set(palabra,suya);
  }
  if(suya&&supera(suya,mejor))mejor=suya;
 }
 return mejor?.e??null;
}

function deServicio(id:string):Objetivo{
 const lugar=treeServicePlace(id),fila=lugar&&lugar.category.services?.includes(id)?FILAS.find(f=>f.row===lugar.category):undefined;
 const nombre={es:getCategoryLabel(id,'es'),en:getCategoryLabel(id,'en')};
 const grupo=gruposDelCatalogo().get(id);
 const vistas:Vista[]=[
  ...(fila?[fila.vista]:[]),
  // Without a row of its own, a linked section only counts with the places whose text names the service: a workshop is not a
  // tow truck, and a clinic is not a dentist.
  ...businessLinksForCategory(id,grupo).filter(l=>l.section!==fila?.row.section).map(l=>({section:l.section,filtro:{},texto:l.text??nombre.es})),
 ].slice(0,2);
 return {servicio:id,vistas,etiqueta:nombre,pagina:null};
}
/** «Mexicana» reads well under «Restaurantes», not alone in a sentence: «comida mexicana». */
const COCINAS=new Set(['mexicana','china','italiana','japonesa','asiatica','vegetariana','peruana','internacional','fusion']);
function nombreDeFila(f:NonNullable<Destino['fila']>):{es:string;en:string}{
 if(!COCINAS.has(f.filtro.cuisine??''))return {es:f.es,en:f.en};
 return {es:`Comida ${f.es.toLowerCase()}`,en:/ and /.test(f.en)?f.en.replace(' and ',' food and '):`${f.en} food`};
}
function deFila(f:NonNullable<Destino['fila']>):Objetivo{
 const query=Object.entries(f.filtro).map(([k,v])=>`${k}=${v}`).join('&');
 const ids=businessIdsForView(f.section,f.filtro),fila=FILAS.find(x=>x.href===`/${f.section}${query?`?${query}`:''}`);
 return {servicio:fila?.row.services?.[0]??ids[0]??null,vistas:[{section:f.section,filtro:f.filtro}],etiqueta:nombreDeFila(f),pagina:{section:f.section,query}};
}

/** A verb and a thing said in any order and form, which a list of phrases cannot hold. Only when no longer name was said. */
const TAPADO='(?:tap(?:o|a|ada|ado|aron|onead[oa])|atasc\\w*|atorad\\w*|rebals\\w*|gotea\\w*|(?:un)?clog\\w*|destap\\w*|blocked|backed up|overflow\\w*|leaking)',DESAGUE='(?:pilas?|fregadero|lavatorio|lavamanos|ducha|desague|drenaje|inodoro|servicio sanitario|sink|drain|shower|bathtub|toilet)';
const LAVAR='(?:lav\\w+|limpi\\w+|desinfect\\w*|vaci\\w+|clean\\w*|wash\\w*|empty\\w*)',TANQUE='(?:tanques?(?! de agua caliente| de gas| de gasolina)|(?:water|storage) tanks?)';
const MATERIAL='(?:tubos?(?: de)?(?: pvc)?|pvc|clavos|tornillos|cemento|varillas?|brochas?|cables? electricos?|laminas? de zinc|zinc|perling|blocks?|pipes?|nails|screws|lumber|plywood|pintura|paint|barniz|(?:wood )?stain)';
const MEDICINA='(?:pastillas?|medicinas?|medicamentos?|remedios?|jarabes?|antibioticos?|pills?|prescriptions?|meds|medications?|medicines?|antibiotics?)',CONSEGUIR='(?:consig\\w*|consegu\\w*|compr\\w*|venden?|encuentro|surt\\w+|despach\\w+|fill(?:ed)?|buy|get|find|sells?)';
const ANIMAL='(?:perr(?:o|a|it[oa])s?|gat(?:o|a|it[oa])s?|mascotas?|cachorr[oa]s?|dogs?|cats?|pets?|pupp(?:y|ies)|kittens?)',LUCES='(?:lights?|luz|luces|bombillos?|lamparas?|focos?)',PARPADEA='(?:flicker\\w*|parpade\\w*|titil\\w*|blink\\w*|(?:keep|keeps) (?:going|turning|cutting) (?:off|out|on)|(?:go|goes) (?:off|out|on and off) (?:all|every|by)|se (?:me |nos )?(?:apagan|van|prenden y))';
/** Somebody of the gas, or work on it: «gas» alone is too loose to count (also gasoline, soda and the one of an air conditioner). */
const DE_GAS='(?:tecnic[oa]s?|instalador(?:es|a)?|especialistas?|gasfiteros?|repar\\w*|arregl\\w*|revis\\w*|instal\\w*|mantenimiento|tuberias?|manguera|regulador)';
/** Whoever works on the gas, and not who sells the cylinder. */
const DE_TECNICO_DE_GAS=new RegExp(`^(?!.*\\b(?:recarg\\w*|compr\\w*|vend\\w*|ventas?|llen\\w*|domicilio|delivery|deliver|refill\\w*|buy|sell|aires?|minisplit|mini split|refri\\w*|nevera|carro|moto|freon|ac|fridge|car|truck|secadora|dryer)\\b)(?:.*\\b${DE_GAS} (?:(?:de|del|para|en) )?(?:(?:el|la|mi|una?) )?(?:(?:tuberias?|lineas?|instalacion|tanques?|cilindros?|manguera|regulador) (?:de|del) )?gas\\b|.*\\bgas ?(?:technicians?|installers?|installation|fitters?|plumbers?|engineers?|lines?|pipes?|piping|guy|repairs?)\\b)`);
/** To build something is not to look for that place: «hacer una cochera» gave parking lots, «hacer una piscina» who cleans them and «hacer una cancha» sports
 *  centres (round 80). The verb goes right before the thing, so «hacer una fiesta en un rancho» and «hacer ejercicio en un gimnasio» stay out. */
const HACE='(?:(?:que |quien |quienes )?(?:me |nos |le )?(?:hac(?:er|en|e|erme|ernos)|hag(?:a|an|amos)|constru\\w+|levant(?:ar|en|e)|build(?:s|ing)?|builds?|make|put(?:ting)? in|add(?:ing)?))',UNA='(?:una?|unas|unos|otra?|mi|an?|another|my|our)',COMO_ES='(?:(?:nuev[oa]|pequen[oa]|buen|buena|mini|gran|small|new|big|home|swimming|tennis|soccer|football|basketball|covered|two car|2 car) )*';
const LUGAR_QUE_SE_HACE='(?:cocheras?|garajes?|garages?|carports?|parqueos?|parking lots?|piscinas?|(?:swimming )?pools?|bodegas?|bodeguitas?|warehouses?|sheds?|canchas?|(?:tennis |soccer |football |basketball )?(?:courts?|fields?)|local(?:es)?|apartamentos?|apartments?|cabinas?|cabins?|hotel|iglesia|church|terrazas?|cuartos?|cuartito|habitacion|bedroom|garage)';
const EN_CASA='(?:.{0,20}\\b(?:en|at|in) (?:(?:la|mi|una|my|the|our) )?(?:casa|home|house|patio|sotano|cochera|garage|basement|backyard)\\b)';
const HECHOS:[RegExp,string][]=[
 // To buy a part, oil or a battery for a vehicle is the parts store; to have it changed is the mechanic (round 109).
 [new RegExp(`^(?!.*\\b(?:cambi\\w*|change|changing|replac\\w*|instal\\w*|repar\\w*|arregl\\w*|fix\\w*|mecanico|mechanic|vendo|vender|sell my|compre|compramos|bought)\\b)(?=.*\\b(?:donde|where|vend\\w*|compr\\w*|buy|sells?|consig\\w*)\\b)(?!.*\\b(?:lavadora|secadora|refri\\w*|nevera|cocina|licuadora|microondas|celular|compu\\w*|laptop|impresora|bici\\w*|electrodomestic\\w*|televisor|tv|abanico|coser|aire acondicionado|washer|dryer|fridge|phone|printer|bike|bicycle|appliance)\\b).*\\b(?:repuestos?|pastillas? (?:de |para )?frenos?|discos? de freno|brake (?:pads?|discs?|rotors?)|car parts|spare parts|auto parts|liqui ?moly|motul|valvoline|mobil 1|castrol|aceite (?:de motor|de transmision|para (?:el |la |mi )?(?:carro|moto|motor))|motor oil|engine oil|filtro de (?:aceite|gasolina|diesel)|oil filter|bujias?|spark plugs?|bateria (?:de|para) (?:el |la |mi |un |una )?(?:carro|moto|auto)|car battery|motorcycle battery|amortiguadores|shock absorbers|(?:faja|banda) de tiempo|timing belt|escobillas|wiper blades)\\b`),'@talleres?kind=parts'],
 // Food for a pet is the pet shop.
 [/\b(?:donde|where|vend\w*|compr\w*|buy|sells?|consig\w*)\b.{0,20}\b(?:(?:alimento|comida|concentrado|heno|food|feed) (?:para|pa|de|for) (?:(?:el|la|los|las|mi|mis|un|una|my|a|the) )?(?:conej\w*|hamsters?|cuilos?|cuyos?|peces|pez|loros?|pajaros?|tortugas?|rabbits?|guinea pigs?|fish|birds?|parrots?|turtles?)|(?:rabbit|hamster|guinea pig|fish|bird|parrot|turtle) (?:food|feed))\b/,'@veterinarias?kind=pet_shop'],
 // A party in a place is not that place to be built; and a kitchen, a bar or a gym at home is work in the house.
 [/\b(?:turn(?:ing)?|convert\w*|transform\w*|conviert\w*) (?:\w+ ){0,2}(?:garage|basement|attic|bedroom|room|shed|cochera|garaje|bodega|cuarto|sala|terraza|sotano|patio) (?:into|en|a|to)\b/,'remodelacion'],
 [new RegExp(`\\b(?:${HACE}|arm(?:ar|en)|pon(?:er|gan)|mont(?:ar|en)|set(?:ting)? up) ${UNA} ${COMO_ES}(?:gimnasio|gym|bar)\\b${EN_CASA}|\\b(?:build|make|set up) (?:an?|my|our) home (?:gym|bar)\\b`),'remodelacion'],
 [new RegExp(`\\b${HACE} ${UNA} ${COMO_ES}(?:cocina|bano|kitchen|bathroom) ?(?:nuev[oa])?$|\\bampli(?:ar|en|acion de) (?:la |el |mi |una? )?(?:cochera|garaje|casa|cocina|bodega|cuarto|bano|terraza|sala|local)\\b`),'remodelacion'],
 [/\btech(?:ar|en|e|ado de) (?:la |el |mi |una? )?(?:cochera|garaje|patio|terraza|cancha|parqueo|piscina|rancho|pila|corredor)\b/,'techos'],
 [new RegExp(`\\b(?:${HACE}|arm(?:ar|en)) ${UNA} ${COMO_ES}(?:ranch(?:o|ito)s?|pergolas?|gazebos?)\\b`),'pergolas'],
 [new RegExp(`\\b${HACE} (?:${UNA} )?${COMO_ES}${LUGAR_QUE_SE_HACE}\\b|\\b(?:quiero|quisiera|queremos|want|wed like|id like) (?:una?|an?) (?:swimming )?(?:piscina|pool)\\b${EN_CASA}`),'construccion'],
 // A table is reserved; a nature reserve is another thing.
 [/\b(?:hacer|hago|haga|make|quiero|ocupo|want|need)\b.{0,6}\b(?:una |a )?(?:reserva\w*|reservation) (?:en|in|at|para|for) (?:un |una |a |el |the )?(?:restaurante?s?|soda|marisqueria)\b/,'@restaurantes'],
 // «Un rancho para una fiesta»: a place to rent. «Alquilar una bodega»: a property.
 [/\b(?:rancho|ranchito|quinta|finca) para (?:una? |la |mi |hacer )*(?:fiestas?|eventos?|bodas?|cumple\w*|quince|baby shower)\b|\b(?:fiesta|boda|evento|cumple\w*|quince anos|baby shower) en (?:un |una )?(?:rancho|quinta|finca)\b/,'organizacion_eventos'],
 [/\b(?:alquil\w*|arriend\w*|rent(?:ar|ing)?|lease)\b (?:\w+ ){0,2}(?:bodegas?|warehouses?)\b/,'bienes_raices'],
 // «Rent a storage unit», «where can I store my furniture»: the same as a «bodega» to rent.
 [/\b(?:self ?storage|storage (?:units?|space|room|locker|facility|place)|mini ?bodegas?|place to store|ofibodegas?)\b|\bstore (?:my|our|some) (?:furniture|things|stuff|boxes|belongings)\b|\b(?:lugar|espacio|bodega) (?:para|donde) (?:guardar|almacenar)\b/,'bienes_raices'],
 // The door of the garage, and not a place to park.
 [/\bgarage door\b|\b(?:porton|puerta) (?:electric[oa] )?(?:de|del) (?:la |el |mi )?(?:cochera|garaje)\b/,'portones_electricos'],[/\bgarage door\b/,'herreria'],
 // To put in an electric shower is of an electrician, whoever they ask for; selling one is not.
 [/\b(?:instal\w*|conect\w*|cambi\w*|pong\w*|pon(?:er|ga)|repar\w*|arregl\w*|install\w*|wire|hook up|replace|fix\w*|put in)\b.{0,20}\b(?:(?:termo ?)?duchas? electricas?|termoduchas?|electric showers?)\b/,'electricidad'],
 // A stove that works with gas is an appliance.
 [/\b(?:tecnic[oa]s?|repar\w*|arregl\w*|revis\w*|instal\w*|mantenimiento|conect\w*|technicians?|fix\w*|repair\w*|install\w*|service)\b.{0,20}\b(?:(?:cocina|estufa|plantilla|horno)s? (?:de|a) gas|gas (?:stove|range|cooktop|oven|hob)s?)\b/,'reparacion_electrodomesticos'],
 // In the catalogue the one who installs, checks and repairs is «Instalación de redes de GLP»; «servicio_gas» sells and fills cylinders, and it is only
 // for whoever has no other one (the first list, without the services that were approved later).
 [DE_TECNICO_DE_GAS,'instalacion_y_certificacion_de_red_de_gl'],[DE_TECNICO_DE_GAS,'servicio_gas'],
 // «Gas para la cocina» is the cylinder, not a chef.
 [/\b(?:cocina|plantilla) de gas (?:no (?:prende|enciende|funciona)|se apaga)\b|\bgas stove (?:wont|will not|does not|doesnt) (?:light|turn on|work)\b/,'reparacion_electrodomesticos'],
 [/\b(?:gas (?:para|de) (?:(?:la|mi) )?cocin(?:a|ar)|cooking gas|gas for (?:my|the) (?:stove|kitchen))\b/,'servicio_gas'],
 // Bars to hold on to in the bathroom: whoever drills and fits them.
 [/\b(?:agarraderas?|agarradores|barras? (?:de (?:apoyo|seguridad|sujecion)|para (?:sostenerse|agarrarse))|pasamanos (?:para|en|de) (?:el |un )?(?:bano|ducha)|grab ?(?:bars?|rails?)|handrails? (?:in|for) (?:the |a |my )?(?:bath\w*|shower|toilet))\b(?!.{0,24}\b(?:puertas?|gavetas?|cajones|muebles?|bus|carro|doors?|drawers?|cabinets?|car)\b)/,'remodelacion'],
 // Lessons of a sport with no category of its own: sports training, and condiciones.ts says so.
 [/\b(?:clases?|lecci\w*|cursos?|aprend\w*|ensen\w*|instructor\w*|profesor\w*|lessons?|class(?:es)?|courses?|learn\w*|teach\w*|coach)\b.{0,16}\b(?:surf(?:ing|ear)?|bodyboard|skate(?:board)?(?:ing)?|patinaje|escalada|climbing|golf|padel|voleibol|volleyball|gimnasia|gymnastics|nata(?:cion)|nadar|swim(?:ming)?)\b|\b(?:surf(?:ing)?|skate(?:boarding)?|climbing|golf|padel|volleyball|gymnastics|swim(?:ming)?) (?:lessons?|class(?:es)?|instructors?|coach|teachers?|courses?)\b/,'entrenamiento_deportivo'],
 // A vaccine for a cat is the vet's, not the paediatrician's.
 [new RegExp(`^(?=.*\\b(?:vacun\\w*|vaccin\\w*|castr\\w*|desparasit\\w*|deworm\\w*|neuter\\w*|spay\\w*)\\b)(?=.*\\b(?:perr\\w*|gat[oa]s?|gatit\\w*|cachorr\\w*|mascotas?|conej\\w*|dogs?|pupp\\w*|cats?|kitten\\w*|pets?|rabbits?)\\b)`),'@veterinarias?kind=veterinary'],
 // Medicine for an animal is not sold for people.
 [new RegExp(`\\b${MEDICINA}\\b(?!.{0,30}\\b(?:alergi|allerg|mord|bit|rasgu))(?: \\w+){0,4} (?:para|pa|de|del|al?|for|my|the) (?:(?:el|la|los|las|mi|mis|un|una|a|my|the|our) )?${ANIMAL}\\b`),'@veterinarias?kind=veterinary'],
 // A contract is written or read by a lawyer, whatever it is about.
 [/\bcontratos? de (?:alquiler|arrendamiento|arriendo|compraventa|compra venta|trabajo|confidencialidad|prestacion|servicios profesionales)\b|\b(?:lease|rental|tenancy|employment) (?:agreements?|contracts?)\b/,'legal'],
 // Lights that come and go are the wiring; the ones of a car are not.
 [new RegExp(`^(?!.*\\b(?:carro|auto|moto|car|truck|dashboard|tablero|router|modem|pantalla|screen)\\b)(?:.*\\b${LUCES}\\b.{0,24}\\b${PARPADEA}\\b|.*\\b${PARPADEA}.{0,14}\\b${LUCES}\\b)`),'electricidad'],
 [/\b(?:quien|alguien|busco|ocupo|necesito|quiero|que|who|someone|need|persona)\b.{0,24}\b(?:hace|hacen|haga|hagan|hacer|disen\w*|makes?|build\w*|design\w*) (?:me |le |les )?(?:(?:la|el|una?|mi|the|a|my|our) )?(?:paginas?|sitios?(?: web)?|web|websites?|web ?pages?)\b(?! (?:de facebook|de instagram|amarillas))(?!.*\bcontrata ?cr\b)/,'desarrollo_web'],
 // Food bought raw is the market, not a restaurant.
 [/^(?!.*\b(?:com(?:er|o)|almorzar|cenar|eat|dinner|lunch|restaurant\w*|soda|vivos?|pets?|aquarium|pecera|acuario)\b).*\b(?:donde|where|vend\w*|compr\w*|buy|sells?|consig\w*)\b.{0,18}\b(?:pescados?|mariscos|fish|seafood)\b(?! (?:tanks?|frit\w*|tacos?|and chips|food|para (?:pecera|acuario)))/,'@mercados-y-carnicerias?kind=seafood'],
 [/^(?!.*\b(?:com(?:er|o)|almorzar|cenar|eat|dinner|lunch|restaurant\w*|soda)\b).*\b(?:donde|where|vend\w*|compr\w*|buy|sells?|consig\w*)\b.{0,18}\b(?:carne|meat|beef|steaks?)\b(?! (?:tacos?|asada))/,'@mercados-y-carnicerias?kind=butcher'],
 [/^(?!.*\b(?:com(?:er|o)|eat|restaurant\w*)\b).*\b(?:donde|where|vend\w*|compr\w*|buy|sells?|consig\w*)\b.{0,18}\b(?:verduras?|frutas?|vegetables|veggies|fruits?|produce)\b/,'@mercados-y-carnicerias?kind=greengrocer'],
 // The phone that is broken, not the company of the line.
 [/\b(?:arregl\w*|repar\w*|fix\w*|repairs?)\b.{0,12}\b(?:(?:mi|el|un|my|the|a) )?(?:telefono|celular|cel|phone|cell ?phone|iphone)\b(?! (?:fijo|line|publico))/,'reparacion_celulares'],
 // «Quien le lleva las cuentas»: the books, not a bank account.
 [/\b(?:llev[ae]\w*|haga\w*|hacen?|hacer|do|does|keeps?) (?:me |le |les |nos )?(?:la |las |los |el |the |our |my )(?:contabilidad|conta|cuentas|libros contables|planillas?|bookkeeping|books|payroll)\b/,'contabilidad'],
 // Who runs the social networks is not who installs a network.
 [/\b(?:manej\w*|llev[ae]\w*|administr\w*|public\w*|run|manage|handle)\b.{0,16}\b(?:redes|instagram|facebook|tiktok|social media)\b(?! (?:electric|de (?:internet|datos|agua)))/,'marketing_digital'],
 [/\b(?:repar\w*|arregl\w*|fix\w*|repairs?|mantenimiento)\b.{0,16}\b(?:maquinas? de (?:cafe|espresso|hielo)|(?:coffee|espresso|ice) machines?)\b/,'reparacion_electrodomesticos'],
 [/\b(?:repar\w*|arregl\w*|revis\w*|fix\w*|repairs?)\b.{0,16}\b(?:licuadoras?|batidoras?|freidoras?(?: de aire)?|air ?fryers?|arroceras?|cafeteras?|tostador(?:es)?|blenders?|mixers?|toasters?|coffee ?makers?|vacuum cleaners?|aspiradoras?)\b/,'reparacion_electrodomesticos'],
 // A kitchen hood that is missing is ventilation, not a chef.
 [/\b(?:ocup\w*|necesit\w*|instal\w*|pon(?:er|gan?)|need|install)\b.{0,16}\b(?:extractor(?:es)?|campana extractora|exhaust fan|kitchen hood)\b(?! de (?:jugos?|leche))/,'aire_acondicionado'],
 [/\b(?:fotos?|fotografias|photos?|pictures) (?:de|of|para|for) (?:(?:los|las|mis|the|my|our) )?(?:platos|platillos|comida|menu|productos?|dishes|food|products?)\b/,'fotografia'],
 [/\b(?:buy|rent|used|borrow|compr\w*|alquil\w*|vend\w*|usad\w*)\b.{0,12}\b(?:surf ?boards?|tablas? de surf)\b(?! (?:lessons?|class\w*))/,'@tiendas?kind=sports'],
 [/\b(?:an?|the|our|my|store|shop|neon|lit up|business|outdoor|make|makes|making) (?:new |lit up |neon |outdoor )?signs?\b(?! (?:of|up|language|in|for (?:it|me))\b)/,'rotulacion'],
 // The logo goes on something: who prints or stamps it, not who draws it.
 [/\b(?:camisetas?|camisas?|gorras?|tazas?|t ?shirts?|shirts?|mugs?|caps)\b.{0,20}\b(?:logos?|estamp\w*|personaliz\w*|print\w*)\b|\b(?:logos?|estamp\w*|personaliz\w*|print\w*)\b.{0,14}\b(?:camisetas?|camisas?|gorras?|tazas?|t ?shirts?|shirts?|mugs?|caps)\b/,'sublimaciones'],
 [/^(?:(?:busco|ocupo|necesito|quiero|hola|buenas|i need|we need|looking for) )*uniform(?:e?s)\W*$|\buniformes (?:para|de)\b|\buniforms for\b|\b(?:hac\w*|haga\w*|confeccion\w*|cos(?:er|a|an|en)|makes?|sew\w*)\b.{0,12}\buniform\w*/,'costura_y_arreglos_de_ropa'],
 // The photo for a paper is of the photographer; the paper, of who does those errands.
 [/\b(?:fotos?|fotografias?|photos?|pictures?) (?:tamano )?(?:de|para|for) (?:(?:el|la|un|una|mi|a|my|the) )?(?:pasaporte|visa|cedula|licencia|passport|id card|id|license)\b|\b(?:passport|visa|id) (?:photos?|pictures?)\b/,'fotografia'],
 // A home that has one, not who repairs it.
 [/\b(?:apartamentos?|aptos?|casas?|condominios?|apartments?|condos?|house)\b.{0,20}\b(?:con|with|que tenga)\b.{0,10}\b(?:ascensor|elevador|elevator)\b/,'bienes_raices'],
 // «Fotos de mi restaurante», with the restaurant set aside.
 [/^(?:(?:quiero|ocupo|necesito|busco|i need|we need|i want) )*(?:unas |some )?(?:fotos|fotografias|photos|pictures)(?: (?:nuevas|profesionales|new))?$/,'fotografia'],
 // «Un salón para un té de canastilla»: a room for a party, not a beauty salon.
 [/\b(?:salon|lugar|local|venue|place|hall) (?:para|for|to have) (?:una? |the |an? |mi |my )?(?:te de|baby shower|fiesta|cumple\w*|boda|reunion|evento|quince|party|wedding|birthday|event)/,'organizacion_eventos'],
 [/\b(?:limpi(?!ando)\w*|aseo|clean(?:ing)?|cleaner)\b.{0,14}\b(?:local(?:es)? comercial(?:es)?|oficinas?|tiendas?|negocio|empresa|mi local|shop|store|business|company|offices?)\b/,'limpieza_oficinas'],
 [/\b(?:bano|banos|servicio sanitario|bathroom)\b.{0,14}\b(?:no (?:me )?(?:sirven?|funciona|baja)|mal[oa]|dan(?:o|ad)\w*|not working|broken)\b/,'plomeria'],
 [/\b(?:pisos?|floor)\b.{0,14}\b(?:quebrad\w*|levantad\w*|danad\w*|floj\w*|cracked|broken)\b/,'pisos'],
 // «Que me lave el carro» is a car wash, not the mechanic; whoever cuts the grass is the gardener, also with branches to take away.
 [/\b(?:lav(?:ar|e|en|arme|arlo|o)|wash(?:es|ed|ing)?|clean) (?:me )?(?:el|mi|un|the|my|a) (?:carro|auto|car|truck|camioneta)\b/,'@lavacar'],
 [/\b(?:cort(?:ar|e|en|arme)|chape(?:ar|e|en)|mow\w*|cut\w*) (?:me )?(?:el |the |my )?(?:[sz]acate|cesped|pasto|lawn|grass)\b/,'jardineria'],
 // «El doctor me mandó unas pastillas, dónde las consigo»: who sells them, not another doctor.
 [new RegExp(`\\b${MEDICINA}\\b.{0,30}\\b(?:donde|where)\\b.{0,20}\\b${CONSEGUIR}\\b|\\b(?:donde|where)\\b.{0,20}\\b${CONSEGUIR}\\b.{0,20}\\b${MEDICINA}\\b|\\b${CONSEGUIR}\\b.{0,14}\\b${MEDICINA}\\b`),'@farmacias'],
 [new RegExp(`\\b${TAPADO}\\b.{0,25}\\b${DESAGUE}\\b|\\b${DESAGUE}\\b.{0,25}\\b${TAPADO}\\b`),'plomeria'],
 // The septic tank has who empties it; the one of water is the plumber's.
 [/\b(?:tanques?|fosas?) septic[oa]s?\b|\bseptic\b/,'limpieza_de_tanques_septicos'],
 [new RegExp(`\\b${LAVAR}\\b.{0,14}\\b${TANQUE}\\b|\\bwater tank cleaning\\b`),'plomeria'],
 [new RegExp(`\\b${LAVAR}\\b.{0,14}\\b(?:sillon(?:es)?|sofas?|muebles|colchon(?:es)?|couch(?:es)?|mattress(?:es)?)\\b`),'lavado_muebles'],
 // What broke is the appliance, not the pipe.
 [/\b(?:lavadora|secadora|refri\w*|nevera|lavaplatos|lavavajillas|microondas|horno|cocina electrica|congelador|washer|washing machine|dryer|fridge|refrigerator|dishwasher|freezer|oven)\b.{0,14}\b(?:bota|tira|gotea|no (?:enciende|prende|enfria|calienta|centrifuga|lava|seca|sirve|funciona)|hace (?:ruido|bulla)|se (?:dano|jodio|descompuso|malogro)|leak\w*|broke\w*|not working|stopped)\b/,'reparacion_electrodomesticos'],
 // A ramp to be built, not one the place has («farmacia con rampa»).
 [/(?<!\b(?:con|with|teng\w*|tien\w*|hay|has|have|having) (?:\w+ ){0,3})\b(?:rampas?|ramps?)\b/,'construccion'],
 // A day care or a place to leave it, said of an animal: not a kindergarten (round 51).
 [/\b(?:guarderia|hotel|hospedaje|pension|daycare|day care|boarding|kennel)s? (?:canin[oa]|para|pa|de|for) (?:\w+ ){0,2}(?:perr\w*|gat[oa]s?|gatit\w*|mascotas?|cachorr\w*|dogs?|cats?|pets?|pupp(?:y|ies))\b|\b(?:dog|cat|pet|puppy)s? (?:boarding|daycare|day care|hotels?|kennels?)\b|\b(?:donde|quien|where|someone|somebody)\b.{0,14}\b(?:dejar|cuid\w*|leave|watch|look after)\b.{0,14}\b(?:mi|mis|my|our|al|a la) (?:\w+ )?(?:perr\w*|gat[oa]s?|mascotas?|dogs?|cats?|pets?)\b/,'cuido_mascotas'],
 // A wedding and who takes the photos: the photographer of events.
 [/\b(?:fotograf\w*|photograph\w*|fotos)\b.{0,30}\b(?:boda|bodas|matrimonio|casamiento|quince ?anos?|wedding|weddings|elopement)\b|\b(?:boda|matrimonio|casamiento|nos casamos|me caso|wedding|getting married)\b.{0,40}\b(?:fotograf\w*|photograph\w*)\b/,'fotografia_eventos'],
 [/\b(?:dog|cat|pet|puppy)s? (?:sitters?|sitting|walkers?|walking)\b|\b(?:watch|look after|take care of) (?:our|my|the) (?:\w+ )?(?:dogs?|cats?|pets?|pupp(?:y|ies))\b/,'cuido_mascotas'],
 [/\b(?:sillas? de ruedas|muletas?|andaderas?|wheelchairs?|crutches)\b/,'venta_equipo_medico_dental'],
 // A fence that is not electric.
 [/\b(?:poner|pongan|hacer|hagan|instalar|instalen|construir|arreglar|reparar|build|install|repair)\b.{0,8}\b(?:cercas?|mallas?|verjas?|portonci\w+|portones|fences?)\b(?! electric)/,'herreria'],
 // The signal that does not reach the house is the network, not a broken phone; whoever used to sew is still sewing.
 [/\b(?:no (?:me |nos )?(?:llega|entra|hay)|sin|no|bad|weak|poor|mala|poca)\b.{0,14}\b(?:senal|cobertura|signal|reception|coverage)\b.{0,24}\b(?:casa|cuarto|piso|finca|oficina|negocio|house|home|room|office|floor)\b/,'redes_internet'],
 [/\b(?:cos(?:ia|ian|e|en)|costurer\w*) (?:ropa|muy|bien|lindo)|\bque (?:cos(?:ia|ian|e|en|iera))\b/,'costura_y_arreglos_de_ropa'],
 // Water that comes in with the rain is the roof, not a pipe.
 [/\b(?:agua|gotea|gotas|moja|filtra\w*|water|leaks?|drip\w*)\b.{0,30}\b(?:cuando|si|con|al|when|with|if)\b.{0,12}\b(?:llueve|llover|lluvias?|aguacero|rains?|raining)\b|\b(?:cuando llueve|when it rains)\b.{0,30}\b(?:agua|gotea|moja|filtra|water|leaks?|drips?)\b/,'techos'],
 // To buy the material is not to hire who installs it.
 [new RegExp(`\\b(?:compr\\w*|venden?|venta de|consigo|buy|sells?)\\b.{0,14}\\b${MATERIAL}\\b`),'@ferreterias?kind=hardware,building_materials,diy,trade'],
];
/** A fact counts only where its category exists: some were approved later and are not in every site. */
let hechos:{de:object;leer:(t:string)=>string|null}|null=null;
const hechoDe=(t:string):string|null=>{
 const de=gruposDelCatalogo();if(hechos?.de!==de)hechos={de,leer:unaVezPorTexto(x=>HECHOS.find(([r,ref])=>r.test(x)&&(ref.startsWith('@')||de.has(ref)))?.[1]??null)};
 return hechos.leer(t);
};
/** The room of the house, already set aside by `foco`: alone it is not the need («la pila de la cocina» is not a chef). */
const CUARTOS=new Set(['cocina','bano','sala','cuarto','dormitorio','patio','cochera','kitchen','bathroom','bedroom','garage'].map(clave));

/** What surrounds the need and is not it: who is asking («soy adulta mayor»), the room («el tubo de la cocina») and the language
 *  the person wants to be served in. */
const ALREDEDOR=[
 // «El teléfono de un plomero» is about the plumber.
 /\b(?:deme |digame |paseme |give me |whats |what is )?(?:el |los |un |the |a )?(?:numeros?|telefonos?|celular|whatsapp|contactos?|phone(?: number)?|number|contact) (?:de|for|of) (?=(?:un|una|algun|alguna|a|an|some)\b)/g,
 /\b(?:soy|somos)(?: (?!y\b|pero\b|necesit|busc|ocup)\w+){1,4}?(?= (?:y|pero|necesit\w*|busc\w*|ocup\w*|se|tengo|vivo|quiero)\b|$)/g,
 /\b(?:(?:de|en) (?:la|el|mi|una?)|del|in (?:the|my|our)|of the|from the) (?:cocina|bano|sala|cuarto|dormitorio|patio|cochera|kitchen|bathroom|bedroom|living room|garage)\b/g,
 /\b(?:que |who |and )?(?:hablen?|speaks?|speaking) (?:good )?(?:ingles|espanol|english|spanish)\b/g,
];
const foco=(t:string)=>ALREDEDOR.reduce((x,r)=>x.replace(r,' '),t).replace(/\s+/g,' ').trim();

/** «Un electricista para cambiar la ducha eléctrica»: whom they ask for is said, and the rest is the work. The longest name in the sentence was
 *  the work («ducha eléctrica», a water heater), so another trade was offered. Only trades that say by themselves what they do: a «técnico» or a
 *  «doctor» depends on what follows. The wiring of a car is another trade. */
const CON_OFICIO=/^(.*\b(?:electricistas?|fontaner[oa]s?|plomer[oa]s?|carpinter[oa]s?|albaniles|albanil|soldador(?:es)?|jardiner[oa]s?|cerrajer[oa]s?|electricians?|plumbers?|carpenters?|welders?|gardeners?|locksmiths?|masons?)(?: (?:industrial(?:es)?|residencial(?:es)?|buen[oa]|barat[oa]|certificad[oa]|de confianza|urgente))?) (?:(?:para|pa) (?:que )?(?:(?:me|nos|le) )?[a-z]*(?:[aei]r(?:me|nos|l[oae]s?|se)?|[ae]n?)\b|que (?:me |nos |le )?\w+|(?:to|who|that) (?:can )?\w+)/;
const elOficio=(text:string):string|null=>{const t=fold(text),x=CON_OFICIO.exec(t);return x&&!/\b(?:y|and|o|or|carros?|autos?|motos?|cars?|trucks?|vehicul\w*)\b/.test(t)&&!/\b(?:no|not|ni)\b/.test(x[1]!)&&frase(x[1]!)?x[1]!:null;};
/** How much a match can be trusted. `dudosa`: a loose keyword or a guessed spelling inside a longer message («clean my airbnb», «puedo
 *  empezar»). Read the message in its context, or ask, before searching. null = no category. */
function leerCertezaDe(dice:string,locale:'es'|'en'='es'):'segura'|'dudosa'|null{
 if(nombreEntero(dice))return 'segura';
 // «No, perdón, un plomero»: what they correct with is not part of the need.
 const text=sinCondiciones(dice).replace(/^\s*(?:(?:no|perd[oó]n|disculpe|digo|mejor|sorry|wait|actually|i mean|not (?:that|those)(?: one)?|es[oae]s?)[\s,.]+)+(?=(?:una?|an?|el|la)\s)/i,'');
 if(!objetivoDe(text,locale))return null;
 if(elOficio(text))return 'segura';
 const t=fold(text).replace(/\b(?:para|for) (?:unas? |about )?\d+ (?:personas?|people|guests|pax)\b/g,' ').replace(/\s+/g,' ').trim();if(hechoDe(t))return 'segura';
 const base=fold(conUnas(t)),e=frase(foco(base)||base);
 if(!e){const w=t.split(' ').filter(x=>!SUELTAS.has(x));return w.length<=2||!frase(text,true)&&!mismaFamilia(text)&&!conError(text)?'segura':'dudosa';}
 if(e.prioridad>=2.5)return 'segura';
 const suyas=new Set(e.clave.split(' ')),resto=clave(t).split(' ').filter(x=>!suyas.has(x)&&!SUELTAS.has(x));
 return resto.length||/^(?:no|ya|si|is|are|do|does|can|puedo|sera|cual|que|para)\b/.test(t)?'dudosa':'segura';
}
export const certezaDe=unaVezConTodo(leerCertezaDe,200,versionDelCatalogo);
/** What the message says besides the name the rules matched, without the words that go around any need. A strong word inside a longer story
 *  («50 camisetas con el logo de la soda») is only a mention: with anything left here, the rules do not decide alone. */
function leerLoQueQueda(dice:string):string[]{
 const text=sinCondiciones(dice),base=fold(conUnas(text)),e=frase(foco(base)||base);
 const suyas=new Set(e?.clave.split(' ')??[]);
 return clave(text).split(' ').filter(x=>x.length>1&&!suyas.has(x)&&!SUELTAS.has(x));
}
export const loQueQueda=unaVezConTodo(leerLoQueQueda,200,versionDelCatalogo);
/** «¿Cuánto cuesta un pintor?» in the middle of a letter: the price of that service, not of the document. */
export const precioDeUnServicio=(text:string)=>{const t=fold(text);return /\b(?:un|una|el|la|an?|the) \w/.test(t)&&!/\b(?:carta|curriculum|cv|hoja|pdf|documento|letter|resume|document|cotizacion|quote|servicio|service)\b/.test(t)&&certezaDe(text)!==null;};
/** Said around any need, in the form `clave` leaves them («necesito» loses its «-ito», like a diminutive: «neces»). */
const SUELTAS=new Set('ocup necesit neces busc quier alguien quien hay donde algun un una el la los las en de por para con y me mi que q a al favor porfa buena bueno buen hola urgent hoy cerca i need want looking for find a an the in near me my someone some any good please to and is there where can'.split(' '));

/** The category a text asks for, or null. The place must already be out of the text («Liberia» is not «librería»). */
/** «Técnico de ascensores», «solar panel technician»: «técnico» alone is IT support, and what follows is of no category here. Gives what they asked for, in
 *  their words; null = there is a category for it, or it is of computers. */
/** «Técnico de ascensores», «gate technician»: of what. null = it does not say it, or it is of computers. */
function loDelTecnico(dice:string):string|null{
 const t=fold(dice).replace(/[.!?¿¡]+/g,' ').replace(/\s+/g,' ').trim();if(t.split(' ').length>14||/\b(?:trabaj\w*|empleo|brete|vacante|job|hiring|soy|i am|im|curso|estudi\w*|curriculum|resume|cuanto|how much)\b/.test(t))return null;
 const es=/\b(?:tecnic[oa]s?|instalador(?:es|a)?) (?:de|en|para) (?:(?:el|la|los|las|mi|mis|un|una) )?((?:(?!en\b|que\b|para\b|cerca\b|por\b|urgente\b|hoy\b)[a-z]+ ?){1,4})/.exec(t),en=/(?:^|\b(?:an?|the|for|need|find|what about|how about) )((?:(?!an?\b|the\b|for\b|need\b|find\b|looking\b|i\b)[a-z]+ ){1,3})(?:technicians?|techs?|installers?)\b/.exec(t),de=(es?.[1]??en?.[1]??'').trim();
 if(!de||/\b(?:compu\w*|laptops?|pc|redes?|wifi|internet|sistemas?|software|informatica|soporte|it|tech|network\w*|printers?|impresoras?|servidor\w*|servers?|windows|equipos?|confianza|gas|experiencia|verdad|good|local|certified|licensed|cheap)\b/.test(de))return null;
 return de;
}
export function tecnicoSinCategoria(dice:string,l:'es'|'en'='es'):string|null{
 const de=loDelTecnico(dice),suyo=de&&objetivoDe(de,l);if(!de||suyo&&suyo.servicio!=='musica')return null;
 const o=objetivoDe(dice,l);return !o||o.servicio==='soporte_tecnico'?de:null;
}
/** «Busco consultoría para negocios de alimentos»: the whole of what they ask for is the name of a category, before any piece of it is set aside. */
const nombreEntero=(dice:string):Destino|null=>{const t=fold(dice);return terminos().nombres.get(t)??terminos().nombres.get(t.replace(/^(?:(?:hola|buenas|busco|ocupo|necesito|quiero|i need|we need|looking for|un|una|an?|el|la|los|las|the) )+/,''))??null;};
function leerObjetivoDe(dice:string,locale:'es'|'en'='es'):Objetivo|null{
 const nombre=nombreEntero(dice);if(nombre)return nombre.fila?deFila(nombre.fila):deServicio(nombre.servicio!);
 const entero=sinReserva(sinCondiciones(dice)),oficio=elOficio(entero),text=oficio??entero;
 if(fold(text).length<2)return null;
 // The name of a category is that category, whatever words it has («Tours and museums» is not a museum).
 const exacta=terminos().nombres.get(fold(text));if(exacta)return exacta.fila?deFila(exacta.fila):deServicio(exacta.servicio!);
 // «Técnico de elevadores»: of elevators; «técnico» alone is IT support.
 const del=frase(text)?.destino.servicio==='soporte_tecnico'?loDelTecnico(text):null,suyo=del&&objetivoDe(del,locale);if(suyo&&suyo.servicio!=='musica')return suyo;
 // «Un cerrajero en Escazú y también alguien que lave muebles»: one thing at a time, the first one first.
 const [primera,...resto]=text.split(/[,.;]?\s+(?:(?:y|and)\s+)?(?:tambi[eé]n|adem[aá]s|also)\s+/i);
 if(resto.length){const o=objetivoDe(primera!,locale);if(o)return o;}
 // Selling one's own things is not a category here («vender mi carro» is not a mechanic).
 if(/\b(vender|vendo|sell|selling) (mi|mis|my|un|una)\b/.test(fold(text)))return null;
 // «Mi abuelita necesita que alguien la cuide de noche».
 if(/\b(abuel\w+|mama|papa|adult[oa]s? mayor\w*|grandm\w+|grandp\w+|grandfather|elderly)\b.{0,50}\b(cuide|cuiden|cuidarl[oa]|take care of|look after)\b|\b(cuid(?:e|en|ar|ando)|take care of|look after|caring for)\b.{0,14}\b(abuel\w+|mama|papa|adult[oa]s? mayor\w*|mother|father|mom|dad|grandm\w+|grandp\w+|elderly)\b/.test(fold(text)))return deServicio('cuidado_adultos');
 // «It» is not the trade «IT».
 const dicho=/[A-Z]{2}/.test(text)?text:text.replace(/\bit\b/g,' ');
 const hecho=hechoDe(fold(oficio??entero)),destino=hecho?comoDestino(hecho):null;
 if(destino)return destino.fila?deFila(destino.fila):deServicio(hecho!);
 const base=fold(conUnas(dicho)),solo=foco(base),todo=frase(dicho),e=(solo&&solo!==base?frase(solo)??mismaFamilia(solo):null)??(solo&&solo!==base&&todo&&CUARTOS.has(todo.clave)?null:todo)??mismaFamilia(dicho)??conError(dicho)??frase(dicho,true);
 if(e)return e.destino.fila?deFila(e.destino.fila):deServicio(e.destino.servicio!);
 // Whole sentences the search box already understands («la ducha no calienta»).
 const hit=fold(text).includes(' ')?resolveStrongCategoryIntent(text,locale):null;
 return hit?deServicio(hit.id):null;
}
export const objetivoDe=unaVezConTodo(leerObjetivoDe,200,versionDelCatalogo);
let suyas:{de:object;por:Map<string,Set<string>>}|null=null;
export const raizDe=raiz;
const NINGUNA=new Set<string>(),sinTildes=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'');
/** The roots of the words a category is known by (its names, keywords and sayings). `cat`: its Spanish name. */
export function palabrasDe(cat:string):Set<string>{
 const {de,entradas}=terminos();
 if(suyas?.de!==de){
  suyas={de,por:new Map()};
  for(const e of entradas.values()){const o=e.destino.fila?deFila(e.destino.fila):deServicio(e.destino.servicio!),k=sinTildes(o.etiqueta.es),v=suyas.por.get(k)??new Set<string>();for(const w of e.clave.split(' '))if(w.length>2)v.add(w);suyas.por.set(k,v);}
 }
 return suyas.por.get(sinTildes(cat))??NINGUNA;
}
/** «Mariscos» is one kind of «Restaurantes»: the same section, with something more said. */
export function esUnaClaseDe(uno:Objetivo|null,otro:Objetivo|null):boolean{const a=uno?.vistas[0],b=otro?.vistas[0];return !!a&&!!b&&a.section===b.section&&Object.keys(a.filtro??{}).length>0;}
/** How an objective is written down for the tool call and the question set: «plomeria» or «@restaurantes». */
export const refDe=(o:Objetivo)=>o.pagina?`@${o.pagina.section}${o.pagina.query?`?${o.pagina.query}`:''}`:o.servicio!;
