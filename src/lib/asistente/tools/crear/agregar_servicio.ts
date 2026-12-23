import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import type {ToolContext} from '@/lib/asistente/types';
import {l,SESION,SIN_PERFIL,colones,montos,prefijo,resolverServicio,servidor} from '@/lib/asistente/tools/crear/_comun';

/**
 * Agregar (o actualizar) un servicio del perfil profesional con su precio «desde». Guarda igual que el editor de
 * Servicios (services-editor.tsx, handleFormSave + persist): un objeto por servicio del catálogo en
 * `professionals.services`, el servicio en `professions` y `category_id` = el primero. Con la sesión de la persona (RLS).
 * Si el servicio ya estaba, conserva su id (casos de éxito), su estado y lo que no se dijo.
 */
const DESCRIPCION_MAX=2000; // SERVICE_DESCRIPTION_MAX_LENGTH
const UNIDADES=['','por_hora','por_trabajo','por_consulta'] as const;
const input=z.object({
 servicio:textoObligatorio(200),
 precio:texto(120),
 unidad:texto(20).pipe(z.enum(UNIDADES).catch('')),
 descripcion:texto(DESCRIPCION_MAX),
 experiencia:texto(40),
});
type Entrada=z.infer<typeof input>;
type Servicio={id?:string;name?:string;category?:string;active?:boolean;[k:string]:unknown};

async function preparar(i:Entrada,ctx:ToolContext){
 const servicio=await resolverServicio(i.servicio,ctx.locale);
 if(!servicio)return {pregunta:l(ctx,`No encontré "${i.servicio}" en el catálogo. ¿Cómo se llama el servicio? Por ejemplo: electricidad, pintura o clases de inglés.`,`I could not find "${i.servicio}" in the catalogue. What is the service called? For example: electrical work, painting or English classes.`)};
 const {unidadParaCategoria,formatServicePrice}=await import('@/lib/pricing');
 const [monto]=montos(i.precio);
 const pedido=i.unidad==='por_hora'?'por_hora':i.unidad==='por_consulta'?'por_consulta':i.unidad==='por_trabajo'?'por_proyecto':null;
 const priceType=monto?unidadParaCategoria(pedido,servicio.id):'a_convenir';
 const precioTexto=monto?formatServicePrice(monto,priceType,'es')??colones(monto):null;
 const anos=Math.min(60,Math.max(0,Math.floor(Number((/(\d+(?:[.,]\d+)?)/.exec(i.experiencia)?.[1]??'0').replace(',','.')))||0));
 return {servicio,monto:monto??null,priceType,precioTexto,anos,descripcion:i.descripcion.trim()};
}

