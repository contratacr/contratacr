import {definirFlujo,type Campo,type Datos,type Opcion} from '@/lib/asistente/flujos/tipos';
import {fold} from '@/lib/asistente/flujos/leer';
import {cuenta,LO,NO_GUARDO,PIDE,soloConPerfil,type Ficha,type Servicio} from '@/lib/asistente/flujos/cuenta/servidor';
import {SIN_PERFIL,l,montos,prefijo} from '@/lib/asistente/tools/crear/_comun';
import {getCategoryLabel} from '@/lib/data/categories';
import {formatServicePrice,unidadParaCategoria,unidadesDeTarifa,type PricingType,type UnidadDeTarifa} from '@/lib/pricing';
import {MAX_MONEY_AMOUNT} from '@/lib/forms/numeric-validation';
import type {ToolContext} from '@/lib/asistente/types';
import {CATEGORY_LIMIT_MESSAGE,categoriesChangeAllowed} from '@/lib/profile-categories-limit';

/** Add a service, or change its price: one object per service in `professionals.services`, as services-editor.tsx saves it. */
const DESCRIPCION_MAX=2000; // SERVICE_DESCRIPTION_MAX_LENGTH
const de=(f:Ficha|null,id:unknown):Servicio|undefined=>f?.services.find(s=>(s.category??f.professions[0])===id);
const SIN_PRECIO=/\b(consultar|consulta el precio|a convenir|sin precio|depende|ask|no price|it depends|to be agreed)\b/;
const limpio=(t:string)=>t.replace(/₡|colones|crc/gi,' ').replace(/\b[245678]\d{3}-?\d{4}\b/g,' ');
/** «0» = «Consultar precio». */
const precio:Campo={clave:'precio',tipo:'monto',etiqueta:{es:'Precio',en:'Price'},conOtros:true,sugerencias:[{es:'Consultar precio',en:'Price on request'}],
 pregunta:{es:'¿Desde qué precio, en colones? Si depende del trabajo, toque "Consultar precio".',en:'Starting from what price, in colones? If it depends on the job, tap "Price on request".'},
 leer:t=>{if(SIN_PRECIO.test(fold(t)))return '0';const n=montos(limpio(t))[0];return n?String(n):null;},
 extraer:t=>{if(/\b(consultar precio|a convenir|ask for price)\b/.test(fold(t)))return '0';if(!/₡|\bcolones\b|\d\s*mil\b|\d\s*k\b|\d{1,3}[ .,]\d{3}\b|\d{4,}/i.test(limpio(t).replace(/^/,t.includes('₡')?'₡':'')))return null;const n=montos(limpio(t))[0];return n?String(n):null;},
 validar:v=>Number(v)<=MAX_MONEY_AMOUNT?null:{es:'Escriba un monto válido en colones.',en:'Enter a valid amount in colones.'},
 mostrar:()=>''};
const UNIDAD:Record<UnidadDeTarifa,Opcion>={por_hora:{id:'por_hora',es:'Por hora',en:'Per hour',alias:['la hora','hora','hourly','an hour']},por_proyecto:{id:'por_proyecto',es:'Por trabajo',en:'Per job',alias:['por proyecto','el trabajo','trabajo']},por_consulta:{id:'por_consulta',es:'Por consulta',en:'Per consultation',alias:['la consulta','consulta']}};
const unidad=(callado:boolean):Campo=>({clave:'unidad',tipo:'opcion',etiqueta:{es:'Cobro',en:'Charged'},callado,aplica:d=>Number(d.precio)>0,opciones:d=>unidadesDeTarifa(String(d.servicio??'')).map(u=>UNIDAD[u]),
 pregunta:{es:'¿Ese precio es por hora o por el trabajo?',en:'Is that price per hour or for the job?'},extraer:t=>/\b(por hora|la hora|per hour|an hour|hourly)\b|\/\s?h/.test(fold(t))?'por_hora':null,mostrar:()=>''});
/** Years and months as the number of months: «5 años», «8 meses», «desde 2019». */
function meses(t:string,ctx:ToolContext,suelto:boolean):string|null{
 const f=fold(t).replace(/\bun (ano|mes)\b/g,'1 $1').replace(/\ba (year|month)\b/g,'1 $1'),a=/(\d{1,2})(?:[.,]\d)? ?(anos?|years?|yrs?)\b/.exec(f),m=/(\d{1,2}) ?(mes|meses|months?)\b/.exec(f),desde=/\b(?:desde|since)(?: el| the)? ((?:19|20)\d{2})\b/.exec(f)??(suelto?/^((?:19|20)\d{2})$/.exec(f):null);
 const n=a||m?Number(a?.[1]??0)*12+Number(m?.[1]??0):desde?(Number(ctx.today.date.slice(0,4))-Number(desde[1]))*12+Number(ctx.today.date.slice(5,7))-1:suelto&&/^\d{1,2}$/.test(f)?Number(f)*12:0;
 return n>0&&n<=60*12?String(n):null;
}
const tiempo=(n:number,ctx:ToolContext)=>[[Math.floor(n/12),l(ctx,'año','year'),l(ctx,'años','years')],[n%12,l(ctx,'mes','month'),l(ctx,'meses','months')]].filter(x=>x[0]).map(([v,uno,mas])=>`${v} ${v===1?uno:mas}`).join(l(ctx,' y ',' and '));
const mesesDe=(s?:Servicio)=>(Number(s?.years)||0)*12+(Number(s?.months)||0);

