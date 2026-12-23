import {definirFlujo,type Opcion} from '@/lib/asistente/flujos/tipos';
import {fold} from '@/lib/asistente/flujos/leer';
import {cuenta,PIDE} from '@/lib/asistente/flujos/cuenta/servidor';
import {l,montos,prefijo,servidor} from '@/lib/asistente/tools/crear/_comun';
import {PROPOSAL_MESSAGE_MAX,PROPOSAL_PRICE_MAX,START_WHEN,proposalPriceLabel,startWhenLabel} from '@/lib/projects/guided-questions';
import type {ToolContext} from '@/lib/asistente/types';

/** Answer the request whose page is open with a proposal: the fields and the endpoint of its form (POST /api/projects/proposals). */
const MODO:Opcion[]=[{id:'price',es:'Un precio',en:'One price',alias:['precio','precio fijo','price','fixed price']},{id:'range',es:'Un rango',en:'A range',alias:['rango','range']},{id:'visit',es:'Necesito visitar para cotizar',en:'I need to visit to quote',alias:['visitar','visita','visit','tengo que verlo']}];
const ALIAS:Record<string,string[]>={today:['hoy mismo','ahora','now'],tomorrow:['manana mismo'],this_week:['en la semana'],next_week:['la otra semana','la semana que viene','semana entrante'],this_month:['en el mes'],to_agree:['por definir','cuando quiera','flexible','lo acordamos']};
const CUANDO:Opcion[]=START_WHEN.map(id=>({id,es:startWhenLabel(id,'es'),en:startWhenLabel(id,'en'),alias:ALIAS[id]}));
const dinero=(t:string)=>/₡|\bcolones\b|\d\s*mil\b|\d\s*k\b|\d{1,3}[ .,]\d{3}\b|\d{4,}/i.test(t)?montos(t.replace(/₡|colones/gi,' ').replace(/\b[245678]\d{3}-\d{4}\b/g,' ')):[];
const enRango=(t:string)=>{const m=dinero(t);return m.length===2&&m[1]!>m[0]!&&/\d\s*(mil|k)?\s*(a|to|y|and|-|–)\s*₡?\s*\d/i.test(t)?m:null;};
const VISITA=/\b(visit\w*|verlo|ir a ver|see it first)\b/;
const modoDe=(t:string)=>enRango(t)?'range':dinero(t).length?'price':VISITA.test(fold(t))?'visit':null;
const tope=(v:unknown)=>Number(v)>=1&&Number(v)<=PROPOSAL_PRICE_MAX?null:{es:'Escriba un monto válido en colones.',en:'Enter a valid amount in colones.'};
const tramo=(d:{solicitud?:unknown})=>typeof d.solicitud==='string'&&/^[a-z0-9-]{8,120}$/.test(d.solicitud)?d.solicitud:null;
const lista=(ctx:ToolContext,actualiza:boolean,ref:string)=>({ok:true as const,text:actualiza?l(ctx,'Listo: su propuesta quedó actualizada y le avisamos al cliente.','Done: your proposal is updated and we told the client.'):l(ctx,'Listo: su propuesta quedó enviada. Le avisamos si el cliente le elige.','Done: your proposal was sent. We will tell you if the client chooses you.'),href:`${prefijo(ctx)}/solicitudes/${ref}`,ctaLabel:l(ctx,'Ver la solicitud','See the request')});
export default definirFlujo({
 id:'enviar_propuesta',
 titulo:{es:'Revise su propuesta',en:'Review your proposal'},
 description:'Responder con una propuesta a la solicitud de un cliente que la persona tiene abierta.',
 auth:'professional',
 empieza:new RegExp(PIDE+'(?:envi\\w*|mandar\\w*|mande|hacer\\w*|escribir\\w*|send|make|submit|write)\\b.{0,8}\\b(?:propuesta|proposal)\\b'),
 contexto:({path})=>{const m=/\/solicitudes\/([a-z0-9-]*[0-9a-f]{8})$/.exec(path);return m?{solicitud:m[1]!}:null;},
 campos:[
  {clave:'solicitud',tipo:'texto',generado:true,etiqueta:{es:'',en:''},pregunta:{es:'',en:''},mostrar:()=>'',extraer:false},
  {clave:'modo',tipo:'opcion',etiqueta:{es:'Forma del precio',en:'Type of price'},opciones:MODO,conOtros:true,pregunta:{es:'¿Cuánto cobraría? Diga un precio ("45 mil"), un rango ("de 40 a 60 mil") o si necesita verlo antes.',en:'How much would you charge? Say a price ("45,000"), a range ("40,000 to 60,000") or whether you need to see it first.'},noEntendi:{es:'Escriba el monto en colones, por ejemplo "45 mil", o toque una opción.',en:'Write the amount in colones, for example "45,000", or tap an option.'},
   leer:t=>modoDe(t)??MODO.find(o=>[o.es,o.en,...(o.alias??[])].map(fold).includes(fold(t)))?.id??null,extraer:modoDe,mostrar:()=>''},
  {clave:'precio',tipo:'monto',etiqueta:{es:'Precio',en:'Price'},aplica:d=>d.modo!=='visit',pregunta:d=>d.modo==='range'?{es:'¿Desde cuánto, en colones?',en:'From how much, in colones?'}:{es:'¿Cuál es el precio, en colones?',en:'What is the price, in colones?'},extraer:t=>{const m=dinero(t)[0];return m?String(m):null;},validar:tope,mostrar:(v,ctx,d)=>d.modo==='range'?'':proposalPriceLabel({price:Number(v)},ctx.locale)},
  {clave:'maximo',tipo:'monto',etiqueta:{es:'Precio máximo',en:'Maximum price'},aplica:d=>d.modo==='range',pregunta:{es:'¿Hasta cuánto?',en:'Up to how much?'},extraer:t=>{const m=enRango(t);return m?String(m[1]):null;},
   validar:(v,d)=>tope(v)??(Number(v)>Number(d.precio??0)?null:{es:'El precio máximo tiene que ser mayor que el mínimo.',en:'The maximum price must be higher than the minimum.'}),mostrar:(v,ctx,d)=>proposalPriceLabel({price:Number(d.precio),price_max:Number(v)},ctx.locale)},
  {clave:'cuando',tipo:'opcion',etiqueta:{es:'Puede empezar',en:'Can start'},opciones:CUANDO,pregunta:{es:'¿Cuándo puede empezar?',en:'When can you start?'}},
  {clave:'mensaje',tipo:'texto',etiqueta:{es:'Mensaje',en:'Message'},min:2,max:PROPOSAL_MESSAGE_MAX,extraer:false,pregunta:{es:'Escriba un mensaje corto para el cliente: qué incluye y su experiencia en esto.',en:'Write a short message for the client: what it includes and your experience with this.'}},
 ],
 parameters:{type:'object',properties:{},required:[]},
 confirmar:{es:'Enviar propuesta',en:'Send proposal'},
 async encabezado(d,ctx){const s=await cuenta.solicitud(tramo(d)!,ctx);return s?[{label:l(ctx,'Solicitud','Request'),value:[s.titulo,s.lugar].filter(Boolean).join('\n')}]:[];},
 async impide(d,ctx){
  const ref=tramo(d),s=ref?await cuenta.solicitud(ref,ctx).catch(()=>null):null,p=prefijo(ctx);
  if(!s)return {text:l(ctx,'Abra la solicitud que le interesa y pídame ahí que envíe su propuesta.','Open the request you like and ask me there to send your proposal.'),href:`${p}/solicitudes`,ctaLabel:l(ctx,'Ver solicitudes','See requests')};
  if(s.suya)return {text:l(ctx,'Esta solicitud es suya: aquí le llegan las propuestas de otros.','This request is yours: other people send their proposals here.')};
  if(!s.recibePropuestas)return {text:l(ctx,'Esta solicitud no recibe propuestas. Escríbale al cliente con el botón de la solicitud.','This request does not take proposals. Message the client with the button on the request.')};
  if(!s.abierta)return {text:l(ctx,'Esta solicitud ya se cerró.','This request is already closed.'),href:`${p}/solicitudes`,ctaLabel:l(ctx,'Ver otras solicitudes','See other requests')};
  if(s.propia==='otra')return {text:l(ctx,'Su propuesta para esta solicitud ya no se puede cambiar.','Your proposal for this request can no longer be changed.')};
  if(ctx.user&&!ctx.user.isProfessional)return {text:l(ctx,'Las propuestas se envían desde un perfil que ofrece servicios. Crearlo es gratis.','Proposals are sent from a profile that offers services. Creating it is free.'),href:`${p}/registro/profesional`,ctaLabel:l(ctx,'Crear mi perfil','Create my profile')};
  return null;
 },
 async review(d,ctx){
  const s=await cuenta.solicitud(tramo(d)!,ctx);
  return [...(d.modo==='visit'?[{label:l(ctx,'Precio','Price'),value:proposalPriceLabel({needs_visit:true},ctx.locale)}]:[]),{label:l(ctx,'Al confirmar','When you confirm'),value:s?.propia?l(ctx,'Reemplaza la propuesta que ya envió.','It replaces the proposal you already sent.'):l(ctx,'Le llega al cliente. Solo él la ve.','It goes to the client. Only they see it.')}];
 },
 async execute(d,ctx){
  const s=(await cuenta.solicitud(tramo(d)!,ctx))!;
  const r=await servidor.ruta(async()=>(await import('@/app/api/projects/proposals/route')).POST,'/api/projects/proposals',{projectId:s.id,mode:d.modo,price:d.modo==='visit'?null:Number(d.precio),priceMax:d.modo==='range'?Number(d.maximo):null,startWhen:d.cuando,message:d.mensaje},ctx);
  if(!r.ok)return {ok:false,error:typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo enviar la propuesta. Inténtelo de nuevo.','The proposal could not be sent. Try again.')};
  return lista(ctx,r.data.updated===true,s.id);
 },
 // Sending it again would tell the client a second time.
 async yaHecho(d,ctx){const s=await cuenta.solicitud(tramo(d)!,ctx);return s?.propia?lista(ctx,false,s.id):null;},
});
