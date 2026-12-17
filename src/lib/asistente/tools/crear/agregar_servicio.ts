import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {colones,montos,prefijo,resolverServicio,servidor} from '@/lib/asistente/tools/crear/_comun';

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

async function preparar(i:Entrada){
 const servicio=await resolverServicio(i.servicio);
 if(!servicio)return {pregunta:`No encontré «${i.servicio}» en el catálogo. ¿Cómo se llama el servicio? Por ejemplo: electricidad, pintura o clases de inglés.`};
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
 async propose(i){
  const p=await preparar(i);
  if('pregunta' in p)return {kind:'question',text:p.pregunta!};
  return {kind:'confirm',card:{
   tool:'agregar_servicio',
   title:'Servicio para su perfil',
   fields:[
    {label:'Servicio',value:p.servicio.label},
    {label:'Precio',value:p.precioTexto?`Desde ${p.precioTexto}`:'Sin indicar: si es nuevo queda «Consultar precio»; si ya lo ofrecía, se mantiene su precio.'},
    ...(p.descripcion?[{label:'Descripción',value:p.descripcion}]:[]),
    ...(p.anos?[{label:'Experiencia',value:p.anos===1?'1 año':`${p.anos} años`}]:[]),
    {label:'Al confirmar',value:'Se agrega a sus servicios. Si ya lo ofrecía, se actualizan el precio y lo que indicó aquí.'},
   ],
   input:i,
   confirmLabel:'Guardar servicio',
  }};
 },
 async apply(i,ctx){
  const p=await preparar(i);
  if('pregunta' in p)return {ok:false,error:p.pregunta!};
  const db=await servidor.db();
  const {data:{user}}=await db.auth.getUser();
  if(!user||user.id!==ctx.user?.id)return {ok:false,error:'Su sesión expiró. Inicie sesión nuevamente.'};
  const {data:pro}=await db.from('professionals').select('id, professions, services').eq('profile_id',user.id).maybeSingle();
  if(!pro?.id)return {ok:false,error:'No encontramos su perfil profesional. Ábralo desde Mi panel.'};
  const professions:string[]=Array.isArray(pro.professions)?pro.professions.filter((v:unknown):v is string=>typeof v==='string'):[];
  const services:Servicio[]=Array.isArray(pro.services)?pro.services.filter((v:unknown)=>v&&typeof v==='object'):[];
  const primario=professions[0];
  const categoria=(s:Servicio)=>(typeof s.category==='string'?s.category:primario)??'';
  const previo=services.find(s=>categoria(s)===p.servicio.id);
  const hoy=new Date(ctx.today.date+'T00:00:00Z');
  const info:Servicio={
   ...previo,
   id:previo?.id??`svc_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
   name:p.servicio.label,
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
  if(error)return {ok:false,error:'No se pudo guardar el servicio. Intente de nuevo.'};
  await servidor.refrescarPerfiles();
  return {ok:true,text:previo?`Listo: actualizamos ${p.servicio.label} en sus servicios.`:`Listo: ${p.servicio.label} quedó en sus servicios.`,href:`${prefijo(ctx)}/dashboard/profesional?tab=services`};
 },
});
