import {getAllCategories,getCategoryLabel,normalizeText,resolveCategoryIntent} from '@/lib/data/categories';
import {allLocationSuggestions,searchLocations,type LocationSuggestion} from '@/lib/data/location-search';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {ToolResult} from '@/lib/asistente/types';

/**
 * Entender una búsqueda en español de Costa Rica, sin modelo (0 neuronas). Lo comparten las cinco herramientas de
 * buscar_* y la ruta del asistente (planBusqueda = el camino determinístico de router.ts; si devuelve confianza 'baja',
 * la ruta le pasa la frase al modelo rápido con routeAndExtract y la herramienta vuelve a entender lo que él extrajo).
 * Puro: solo catálogo y geografía estáticos, así los tests de node lo cargan sin red.
 */

const fold=(t:string)=>normalizeText(t).replace(/[^a-z0-9ñ\s]/g,' ').replace(/\s+/g,' ').trim();
const padded=(t:string)=>` ${fold(t)} `;
const has=(p:string,terms:readonly string[])=>terms.some(term=>p.includes(` ${term} `));

// ------------------------------------------------------------------ servicio → categoría del catálogo
/** Cómo lo dice la gente → id del catálogo. Frases completas (se buscan como palabras enteras, la más larga gana). */
const SINONIMOS:Record<string,string[]>={
 aire_acondicionado:['aire','aires','aire acondicionado','aires acondicionados','a c','minisplit','mini split','split','clima','climatizacion'],
 plomeria:['fontanero','fontaneros','fontaneria','plomero','plomeros','fuga de agua','fuga','tuberia','tubo roto','cañeria','caneria','desatorar','destaquear','inodoro','lavatorio'],
 electricidad:['electricista','electricistas','corto circuito','cortocircuito','breaker','brekers','tomacorriente','enchufe','instalacion electrica'],
 mecanica:['mecanico','mecanicos','mecanico de carros','mecanico automotriz','arreglar el carro','arreglar mi carro','el carro','mi carro','carro','moto','motos'],
 cambio_llantas:['llanta','llantas','llantera','pinchazo','ponchado'],
 hojalateria:['hojalatero','enderezado','enderezar','chapista','pintura de carro','choque'],
 grua:['grua','gruas','remolque'],
 gypsum:['cielo raso','cielorraso','cielos','gypsum','durock','tablayeso'],
 limpieza:['muchacha','empleada domestica','domestica','limpieza de casa','limpiar la casa','limpiar mi casa','señora que limpie','limpieza del hogar','aseo'],
 jardineria:['zacate','chapear','chapea','chapia','jardin','jardinero','cortar el zacate'],
 legal:['abogado','abogada','abogados','divorcio','pension alimentaria'],
 notaria:['notario','notaria','escritura','traspaso'],
 medicina_domicilio:['doctor','doctora','medico','medica','medico a domicilio'],
 odontologia:['dentista','dentistas','muela','muelas','calza'],
 psicologia:['psicologo','psicologa','terapia','ansiedad'],
 carpinteria:['carpintero','mueblero','closet','closets','muebles de cocina','mueble de cocina'],
 pintura:['pintor','pintores','pintar','pintar la casa','pintar mi casa'],
 cerrajeria:['cerrajero','llaves','chapa','chapas','cerradura'],
 reparacion_electrodomesticos:['refri','refris','refrigeradora','lavadora','secadora','microondas','cocina electrica','electrodomestico','electrodomesticos'],
 reparacion_computadoras:['compu','computadora','computadoras','laptop','portatil','pc'],
 reparacion_celulares:['celular','celulares','cel','telefono quebrado','pantalla del cel','iphone'],
 transporte_privado:['chofer','taxi','pirata','transporte','que me lleve','aeropuerto'],
 mudanzas:['mudanza','mudanzas','trasteo','pasteo'],
 fletes:['flete','fletes','camion','acarreo'],
 fumigacion:['fumigar','fumigador','cucarachas','comejen','termitas','chinches','plagas','ratones'],
 techos:['techo','techos','gotera','goteras','canoa','canoas','zinc','hojalateria de techo'],
 herreria:['porton','portones','verjas','rejas','herrero'],
 soldadura:['soldador','soldar','soldadura'],
 cuidado_infantil:['niñera','ninera','cuidar niños','cuidar a mis hijos','cuido de niños'],
 cuidado_adultos:['cuidadora','cuidador','adulto mayor','cuidar a mi mama','cuidar a mi papa','cuidar a mi abuela','cuidar a mi abuelo'],
 idiomas:['ingles','clases de ingles','profe de ingles','profesor de ingles'],
 tutorias:['tutor','tutora','profe','tutorias','clases particulares','repaso'],
 matematicas:['mate','matematica','matematicas','fisica','quimica'],
 veterinaria:['veterinario','veterinaria','vete'],
 peluqueria_canina:['bañar al perro','banar al perro','grooming','peluqueria canina','bañar a mi perro','banar a mi perro'],
 cuido_mascotas:['paseador','pasear al perro','pasear a mi perro','cuidar al perro','cuidar a mi perro','cuido de mascotas'],
 peluqueria:['barbero','barberia','corte de pelo','cortar el pelo','peluquero','peluquera','estilista'],
 unhas:['uñas','unas','manicure','pedicure','acrilicas'],
 maestro_obras:['maestro de obras','maestro de obra'],
 construccion:['albañil','albanil','albañiles','construir','construccion','tapia','tapias','chorrear','chorrea','contrapiso'],
 remodelacion:['remodelar','remodelacion','remodelar el baño','remodelar la cocina'],
 limpieza_piscinas:['piscina','piscinas','picina'],
 contabilidad:['contador','contadora','declaracion','hacienda','planillas'],
 fotografia:['fotografo','fotografa','fotos'],
 panaderias:['queque','queques','pastel','pasteles','repostera','reposteria'],
 camaras_seguridad:['camaras','camaras de seguridad','camara de seguridad'],
 redes_internet:['internet','wifi','router','red wifi'],
 desarrollo_web:['pagina web','sitio web','pagina de internet'],
 masajes:['masaje','masajes','masajista'],
 calentadores:['calentador','calentador de agua','tanque de agua caliente'],
 bombas_agua:['bomba de agua','bomba','hidroneumatico'],
 cercas_electricas:['cerca electrica','cercas electricas'],
 tapiceria:['tapicero','tapizar','sillones'],
 costura_y_arreglos_de_ropa:['costurera','modista','arreglar ropa','ruedos'],
 catering:['catering','bocas','comida para fiesta','comida para evento'],
 dj_sonido:['dj','discomovil','sonido para fiesta'],
 organizacion_eventos:['fiesta','boda','quince años','quinceaños'],
};
const ALIAS:[string,string][]=Object.entries(SINONIMOS).flatMap(([id,terms])=>terms.map(term=>[fold(term),id] as [string,string])).sort((a,b)=>b[0].length-a[0].length);