const tipoDe=(d:Datos,previo?:Servicio):PricingType=>Number(d.precio)>0?unidadParaCategoria((d.unidad as PricingType|undefined)??(previo?.priceType as PricingType|undefined),String(d.servicio)):'a_convenir';
function precioDicho(d:Datos,ctx:ToolContext,previo?:Servicio):string{
 const t=Number(d.precio)>0?formatServicePrice(Number(d.precio),tipoDe(d,previo),ctx.locale):null;
 return t?`${l(ctx,'Desde','From')} ${t}`:l(ctx,'Consultar precio','Price on request');
}
async function guardar(d:Datos,ctx:ToolContext){
 const f=await cuenta.ficha(ctx);if(!f)return {ok:false as const,error:SIN_PERFIL(ctx)};
 const id=String(d.servicio),previo=de(f,id),n=Number(d.precio),tipo=tipoDe(d,previo),experiencia=Number(d.experiencia)||0,inicio=new Date(Date.UTC(Number(ctx.today.date.slice(0,4)),Number(ctx.today.date.slice(5,7))-1-experiencia,1));
 const info:Servicio={...previo,id:previo?.id??`svc_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,name:getCategoryLabel(id,'es'),
  priceAmount:n>0?n:undefined,priceType:tipo,price:formatServicePrice(n>0?n:undefined,tipo,'es')??undefined,
  ...(d.descripcion?{description:String(d.descripcion)}:{}),
  ...(experiencia&&experiencia!==mesesDe(previo)?{years:Math.floor(experiencia/12),months:experiencia%12,startedAt:inicio.toISOString().slice(0,7)}:{}),
  category:id,active:previo?.active??true};
 const professions=f.professions.includes(id)?f.professions:[...f.professions,id];
 // The same limit as the panel: a profile cannot grow above it (profile-categories-limit.ts).
 if(!categoriesChangeAllowed(f.professions,professions))return {ok:false as const,error:l(ctx,CATEGORY_LIMIT_MESSAGE.es,CATEGORY_LIMIT_MESSAGE.en)};
 const ok=await cuenta.guardarFicha(f.id,{professions,category_id:professions[0]??null,services:previo?f.services.map(s=>s===previo?info:s):[...f.services,info]},ctx);
 return ok?{ok:true as const,previo}:{ok:false as const,error:NO_GUARDO(ctx)};
}
const enlace=(ctx:ToolContext)=>({href:`${prefijo(ctx)}/dashboard/profesional?tab=services`,ctaLabel:l(ctx,'Ver categorías y servicios','See categories and services')});

export const agregar_servicio=definirFlujo({
 id:'agregar_servicio',interrumpe:false,
 titulo:{es:'Servicio para su perfil',en:'Service for your profile'},
 description:'Agregar un servicio al perfil profesional de la persona, con su precio y su experiencia.',
 auth:'professional',
 empieza:new RegExp('^(?:ahora )?(?:tambien|i also|i now also|now i also) (?:hago|ofrezco|do|offer) .{3,60}|^ahora tambien (?:hago|ofrezco) .{3,60}|'+PIDE+'(?:agreg\\w*|anad\\w*|sum\\w*|inclu\\w*|add|include)\\b(?:'+LO+'(?:servicios?|services?)\\b|.{2,60} (?:a|en|to) (?:mis|my) (?:servicios|services)\\b)'),
 campos:[
  {clave:'servicio',tipo:'categoria',etiqueta:{es:'Servicio',en:'Service'},pregunta:{es:'¿Qué servicio quiere agregar? Por ejemplo "electricidad" o "clases de inglés".',en:'Which service do you want to add? For example "electrical work" or "English classes".'}},
  precio,unidad(false),
  {clave:'experiencia',tipo:'numero',etiqueta:{es:'Experiencia',en:'Experience'},pregunta:{es:'¿Cuánto tiempo tiene de experiencia en eso? Por ejemplo "5 años" u "8 meses".',en:'How long have you been doing it? For example "5 years" or "8 months".'},noEntendi:{es:'Escriba los años o los meses, por ejemplo "5 años".',en:'Write the years or months, for example "5 years".'},
   deLaCuenta:async(ctx,d)=>{const n=mesesDe(de(await cuenta.ficha(ctx),d.servicio));return n?String(n):null;},leer:(t,ctx)=>/^\d{2,3}$/.test(t)&&Number(t)>60?t:meses(t,ctx,true),extraer:(t,ctx)=>meses(t,ctx,false),mostrar:(v,ctx)=>tiempo(Number(v),ctx)},
  {clave:'descripcion',tipo:'texto',delModelo:false,etiqueta:{es:'Descripción',en:'Description'},obligatorio:false,max:DESCRIPCION_MAX,extraer:false,pregunta:{es:'¿Quiere agregar una descripción? Qué hace y qué incluye.',en:'Would you like to add a description? What you do and what it includes.'}},
 ],
 confirmar:{es:'Guardar servicio',en:'Save service'},
 impide:async(_,ctx)=>soloConPerfil(ctx),
 async review(d,ctx){const previo=de(await cuenta.ficha(ctx),d.servicio);return [{label:l(ctx,'Precio','Price'),value:precioDicho(d,ctx,previo)},{label:l(ctx,'Al confirmar','When you confirm'),value:previo?l(ctx,'Ya ofrece este servicio: se cambian su precio y lo que indicó aquí.','You already offer this service: its price and what you stated here change.'):l(ctx,'Se agrega a sus servicios y se ve en su perfil.','It is added to your services and shown on your profile.')}];},
 async execute(d,ctx){
  const r=await guardar(d,ctx),que=getCategoryLabel(String(d.servicio),ctx.locale);if(!r.ok)return r;
  return {ok:true,text:r.previo?l(ctx,`Listo: actualizamos ${que} en sus servicios.`,`Done: ${que} is updated in your services.`):l(ctx,`Listo: ${que} quedó en sus servicios.`,`Done: ${que} is in your services.`),...enlace(ctx)};
 },
 // Saving the same service again leaves it the same.
 yaHecho(d,ctx){return this.execute(d,ctx);},
});

export const cambiar_precio=definirFlujo({
 id:'cambiar_precio',interrumpe:false,
 titulo:{es:'Nuevo precio de su servicio',en:'New price for your service'},
 description:'Cambiar el precio de un servicio que la persona ya ofrece en su perfil profesional.',
 auth:'professional',
 empieza:new RegExp(PIDE+'(?:cambi\\w*|actuali\\w*|edit\\w*|modific\\w*|subir\\w*|suba|bajar\\w*|baje|poner\\w*|ponga|change|update|raise|lower|set|edit)\\b(?:'+LO+'(?:precios?|tarifas?|prices?|rates?)\\b| my .{2,30} (?:price|rate)\\b)'),
 campos:[
  {clave:'servicio',tipo:'categoria',etiqueta:{es:'Servicio',en:'Service'},pregunta:{es:'¿De cuál servicio?',en:'For which service?'},noEntendi:{es:'Elija uno de sus servicios.',en:'Choose one of your services.'},
   opciones:async(_,ctx)=>((await cuenta.ficha(ctx))?.professions??[]).map(id=>({id,es:getCategoryLabel(id,'es'),en:getCategoryLabel(id,'en')})),
   extraer:async(t,ctx)=>{const {objetivoDe}=await import('@/lib/asistente/objetivo');const id=objetivoDe(t,ctx.locale)?.servicio;return id&&(await cuenta.ficha(ctx))?.professions.includes(id)?id:null;},
   deLaCuenta:async ctx=>{const s=(await cuenta.ficha(ctx))?.professions??[];return s.length===1?s[0]!:null;}},
  precio,unidad(true),
 ],
 confirmar:{es:'Guardar precio',en:'Save price'},
 async impide(_,ctx){
  const no=await soloConPerfil(ctx);if(no)return no;
  return (await cuenta.ficha(ctx))!.professions.length?null:{text:l(ctx,'Todavía no tiene servicios en su perfil. Dígame "agregar un servicio" y lo hacemos aquí.','You have no services on your profile yet. Tell me "add a service" and we do it here.')};
 },
 async review(d,ctx){
  const previo=de(await cuenta.ficha(ctx),d.servicio),antes=previo?.priceAmount?precioDicho({servicio:d.servicio!,precio:String(previo.priceAmount)},ctx,previo):l(ctx,'Consultar precio','Price on request');
  return [{label:l(ctx,'Precio nuevo','New price'),value:precioDicho(d,ctx,previo)},{label:l(ctx,'Precio actual','Current price'),value:antes}];
 },
 async execute(d,ctx){
  const r=await guardar(d,ctx);if(!r.ok)return r;
  const que=getCategoryLabel(String(d.servicio),ctx.locale);
  return {ok:true,text:l(ctx,`Listo: ${que} quedó en "${precioDicho(d,ctx,r.previo)}".`,`Done: ${que} is now "${precioDicho(d,ctx,r.previo)}".`),...enlace(ctx)};
 },
 yaHecho(d,ctx){return this.execute(d,ctx);},
});
