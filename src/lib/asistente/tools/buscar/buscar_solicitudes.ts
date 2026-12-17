import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {categoriaDe,lugarDe,nucleo,prefijo,qs,respuesta,dondeTxt,type Item} from '@/lib/asistente/tools/buscar/entender';
import {buscarEnTablero} from '@/lib/asistente/tools/buscar/tablero';
import type {ProyectoPublico} from '@/lib/proyectos';

// Reutiliza el tablero de /solicitudes (marketplacePage 'proyectos') con sus filtros ?categoria y ?location.
// No muestra el nombre de quien publicó (eso se ve en la solicitud, con sus reglas). propose() no guarda nada.
const GENERICO=/^(solicitudes?|todas?|todos?|cualquiera|trabajos?|clientes?)$/i;

export default defineTool({
 name:'buscar_solicitudes',
 group:'buscar',
 description:"Buscar solicitudes de trabajo publicadas por clientes, por servicio y zona. Úsela cuando un profesional busca clientes o trabajos para hacer.",
 parameters:params({"servicio":"Servicio de las solicitudes («plomería», «pintura»); «todas» si no dijo cuál.","lugar":"Provincia, cantón o distrito tal como lo escribió; texto vacío si no lo dijo."},["lugar"]),
 input:z.object({
 servicio:textoObligatorio(200),
 lugar:texto(200),
 }),
 auth:'public',
 write:false,
 status:'live',
 backedBy:"src/lib/marketplace/feed-server.ts (marketplacePage 'proyectos')",
 async propose(input,ctx){
  const lugar=input.lugar?lugarDe(input.lugar):null;
  const generico=GENERICO.test(input.servicio.trim());
  const categoria=generico?null:categoriaDe(input.servicio,ctx.locale);
  const q=generico||categoria?'':nucleo(input.servicio,['solicitud','solicitudes','clientes','trabajos'])||input.servicio;
  const r=await buscarEnTablero<ProyectoPublico>('proyectos',{categoria:categoria?.id,q:categoria?nucleo(input.servicio):q,lugar,viewerId:ctx.user?.id,locale:ctx.locale});
  const {cuandoSePublico}=await import('@/lib/cuando-se-publico');
  const items:Item[]=r.items.slice(0,5).map(p=>({title:p.title,
   subtitle:[p.category_name,p.location_label,cuandoSePublico(p.created_at,ctx.locale==='en')].filter(Boolean).join(' · '),
   href:`${prefijo(ctx.locale)}/solicitudes/${p.id}`}));
  const que=categoria?`solicitudes de ${categoria.label.toLocaleLowerCase('es-CR')}`:q?`solicitudes de «${q}»`:'solicitudes';
  const filtros=r.items.length?r.filtros:{categoria:categoria?.id,q:q||undefined,location:lugar?(lugar.canton??lugar.provincia):undefined};
  const href=`${prefijo(ctx.locale)}/solicitudes${qs(filtros as Record<string,string|undefined>)}`;
  return respuesta({encontrados:items,que,pedido:lugar,usado:r.usado,href,ctaLabel:'Ver todas las solicitudes',
   vacio:{text:`Por ahora no hay ${que} ${dondeTxt(lugar)}${lugar?' ni en las zonas cercanas':''}. Complete su perfil con sus servicios y zonas: así le llegan las solicitudes nuevas.`,href:`${prefijo(ctx.locale)}/solicitudes`,ctaLabel:'Ver todas las solicitudes'}});
 },
});