/** Palabras que solo rodean la necesidad («ocupo un», «diay mae», «en Heredia»). */
const RELLENO=new Set(('ocupo ocupamos necesito necesitamos busco buscamos buscando quiero queria quisiera ando ocuparia hay alguien algun alguna alguno quien que me se le lo la las los el un una unos unas de del para por con en a al y o mi mis su sus nos '
 +'diay mae mop pura vida porfa por favor favor urgente hoy mañana manana ahora ya rapido toque un toque donde cerca zona sector barato barata bueno buena buenos buenas recomienden recomiendan recomendacion '
 +'conocen conoce saben sabe alguien conozca algo tipo como mas muy es son esta estan tengo tiene tienen hacer haga hagan arreglar arregle arreglen reparar repare revisar revise instalar instale cambiar cambie '
 +'servicio servicios profesional profesionales persona gente señor senor señora senora muchacho muchacha joven ver mostrar muestre muestreme deme dame'
).split(' '));
/** Palabras de la petición que no son del servicio: se quitan antes de buscar en texto libre. */
export function nucleo(text:string,extra:readonly string[]=[]){
 const drop=new Set([...RELLENO,...extra.map(fold)]);
 return fold(text).split(' ').filter(w=>w&&!drop.has(w)&&w.length>1).join(' ').trim();
}

export type Categoria={id:string;label:string};
/** El servicio que escribió la persona → categoría existente. 1) sinónimos de Costa Rica, 2) resolveCategoryIntent del catálogo.
 *  null = no se entendió (la herramienta busca en texto libre). */
