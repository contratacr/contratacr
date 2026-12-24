import {getCategoryLabel,normalizeText} from '@/lib/data/categories';
import {objetivoDe,type Objetivo} from '@/lib/asistente/objetivo';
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
/** Palabras que solo rodean la necesidad («ocupo un», «diay mae», «en Heredia»). */
const RELLENO=new Set(('ocupo ocupamos necesito necesitamos busco buscamos buscando quiero queria quisiera ando ocuparia hay alguien algun alguna alguno quien que me se le lo la las los el un una unos unas de del para por con en a al y o mi mis su sus nos '
 +'si claro dale yes ok okay ahorita diay mae mop pura vida porfa por favor favor urgente hoy mañana manana ahora ya rapido toque un toque donde cerca zona sector barato barata bueno buena buenos buenas recomienden recomiendan recomendacion '
 +'conocen conoce saben sabe alguien conozca algo tipo como mas muy es son esta estan tengo tiene tienen hacer haga hagan arreglar arregle arreglen reparar repare revisar revise instalar instale cambiar cambie '
 +'servicio servicios profesional profesionales negocio negocios lugar lugares sitio persona gente señor senor señora senora muchacho muchacha joven ver mostrar muestre muestreme deme dame '
 +'ayuda ayudeme ayudarme atiende atienden atienda disponible disponibles urgencia emergencia cotizacion cotizaciones available quote quotes urgency emergency abierto abierta abiertos abiertas mejor mejores bonito bonita tuanis casa comprar compro venden vende conseguir consigo puedo '
 +'i im a an the my me we our to for of in on at near around by with and or is are am be do does can could would should want need needs looking look find finding search somewhere someone somebody anyone anybody something anything thing things where who what which that there '
 +'help please get buy see show open now today tomorrow urgent cheap best good nice great home house service services professional professionals business businesses person people place places close nearest here some any it'
).split(' '));
/** Palabras de la petición que no son del servicio: se quitan antes de buscar en texto libre. */
export function nucleo(text:string,extra:readonly string[]=[]){
 const drop=new Set([...RELLENO,...extra.map(fold)]);
 return fold(text).split(' ').filter(w=>w&&!drop.has(w)&&w.length>1).join(' ').trim();
}

export type Categoria={id:string;label:string};
/** El servicio del catálogo que nombra el texto, para lo que solo entiende de servicios (tableros, publicar una solicitud).
 *  null = no se entendió, o es un tipo de lugar sin servicio propio. */
export function categoriaDe(text:string,locale:'es'|'en'='es'):Categoria|null{
 const id=objetivoDe(text,locale)?.servicio;
 return id?{id,label:getCategoryLabel(id,locale)}:null;
}

