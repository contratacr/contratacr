import {getProfessionalDisplayName} from '@/lib/display-name';
import {z} from 'zod';
import {isLowered} from '@/lib/contact/no-response';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {objetivoDe,type Objetivo,type Vista} from '@/lib/asistente/objetivo';
import {dondeTxt,lugarDe,niveles,nucleo,prefijo,publicarHref,qs,respuesta,type Item,type Lugar} from '@/lib/asistente/tools/buscar/entender';
import {getCantonsByProvince,haversineKm} from '@/lib/data/cr-geography';
import {areaView} from '@/lib/maps/cr-area-centers';
import type {ToolResult} from '@/lib/asistente/types';
import type {PlaceSearchItem} from '@/lib/directory/search-schemas';

/**
 * ONE search by need or category (owner 2026-12-22): people know categories, not our two kinds of profile. The best matches of
 * the category come in one list, best rated first, wherever they come from, and nothing in the copy tells them apart.
 * Profiles: searchProfessionals (its five-minute cache). Places: lugaresDelAsistente (D1 copy or cached answers, never a new
 * database search). Every name shown comes from those results.
 */
const ESPERA_MS=3_000,MOSTRAR=5;
const sinIdioma=(h:string)=>h.replace(/^\/en\//,'/');
const si=(v:string)=>/^(s[ií]|yes|true|1|abierto|ahora|open|now)$/i.test(v.trim());
/** Fixed limit line of the sensitive sections. */
const LIMITE:Record<string,{es:string;en:string}>={
 salud:{es:'No doy consejo médico. En una emergencia llame al 9-1-1.',en:'I do not give medical advice. In an emergency, call 9-1-1.'},
 bancos:{es:'Solo muestro ubicación y horario; no comparo tasas ni productos.',en:'I only show location and hours; I do not compare rates or products.'},
};
const aTiempo=async<T>(trabajo:Promise<T>,si:T):Promise<T>=>{
 let reloj:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([trabajo.catch(()=>si),new Promise<T>(ok=>{reloj=setTimeout(()=>ok(si),ESPERA_MS);})]);}finally{clearTimeout(reloj);}
};
export type Opcion=Item&{ratingAvg:number|null;reviewCount:number;verificationStatus:string|null;/** Position in its own source list. */puesto:number;/** Known open or closed; undefined when its hours are not known. */abierto?:boolean;/** Goes last (lib/contact/no-response.ts). */alFinal?:boolean;/** Its canton, by name. */canton?:string|null};
/** Best rated first, with the site's own rating rule (few reviews weigh less); ties keep the order of each source, alternating. */
export function ordenarOpciones(opciones:readonly Opcion[],compara:(a:Opcion,b:Opcion)=>number):Opcion[]{
 return [...opciones].sort((a,b)=>Number(!!a.alFinal)-Number(!!b.alFinal)||compara(a,b)||a.puesto-b.puesto);
}
/** The rest of the province, nearest canton first (owner 2026-12-26). An unknown canton goes after the known ones. */
export function porCercania<T extends {canton?:string|null}>(lista:readonly T[],lugar:Pick<Lugar,'provinciaId'|'cantonId'>):T[]{
 const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim(),desde=areaView(`canton:${lugar.cantonId}`)?.center;if(!desde)return [...lista];
 const km=new Map(getCantonsByProvince(lugar.provinciaId).map(c=>{const a=areaView(`canton:${c.id}`)?.center;return [llano(c.name),a?haversineKm(desde[1],desde[0],a[1],a[0]):9999] as const;}));
 const lejos=(x:T)=>km.get(llano(x.canton??''))??9999;
 return [...lista].sort((a,b)=>lejos(a)-lejos(b));
}
export const lineaDe=(partes:(string|null|undefined|false)[])=>partes.filter(Boolean).join(' · ');