export function categoriaDe(text:string,locale:'es'|'en'='es'):Categoria|null{
 const p=padded(text);if(p.trim().length<2)return null;
 const ids=new Set(getAllCategories().map(c=>c.id));
 const alias=ALIAS.find(([term,id])=>ids.has(id)&&p.includes(` ${term} `));
 const id=alias?.[1]??(()=>{const hit=resolveCategoryIntent(nucleo(text)||text,locale);return hit&&ids.has(hit.id)?hit.id:null;})();
 return id?{id,label:getCategoryLabel(id,locale)}:null;
}

// ------------------------------------------------------------------ lugar
export type Lugar={provinciaId:string;provincia:string;cantonId:string|null;canton:string|null;/** Lo que se muestra («San Pedro», «Heredia»). */etiqueta:string};
const PROVINCIAS=allLocationSuggestions().filter(l=>l.type==='province');
const CANTONES=allLocationSuggestions().filter((l):l is Extract<LocationSuggestion,{type:'canton'}>=>l.type==='canton');
const nombreProvincia=(id:string)=>PROVINCIAS.find(p=>p.id===id)?.label??'';
const nombreCanton=(id:string)=>CANTONES.find(c=>c.id===id)?.label??null;
/** Cómo se dice en la calle → nombre oficial. */
const APODOS:Record<string,string>={chepe:'San José','chepe centro':'San José',josefino:'San José',pz:'Pérez Zeledón','perez':'Pérez Zeledón','san isidro del general':'Pérez Zeledón',
 'ciudad quesada':'San Carlos',quesada:'San Carlos','la fortuna':'San Carlos',guanacastle:'Guanacaste','heredia centro':'Heredia','alajuela centro':'Alajuela','cartago centro':'Cartago',
 'limon centro':'Limón','puerto limon':'Limón','puntarenas centro':'Puntarenas','san jose centro':'San José','el puerto':'Puntarenas',coronado:'Vásquez de Coronado',
 'zona sur':'Puntarenas','zona norte':'Alajuela',caribe:'Limón'};
/** Apodos que nombran el CANTÓN central (no la provincia). */
const CENTRO=/^(.+) centro$|^centro de (.+)$/;

function aLugar(s:LocationSuggestion):Lugar{
 if(s.type==='province')return {provinciaId:s.id,provincia:s.label,cantonId:null,canton:null,etiqueta:s.label};
 return {provinciaId:s.provinceId,provincia:nombreProvincia(s.provinceId),cantonId:s.id,canton:nombreCanton(s.id),etiqueta:s.label};
}
function exacto(frase:string,soloAdministrativo:boolean):LocationSuggestion|null{
 const f=fold(frase);if(f.length<3)return null;
 const hits=searchLocations(frase).filter(s=>[s.label,...(s.searchAliases??[])].some(n=>fold(n)===f));
 const pool=soloAdministrativo?hits.filter(s=>s.kind==='province'||s.kind==='canton'):hits;
 return pool[0]??null;
}
function distancia(a:string,b:string){
 const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)] as number[]);
 for(let j=1;j<=b.length;j++)d[0]![j]=j;
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i]![j]=Math.min(d[i-1]![j]!+1,d[i]![j-1]!+1,d[i-1]![j-1]!+(a[i-1]===b[j-1]?0:1));
 return d[a.length]![b.length]!;
}
/** Errores de dedo en provincias y cantones («Herdia», «Alajeula», «Perez Seledon»): solo frases de 5+ letras. */
function parecido(frase:string):LocationSuggestion|null{
 const f=fold(frase);if(f.replace(/ /g,'').length<5)return null;
 let best:{s:LocationSuggestion;d:number}|null=null;
 for(const s of [...PROVINCIAS,...CANTONES]){
  const n=fold(s.label);if(Math.abs(n.length-f.length)>2)continue;
  const d=distancia(f,n),max=f.length<=6?1:2;
  if(d<=max&&(!best||d<best.d||(d===best.d&&s.type==='province')))best={s,d};
 }
 return best?.s??null;
}
function porApodo(frase:string):LocationSuggestion|null{
 const f=fold(frase);
 const oficial=APODOS[f];if(oficial){const s=exacto(oficial,true);if(s)return s;}
 const m=CENTRO.exec(f);const centro=m?.[1]??m?.[2];
 if(centro){const c=CANTONES.find(x=>fold(x.label)===fold(centro));if(c)return c;}
 return null;
}