// ------------------------------------------------------------------ lugar
export type Lugar={provinciaId:string;provincia:string;cantonId:string|null;canton:string|null;/** Lo que se muestra («San Pedro», «Heredia»). */etiqueta:string};
const PROVINCIAS=allLocationSuggestions().filter(l=>l.type==='province');
const CANTONES=allLocationSuggestions().filter((l):l is Extract<LocationSuggestion,{type:'canton'}>=>l.type==='canton');
const nombreProvincia=(id:string)=>PROVINCIAS.find(p=>p.id===id)?.label??'';
const nombreCanton=(id:string)=>CANTONES.find(c=>c.id===id)?.label??null;
/** Cómo se dice en la calle → nombre oficial. */
const APODOS:Record<string,string>={chepe:'San José',sabana:'San José','la sabana':'San José','sabana norte':'San José','sabana sur':'San José','chepe centro':'San José',josefino:'San José',pz:'Pérez Zeledón','perez':'Pérez Zeledón','san isidro del general':'Pérez Zeledón',
 'ciudad quesada':'San Carlos',quesada:'San Carlos','la fortuna':'San Carlos',guanacastle:'Guanacaste','heredia centro':'Heredia','alajuela centro':'Alajuela','cartago centro':'Cartago',
 'limon centro':'Limón','puerto limon':'Limón','puntarenas centro':'Puntarenas','san jose centro':'San José','el puerto':'Puntarenas',coronado:'Vásquez de Coronado',
 goico:'Goicoechea',curri:'Curridabat','el coco':'Carrillo','playas del coco':'Carrillo','playa del coco':'Carrillo','coco beach':'Carrillo',desampa:'Desamparados',guada:'Goicoechea',escazu:'Escazú',tama:'Santa Cruz','manuel antonio':'Quepos','puerto viejo':'Talamanca',fortuna:'San Carlos',arenal:'San Carlos',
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

/** «Escazú, San José», «Barva de Heredia»: the canton said right before its province is the place, not the whole province. */
function conCanton(text:string,provincia:Lugar,frase:string):{lugar:Lugar;frase:string}|null{
 const t=` ${fold(text)} `;
 for(const c of CANTONES)for(const n of [`${fold(c.label)} ${frase}`,`${fold(c.label)} de ${frase}`]){
  if(!t.includes(` ${n} `))continue;
  const lugar=aLugar(c);if(lugar.provinciaId===provincia.provinciaId)return {lugar,frase:n};
 }
 return null;
}

/** Un lugar YA aislado (el parámetro «lugar» de la herramienta): apodos, nombre exacto (también distritos y barrios) o error de dedo. */
export function lugarDe(text:string):Lugar|null{
 // «La Unión», «La Cruz», «El Guarco»: the article is part of the name.
 const tal=exacto(text,false);if(tal)return aLugar(tal);
 const suyo=enProvincia(text);if(suyo)return suyo.lugar;
 const f=fold(text).replace(/^(en|de|por|cerca de|para|zona de|el|la|in|near|around|at)\s+/,'').replace(/\s+(costa rica|cr)$/,'').trim();
 if(!f)return null;
 for(const p of PROVINCIAS){const hit=conCanton(f,aLugar(p),fold(p.label));if(hit?.frase===f)return hit.lugar;}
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
 const hit=enProvincia(text)??buscarLugar(text);
 return hit&&!hit.lugar.cantonId?conCanton(text,hit.lugar,hit.frase)??hit:hit;
}
/** «San Rafael de Alajuela»: of the places with that name, the one in that province. */
function enProvincia(text:string):{lugar:Lugar;frase:string}|null{
 const f=fold(text);
 for(const p of PROVINCIAS){
  const pn=fold(p.label),m=new RegExp(`\\b((?:[a-z]+ ){1,4})(?:de |en )?${pn}\\b`).exec(f);if(!m)continue;
  const w=m[1]!.trim().split(' ').filter((x,i,l)=>!(i===l.length-1&&(x==='de'||x==='en')));
  for(let n=Math.min(4,w.length);n>=2;n--){
   const nombre=w.slice(-n).join(' ');if(PROVINCIAS.some(x=>fold(x.label)===nombre))continue;
   const s=searchLocations(nombre).filter(x=>x.type!=='province'&&[x.label,...(x.searchAliases??[])].some(y=>fold(y)===nombre)),suyo=s.map(aLugar).find(x=>fold(x.provincia)===pn);
   if(suyo&&s.length>1)return {lugar:{...suyo,etiqueta:`${suyo.etiqueta}, ${suyo.provincia}`},frase:m[0].slice(m[0].indexOf(nombre))};
  }
 }
 return null;
}
function buscarLugar(text:string):{lugar:Lugar;frase:string}|null{
 const f=fold(text);
 const words=f.split(' ');
 const tryNgrams=(from:number,to:number,admin:boolean,fuzzy:boolean)=>{
  for(let n=4;n>=1;n--)for(let i=from;i+n<=to;i++){
   const frase=words.slice(i,i+n).join(' ');
   // «para» is also a district (Pará): only with its accent.
   if(frase==='para'&&!/par[áÁ]/i.test(text))continue;
   const s=porApodo(frase)??exacto(frase,admin)??(fuzzy&&i===from&&n<=3?parecido(frase):null);
   if(s)return {lugar:aLugar(s),frase};
  }
  return null;
 };
 // Después de la última preposición de lugar.
 for(let i=words.length-1;i>=0;i--){
  if(!['en','por','cerca','zona','sector','alrededores','in','near','around','at','close'].includes(words[i]!))continue;
  const start=['de','del','to'].includes(words[i+1]??'')?i+2:i+1;
  const hit=tryNgrams(start,Math.min(words.length,start+4),false,true);if(hit)return hit;
 }
 const admin=tryNgrams(0,words.length,true,false);if(admin)return admin;
 // «We just moved to Playas del Coco»: a town of two words or more after these; one alone is also a common word.
 for(let i=0;i<words.length-2;i++)if(['to','from','de','desde','hasta','hacia','a'].includes(words[i]!))for(let n=Math.min(4,words.length-i-1);n>=2;n--){
  const frase=words.slice(i+1,i+1+n).join(' '),s=porApodo(frase)??exacto(frase,false);if(s)return {lugar:aLugar(s),frase};
 }
 return null;
}

// ------------------------------------------------------------------ qué herramienta
export type HerramientaBuscar='buscar_opciones'|'buscar_empleos'|'buscar_solicitudes'|'buscar_promociones';
const EMPLEO=['looking for a job','looking for work','need a job','find a job','trabajo de','trabajo como','trabajo en','trabajo para mi','busco trabajo','ocupo trabajo','necesito trabajo','quiero trabajar','empleo','empleos','vacante','vacantes','puesto de','plaza de','plazas de','contratan','contratando','brete','chamba','oferta de empleo','ofertas de empleo','oferta de trabajo','ofertas de trabajo','medio tiempo','tiempo completo','teletrabajo','trabajo remoto','trabajos remotos','pasantia','chances','chance de','jobs','job openings','remote job','part time job','full time job','job as','work as','hiring','vacancies','internship'];
const SOLICITUD=['solicitudes','solicitud de','clientes que','clientes para','busco clientes','conseguir clientes','gente que ocupa','gente que necesita','personas que necesitan','quien ocupa','quien necesita','trabajos para hacer','trabajos publicados','proyectos publicados','trabajos de clientes','requests','find clients','new clients','people who need'];
const PROMO=['promo','promos','promocion','promociones','descuento','descuentos','oferta','ofertas','rebaja','rebajas','2x1','ganga','gangas','especial del dia','promotion','promotions','deal','deals','discount','discounts','offers','specials'];
/** «Mi sobrino anda buscando»: for whom, not the job. */
const DE_QUIEN_ES=/\b(?:para |for )?(?:mi|mis|un|una|my|a) (?:sobrin|herman|hij|prim|amig|espos|novi|cunad|mama|papa|ti[oa]\b|vecin|nephew|niece|son\b|daughter|brother|sister|friend|wife|husband|cousin|girlfriend|boyfriend)\w*(?: (?:que|who))?(?: (?:anda|esta|is|needs|quiere|ocupa|necesita|wants|lleva|busca))?(?: (?:buscando|looking))?\b/g;
/** Who the person is («para estudiantes», «for english speakers») or when they can work is not the job they look for. */
const PARA_QUIEN=/\b(?:para|for) (?:(?:una |a |an )?(?:personas?|gente|people|someone|alguien)(?: (?:que (?:hable[ns]?|sepan?)|who (?:speak|speaks)|with|without|sin|con|mayor(?:es)?(?: de)?|over)(?: \w+){1,2})?|(?:estudiantes?|students?|jovenes|adultos(?: mayores)?|mayores(?: de)?|extranjeros?|foreigners?|expats?|jubilad[oa]s?|retirees?|mujeres|hombres|women|men|teens?|teenagers?)(?: \d+(?: anos)?)?|(?:english|spanish) speakers?)\b|\b(?:que habl[eo]n?|who speaks?) (?:ingles|espanol|english|spanish)\b|\b(?:los )?fin(?:es)? de semana\b|\bweekends?\b/g;
/** «De lo que sea»: any job, not one called «sea». */
const LO_QUE_SEA=/\b(?:(?:de|en|a) )?(?:lo que (?:sea|salga|haya|aparezca|encuentre)|cualquier (?:cosa|puesto|trabajo)|cualquiera|whatever|anything)\b/g;
const TRABAJO_PARA=/\b(?:hay|sale|tienen) algo (?:de|como) (?:bodeguer[oa]|cajer[oa]|chofer|saloner[oa]|vendedor[a]?|miscelane[oa]|recepcionista|cociner[oa]|guarda|dependiente|asistente|secretaria|mensajero|operari[oa])\b|\b(?:trabajos?|empleos?|jobs?|work) (?:(?:para|for) (?:personas?|gente|people|estudiantes?|students?|jovenes|adultos|mayores|extranjeros?|foreigners?|expats?|jubilad[oa]s?|retirees?|mujeres|hombres)\b|sin experiencia\b|(?:los )?fin(?:es)? de semana\b)/;
/** Modalidad, tipo y experiencia de un empleo, en las llaves que lee /empleos (workplace, employment, experience). */
export function filtrosDeEmpleo(text:string){
 const p=padded(text);
 const workplace=has(p,['remoto','remota','teletrabajo','desde la casa','desde casa','virtual','remote','work from home'])?'remote':has(p,['hibrido','hibrida','mixto','hybrid'])?'hybrid':has(p,['presencial','on site','onsite'])?'onsite':'';
 const employment=has(p,['medio tiempo','part time','tiempo parcial'])?'part_time':has(p,['tiempo completo','full time'])?'full_time':has(p,['temporal','por temporada','temporada','temporary','seasonal'])?'temporary':has(p,['por contrato','contrato','freelance','por servicios profesionales'])?'contract':has(p,['pasantia','practica','practicas','internship'])?'internship':'';
 const experience=has(p,['sin experiencia','primer empleo','primer trabajo','no experience','without experience'])?'any':/\b([1-9])\s*(\+|o mas)?\s*(año|ano)s?\b/.test(fold(text))?(()=>{const n=Number(/\b([1-9])\s*(\+|o mas)?\s*(año|ano)/.exec(fold(text))![1]);return n>=5?'five_plus':n>=3?'three_plus':n>=2?'two_plus':'one_plus';})():'';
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

export type PlanBusqueda={tool:HerramientaBuscar;input:Record<string,string>;confianza:'alta'|'baja';objetivo:Objetivo|null;categoria:Categoria|null;lugar:Lugar|null};
const ABIERTO=['abierto','abierta','abiertos','abiertas','de turno','24 horas','open now','open','24 hours'];
/** Camino determinístico de la búsqueda (router.ts, paso 2). confianza 'baja' = la ruta debería preguntarle al modelo rápido.
 *  soloServicio: el texto ya se sabe que pide un trabajo («que me coticen…»); no se prueba con los tableros. */
export function planBusqueda(text:string,locale:'es'|'en'='es',o:{soloServicio?:boolean}={}):PlanBusqueda{
 const p=padded(text);
 const enFrase=lugarEnFrase(text);
 const lugar=enFrase?.lugar??null;
 // Con la ñ: «uñas» no es «unas».
 const conEnie=text.toLowerCase().replace(/ñ/g,'\u0001').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\u0001/g,'ñ').replace(/[^a-z0-9ñ\s]/g,' ').replace(/\s+/g,' ').trim();
 const sinLugar=enFrase?conEnie.replace(new RegExp(`\\b${enFrase.frase}\\b(?: de ([a-z]+))?`),(todo:string,de?:string)=>de&&lugarDe(de)?' en ':todo.replace(enFrase.frase,' en ')):conEnie;
 const objetivo=objetivoDe(sinLugar,locale);
 const categoria=objetivo?.servicio?{id:objetivo.servicio,label:getCategoryLabel(objetivo.servicio,locale)}:null;
 const lugarTxt=lugar?.etiqueta??'';
 const cuando=has(p,['ahora','ahorita','ya mismo','en este momento','right now','now'])?'ahora':has(p,['hoy','today'])?'hoy':has(p,['mañana','manana','tomorrow'])?'mañana':'';
 if(!o.soloServicio&&(has(p,EMPLEO)||TRABAJO_PARA.test(fold(text)))){
  const f=filtrosDeEmpleo(text);
  const puesto=nucleo(sinLugar.replace(DE_QUIEN_ES,' ').replace(PARA_QUIEN,' ').replace(LO_QUE_SEA,' '),['trabajo','trabajos','empleo','empleos','vacante','vacantes','puesto','plaza','plazas','oferta','ofertas','contratan','contratando','brete','chamba','chance','chances','trabajar','remoto','remota','teletrabajo','hibrido','presencial','medio','tiempo','completo','temporal','contrato','pasantia','experiencia','sin','aplicar','aplico','postularme','postular','apply','applying','solo','only','años','ano','anos','año',
   'job','jobs','work','working','from','desde','remote','part','full','time','hiring','vacancies','openings','as','experience','no','without'])||'';
  return {tool:'buscar_empleos',input:{puesto:puesto||'empleo',lugar:lugarTxt,modalidad:f.workplace,tipo:f.employment,experiencia:f.experience},confianza:'alta',objetivo,categoria,lugar};
 }
 if(!o.soloServicio&&has(p,SOLICITUD)){
  const servicio=nucleo(sinLugar,['solicitudes','solicitud','clientes','cliente','trabajos','trabajo','proyectos','publicados','publicadas','conseguir','ocupa','necesita','necesitan','personas','requests','clients','new','jobs'])||categoria?.label||'';
  return {tool:'buscar_solicitudes',input:{servicio:servicio||'todas',lugar:lugarTxt},confianza:servicio||lugar?'alta':'baja',objetivo,categoria,lugar};
 }
 if(!o.soloServicio&&has(p,PROMO)){
  const tema=nucleo(sinLugar,['promo','promos','promocion','promociones','descuento','descuentos','oferta','ofertas','rebaja','rebajas','2x1','ganga','gangas','especial','dia','vigente','vigentes','promotion','promotions','deal','deals','discount','discounts','offers','specials'])||'';
  return {tool:'buscar_promociones',input:{tema:tema||'todas',lugar:lugarTxt,solo_descuento:has(p,['descuento','descuentos','rebaja','rebajas','discount','discounts'])?'sí':''},confianza:'alta',objetivo,categoria,lugar};
 }
 const precio=/\b(precio|precios|cuanto cuesta|cuanto vale|mas barato|mas barata|price of|how much is|cheapest)\b/.test(p);
 const seccion=objetivo?.pagina?.section;
 const producto=precio&&seccion&&['farmacias','supermercados','pulperias'].includes(seccion)?nucleo(sinLugar,['precio','precios','cuanto','cuesta','vale','barato','barata','price','how','much','cheapest',...fold(`${objetivo!.etiqueta.es} ${objetivo!.etiqueta.en}`).split(' '),'farmacia','supermercado','pharmacy','supermarket','super']):'';
 return {tool:'buscar_opciones',input:{que:objetivo?objetivo.etiqueta[locale]:nucleo(sinLugar)||fold(text),lugar:lugarTxt,cuando,abierto_ahora:has(p,ABIERTO)?'sí':'',modalidad:/\b(videoconsulta|en linea|virtual|online|por video|video call)\b/.test(p)?'video':'',producto},confianza:objetivo?'alta':'baja',objetivo,categoria,lugar};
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
export const dondeTxt=(l:Lugar|null,en=false)=>l?`${en?'in':'en'} ${l.etiqueta}`:en?'in all of Costa Rica':'en todo Costa Rica';
/** Enlace a publicar una solicitud con servicio y zona puestos (publish-project-modal lee categoria, provincia y canton). */
export function publicarHref(locale:'es'|'en',categoria:Categoria|null,lugar:Lugar|null){
 return `${prefijo(locale)}/publicar-solicitud${qs({categoria:categoria?.id,provincia:lugar?.provinciaId,canton:lugar?.cantonId})}`;
}
/** Arma la respuesta común: hasta 5 resultados, aviso de ampliación y botón a la página completa con los filtros. */
export function respuesta(o:{encontrados:Item[];/** Shown before in this chat. */repetidos?:boolean;que:string;pedido:Lugar|null;usado:Lugar|null;href:string;ctaLabel:string;locale?:'es'|'en';vacio?:{text:string;href:string;ctaLabel:string}}):ToolResult{
 const items=o.encontrados.slice(0,5),en=o.locale==='en',donde=(l:Lugar|null)=>dondeTxt(l,en);
 if(!items.length&&o.repetidos)return {kind:'answer',text:en?`For now there are no more ${o.que}: I already showed you all of them.`:`Por ahora no hay más ${o.que}: ya le mostré todo lo que hay.`,href:o.href,ctaLabel:o.ctaLabel,items:[]};
 if(!items.length&&o.vacio)return {kind:'answer',text:o.vacio.text,href:o.vacio.href,ctaLabel:o.vacio.ctaLabel,items:[]};
 const amplio=o.pedido&&o.usado!==o.pedido,Que=o.que.charAt(0).toUpperCase()+o.que.slice(1);
 const text=amplio&&o.usado===null
  ?en?`I found no ${o.que} ${donde(o.pedido)}${o.pedido!.cantonId?` or elsewhere in ${o.pedido!.provincia}`:''}. These are in other parts of the country:`
     :`No encontré ${o.que} ${donde(o.pedido)}${o.pedido!.cantonId?` ni en ${o.pedido!.provincia}`:''}. Estos son de otras zonas del país:`
  :amplio?en?`I found no ${o.que} ${donde(o.pedido)}. These are in the same province, ${o.usado!.etiqueta}:`:`No encontré ${o.que} ${donde(o.pedido)}. Estos están en la misma provincia, ${donde(o.usado)}:`
  :`${Que} ${donde(o.usado)}:`;
 return {kind:'answer',text,href:o.href,ctaLabel:o.ctaLabel,items};
}
/** Lugar en texto para el filtro «location» de los tableros (coincidencia por texto en location_label): el cantón, no el barrio. */
export const ubicacionTablero=(l:Lugar|null)=>l?(l.canton??l.provincia):'';

/** Without the links already shown in this chat (`excluir`, one per line). */
export const sinRepetir=<T,>(items:readonly T[],excluir:string,href:(x:T)=>string):T[]=>{const v=new Set(excluir.split('\n').map(h=>h.replace(/^\/en\//,'/')));return items.filter(x=>!v.has(href(x)));};
