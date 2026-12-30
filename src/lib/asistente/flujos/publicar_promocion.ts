import {definirFlujo,type Campo,type Hecho,type Opcion} from '@/lib/asistente/flujos/tipos';
import {fold,leerNumero,leerOpcion,partesDeZona} from '@/lib/asistente/flujos/leer';
import {SIN_PERFIL,l,montos,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';
import {getAllCategories,getCategoryLabel} from '@/lib/data/categories';
import {guidedSetFor} from '@/lib/projects/guided-questions';
import {objetivoDe} from '@/lib/asistente/objetivo';
import {MAX_MONEY_AMOUNT,MAX_OFFER_QUANTITY} from '@/lib/forms/numeric-validation';
import type {ToolContext} from '@/lib/asistente/types';

/** Publish a promotion with the data and the endpoint of offer-form (POST /api/offers): price and photo are required. */
const TIPO:Opcion[]=[{id:'service_offer',es:'Servicio',en:'Service',alias:['servicio en promocion']},{id:'product',es:'Producto',en:'Product'},{id:'package',es:'Paquete',en:'Package',alias:['combo','bundle']}];
const UNIDAD:Opcion[]=[{id:'total',es:'Total',en:'Total'},{id:'hour',es:'Por hora',en:'Per hour',alias:['la hora']},{id:'session',es:'Por sesión',en:'Per session'},{id:'project',es:'Por proyecto',en:'Per project'},{id:'month',es:'Por mes',en:'Per month',alias:['al mes','mensual']}];
async function pro(ctx:ToolContext):Promise<{id:string;servicios:string[]}|null>{
 if(!ctx.user)return null;
 const db=await servidor.db();
 const {data}=await db.from('professionals').select('id, professions, category_id').eq('profile_id',ctx.user.id).maybeSingle();
 return data?.id?{id:data.id,servicios:[...new Set<string>([...(Array.isArray(data.professions)?data.professions:[]),data.category_id].filter((x:unknown):x is string=>typeof x==='string'&&!!x))]}:null;
}
/** Of the same trade: the same questions when a request is posted, or the same section («sillones» goes with cleaning). The section
 *  of the home holds trades that have nothing to do with each other. */
const afin=(a:string,b:string)=>{const g=(id:string)=>getAllCategories().find(c=>c.id===id)?.groupId;return a===b||guidedSetFor(a).id===guidedSetFor(b).id||!!g(a)&&g(a)===g(b)&&g(a)!=='hogar';};
const limpio=(t:string)=>t.replace(/₡|colones/gi,' ').replace(/\b[245678]\d{3}-?\d{4}\b/g,' ');
/** «A 15 mil, antes 20 mil»: the amount after «antes» is the previous price. */
const ANTES=/\b(?:antes|precio anterior|precio viejo|old price|previous price|en vez de|en lugar de|before|was|regular|instead of)\b[^\d₡]{0,16}(₡?\s?\d[\d.,]*(?:\s\d{3}\b)*\s*(?:mil\b|k\b)?)/i;
const antesDe=(t:string)=>{const m=ANTES.exec(t),n=m?montos(limpio(m[1]!))[0]:null;return n?String(n):null;};
const ahora=(t:string)=>{const sin=t.replace(ANTES,' ').replace(/(^|\s)-\s*\d[\d .,]*/g,'$1');if(!/₡|\bcolones\b|\d\s*mil\b|\d\s*k\b|\d{1,3}[ .,]\d{3}\b|\d{4,}/i.test(sin))return null;const n=montos(limpio(sin)).find(x=>x>=500);return n?String(n):null;};
const rango=(v:unknown)=>Number(v)>=1&&Number(v)<=MAX_MONEY_AMOUNT?null:{es:'Escriba un monto válido en colones.',en:'Enter a valid amount in colones.'};
const TITULO=/(?:promoci[oó]n|promo|oferta|promotion|offer|deal)(?:\s*:\s*|\s+(?:de|del|para|en|for|on|of)\s+)(?:un |una |el |la |a |an )?(.+?)(?=\s+(?:(?:a|por|at|for|hasta|until|antes|con|with)\s+)?₡?\d|\s+(?:hasta|until|antes|before)(?![a-z])|[,.;:]|$)/i;
/** «Es un servicio»: the type, said when something else was asked. */
const tipoSolo:Campo['desvio']=t=>{const m=/^(?:(?:es|son|it s|its|it is) )?(?:una? |an? )?(servicio|producto|paquete|combo|service|product|package)$/.exec(fold(t)),v=m&&leerOpcion(m[1]!,TIPO);return v?{datos:{tipo:v}}:null;};
const AGREGUELO={es:'Si no está entre sus servicios, agréguelo primero: escriba "agregar un servicio".',en:'If it is not one of your services, add it first: write "add a service".'};
/** Said for anything that is not a price of ₡100 or more: «1», «gratis», «a convenir», dollars. */
const PRECIO_REAL={es:'El precio tiene que ser real y en colones, de ₡100 en adelante (no se publica gratis ni "a convenir"). Por ejemplo "25 mil".',en:'The price has to be a real one in colones, ₡100 or more (it cannot be free or "to be agreed"). For example "25,000".'};
const CAMPOS:Campo[]=[
 {clave:'titulo',tipo:'texto',etiqueta:{es:'Promoción',en:'Promotion'},pregunta:{es:'¿Qué promociona? Un título corto, por ejemplo "Limpieza de sillones".',en:'What are you promoting? A short title, for example "Sofa cleaning".'},min:3,max:120,
  // «Es un servicio» answers the next question, not this one.
  desvio:tipoSolo,
  extraer:t=>{const m=TITULO.exec(t)?.[1]?.trim();return m&&m.length>=3&&m.length<=100&&!/^\d/.test(m)?m.charAt(0).toUpperCase()+m.slice(1):null;}},
 {clave:'servicio',tipo:'categoria',etiqueta:{es:'Categoría',en:'Category'},pregunta:{es:'¿A cuál de sus servicios pertenece?',en:'Which of your services is it for?'},conSesion:true,
  opciones:async(_,ctx)=>((await pro(ctx))?.servicios??[]).map(id=>({id,es:getCategoryLabel(id,'es'),en:getCategoryLabel(id,'en')})),desvio:tipoSolo,ayuda:AGREGUELO,noEntendi:AGREGUELO,
  // The only service is taken when the promotion does not name another one («corte de cabello» is not electrical work).
  deLaCuenta:async(ctx,d)=>{const s=(await pro(ctx))?.servicios??[],titulo=typeof d.titulo==='string'?d.titulo:'',suyo=titulo?objetivoDe(titulo,ctx.locale)?.servicio:null;return titulo&&s.length===1&&(!suyo||afin(suyo,s[0]!))?s[0]!:null;}},
 {clave:'tipo',tipo:'opcion',etiqueta:{es:'Tipo',en:'Type'},opciones:TIPO,pregunta:{es:'¿Es un servicio, un producto o un paquete?',en:'Is it a service, a product or a package?'},extraer:t=>/\b(combo|paquete|package|bundle)\b/i.test(t)?'package':/\b(producto|product)\b/i.test(t)?'product':null},
 {clave:'precio',tipo:'monto',alias:['precio','price'],etiqueta:{es:'Precio de promoción',en:'Promotion price'},pregunta:{es:'¿Cuál es el precio de la promoción, en colones? (mínimo ₡100)',en:'What is the promotion price, in colones? (at least ₡100)'},extraer:ahora,noEntendi:PRECIO_REAL,
  // «-1000» is not a price: the sign is not dropped.
  leer:t=>{const n=/(?:^|\s)-\s*\d/.test(t)?null:montos(t.replace(/₡|colones/gi,' '))[0];return n?String(n):null;},
  // «8 mil antes 12 mil»: both prices at once.
  desvio:t=>{const antes=antesDe(t),precio=ahora(t);return antes&&precio&&Number(antes)>Number(precio)?{datos:{precio,antes}}:null;},alPausar:{es:'El precio tiene que ser de ₡100 o más.',en:'The price has to be ₡100 or more.'},validar:v=>rango(v)??(Number(v)<100?PRECIO_REAL:null)},
 {clave:'antes',tipo:'monto',alias:['old price','precio viejo','precio de antes'],etiqueta:{es:'Precio anterior',en:'Previous price'},pregunta:{es:'¿Cuánto costaba antes? Sirve para mostrar el descuento.',en:'How much was it before? It is used to show the discount.'},obligatorio:false,extraer:antesDe,aplica:d=>!!d.precio||!!d.antes,
  validar:(v,d)=>rango(v)??(d.precio&&Number(v)<Number(d.precio)?{es:'El precio anterior tiene que ser mayor que el de la promoción.',en:'The previous price must be higher than the promotion price.'}:null)},
 {clave:'unidad',tipo:'opcion',etiqueta:{es:'El precio es',en:'The price is'},opciones:UNIDAD,pregunta:{es:'¿El precio es total, por hora, por sesión o por mes?',en:'Is the price total, per hour, per session or per month?'},callado:true},
 {clave:'vence',tipo:'fecha',etiqueta:{es:'Vence',en:'Ends'},pregunta:{es:'¿Hasta qué fecha dura? Si es hasta agotar existencias, toque Omitir.',en:'Until what date? If it is while supplies last, tap Skip.'},obligatorio:false},
 {clave:'descripcion',tipo:'texto',etiqueta:{es:'Descripción',en:'Description'},min:20,max:3000,pregunta:{es:'¿Qué incluye y qué condiciones tiene?',en:'What does it include and what are the conditions?'},extraer:false},
 {clave:'zona',tipo:'zona',etiqueta:{es:'Lugar',en:'Location'},pregunta:{es:'¿Dónde aplica?',en:'Where does it apply?'},obligatorio:false},
 {clave:'cantidad',tipo:'numero',etiqueta:{es:'Cantidad disponible',en:'Available'},pregunta:{es:'¿Cuántos hay disponibles?',en:'How many are available?'},callado:true,extraer:t=>{const m=/(\d{1,5})\s+(disponibles|unidades|cupos|available|units|spots)\b/i.exec(t);return m?leerNumero(m[1]!):null;},
  validar:v=>Number(v)>=1&&Number(v)<=MAX_OFFER_QUANTITY?null:{es:'Escriba una cantidad válida.',en:'Enter a valid quantity.'}},
 {clave:'fotos',tipo:'archivo',etiqueta:{es:'Fotos',en:'Photos'},pregunta:{es:'Agregue al menos una foto real de lo que ofrece.',en:'Add at least one real photo of what you offer.'},conSesion:true,subida:'promocion',maxArchivos:5},
];
const publicada=(id:string,ctx:ToolContext):Hecho=>({ok:true,text:l(ctx,'Listo: su promoción quedó publicada.','Done: your promotion is published.'),href:`${prefijo(ctx)}/promociones/${encodeURIComponent(id)}`,ctaLabel:l(ctx,'Ver la promoción','See the promotion')});

export default definirFlujo({
 id:'publicar_promocion',pantalla:'promocion',
 titulo:{es:'Revise su promoción',en:'Review your promotion'},
 description:'Publicar una promoción de un profesional o negocio: qué es, precio, hasta cuándo y foto. No es para buscar promociones.',
 auth:'professional',
 empieza:/\b(publicar|publique|publica|publico|poner|crear|subir|hacer|post|publish|create|make)\b.{0,14}\b(promocion|promo|oferta(?! de (trabajo|empleo))|descuento|promotion|deal|discount)\b/,
 campos:CAMPOS,
 parameters:{type:'object',properties:{titulo:{type:'string',description:'Qué se promociona, con sus palabras.'},precio:{type:'string',description:'Precio de promoción como lo dijo.'},antes:{type:'string',description:'Precio anterior si lo dijo.'},vence:{type:'string',description:'Hasta cuándo, si lo dijo.'},descripcion:{type:'string',description:'Qué incluye, solo con lo que dijo; texto vacío si no.'}},required:['titulo']},
 confirmar:{es:'Publicar',en:'Publish'},
 review:(d,ctx)=>[
  ...(d.vence?[]:[{label:l(ctx,'Vence','Ends'),value:l(ctx,'Hasta agotar existencias','While supplies last')}]),
  {label:l(ctx,'Al confirmar','When you confirm'),value:l(ctx,'Se publica en Promociones y en su perfil.','It is published in Promotions and on your profile.')}],
 async impide(_,ctx){
  return ctx.user&&!ctx.user.isProfessional?{text:l(ctx,'Las promociones se publican desde un perfil que ofrece servicios. Puede crearlo gratis.','Promotions are published from a profile that offers services. You can create it for free.'),href:`${prefijo(ctx)}/registro/profesional`,ctaLabel:l(ctx,'Crear mi perfil','Create my profile')}:null;
 },
 async execute(d,ctx){
  const p=await pro(ctx);if(!p)return {ok:false,error:SIN_PERFIL(ctx)};
  const servicio=String(d.servicio);
  const r=await servidor.ruta(async()=>(await import('@/app/api/offers/route')).POST,'/api/offers',{professional_id:p.id,service_category_id:servicio,service_label:getCategoryLabel(servicio,'es'),title:d.titulo,description:d.descripcion,offer_type:d.tipo,image_urls:d.fotos,
   price_now:Number(d.precio),price_before:d.antes?Number(d.antes):null,currency:'CRC',price_unit:d.unidad??'total',location_label:partesDeZona(d.zona)?.etiqueta??null,valid_until:d.vence??null,quantity_available:d.cantidad?Number(d.cantidad):null,contact_whatsapp:null,status:'published'},ctx);
  const id=typeof r.data.id==='string'?r.data.id:'';
  if(!r.ok||!id)return {ok:false,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo publicar la promoción. Inténtelo de nuevo.','The promotion could not be published. Try again.')};
  return publicada(id,ctx);
 },
 async yaHecho(d,ctx){const p=await pro(ctx),o=p?await servidor.reciente('professional_offers',{professional_id:p.id,title:String(d.titulo)}):null;return o?publicada(String(o.id),ctx):null;},
});