/** Un lugar YA aislado (el parámetro «lugar» de la herramienta): apodos, nombre exacto (también distritos y barrios) o error de dedo. */
export function lugarDe(text:string):Lugar|null{
 const f=fold(text).replace(/^(en|de|por|cerca de|para|zona de|el|la)\s+/,'').replace(/\s+(costa rica|cr)$/,'').trim();
 if(!f)return null;
 const s=porApodo(f)??exacto(f,false)??parecido(f);
 if(s)return aLugar(s);
 // «Heredia, Barva» / «Barva de Heredia»: el más específico que se reconozca.
 const partes=f.split(/\s*,\s*|\s+de\s+/).filter(Boolean);
 if(partes.length>1){const hits=partes.map(p=>porApodo(p)??exacto(p,false)??parecido(p)).filter((x):x is LocationSuggestion=>!!x);
  const canton=hits.find(h=>h.type==='canton');if(canton||hits[0])return aLugar(canton??hits[0]!);}
 return null;
}

/** Un lugar DENTRO de una frase completa. Busca primero después de «en / por / cerca de»; en el resto de la frase solo
 *  provincias y cantones exactos (un distrito como «Carmen» o «Hospital» es también una palabra corriente). */
export function lugarEnFrase(text:string):{lugar:Lugar;frase:string}|null{
 const f=fold(text);
 const words=f.split(' ');
 const tryNgrams=(from:number,to:number,admin:boolean,fuzzy:boolean)=>{
  for(let n=4;n>=1;n--)for(let i=from;i+n<=to;i++){
   const frase=words.slice(i,i+n).join(' ');
   const s=porApodo(frase)??exacto(frase,admin)??(fuzzy&&i===from&&n<=3?parecido(frase):null);
   if(s)return {lugar:aLugar(s),frase};
  }
  return null;
 };
 // Después de la última preposición de lugar.
 for(let i=words.length-1;i>=0;i--){
  if(!['en','por','cerca','zona','sector','alrededores'].includes(words[i]!))continue;
  const start=words[i+1]==='de'||words[i+1]==='del'?i+2:i+1;
  const hit=tryNgrams(start,Math.min(words.length,start+4),false,true);if(hit)return hit;
 }
 return tryNgrams(0,words.length,true,false);
}