export default defineTool({
 name:'agregar_servicio',
 group:'crear',
 description:'Agregar un servicio al perfil profesional (o cambiar su precio «desde» y su descripción). Se guarda cuando la persona toca «Confirmar».',
 parameters:params({
  servicio:'Servicio que ofrece, con sus palabras (por ejemplo «electricista», «clases de inglés»).',
  precio:'Precio «desde» en colones tal como lo dijo («25 mil»); texto vacío si no lo dijo.',
  unidad:{description:'Si el precio es por hora, por trabajo o por consulta; texto vacío si no lo dijo.',enum:UNIDADES},
  descripcion:'Descripción breve del servicio en primera persona, solo con lo que contó; texto vacío si no hay.',
  experiencia:'Años de experiencia en ese servicio si los dijo («5»); texto vacío si no.',
 },['precio','unidad','descripcion','experiencia']),
 input,
 auth:'professional',
 write:true,
 status:'live',
 backedBy:'professionals.services / professions (services-editor.tsx), formatServicePrice y unidadParaCategoria de src/lib/pricing.ts',
 async propose(i,ctx){
  const p=await preparar(i,ctx);
  if('pregunta' in p)return {kind:'question',text:p.pregunta!};
  return {kind:'confirm',card:{
   tool:'agregar_servicio',
   title:l(ctx,'Servicio para su perfil','Service for your profile'),
   fields:[
    {label:l(ctx,'Servicio','Service'),value:p.servicio.label},
    {label:l(ctx,'Precio','Price'),value:p.precioTexto?`${l(ctx,'Desde','From')} ${p.precioTexto}`:l(ctx,'Sin indicar: si es nuevo queda "Consultar precio"; si ya lo ofrecía, se mantiene su precio.','Not stated: a new service shows "Ask for price"; one you already offered keeps its price.')},
    ...(p.descripcion?[{label:l(ctx,'Descripción','Description'),value:p.descripcion}]:[]),
    ...(p.anos?[{label:l(ctx,'Experiencia','Experience'),value:p.anos===1?l(ctx,'1 año','1 year'):`${p.anos} ${l(ctx,'años','years')}`}]:[]),
    {label:l(ctx,'Al confirmar','When you confirm'),value:l(ctx,'Se agrega a sus servicios. Si ya lo ofrecía, se actualizan el precio y lo que indicó aquí.','It is added to your services. If you already offered it, the price and what you stated here are updated.')},
   ],
   input:i,
   confirmLabel:l(ctx,'Guardar servicio','Save service'),
  }};
 },
 async apply(i,ctx){
  const p=await preparar(i,ctx);
  if('pregunta' in p)return {ok:false,error:p.pregunta!};
  const {getCategoryLabel}=await import('@/lib/data/categories');
  const db=await servidor.db();
  const {data:{user}}=await db.auth.getUser();
  if(!user||user.id!==ctx.user?.id)return {ok:false,error:SESION(ctx)};
  const {data:pro}=await db.from('professionals').select('id, professions, services').eq('profile_id',user.id).maybeSingle();
  if(!pro?.id)return {ok:false,error:SIN_PERFIL(ctx)};
  const professions:string[]=Array.isArray(pro.professions)?pro.professions.filter((v:unknown):v is string=>typeof v==='string'):[];
  const services:Servicio[]=Array.isArray(pro.services)?pro.services.filter((v:unknown)=>v&&typeof v==='object'):[];
  const primario=professions[0];
  const categoria=(s:Servicio)=>(typeof s.category==='string'?s.category:primario)??'';
  const previo=services.find(s=>categoria(s)===p.servicio.id);
  const hoy=new Date(ctx.today.date+'T00:00:00Z');
  const info:Servicio={
   ...previo,
   id:previo?.id??`svc_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
   name:getCategoryLabel(p.servicio.id,'es'),
   // Sin precio dicho: un servicio que ya estaba conserva el suyo; uno nuevo queda «Consultar precio».
   ...(p.monto||!previo?{priceAmount:p.monto??undefined,priceType:p.priceType,price:p.precioTexto??undefined}:{}),
   ...(p.descripcion?{description:p.descripcion}:{}),
   ...(p.anos?{years:p.anos,months:0,startedAt:`${hoy.getUTCFullYear()-p.anos}-${String(hoy.getUTCMonth()+1).padStart(2,'0')}`}:{}),
   category:p.servicio.id,
   active:previo?.active??true,
  };
  const nextProfessions=professions.includes(p.servicio.id)?professions:[...professions,p.servicio.id];
  const nextServices=[...services.filter(s=>categoria(s)!==p.servicio.id),info];
  const {error}=await db.from('professionals').update({professions:nextProfessions,category_id:nextProfessions[0]??null,services:nextServices}).eq('id',pro.id);
  if(error)return {ok:false,error:l(ctx,'No se pudo guardar el servicio. Intente de nuevo.','The service could not be saved. Try again.')};
  await servidor.refrescarPerfiles();
  return {ok:true,text:previo?l(ctx,`Listo: actualizamos ${p.servicio.label} en sus servicios.`,`Done: ${p.servicio.label} is updated in your services.`):l(ctx,`Listo: ${p.servicio.label} quedó en sus servicios.`,`Done: ${p.servicio.label} is in your services.`),href:`${prefijo(ctx)}/dashboard/profesional?tab=services`};
 },
});
