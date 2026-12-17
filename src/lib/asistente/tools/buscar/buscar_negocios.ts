import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {ETIQUETA_SECCION,SECCIONES,dondeTxt,lugarDe,niveles,nucleo,prefijo,publicarHref,qs,respuesta,seccionDe,categoriaDe,type Item,type Lugar} from '@/lib/asistente/tools/buscar/entender';
import type {ToolResult} from '@/lib/asistente/types';

// Reutiliza el directorio: loadDirectorySearch (la misma lectura de /farmacias, /restaurantes…) y las herramientas del
// asistente de directorio (runDirectoryTool para comparar precios, con el rechazo de medicamentos con receta y sus fuentes).
// Mismos límites de uso que /api/ai-assistant (DIRECTORY_TOOLS_LIMITS). propose() no guarda nada.
const PRECIOS:Record<string,'pharmacy'|'grocery'|undefined>={farmacias:'pharmacy',supermercados:'grocery',pulperias:'grocery'};
const LIMITE:Record<string,string>={
 salud:'Solo listo establecimientos; no doy consejo médico ni precios de consultas. En una emergencia llame al 9-1-1.',
 veterinarias:'Solo listo establecimientos; no doy consejo veterinario ni precios de consultas.',
 bancos:'Solo muestro ubicación y horario; no comparo tasas, comisiones ni productos financieros.',
};
const si=(v:string)=>/^(s[ií]|si|yes|true|1|abierto|ahora)$/i.test(v.trim());

export default defineTool({
 name:'buscar_negocios',
 group:'buscar',
 description:"Buscar negocios y lugares del directorio (restaurantes, sodas, farmacias, supermercados, ferreterías, talleres, gimnasios…) por tipo y zona, abiertos ahora, o comparar el precio de un producto.",
 parameters:params({"seccion":"Tipo de negocio, por ejemplo «farmacia», «soda» o «ferretería».","lugar":"Provincia, cantón, distrito o barrio tal como lo escribió; texto vacío si no lo dijo.","abierto_ahora":"«sí» si pidió abierto ahora o de turno; si no, texto vacío.","producto":"Producto cuyo precio quiere comparar; texto vacío si no aplica."},["lugar","abierto_ahora","producto"]),
 input:z.object({
 seccion:textoObligatorio(200),
 lugar:texto(200),
 abierto_ahora:texto(200),
 producto:texto(200),
 }),
 auth:'public',
 write:false,
 status:'live',
 backedBy:"src/lib/directory/search-server.ts (loadDirectorySearch) + src/lib/directory/assistant-tools.ts (runDirectoryTool)",
 async propose(input,ctx):Promise<ToolResult>{
  const {DIR_ENABLED}=await import('@/lib/directory/feature-flags');
  if(!DIR_ENABLED)return {kind:'answer',text:'El directorio de negocios todavía no está disponible. Puedo buscarle profesionales de un servicio.',href:`${prefijo(ctx.locale)}/profesionales`,ctaLabel:'Ver profesionales'};
  if(ctx.req){
   const [{DIRECTORY_TOOLS_LIMITS},{enforceRateLimit}]=await Promise.all([import('@/lib/directory/assistant-tools-server'),import('@/lib/rate-limit')]);
   for(const [bucket,limit,windowMs] of DIRECTORY_TOOLS_LIMITS)if(await enforceRateLimit(ctx.req,bucket,limit,windowMs))return {kind:'answer',text:'Hizo muchas búsquedas seguidas. Espere un minuto y vuelva a intentarlo.'};
  }
  const vertical=seccionDe(input.seccion)??(input.seccion in SECCIONES?input.seccion:null);
  const lugar=input.lugar?lugarDe(input.lugar):null;
  // Comparar precios: la herramienta de directorio de siempre (rechaza medicamentos con receta y cita fuente y fecha).
  if(input.producto&&(!vertical||PRECIOS[vertical])){
   const [{runDirectoryTool},{directoryToolBackend}]=await Promise.all([import('@/lib/directory/assistant-tools'),import('@/lib/directory/assistant-tools-server')]);
   const r=await runDirectoryTool('directory_compare_prices',{product:input.producto,...(lugar?{province:lugar.provincia}:{}),...(vertical&&PRECIOS[vertical]?{vertical:PRECIOS[vertical]}:{})},directoryToolBackend,ctx.locale);
   if(r)return {kind:'answer',text:r.answer,href:r.href,ctaLabel:r.ctaLabel};
  }
  if(!vertical){
   // No es un tipo de negocio del directorio: si es un oficio, lo correcto es buscar profesionales.
   const categoria=categoriaDe(input.seccion,ctx.locale);
   if(categoria){const {default:profesionales}=await import('@/lib/asistente/tools/buscar/buscar_profesionales');return profesionales.propose({servicio:input.seccion,lugar:input.lugar,cuando:'',modalidad:''},ctx);}
   return {kind:'question',text:`¿Qué tipo de negocio busca${nucleo(input.seccion)?` para «${nucleo(input.seccion)}»`:''}? Por ejemplo: farmacia, soda, supermercado, ferretería o taller.`};
  }
  const {loadDirectorySearch}=await import('@/lib/directory/search-server');
  const abierto=si(input.abierto_ahora);
  const nombre=ETIQUETA_SECCION[vertical]??vertical;
  let usado:Lugar|null=lugar,encontrados:Item[]=[];
  for(const nivel of niveles(lugar,{pais:false})){
   const page=await loadDirectorySearch(vertical as Parameters<typeof loadDirectorySearch>[0],{province:nivel?.provincia,canton:nivel?.canton??undefined,openNow:abierto?'1':undefined,limit:'5'});
   usado=nivel;
   if(!page.ok)continue;
   encontrados=page.result.items.flatMap(it=>it.kind!=='place'?[]:[{
    title:it.name,
    subtitle:[[it.address.locality??it.address.adminArea2,it.address.adminArea1].filter(Boolean).join(', '),
     it.openNow===true?'Abierto ahora':it.openNow===false?'Cerrado ahora':'Horario sin confirmar',
     it.rating.count>0&&it.rating.average!=null?`${it.rating.average.toFixed(1)} ★ (${it.rating.count})`:''].filter(Boolean).join(' · '),
    href:`${prefijo(ctx.locale)}/negocios/${it.slug}`}]);
   if(encontrados.length)break;
  }
  const href=`${prefijo(ctx.locale)}/${vertical}${qs({province:usado?.provincia,canton:usado?.canton,openNow:abierto?'1':undefined})}`;
  const que=`${nombre}${abierto?' abiertos ahora':''}`;
  const r=respuesta({encontrados,que,pedido:lugar,usado,href,ctaLabel:`Ver ${nombre}`,
   vacio:{text:`No encontré ${que} ${dondeTxt(lugar)}${lugar?.cantonId?` ni en ${lugar.provincia}`:''}. Puede ver la sección completa o publicar una solicitud para que un negocio le responda.`,href:publicarHref(ctx.locale,null,lugar),ctaLabel:'Publique una solicitud'}});
  if(r.kind==='answer'&&LIMITE[vertical])r.text+=`\n${LIMITE[vertical]}`;
  if(r.kind==='answer'&&encontrados.length)r.text+='\nOrden neutral: nadie paga por aparecer primero.';
  return r;
 },
});