// ------------------------------------------------------------------ qué herramienta
export type HerramientaBuscar='buscar_profesionales'|'buscar_negocios'|'buscar_empleos'|'buscar_solicitudes'|'buscar_promociones';
const EMPLEO=['trabajo de','trabajo como','trabajo en','trabajo para mi','busco trabajo','ocupo trabajo','necesito trabajo','quiero trabajar','empleo','empleos','vacante','vacantes','puesto de','plaza de','plazas de','contratan','contratando','brete','chamba','oferta de empleo','ofertas de empleo','oferta de trabajo','ofertas de trabajo','medio tiempo','tiempo completo','teletrabajo','trabajo remoto','trabajos remotos','pasantia'];
const SOLICITUD=['solicitudes','solicitud de','clientes que','clientes para','busco clientes','conseguir clientes','gente que ocupa','gente que necesita','personas que necesitan','quien ocupa','quien necesita','trabajos para hacer','trabajos publicados','proyectos publicados','trabajos de clientes'];
const PROMO=['promo','promos','promocion','promociones','descuento','descuentos','oferta','ofertas','rebaja','rebajas','2x1','ganga','gangas','especial del dia'];
/** Secciones del directorio de negocios (las mismas de src/lib/directory/assistant-tools.ts, palabras de LUGAR, no de oficio). */
export const SECCIONES:Record<string,string[]>={
 farmacias:['farmacia','farmacias','botica'],
 supermercados:['supermercado','supermercados','super','minisuper','mini super','abastecedor'],
 gasolineras:['gasolinera','gasolineras','bomba de gasolina','estacion de servicio'],
 restaurantes:['restaurante','restaurantes','soda','sodas','comer','almorzar','cenar','pizzeria','marisqueria','comida china','chino'],
 cafes:['cafeteria','cafeterias','panaderia','panaderias','bar','bares','heladeria','cafe'],
 pulperias:['pulperia','pulperias','pulpe'],
 ferreterias:['ferreteria','ferreterias','deposito de materiales'],
 hospedaje:['hotel','hoteles','hostal','cabinas','hospedaje','airbnb'],
 salud:['clinica','clinicas','consultorio','ebais','hospital','laboratorio','optica'],
 veterinarias:['veterinaria','veterinarias','tienda de mascotas'],
 talleres:['taller','talleres','taller mecanico','llantera','llanteras'],
 belleza:['salon de belleza','barberia','barberias','peluqueria','peluquerias'],
 gimnasios:['gimnasio','gimnasios','gym','crossfit'],
 tours:['tour','tours','museo','museos'],
 bancos:['banco','bancos','cajero','cajeros','cajero automatico'],
 parqueos:['parqueo','parqueos','estacionamiento'],
 lavacar:['lavacar','lava car','autolavado'],
 tiendas:['tienda de ropa','zapateria','muebleria','libreria','jugueteria'],
 'centros-comerciales':['centro comercial','mall','plaza comercial'],
 'mercados-y-carnicerias':['carniceria','carnicerias','pescaderia','feria del agricultor','feria'],
};
const SECCION_TERMS=Object.entries(SECCIONES).flatMap(([v,ts])=>ts.map(t=>[fold(t),v] as [string,string])).sort((a,b)=>b[0].length-a[0].length);
export function seccionDe(text:string):string|null{const p=padded(text);return SECCION_TERMS.find(([t])=>p.includes(` ${t} `))?.[1]??null;}
export const ETIQUETA_SECCION:Record<string,string>={farmacias:'farmacias',supermercados:'supermercados',gasolineras:'gasolineras',restaurantes:'restaurantes y sodas',cafes:'cafeterías, panaderías y bares',
 pulperias:'pulperías y minisúper',ferreterias:'ferreterías',hospedaje:'hospedajes',salud:'establecimientos de salud',veterinarias:'veterinarias y tiendas de mascotas',talleres:'talleres y servicios para vehículos',
 belleza:'salones de belleza y barberías',gimnasios:'gimnasios',tours:'tours y museos',bancos:'bancos y cajeros',parqueos:'parqueos',lavacar:'lavacar',tiendas:'tiendas','centros-comerciales':'centros comerciales',
 'mercados-y-carnicerias':'mercados y carnicerías'};

/** Modalidad, tipo y experiencia de un empleo, en las llaves que lee /empleos (workplace, employment, experience). */
export function filtrosDeEmpleo(text:string){
 const p=padded(text);
 const workplace=has(p,['remoto','remota','teletrabajo','desde la casa','desde casa','virtual'])?'remote':has(p,['hibrido','hibrida','mixto'])?'hybrid':has(p,['presencial'])?'onsite':'';
 const employment=has(p,['medio tiempo','part time','tiempo parcial'])?'part_time':has(p,['tiempo completo','full time'])?'full_time':has(p,['temporal','por temporada','temporada'])?'temporary':has(p,['por contrato','contrato','freelance','por servicios profesionales'])?'contract':has(p,['pasantia','practica','practicas'])?'internship':'';
 const experience=has(p,['sin experiencia','primer empleo','primer trabajo'])?'any':/\b([1-9])\s*(\+|o mas)?\s*(año|ano)s?\b/.test(fold(text))?(()=>{const n=Number(/\b([1-9])\s*(\+|o mas)?\s*(año|ano)/.exec(fold(text))![1]);return n>=5?'five_plus':n>=3?'three_plus':n>=2?'two_plus':'one_plus';})():'';
 return {workplace,employment,experience};
}
const MODALIDAD:Record<string,string>={remoto:'remote',remote:'remote',teletrabajo:'remote',hibrido:'hybrid',hybrid:'hybrid',presencial:'onsite',onsite:'onsite'};
const TIPO:Record<string,string>={'tiempo completo':'full_time',full_time:'full_time','medio tiempo':'part_time',part_time:'part_time','por contrato':'contract',contrato:'contract',contract:'contract',temporal:'temporary',temporary:'temporary',pasantia:'internship',internship:'internship'};
const EXPERIENCIA:Record<string,string>={'sin experiencia':'any',any:'any','1':'one_plus','1+':'one_plus',one_plus:'one_plus','2':'two_plus','2+':'two_plus',two_plus:'two_plus','3':'three_plus','3+':'three_plus',three_plus:'three_plus','5':'five_plus','5+':'five_plus',five_plus:'five_plus'};
/** Lo que mandó el modelo («remoto», «medio tiempo», «2 años») → llave del tablero; '' si no aplica. */
export const llaveDe={
 modalidad:(v:string)=>MODALIDAD[fold(v)]??filtrosDeEmpleo(v).workplace,
 tipo:(v:string)=>TIPO[fold(v)]??filtrosDeEmpleo(v).employment,
 experiencia:(v:string)=>EXPERIENCIA[fold(v).replace(/\s*(año|ano)s?.*$/,'').replace(/ o mas$/,'+')]??filtrosDeEmpleo(v).experience,
};

