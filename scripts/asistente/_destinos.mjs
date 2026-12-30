// Every place the assistant can send a person, and whether the site really understands that address. No model, network or database.
// The rules are not copied here: they are read from the code of each page (its route, its filters, the list of panel sections, where the
// login goes back), so a page that changes its address breaks the test and not the button.
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
export const raiz=new URL('../../',import.meta.url),lee=f=>readFileSync(new URL(f,raiz),'utf8');
const src=m=>import(new URL(`src/${m}`,raiz).href);
const {esRutaDeBusqueda,filtrosDeRuta,rutaDeBusqueda}=await src('lib/buscar-url.ts'),{getAllCategories,esServicioDelCatalogo}=await src('lib/data/categories.ts'),{PROVINCES,getCantonsByProvince}=await src('lib/data/cr-geography.ts');
const {parseSectionParams}=await src('lib/directory/search-schemas.ts'),{SECTION_PATHS}=await src('lib/buscar-url.ts'),{EMPLOYMENT_TYPES,WORKPLACE_TYPES,EXPERIENCE_LEVELS}=await src('lib/jobs.ts'),{priceGuideHref}=await src('lib/price-guides/guide-link.ts');
const {parseWorkFilter}=await src('lib/work-hours.ts');
const {ASK_RUBROS,askCanton}=await src('lib/directory/ask-businesses.ts');