/** decidir.ts reads what was said before and opens the request with it. */
const PUBLICAR=(en:boolean,servicio:string)=>{const t=en?'Post a request':'Publicar una solicitud';return {label:en?t:'Publicar solicitud',text:t,clave:`publicar:${servicio}`};};
export default defineTool({
 name:'buscar_opciones',
 group:'buscar',
 description:'Buscar en ContrataCR lo que la persona necesita, por necesidad o categoría y zona: cualquier servicio u oficio (plomero, uñas, abogado) o lugar (restaurante, ferretería, farmacia, hotel). Es la única búsqueda; no pregunte qué tipo de resultado quiere.',
 parameters:params({
  que:'La categoría o necesidad en pocas palabras, sin la zona, por ejemplo «plomero», «sushi», «ferretería» o «reparar lavadora». Si la escribió en inglés, déjela en inglés.',
  lugar:'Provincia, cantón, distrito o barrio de Costa Rica tal como lo escribió; texto vacío si no lo dijo.',
  cuando:'«hoy», «ahora» o «mañana» si lo dijo; texto vacío si no.',
  abierto_ahora:'«sí» si pidió que esté abierto ahora; si no, texto vacío.',
  modalidad:'«video» si pidió atención en línea; si no, texto vacío.',
  detalle:'«sí» si pidió algo del lugar que no es su categoría (parqueo, piscina); si no, texto vacío.',
  producto:'Producto cuyo precio quiere saber en farmacias o supermercados; texto vacío si no aplica.',
 },['lugar','cuando','abierto_ahora','modalidad','detalle','producto']),
 input:z.object({que:textoObligatorio(200),lugar:texto(200),cuando:texto(40).optional().default(''),abierto_ahora:texto(20).optional().default(''),modalidad:texto(40).optional().default(''),detalle:texto(20).optional().default(''),/** Set by decidir.ts: the price was asked and there is no guide. */sin_precio:texto(4).optional().default(''),producto:texto(100).optional().default(''),/** Links already shown in this chat, one per line: they are not repeated. */excluir:z.string().max(9000).optional().default('')}),
 auth:'public',
 write:false,
 status:'live',
 backedBy:'src/lib/queries/professionals.ts (searchProfessionals) + src/lib/directory/assistant-places.ts (copia D1 o caché)',
 async propose(input,ctx):Promise<ToolResult>{
  const en=ctx.locale==='en',t=(es:string,english:string)=>en?english:es,p=prefijo(ctx.locale);
  const lugar=input.lugar?lugarDe(input.lugar):null;
  const objetivo:Objetivo|null=objetivoDe(input.que,ctx.locale);
  const q=objetivo?'':nucleo(input.que)||input.que;
  const [{searchProfessionals},{lugaresDelAsistente,seccionesDelAsistente},{compareByRating},{rutaDeBusqueda},{acceptsRequests},{withoutDuplicatePros}]=await Promise.all([
   import('@/lib/queries/professionals'),import('@/lib/directory/assistant-places'),import('@/lib/search/ranking'),import('@/lib/buscar-url'),import('@/lib/data/accepts-requests'),import('@/lib/directory/section-merge')]);
  const secciones=seccionesDelAsistente(),vistas=(objetivo?.vistas??[]).filter(v=>secciones.includes(v.section)||(v.section==='salud'&&v.filtro.kind==='optician'));

  // The price of a product: the comparison tool (it refuses prescription medicines and names its sources). Same switch.
  if(input.producto){
   const [{runDirectoryTool},{directoryToolBackend},{DIR_ASSISTANT_TOOLS_ENABLED}]=await Promise.all([import('@/lib/directory/assistant-tools'),import('@/lib/directory/assistant-tools-server'),import('@/lib/directory/feature-flags')]);
   const seccion=objetivo?.pagina?.section;
   if(DIR_ASSISTANT_TOOLS_ENABLED){
    const r=await aTiempo(runDirectoryTool('directory_compare_prices',{product:input.producto,...(lugar?{province:lugar.provincia}:{}),...(seccion==='farmacias'?{vertical:'pharmacy'}:seccion==='supermercados'||seccion==='pulperias'?{vertical:'grocery'}:{})},directoryToolBackend,ctx.locale),null);
    if(r&&!r.noMatch)return {kind:'answer',text:r.answer,href:r.href,ctaLabel:r.ctaLabel};
   }
  }

  const pideAbierto=si(input.abierto_ahora),video=/video|linea|online|virtual/i.test(input.modalidad.normalize('NFD').replace(/[̀-ͯ]/g,''));
  const nombre=objetivo?objetivo.etiqueta[ctx.locale]:q,vistosAntes=new Set(input.excluir.split('\n').filter(Boolean).map(sinIdioma));const yaVistos=new Set<string>();let repetidos=0,resto:Lugar|null=null;
  type Perfiles=Awaited<ReturnType<typeof searchProfessionals>>;
  let usado:Lugar|null=lugar,encontrados:Opcion[]=[],sinLista=false,abierto=pideAbierto;
  // «Open now» with nobody open: the same places with their state written, and the answer says so.
  for(const soloAbierto of pideAbierto?[true,false]:[false]){
  if(encontrados.length)break;
  abierto=soloAbierto;
  for(const nivel of niveles(lugar,{pais:video})){
   // Their canton first; when it does not fill the list, the rest of the province completes it. Never the whole country.
   if(encontrados.length&&!nivel)break;
   const zona={province:nivel?.provincia,canton:nivel?.canton??undefined};
   const [perfiles,...listas]=await Promise.all([
    abierto||objetivo&&!objetivo.servicio?Promise.resolve([] as Perfiles):aTiempo<Perfiles>(searchProfessionals({categoryId:objetivo?.servicio??undefined,provinceId:nivel?.provinciaId,cantonId:nivel?.cantonId??undefined,modality:video?'video':nivel?'in_person':'any',query:q||undefined}),[]),
    ...(video?[]:vistas).map((v:Vista)=>aTiempo(lugaresDelAsistente(v.section,{...zona,filtro:v.filtro,texto:v.texto,abierto}),null)),
   ]);
   sinLista=listas.some(l=>l===null);
   const vistos=new Set<string>(),lugares=listas.flatMap(l=>l??[]).filter((i:PlaceSearchItem)=>!vistos.has(i.slug)&&!!vistos.add(i.slug)).filter(i=>!abierto||i.openNow===true);
   // A profile does not say whether it is open at this moment: it never goes under «con horario abierto».
   const nuevos=<T,>(x:T[],href:(i:T)=>string)=>x.filter(i=>{const ya=vistosAntes.has(href(i));if(ya){yaVistos.add(href(i));repetidos=yaVistos.size;}return !ya;});
   const unicos=abierto?[]:nuevos(withoutDuplicatePros(perfiles,lugares),x=>`/profesionales/${x.slug}`),porVer=nuevos(lugares,x=>`/negocios/${x.slug}`);
   const nota=(prom:number|null|undefined,n:number)=>prom!=null&&n>0?`${prom.toFixed(1)} ★ (${n})`:'';
   const lista=ordenarOpciones([
    ...unicos.slice(0,MOSTRAR*2).map((x,i):Opcion=>({title:getProfessionalDisplayName(x.fullName,x.businessName).primaryFull,href:`${p}/profesionales/${x.slug}`,ratingAvg:x.ratingAvg??null,reviewCount:x.reviewCount??0,verificationStatus:x.verificationStatus??null,puesto:i,alFinal:isLowered(x),canton:x.cantonName,
     subtitle:lineaDe([objetivo?nombre:null,nivel&&!video&&!encontrados.length?nivel.etiqueta:[x.cantonName,x.provinceName].filter(Boolean).join(', ')||(video?t('En línea','Online'):'Costa Rica'),nota(x.ratingAvg,x.reviewCount??0)])})),
    ...porVer.slice(0,MOSTRAR*2).map((x,i):Opcion=>({title:x.name,href:`${p}/negocios/${x.slug}`,ratingAvg:x.rating.average==null?null:Number(x.rating.average),reviewCount:x.rating.count,verificationStatus:x.signals.verificationStatus??null,puesto:i+0.5,abierto:x.openNow??undefined,canton:x.address.adminArea2,
     subtitle:lineaDe([nombre,[x.address.adminArea2,x.address.adminArea1].filter(Boolean).join(', '),nota(x.rating.average==null?null:Number(x.rating.average),x.rating.count),x.openNow===true?t('Abierto ahora','Open now'):x.openNow===false?t('Cerrado ahora','Closed now'):''])})),
   ],compareByRating);
   if(!encontrados.length){encontrados=(lugar?.cantonId&&nivel&&!nivel.cantonId?porCercania(lista,lugar):lista).slice(0,MOSTRAR);usado=nivel;}
   else{
    const puestos=new Set(encontrados.map(x=>x.href)),mas=porCercania(lista.filter(x=>!puestos.has(x.href)),lugar!).slice(0,MOSTRAR-encontrados.length);
    if(mas.length){encontrados=[...encontrados,...mas];resto=nivel;}
   }
   if(encontrados.length>=MOSTRAR||!usado?.cantonId)break;
  }
  }

  // The page with all of them, already in the zone shown.
  const paginaDe=(l:Lugar|null)=>objetivo?.pagina&&secciones.includes(objetivo.pagina.section)
   ?`${p}/${objetivo.pagina.section}${qs({...objetivo.vistas[0]!.filtro,province:l?.provincia,canton:l?.canton,openNow:abierto?'1':undefined})}`
   :`${p}${rutaDeBusqueda({categoria:objetivo?.servicio??undefined,provincia:l?.provinciaId,canton:l?.cantonId??undefined,q:q||undefined,modalidad:video?'video':undefined,atiende:/hoy|today/i.test(input.cuando)?'hoy':/ahora|now/i.test(input.cuando)?'ahora':undefined})}`;
  // Inside a sentence the name of the category goes in lower case («ferreterías en Heredia»); initials stay («TV»).
  const que=objetivo?nombre.replace(/^\p{Lu}(?=\p{Ll}|\s)/u,c=>c.toLowerCase()):`"${q}"`,limite=/kind=optician/.test(objetivo?.pagina?.query??'')?undefined:LIMITE[objetivo?.pagina?.section??'']?.[ctx.locale];
  const puedePedir=!!objetivo?.servicio&&acceptsRequests(objetivo.servicio);
  if(!encontrados.length&&objetivo&&sinLista)
   // The list could not be read: say so and open the page, never «there are none».
   return {kind:'answer',text:t(`${nombre} ${dondeTxt(lugar)}: ábralas aquí con su ubicación, calificación y horario.`,`${nombre} ${dondeTxt(lugar,true)}: open them here with their location, rating and hours.`)+(limite?`\n${limite}`:''),href:paginaDe(lugar),ctaLabel:t('Ver opciones','See options')};
  // «¿Hay más?» and there are none: said plainly, with the step that does help. A failed read is not «no more».
  if(!encontrados.length&&repetidos)return {kind:'answer',text:`${t(`Por ahora no hay más opciones de ${que} ${dondeTxt(lugar)}${lugar?.cantonId?` ni en el resto de ${lugar.provincia}`:''}: ya le mostré ${repetidos===1?'la única que tengo':'todas'}.`,`For now there are no more ${que} ${dondeTxt(lugar,true)}${lugar?.cantonId?` or elsewhere in ${lugar.provincia}`:''}: I already showed you ${repetidos===1?'the only one I have':'all of them'}.`)} ${puedePedir?t('Si publica una solicitud gratis, le puede escribir quien esté disponible.','If you post a free request, whoever is available can write to you.'):t('Puede probar en otra zona.','You can try another area.')}`,items:[],
   ...(puedePedir?{followUps:[PUBLICAR(en,objetivo!.servicio!)]}:{href:paginaDe(null),ctaLabel:t('Ver la categoría','See the category')}),hecho:[`mas:${objetivo?.servicio??nombre}`]};
  const noHay=t(`Todavía no encontré ${que} ${dondeTxt(lugar)}${lugar?.cantonId?` ni en el resto de ${lugar.provincia}`:''}.`,`I have not found ${que} ${dondeTxt(lugar,true)}${lugar?.cantonId?` or elsewhere in ${lugar.provincia}`:''} yet.`);
  const r=respuesta({encontrados:encontrados.map(({title,subtitle,href})=>({title,subtitle,href})),que:`${que}${abierto?t(' con horario abierto',' open now'):''}`,pedido:lugar,usado,href:paginaDe(usado),ctaLabel:t('Ver todas las opciones','See all options'),locale:ctx.locale,
   vacio:puedePedir||!objetivo
    ?{text:`${noHay} ${t('Publique una solicitud gratis y le responden quienes puedan ayudarle.','Post a free request and those who can help will answer you.')}`,href:publicarHref(ctx.locale),ctaLabel:t('Publicar solicitud','Post a request')}
    :{text:`${noHay} ${lugar?t('Pruebe con otra zona o vea la categoría completa.','Try another area or see the whole category.'):t('Vea la categoría completa.','See the whole category.')}`,href:paginaDe(null),ctaLabel:t('Ver la categoría','See the category')}});
  if(r.kind==='answer'&&resto){r.text=r.text.replace(/:$/,t(' y en los cantones más cercanos:',' and in the nearest cantons:'));}
  if(r.kind==='answer'&&encontrados.length&&vistosAntes.size&&repetidos)r.text=usado===lugar?t(`Estas son otras opciones de ${que} ${dondeTxt(lugar)}:`,`Here are other options for ${que} ${dondeTxt(lugar,true)}:`)
   :t(`${dondeTxt(lugar).replace(/^e/,'E')} ya le mostré lo que hay. Estas otras están en la misma provincia, ${dondeTxt(usado)}:`,`I already showed you what there is ${dondeTxt(lugar,true)}. These others are in the same province, ${usado?.etiqueta??''}:`);
  if(r.kind==='answer'&&objetivo&&input.sin_precio)r.text=t(`Todavía no tengo un precio publicado de ${que}: cada quien cobra según el trabajo.${encontrados.length?' Puede preguntarle a quien lo hace.':''} ${r.text}`,`I do not have a published price for ${que} yet: each one charges depending on the job.${encontrados.length?' You can ask those who do it.':''} ${r.text}`);
  if(r.kind==='answer'&&si(input.detalle)&&encontrados.length)r.text=t(`No puedo filtrar por eso; en la página de cada lugar puede ver qué ofrece. ${r.text}`,`I cannot filter by that; the page of each place shows what it offers. ${r.text}`);
  if(r.kind==='answer'&&pideAbierto&&!abierto&&encontrados.length)r.text=t(`No encontré opciones con horario abierto confirmado en este momento. ${r.text}`,`I found none confirmed open right now. ${r.text}`);
  // Nobody found: the request is made right here, with what was said.
  if(r.kind==='answer'&&objetivo&&puedePedir&&!encontrados.length){r.href=null;r.ctaLabel=null;r.followUps=[PUBLICAR(en,objetivo.servicio!)];}
  const tema=objetivo?.servicio??objetivo?.etiqueta.es,claveAbiertos=`abiertos:${tema}:${lugar?.etiqueta??''}`;
  if(r.kind==='answer'&&objetivo)r.hecho=[`quien:${tema}`,...(lugar?[`zona:${tema}`]:[]),...(pideAbierto?[claveAbiertos]:[])];
  // What helps after this answer, and only when it changes it: the zone, who is open, prices. Each sends a whole message.
  if(r.kind==='answer'&&objetivo&&encontrados.length){
   const en_=lugar?` ${dondeTxt(lugar,en)}`:'';
   r.followUps=[
    ...(lugar?[]:[{label:t('Buscar cerca de mí','Search near me'),text:t(`${nombre} cerca de mí`,`${nombre} near me`),clave:`zona:${tema}`}]),
    ...(!pideAbierto&&encontrados.some(x=>x.abierto!==undefined)?[{label:t('Abiertos ahora','Open now'),text:t(`${nombre} con horario abierto${en_}`,`${nombre} open now${en_}`),clave:claveAbiertos}]:[]),
    ...(puedePedir?[PUBLICAR(en,objetivo.servicio!)]:[]),
   ].slice(0,3);
  }
  if(r.kind==='answer'&&limite)r.text+=`\n${limite}`;
  return r;
 },
});