export type PlanBusqueda={tool:HerramientaBuscar;input:Record<string,string>;confianza:'alta'|'baja';categoria:Categoria|null;lugar:Lugar|null};
/** Camino determinístico de la búsqueda (router.ts, paso 2). confianza 'baja' = la ruta debería preguntarle al modelo rápido. */
export function planBusqueda(text:string,locale:'es'|'en'='es'):PlanBusqueda{
 const p=padded(text);
 const enFrase=lugarEnFrase(text);
 const lugar=enFrase?.lugar??null;
 const sinLugar=enFrase?fold(text).replace(new RegExp(`\\b${enFrase.frase}\\b`),' '):fold(text);
 const categoria=categoriaDe(sinLugar,locale);
 const lugarTxt=lugar?.etiqueta??'';
 const cuando=has(p,['ahora','ahorita','ya mismo','en este momento'])?'ahora':has(p,['hoy'])?'hoy':has(p,['mañana','manana'])?'mañana':'';
 if(has(p,EMPLEO)){
  const f=filtrosDeEmpleo(text);
  const puesto=nucleo(sinLugar,['trabajo','trabajos','empleo','empleos','vacante','vacantes','puesto','plaza','plazas','oferta','ofertas','contratan','contratando','brete','chamba','trabajar','remoto','remota','teletrabajo','hibrido','presencial','medio','tiempo','completo','temporal','contrato','pasantia','experiencia','sin','años','ano','anos','año'])||'';
  return {tool:'buscar_empleos',input:{puesto:puesto||'empleo',lugar:lugarTxt,modalidad:f.workplace,tipo:f.employment,experiencia:f.experience},confianza:'alta',categoria,lugar};
 }
 if(has(p,SOLICITUD)){
  const servicio=nucleo(sinLugar,['solicitudes','solicitud','clientes','cliente','trabajos','trabajo','proyectos','publicados','publicadas','conseguir','ocupa','necesita','necesitan','personas'])||categoria?.label||'';
  return {tool:'buscar_solicitudes',input:{servicio:servicio||'todas',lugar:lugarTxt},confianza:servicio||lugar?'alta':'baja',categoria,lugar};
 }
 if(has(p,PROMO)){
  const tema=nucleo(sinLugar,['promo','promos','promocion','promociones','descuento','descuentos','oferta','ofertas','rebaja','rebajas','2x1','ganga','gangas','especial','dia','vigente','vigentes'])||'';
  return {tool:'buscar_promociones',input:{tema:tema||'todas',lugar:lugarTxt,solo_descuento:has(p,['descuento','descuentos','rebaja','rebajas'])?'sí':''},confianza:'alta',categoria,lugar};
 }
 const seccion=seccionDe(sinLugar);
 // «mecánico» es un oficio (profesionales); «taller» es un lugar (negocios). Un oficio del catálogo gana salvo que la sección sea explícita.
 if(seccion&&!(categoria&&!SECCIONES[seccion]!.some(t=>p.includes(` ${fold(t)} `)&&fold(t).length>3))){
  const abierto=has(p,['abierto','abierta','abiertos','abiertas','de turno','24 horas'])?'sí':'';
  const precio=/\b(precio|precios|cuanto cuesta|cuanto vale|mas barato|mas barata)\b/.test(fold(text));
  const producto=precio?nucleo(sinLugar,['precio','precios','cuanto','cuesta','vale','barato','barata','abierto','abierta',...SECCIONES[seccion]!.flatMap(t=>fold(t).split(' '))]):'';
  return {tool:'buscar_negocios',input:{seccion,lugar:lugarTxt,abierto_ahora:abierto,producto},confianza:'alta',categoria,lugar};
 }
 const servicio=categoria?.label??nucleo(sinLugar);
 return {tool:'buscar_profesionales',input:{servicio:servicio||fold(text),lugar:lugarTxt,cuando},confianza:categoria?'alta':'baja',categoria,lugar};
}

