import {definirFlujo,type Campo,type Datos,type Hecho,type Opcion,type Texto2} from '@/lib/asistente/flujos/tipos';
import {extraerValor,fold,leerOpcion,partesDeZona} from '@/lib/asistente/flujos/leer';
import {l,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';
import {acceptsRequests,requestRefusalMessage} from '@/lib/data/accepts-requests';
import {getCategoryLabel} from '@/lib/data/categories';
import {pareceFijoDeCostaRica} from '@/lib/telefono-movil';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';
import {guidedSetFor} from '@/lib/projects/guided-questions';
import type {ToolContext} from '@/lib/asistente/types';

/** Post a request: the same data and the same endpoint as publish-project-modal (POST /api/projects). */
export const DETALLE_MAX=300; // PROJECT_DESCRIPTION_MAX_LENGTH of /api/projects
const EMPIEZA=/\b(publicar|publique|publica|publico|poner|pongo|hacer|hago|crear|creo|mandar|enviar|post|create|make|send|publish)\b.{0,20}\b(solicitud|request)\b/;

/** How people say the options of the guided questions. */
const ALIAS:Record<string,string[]>={outlets:['toma','tomas','enchufe','enchufes','plug'],exterior:['por fuera','afuera','outside'],interior:['por dentro','adentro','inside'],this_week:['este fin de semana','el fin de semana','this weekend'],next_2_weeks:['la proxima semana','la otra semana','la semana que viene','la semana entrante','next week']};
const conAlias=(o:{id:string;es:string;en:string}):Opcion=>ALIAS[o.id]?{...o,alias:ALIAS[o.id]}:o;
/** «Para enero»: this month, the next two weeks or later, from what day it is. */
const mesDicho=(t:string,o:readonly Opcion[])=>{
 const i=MESES_DICHOS.findIndex(([es,en])=>new RegExp(`(?:^|\\b(?:para|en|a|for|in|by|until) )(?:(?:el mes de|mediados de|finales de|inicios de|principios de|early|late|mid) )?(?:${es}|${en})\\b`).test(fold(t)));if(i<0)return null;
 const id=i===new Date().getMonth()?'this_month':'no_rush';return o.some(x=>x.id===id)?id:null;
};
const MESES_DICHOS=[['enero','january'],['febrero','february'],['marzo','march'],['abril','april'],['mayo','may'],['junio','june'],['julio','july'],['agosto','august'],['septiembre|setiembre','september'],['octubre','october'],['noviembre','november'],['diciembre','december']];
const cuandoDe=(t:string,o:readonly Opcion[],suelto:boolean)=>leerOpcion(t,o,suelto)??(/(?<!\b(?:la|de|en) )\bmanana\b|\btomorrow\b|\b(?:lo )?(?:antes|mas pronto|mas rapido) posible\b|\bcuanto antes\b|\burgent\w*\b|\basap\b|\bsoon as possible\b/.test(fold(t))?'this_week':/\b(?:otro|proximo) mes\b|\bmes que viene\b|\bmas adelante\b|\bnext month\b/.test(fold(t))&&o.some(x=>x.id==='no_rush')?'no_rush':mesDicho(t,o));
const PRESUPUESTO=/\b(?:presupuesto|budget)\b/,SIN_PRESUPUESTO=/\b(?:no|sin|not|without|dont)\b.{0,24}\b(?:presupuesto|budget)\b/;
/** The questions of the service, as fields «g_<id>». */
export const preguntasDelServicio=(servicio:unknown):Campo[]=>typeof servicio!=='string'||!servicio||!DIR_ENABLED?[]:guidedSetFor(servicio).questions.map(q=>({
 clave:`g_${q.id}`,tipo:'opcion',etiqueta:{es:q.label.es.replace(/[¿?]/g,''),en:q.label.en.replace(/\?/g,'')},pregunta:q.label,opciones:q.options.map(conAlias),conOtros:true,...(q.multi?{varias:true,solas:q.alone??[]}:{}),
 // «Mañana» is not one of the dates offered: it is this week, and the description keeps the word.
 ...(q.id==='when'&&q.options.some(o=>o.id==='this_week')?{alias:['fecha','la fecha','cuando','date','when'],extraer:(t:string)=>cuandoDe(t,q.options.map(conAlias),true),leer:(t:string)=>cuandoDe(t,q.options.map(conAlias),false)}:{}),
}));
export const respuestasGuiadas=(datos:Datos)=>Object.fromEntries(Object.entries(datos).filter(([k])=>k.startsWith('g_')).map(([k,v])=>[k.slice(2),String(v)]));
/** What the person already told, without «quiero publicar una solicitud para»: their own words, never rewritten. */
export function detalleDicho(texto:string):string|null{
 const lugar=partesDeZona(extraerValor(campoZona,texto,{locale:'es',user:null,today:{date:'',weekday:''}},[])??undefined);
 // The date and the place are answers of their own: here they would contradict them once one is changed.
 const sin=[lugar?.canton,lugar?.provincia].filter((x):x is string=>!!x).reduce((t,n)=>t.replace(new RegExp(`,?\\s+(?:en|in|de)\\s+(?:el\\s+|la\\s+)?${[...n].map(c=>({á:'[aá]',é:'[eé]',í:'[ií]',ó:'[oó]',ú:'[uú]',ñ:'[nñ]'} as Record<string,string>)[c.toLowerCase()]??c).join('')}(?![\\p{L}])`,'giu'),''),texto)
  .replace(/,?\s+(?:para |for )?(?:hoy(?: mismo)?|esta semana|lo antes posible|today|this week|as soon as possible)(?![\p{L}])/giu,'');
 // The greeting and the order itself are not part of the job.
 const cuerpo=sin.trim().replace(/^(?:(?:hola|buenas(?: tardes| noches)?|buenos d[ií]as|hello|hi|hey|vea|mire|es que)(?![\p{L}])[,.!\s]*)+/iu,'').replace(/[,.;\s]*(?:y )?(?:quiero|necesito|ocupo|i want to|i need to)\s+(?:publicar|hacer|crear|post|make|create)\s+(?:una|a)\s+(?:solicitud|request)[.!\s]*$/iu,'');
 const resto=cuerpo.trim().replace(/^.{0,30}?(?:publicar|publique|poner|post|publish)\s+(?:un|una|a)\s+(?:trabajo|trabajito|job)\s+(?:de|for|of)\s+[\p{L}]+[,.\s]*(?:que\s+)?/iu,'').replace(/^.{0,40}?(?:solicitud|request|coti[zsc]a[csz]i[oó]n|quote)(?![a-z])\s*(?:for me(?![a-z])|para m[ií](?![\p{L}]))?[?!.:,\s]*(?:(?:de|para|a|for|to)(?![a-z])|[:,.])?\s*/iu,'').trim();
 return resto.length>=20&&resto.length<=DETALLE_MAX?resto.charAt(0).toUpperCase()+resto.slice(1):null;
}
/** «Tengo 80 mil de presupuesto» goes with the description; «no tengo presupuesto» needs no answer. */
export function presupuestoDicho(texto:string,datos:Datos):{datos:Datos;aviso?:Texto2}|null{
 const t=fold(texto);if(!PRESUPUESTO.test(t)||t.split(' ').length>9)return null;
 if(SIN_PRESUPUESTO.test(t))return {datos,aviso:{es:'No hace falta: cada propuesta le llega con su precio.',en:'It is not needed: each proposal comes with its price.'}};
 const hay=typeof datos.detalle==='string'?`${datos.detalle.replace(/[.\s]*$/,'.')} `:'',junto=`${hay}${texto.trim().charAt(0).toUpperCase()}${texto.trim().slice(1).replace(/[.\s]*$/,'.')}`;
 return junto.length<=DETALLE_MAX?{datos:{...datos,detalle:junto}}:null;
}
export const campoDetalle:Campo={
 clave:'detalle',tipo:'texto',etiqueta:{es:'Descripción',en:'Description'},max:DETALLE_MAX,obligatorio:!DIR_ENABLED,
 pregunta:DIR_ENABLED?{es:'¿Quiere agregar algo más? Medidas, marca, horario o lo que ayude a dar un precio.',en:'Anything else to add? Sizes, brand, schedule or whatever helps to give a price.'}:{es:'¿Qué hay que hacer?',en:'What needs to be done?'},
 extraer:t=>detalleDicho(t),
};
export const campoFotos:Campo={
 clave:'fotos',tipo:'archivo',etiqueta:{es:'Fotos',en:'Photos'},obligatorio:false,conSesion:true,subida:'solicitud',maxArchivos:5,aplica:()=>DIR_ENABLED,
 pregunta:{es:'¿Tiene fotos? Puede agregar hasta 5; ayudan a que le coticen con más precisión.',en:'Do you have photos? You can add up to 5; they help to get more accurate quotes.'},
};
async function cuentaDe(ctx:ToolContext):Promise<{phone:string;identidad:boolean}>{
 if(!ctx.user)return {phone:'',identidad:false};
 const data=await servidor.miPerfil(ctx);
 return {phone:String(data?.phone??'').replace(/[^\d+]/g,''),identidad:data?.client_identity_status==='verified'&&!!data?.cedula};
}
export const campoWhatsapp:Campo={
 clave:'whatsapp',tipo:'telefono',etiqueta:{es:'Su WhatsApp',en:'Your WhatsApp'},conSesion:true,extraer:false,
 pregunta:{es:'¿A qué número de WhatsApp le pueden escribir?',en:'Which WhatsApp number can they write to?'},
 deLaCuenta:async ctx=>(await cuentaDe(ctx)).phone||null,
 validar:v=>pareceFijoDeCostaRica(String(v))?{es:'Ese número parece de teléfono fijo. Escriba un celular con WhatsApp.',en:'That looks like a landline. Enter a mobile number with WhatsApp.'}:null,
};
export const campoServicio:Campo={
 clave:'servicio',tipo:'categoria',conOtros:true,etiqueta:{es:'Servicio',en:'Service'},
 pregunta:{es:'¿Qué servicio necesita?',en:'Which service do you need?'},
 sugerencias:[{es:'Fontanería',en:'Plumbing'},{es:'Electricidad',en:'Electrical work'},{es:'Limpieza',en:'Cleaning'},{es:'Pintura',en:'Painting'}],
};
export const campoZona:Campo={clave:'zona',tipo:'zona',etiqueta:{es:'Lugar',en:'Location'},pregunta:{es:'¿En qué cantón o provincia es?',en:'In which canton or province is it?'}};

const publicada=(id:string,ctx:ToolContext):Hecho=>({ok:true,text:l(ctx,'Listo: su solicitud quedó publicada. Le avisaremos cuando lleguen propuestas.','Done: your request is posted. We will notify you when proposals arrive.'),href:`${prefijo(ctx)}/dashboard/profesional?mode=use&tab=sent_projects&project=${encodeURIComponent(id)}`,ctaLabel:l(ctx,'Ver mi solicitud','See my request')});

/** «Necesito una cotización», from who offers services: it can be one they ask for or one they give. */
const SERVICIO_DE_QUIEN_OFRECE:Campo={...campoServicio,pregunta:{es:'¿Qué servicio necesita? Si es usted quien va a hacer la cotización para un cliente, escriba "hacer una cotización".',en:'Which service do you need? If you are the one making a quote for a client, type "make a quote".'}};
export default definirFlujo({
 id:'crear_solicitud',
 titulo:{es:'Revise su solicitud',en:'Review your request'},
 description:'Publicar una solicitud para que le coticen un trabajo: servicio, detalle y lugar. Solo cuando la persona pide publicar o crear una solicitud; si solo busca a alguien, use buscar_opciones.',
 auth:'signed_in',
 empieza:EMPIEZA,pantalla:'solicitud',notas:'detalle',siempre:presupuestoDicho,
 campos:(datos,ctx)=>[ctx.user?.isProfessional?SERVICIO_DE_QUIEN_OFRECE:campoServicio,...preguntasDelServicio(datos.servicio),campoDetalle,campoZona,campoFotos,campoWhatsapp],
 parameters:{type:'object',properties:{servicio:{type:'string',description:'Servicio que necesita, con las palabras de la persona.'},detalle:{type:'string',description:'Qué hay que hacer, sin inventar; texto vacío si no lo dijo.'},zona:{type:'string',description:'Cantón o provincia como lo escribió; texto vacío si no lo dijo.'}},required:['servicio']},
 confirmar:{es:'Publicar',en:'Post'},
 review:(_,ctx)=>[{label:l(ctx,'Al confirmar','When you confirm'),value:l(ctx,'Se publica y se les avisa a quienes ofrecen ese servicio en su zona.','It is posted, and those who offer that service in your area are notified.')}],
 async impide(datos,ctx){
  const s=typeof datos.servicio==='string'?datos.servicio:'';
  return s&&!acceptsRequests(s)?{text:requestRefusalMessage(getCategoryLabel(s,ctx.locale),ctx.locale),href:`${prefijo(ctx)}/servicios`,ctaLabel:l(ctx,'Ver el directorio','See the directory')}:null;
 },
 async execute(datos,ctx){
  const zona=partesDeZona(datos.zona)!,servicio=String(datos.servicio),detalle=String(datos.detalle??''),whatsapp=String(datos.whatsapp??''),respuestas=respuestasGuiadas(datos);
  // The ID number is not typed in a chat: the form, already filled, asks for that single one.
  if(!(await cuentaDe(ctx)).identidad)return {ok:false,
   error:l(ctx,'Solo falta su número de identificación. Por seguridad no se escribe en el chat: ábrala ya llena, póngalo ahí y publique.','Only your ID number is missing. For your safety it is not typed in the chat: open the request already filled in, add it there and post.'),
   href:`${prefijo(ctx)}/publicar-solicitud?borrador=1`,ctaLabel:l(ctx,'Terminar la solicitud','Finish the request'),
   borrador:{tipo:'proyecto',datos:{form:{categoryId:servicio,description:detalle,provinciaId:zona.provinciaId,cantonId:zona.cantonId??''},telefono:whatsapp,respuestas,fotos:datos.fotos??[]}}};
  const r=await servidor.ruta(async()=>(await import('@/app/api/projects/route')).POST,'/api/projects',{
   description:detalle,categoryId:servicio,provinciaId:zona.provinciaId,cantonId:zona.cantonId,phone:whatsapp||null,
   ...(DIR_ENABLED?{guided:true,guidedAnswers:respuestas,photoUrls:datos.fotos??[]}:{}),
  },ctx);
  const id=typeof r.data.id==='string'?r.data.id:'';
  if(!r.ok||!id)return {ok:false,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo publicar la solicitud. Inténtelo de nuevo.','The request could not be posted. Try again.')};
  return publicada(id,ctx);
 },
 async yaHecho(datos,ctx){const p=ctx.user?await servidor.reciente('projects',{client_id:ctx.user.id,category_id:String(datos.servicio)}):null;return p?publicada(String(p.id),ctx):null;},
});