/** The page.tsx that answers an address, «(lista)» folders included; the dynamic folder only when no fixed one is called so. */
export function paginaDe(ruta){
 const partes=ruta.split('/').filter(Boolean);
 const baja=(dir,i)=>{
  const hijos=readdirSync(new URL(dir,raiz),{withFileTypes:true}),grupos=hijos.filter(h=>h.isDirectory()&&/^\(/.test(h.name));
  if(i===partes.length){if(hijos.some(h=>h.name==='page.tsx'))return `${dir}page.tsx`;}
  else{const d=hijos.find(h=>h.isDirectory()&&h.name===partes[i])??hijos.find(h=>h.isDirectory()&&/^\[\w+\]$/.test(h.name)),r=d&&baja(`${dir}${d.name}/`,i+1);if(r)return r;}
  for(const g of grupos){const r=baja(`${dir}${g.name}/`,i);if(r)return r;}
  return null;
 };
 return baja('src/app/[locale]/',0);
}
const conjunto=(texto,nombre)=>new Set([...new RegExp(`const ${nombre}[^=]*= new Set<Tab>\\(\\[([^\\]]*)\\]`).exec(texto)[1].matchAll(/"([a-z_]+)"/g)].map(m=>m[1]));
const PANEL=lee('src/app/[locale]/dashboard/profesional/mi-panel.tsx'),SECCIONES=conjunto(PANEL,'ALL_TABS'),SOLO_OFRECE=conjunto(PANEL,'OFFER_ONLY');
/** Sections of Mi negocio that open an empty form with nueva=1 (business-panel.tsx, sales-workspace.tsx). */
const CON_NUEVA=new Set([.../\["Agenda","Clientes","Inventario"\]\.includes\(section\)&&params\.get\("nueva"\)==="1"/.test(lee('src/components/pro/business-panel.tsx'))?['pro_agenda','pro_clients','pro_inventory']:[],.../params\.get\('nueva'\)==='1'/.test(lee('src/components/pro/sales-workspace.tsx'))?['quotes']:[]]);
const VISTAS_DE_AJUSTES=new Set([...lee('src/lib/pro/company-views.ts').matchAll(/'([a-z-]+)'/g)].map(m=>m[1]));
/** A screen of the business: its page exists and reads `lugar`, or it would open another one of theirs. */
const LEE_LUGAR=new Map(['estadisticas','resenas','ofertas','fotos','mensajes','perfil','menu','reservas','lugar'].map(x=>[`/dashboard/negocio/${x}`,/searchParams/.test(lee(`src/app/[locale]/dashboard/negocio/${x}/page.tsx`))&&/\blugar\b.*=await searchParams/.test(lee(`src/app/[locale]/dashboard/negocio/${x}/page.tsx`))]));
const FOCOS=new Set(['hours','location','verification']);
/** Where the login goes back: its own function, taken from the page. */
export const vuelveA=(0,eval)(`(${stripTypeScriptTypes(/function meaningfulRedirect[\s\S]*?\n\}\n/.exec(lee('src/app/[locale]/login/page.tsx'))[0])})`);
/** Tools that open with nothing filled in: these keys and no other. */
const VACIAS={'/publicar-solicitud':[],'/cotizar':[],'/empleos/publicar':[],'/promociones/publicar':[],'/soporte':[]};
/** Filters each board reads from the address, and what each one admits. */
const libre=()=>true,TABLERO={q:libre,location:v=>PROVINCES.some(p=>p.name===v||getCantonsByProvince(p.id).some(c=>c.name===v)),categoria:v=>esServicioDelCatalogo(v)};
const TABLEROS={'/empleos':{...TABLERO,workplace:v=>v in WORKPLACE_TYPES,employment:v=>v in EMPLOYMENT_TYPES,experience:v=>v in EXPERIENCE_LEVELS},'/solicitudes':TABLERO,'/promociones':{...TABLERO,descuento:v=>v==='1'}};
/** Pages that need nobody signed in and take no filter. */
const FIJAS=new Set(['/','/servicios','/herramientas','/ayuda','/como-funciona','/como-ordenamos','/privacidad','/terminos','/registro','/registro/cliente','/login','/olvide-contrasena','/notificaciones','/mensajes','/mis-reservas','/guias-de-precios','/pautas-de-resenas','/yo']);
const FUENTES_OFICIALES=new Set(JSON.parse(lee('src/lib/price-guides/data.json')).guides.flatMap(g=>g.official.map(o=>o.url)));
export const sinIdioma=h=>h.replace(/^\/en(?=\/|\?|$)/,'')||'/';

/** What is wrong with an address, in words; [] = right. `quien`: visitante, cliente, profesional, admin. `suyos`: the businesses the account manages. */
export function problemas(href,{locale,quien='visitante',suyos=null}={}){
 const mal=[];
 // The only address outside the site: the source of an official figure shown in place of an estimate.
 if(FUENTES_OFICIALES.has(href))return [];
 if(!/^\/(?!\/)/.test(href))return [`no es una dirección del sitio: ${href}`];
 if(locale&&!['/en','/es'].includes(href)&&/^\/en(?=\/|\?|$)/.test(href)!==(locale==='en'))mal.push('pierde el idioma');
 if(['/en','/es'].includes(href))return mal;
 const url=new URL(sinIdioma(href),'https://x'),ruta=url.pathname,q=url.searchParams,claves=[...q.keys()],otras=(...si)=>claves.filter(k=>!si.includes(k));
 if(new Set(claves).size!==claves.length)mal.push('repite un filtro');
 // The search of a service or a place (/profesionales/plomeria/heredia).
 if(esRutaDeBusqueda(ruta,esServicioDelCatalogo)&&ruta!=='/buscar'){
  const f=filtrosDeRuta(ruta,esServicioDelCatalogo)??{},tramos=ruta.split('/').filter(Boolean).slice(1);
  if(f.categoria&&!esServicioDelCatalogo(f.categoria))mal.push(`categoría que no existe: ${f.categoria}`);
  if(tramos.length>=2&&!f.provincia||tramos.length>=3&&!f.canton)mal.push('lugar que la búsqueda no entiende');
  if(q.has('modalidad')&&!['in_person','video'].includes(q.get('modalidad')))mal.push(`modalidad que la búsqueda no entiende: ${q.get('modalidad')}`);
  if(q.has('atiende')&&!parseWorkFilter(q.get('atiende')))mal.push('horario que la búsqueda no entiende');
  if(otras('modalidad','atiende','q').length)mal.push(`filtro que la búsqueda no lee: ${otras('modalidad','atiende','q')}`);
  if(rutaDeBusqueda({...f})!==ruta)mal.push(`salta a otra dirección: ${rutaDeBusqueda({...f})}`);
  return mal;
 }
 const pagina=paginaDe(ruta==='/buscar'?'/profesionales':ruta);if(!pagina)return [...mal,'no hay página en esa dirección'];
 if(SECTION_PATHS.includes(ruta.slice(1))){
  const p=new URLSearchParams(q);p.set('vertical',ruta.slice(1));
  const {parsed,kept}=parseSectionParams(p),caen=claves.filter(k=>kept.get(k)!==q.get(k));
  if(caen.length||parsed&&'ok' in parsed&&!parsed.ok)mal.push(`filtro que la sección no entiende: ${caen}`);
  const prov=q.get('province'),c=q.get('canton'),P=PROVINCES.find(x=>x.name===prov);
  if(prov&&!P)mal.push(`provincia que no existe: ${prov}`);if(c&&!(P&&getCantonsByProvince(P.id).some(x=>x.name===c)))mal.push(`cantón que no existe: ${c}`);
  return mal;
 }
 if(TABLEROS[ruta]){for(const [k,v] of q)if(!TABLEROS[ruta][k]?.(v))mal.push(`filtro que ${ruta} no entiende: ${k}=${v}`);return mal;}
 if(VACIAS[ruta]){if(claves.length)mal.push(`la herramienta no abre vacía: ${claves}`);return mal;}
 if(ruta==='/dashboard/profesional'){
  const tab=q.get('tab'),modo=q.get('mode');
  if(tab&&!SECCIONES.has(tab))mal.push(`sección del panel que no existe: ${tab}`);
  if(modo&&!['use','offer'].includes(modo))mal.push(`modo que no existe: ${modo}`);
  if(q.has('focus')&&!(tab==='profile'&&FOCOS.has(q.get('focus'))))mal.push(`foco que no existe: ${q.get('focus')}`);
  if(q.has('nuevo')&&!(['cv','carta'].includes(tab)&&q.get('nuevo')==='1'))mal.push('nuevo=1 sin documento');
  if(q.has('nueva')&&!(CON_NUEVA.has(tab)&&q.get('nueva')==='1'))mal.push('nueva=1 en una sección sin formulario');
  if(q.has('empresa')&&!(tab==='pro_company'&&VISTAS_DE_AJUSTES.has(q.get('empresa'))))mal.push(`ajuste que no existe: ${q.get('empresa')}`);
  if((/^pro_/.test(tab??'')||q.has('nueva'))&&quien!=='admin')mal.push(`${tab} es de Mi negocio y esta cuenta no lo abre`);
  if(otras('tab','mode','focus','nuevo','nueva','empresa').length)mal.push(`la herramienta no abre vacía: ${otras('tab','mode','focus','nuevo','nueva','empresa')}`);
  if(quien==='cliente'&&(SOLO_OFRECE.has(tab)||q.get('focus')))mal.push(`${tab} es solo de quien ofrece servicios: a un cliente lo pasa a Mis solicitudes`);
  if(vuelveA(href)!==href)mal.push('no vuelve ahí después de entrar');
  return mal;
 }
 if(ruta==='/dashboard/negocio'||LEE_LUGAR.has(ruta)){
  if(claves.length&&!LEE_LUGAR.get(ruta))mal.push(`${ruta} no lee cuál negocio`);
  if(otras('lugar').length)mal.push(`la herramienta no abre vacía: ${otras('lugar')}`);
  if(q.has('lugar')&&suyos&&!suyos.includes(q.get('lugar')))mal.push(`negocio que esta cuenta no administra: ${q.get('lugar')}`);
  if(!q.has('lugar')&&suyos?.length>1&&ruta!=='/dashboard/negocio')mal.push('no dice cuál de sus negocios');
  if(vuelveA(href)!==href)mal.push('no vuelve ahí después de entrar');
  return mal;
 }
 // «Preguntar a los negocios»: the kind and, at most, the canton; the page reads nothing else from here.
 if(ruta==='/preguntar-a-negocios'){
  if(!Object.hasOwn(ASK_RUBROS,q.get('rubro')??''))mal.push(`rubro que no existe: ${q.get('rubro')}`);
  if(q.has('canton')&&!askCanton(q.get('canton')))mal.push(`cantón que no existe: ${q.get('canton')}`);
  if(otras('rubro','canton').length)mal.push('parámetro que la página no lee');return mal;
 }
 if(ruta==='/registro/profesional'){if(otras('negocio').length||q.has('negocio')&&q.get('negocio')!=='1')mal.push('parámetro que el registro no lee');return mal;}
 if(/^\/profesionales\/[a-z0-9-]+$/.test(ruta)){if(otras('cotizar').length)mal.push('parámetro que el perfil no lee');return mal;}
 if(/^\/guias-de-precios\/[a-z-]+$/.test(ruta)){if(!getAllCategories().some(c=>priceGuideHref(c.id)===ruta))mal.push('guía que no existe');return mal;}
 if(/^\/(negocios|promociones|solicitudes)\/[a-z0-9-]+$/.test(ruta)||/^\/empleos\/[a-z0-9-]+(?:\/postular)?$/.test(ruta))return claves.length?[...mal,`parámetro de más: ${claves}`]:mal;
 if(ruta==='/buscar'||FIJAS.has(ruta)){if(claves.length)mal.push(`parámetro de más: ${claves}`);if(['/mensajes','/notificaciones'].includes(ruta)&&vuelveA(href)!==href)mal.push('no vuelve ahí después de entrar');return mal;}
 return [...mal,'destino nuevo: agregue su comprobación en _destinos.mjs'];
}
/** The shape of an address: what changes from one person to the next becomes *. */
export function forma(href){
 const [ruta,q='']=sinIdioma(href).split('?'),p=new URLSearchParams(q);
 const r=esRutaDeBusqueda(ruta,esServicioDelCatalogo)?ruta==='/buscar'?ruta:'/profesionales':ruta.replace(/^\/(profesionales|negocios|empleos|solicitudes|promociones|guias-de-precios)\/(?!publicar$|mis-)[^/]+/,'/$1/*');
 const fijas=[...p].filter(([k])=>['tab','mode','focus','nuevo','nueva','empresa','cotizar','negocio'].includes(k)).map(([k,v])=>`${k}=${v}`);
 return r+(fijas.length?`?${fijas.join('&')}`:'');
}
/** Every address of an answer, with the words of its button. */
export const enlacesDe=r=>[...(r.href?[{texto:r.ctaLabel??'',href:r.href,boton:true}]:[]),...(r.items??[]).map(x=>({texto:x.title,href:x.href})),
 ...(r.professionals??[]).flatMap(x=>[x.profileHref,x.requestHref,x.actionHref].filter(Boolean).map(href=>({texto:x.name,href}))),...(r.draft?.href?[{texto:r.draft.title,href:r.draft.href}]:[])];
export const opcionesDe=r=>[...(r.chips??[]),...(r.followUps??[])].map(c=>typeof c==='string'?{label:c,text:c}:c);