/** Una respuesta corta («Heredia») junto con lo último que pidió la persona. aporta=false: el texto no dice nada que se entienda
 *  («asdkjh qwe») y lo junto sería la búsqueda anterior tal cual; no se repite. */
export function planConAnterior(text:string,anterior:string,locale:'es'|'en'='es'):{plan:PlanBusqueda;aporta:boolean}{
 const plan=planBusqueda(`${anterior} ${text}`,locale),solo=planBusqueda(anterior,locale);
 return {plan,aporta:plan.tool!==solo.tool||JSON.stringify(plan.input)!==JSON.stringify(solo.input)};
}

// ------------------------------------------------------------------ respuesta
export type Item={title:string;subtitle?:string;href:string};
export const prefijo=(locale:'es'|'en')=>prefijoDeIdioma(locale);
export const qs=(o:Record<string,string|null|undefined>)=>{const s=new URLSearchParams(Object.entries(o).filter((e):e is [string,string]=>!!e[1])).toString();return s?`?${s}`:'';};
/** Niveles para ampliar cuando no hay resultados: cantón → provincia (→ todo el país solo si `pais`). Negocios y
 *  profesionales presenciales NO pasan al país: un súper de Cartago no le sirve a quien está en Nicoya. */
export function niveles(lugar:Lugar|null,o:{pais?:boolean}={pais:true}):(Lugar|null)[]{
 if(!lugar)return [null];
 const out:(Lugar|null)[]=[lugar];
 if(lugar.cantonId)out.push({provinciaId:lugar.provinciaId,provincia:lugar.provincia,cantonId:null,canton:null,etiqueta:lugar.provincia});
 if(o.pais!==false)out.push(null);
 return out;
}
export const dondeTxt=(l:Lugar|null)=>l?`en ${l.etiqueta}`:'en todo Costa Rica';
/** Enlace a publicar una solicitud con servicio y zona puestos (publish-project-modal lee categoria, provincia y canton). */
export function publicarHref(locale:'es'|'en',categoria:Categoria|null,lugar:Lugar|null){
 return `${prefijo(locale)}/publicar-solicitud${qs({categoria:categoria?.id,provincia:lugar?.provinciaId,canton:lugar?.cantonId})}`;
}
/** Arma la respuesta común: hasta 5 resultados, aviso de ampliación y botón a la página completa con los filtros. */
export function respuesta(o:{encontrados:Item[];que:string;pedido:Lugar|null;usado:Lugar|null;href:string;ctaLabel:string;vacio?:{text:string;href:string;ctaLabel:string}}):ToolResult{
 const items=o.encontrados.slice(0,5);
 if(!items.length&&o.vacio)return {kind:'answer',text:o.vacio.text,href:o.vacio.href,ctaLabel:o.vacio.ctaLabel,items:[]};
 const amplio=o.pedido&&o.usado!==o.pedido;
 const text=amplio&&o.usado===null?`No encontré ${o.que} ${dondeTxt(o.pedido)}${o.pedido!.cantonId?` ni en ${o.pedido!.provincia}`:''}. Estos son de otras zonas del país:`
  :amplio?`No encontré ${o.que} ${dondeTxt(o.pedido)}. Estos están en la misma provincia, ${dondeTxt(o.usado)}:`:`${o.que.charAt(0).toUpperCase()+o.que.slice(1)} ${dondeTxt(o.usado)}:`;
 return {kind:'answer',text,href:o.href,ctaLabel:o.ctaLabel,items};
}
/** Lugar en texto para el filtro «location» de los tableros (coincidencia por texto en location_label): el cantón, no el barrio. */
export const ubicacionTablero=(l:Lugar|null)=>l?(l.canton??l.provincia):'';
