import {definirFlujo,type Datos,type Opcion} from '@/lib/asistente/flujos/tipos';
import {l,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';
import {campoDetalle,campoFotos,presupuestoDicho,preguntasDelServicio,respuestasGuiadas} from '@/lib/asistente/flujos/crear_solicitud';
import {acceptsRequests} from '@/lib/data/accepts-requests';
import {getCategoryLabel} from '@/lib/data/categories';
import {canonicalServiceId} from '@/lib/data/service-id-aliases';
import {quoteWhatsAppText} from '@/lib/projects/guided-questions';
import {nombreDeSaludo} from '@/lib/nombres';

/** Ask one professional for a quote, from their profile: the questions and the two exits of «Solicitar cotización»
 *  (solicitar-cotizacion.tsx): their messages when they use the app, or the message ready in WhatsApp. */
type Ficha={id:string;profile_id:string;business_name:string|null;category_id:string|null;professions:string[]|null;profiles:{full_name:string|null}|{full_name:string|null}[]|null};
const nombreDe=(p:Ficha)=>p.business_name?.trim()||(Array.isArray(p.profiles)?p.profiles[0]:p.profiles)?.full_name?.trim()||'';
async function ficha(datos:Datos):Promise<Ficha|null>{
 const slug=datos.profesional;if(typeof slug!=='string'||!/^[a-z0-9][a-z0-9-]{1,80}$/.test(slug))return null;
 const db=await servidor.db();
 const {data}=await db.from('professionals').select('id, profile_id, business_name, category_id, professions, profiles(full_name)').eq('slug',slug).maybeSingle();
 return data as Ficha|null;
}
const servicios=(p:Ficha|null):Opcion[]=>[...new Set((p?.professions?.length?p.professions:p?.category_id?[p.category_id]:[]).map(canonicalServiceId))].filter(id=>acceptsRequests(id))
 .map(id=>({id,es:getCategoryLabel(id,'es'),en:getCategoryLabel(id,'en')}));

export default definirFlujo({
 id:'pedir_cotizacion',notas:'detalle',siempre:presupuestoDicho,
 titulo:{es:'Revise su pedido de cotización',en:'Review your quote request'},
 description:'Pedir cotización a UN profesional desde su perfil. No es para buscar ni para publicar una solicitud abierta.',
 // Without an account the message goes by WhatsApp, as in the profile.
 auth:'public',
 empieza:/^(quiero |i want to )?(pedir|solicitar|pida|request|get|ask for)\b.{0,16}\b(cotizacion|presupuesto|quote)\b.{0,12}\b(a|de|from|to) (este|esta|this)\b/,
 contexto:({slug})=>slug?{profesional:slug}:null,
 campos:async(datos,ctx)=>[
  {clave:'profesional',tipo:'texto',generado:true,etiqueta:{es:'',en:''},pregunta:{es:'',en:''},mostrar:()=>'',extraer:false},
  // One service: it is not asked.
  {clave:'servicio',tipo:'categoria',etiqueta:{es:'Servicio',en:'Service'},pregunta:{es:'¿Para cuál de sus servicios?',en:'For which of their services?'},opciones:async d=>servicios(await ficha(d)),
   deLaPagina:true,deLaCuenta:async(_,d)=>{const s=servicios(await ficha(d));return s.length===1?s[0]!.id:null;}},
  ...preguntasDelServicio(datos.servicio),campoDetalle,...(ctx.user?[campoFotos]:[]),
 ],
 parameters:{type:'object',properties:{},required:[]},
 confirmar:{es:'Enviar',en:'Send'},
 async encabezado(datos,ctx){const p=await ficha(datos);return p?[{label:l(ctx,'Para','To'),value:nombreDe(p)}]:[];},
 async impide(datos,ctx){
  const p=await ficha(datos);
  if(!p)return {text:l(ctx,'Abra el perfil de quien le interesa y pídame ahí la cotización. También puede publicar una solicitud para que le coticen varios.','Open the profile of the one you like and ask me for the quote there. You can also post a request so that several people quote.'),href:`${prefijo(ctx)}/servicios`,ctaLabel:l(ctx,'Ver categorías','See categories')};
  if(ctx.user&&p.profile_id===ctx.user.id)return {text:l(ctx,'Este es su propio perfil: no puede pedirse una cotización a usted mismo.','This is your own profile: you cannot request a quote from yourself.')};
  if(!servicios(p).length)return {text:l(ctx,'Este perfil no recibe pedidos de cotización. Escríbale o llámele desde su perfil.','This profile does not take quote requests. Message or call them from their profile.')};
  return null;
 },
 // By WhatsApp nothing is saved: the message is prepared again.
 async yaHecho(datos,ctx){
  const p=await ficha(datos);if(!p||!ctx.user)return null;
  const r=await servidor.reciente('projects',{client_id:ctx.user.id,target_professional_id:p.id});
  if(!r&&!await servidor.recibeEnLaApp(ctx.user.id,p.id,p.profile_id))return this.execute(datos,ctx);
  return r?{ok:true,text:l(ctx,`Listo: ${nombreDe(p)} recibió su pedido. La respuesta le llega a Mensajes.`,`Done: ${nombreDe(p)} received your request. The answer will arrive in Messages.`),href:`${prefijo(ctx)}/solicitudes/${String(r.id)}`,ctaLabel:l(ctx,'Ver mi pedido','See my request')}:null;
 },
 async execute(datos,ctx){
  const p=(await ficha(datos))!,servicio=String(datos.servicio),detalle=String(datos.detalle??''),respuestas=respuestasGuiadas(datos),nombre=nombreDe(p);
  const falla=(r:{data:Record<string,unknown>})=>({ok:false as const,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo enviar. Inténtelo de nuevo.','It could not be sent. Try again.')});
  const porMensajes=async()=>{
   const r=await servidor.ruta(async()=>(await import('@/app/api/projects/route')).POST,'/api/projects',{guided:true,targetProfessionalId:p.id,categoryId:servicio,guidedAnswers:respuestas,description:detalle,photoUrls:datos.fotos??[]},ctx);
   if(!r.ok||typeof r.data.id!=='string')return falla(r);
   return {ok:true,text:l(ctx,`Listo: ${nombre} recibió su pedido. La respuesta le llega a Mensajes.`,`Done: ${nombre} received your request. The answer will arrive in Messages.`),
    href:typeof r.data.conversationId==='string'?`${prefijo(ctx)}/mensajes?conversation=${encodeURIComponent(r.data.conversationId)}`:`${prefijo(ctx)}/solicitudes/${r.data.id}`,ctaLabel:l(ctx,'Ver la conversación','See the conversation')} as const;
  };
  if(ctx.user&&await servidor.recibeEnLaApp(ctx.user.id,p.id,p.profile_id))return porMensajes();
  const etiqueta=getCategoryLabel(servicio,ctx.locale),fotos=Array.isArray(datos.fotos)&&datos.fotos.length;
  const r=await servidor.ruta(async()=>(await import('@/app/api/contact/whatsapp-link/route')).POST,'/api/contact/whatsapp-link',{professionalId:p.id,professionalName:nombre,contextTitle:etiqueta,locale:ctx.locale,
   initialMessage:quoteWhatsAppText({recipientName:nombreDeSaludo(nombre,!!p.business_name),serviceLabel:etiqueta,categoryId:servicio,answers:respuestas,extra:detalle,locale:ctx.locale})},ctx);
  // No WhatsApp on the profile: it goes to Mensajes, which needs an account.
  if(!r.ok&&r.status===404&&!r.data.unavailable){
   if(ctx.user)return porMensajes();
   const slug=String(datos.profesional);
   return {ok:false,error:l(ctx,`${nombre} no tiene WhatsApp en su perfil. Entre a su cuenta y le envío el pedido por Mensajes.`,`${nombre} has no WhatsApp on their profile. Sign in and I will send the request through Messages.`),href:`${prefijo(ctx)}/login?redirect=${encodeURIComponent(`${prefijo(ctx)}/${slug}`)}`,ctaLabel:l(ctx,'Iniciar sesión','Sign in')};
  }
  if(!r.ok||typeof r.data.href!=='string')return falla(r);
  return {ok:true,text:l(ctx,`El mensaje para ${nombre} está listo. Ábralo en WhatsApp y toque enviar.${fotos?' Las fotos las agrega ahí.':''}`,`The message for ${nombre} is ready. Open it in WhatsApp and tap send.${fotos?' Add the photos there.':''}`),href:r.data.href,ctaLabel:l(ctx,'Abrir WhatsApp','Open WhatsApp')};
 },
});
