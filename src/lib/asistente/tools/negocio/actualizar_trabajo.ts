import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {FALLO_GUARDADO,FALLO_LECTURA,SIN_ACCESO,SIN_ACCESO_APPLY,estadoDeSeguimiento,tarjeta} from '@/lib/asistente/tools/negocio/_comun';
import {fillTemplate,firstName,trackingToken,whatsappUrl} from '@/lib/pro/field-flow';

/**
 * Seguimiento de un trabajo (migración 773): cambia el estado a uno de la lista del negocio (pro_business_prefs; por
 * defecto Recibido → … → Entregado), con nota opcional, y prepara el «Avisar por WhatsApp» con la plantilla
 * tracking_update del negocio. Si el trabajo no tenía enlace de seguimiento, lo activa igual que /api/pro/work-tracking.
 * WhatsApp NO se envía solo: el enlace wa.me abre el mensaje y el profesional lo manda.
 */
type Servidor=typeof import('@/lib/asistente/tools/negocio/_servidor');
type Db=Parameters<Servidor['trabajos']>[0];
type Prefs={templates:{tracking_update:string};trackingStatuses:string[]};
function aviso(prefs:Prefs,vars:{cliente:string;negocio:string;estado:string;enlace:string}){
 return fillTemplate(prefs.templates.tracking_update,{cliente:firstName(vars.cliente),negocio:vars.negocio,estado:vars.estado.toLowerCase(),enlace:vars.enlace});
}
const origin=(req:Request)=>`${new URL(req.url).protocol}//${req.headers.get('host')||new URL(req.url).host}`;
/** El avance en la base: el enlace, si no lo tenía, el estado y su evento. Devuelve la llave del enlace. */
async function guardarAvance(s:Servidor,db:Db,owner:string,workId:string,statuses:string[],input:{estado:string;nota:string}):Promise<string|{ok:false;error:string}>{
 const now=new Date().toISOString();
 const current=await db.from('pro_work_tracking').select('status,token,revoked_at').eq('user_id',owner).eq('work_id',workId).maybeSingle();
 if(current.error)return FALLO_GUARDADO;
 let token=current.data&&!current.data.revoked_at?current.data.token as string:null;
 if(!token){
  // Igual que «Activar seguimiento» (/api/pro/work-tracking, action enable): token nuevo, primer estado y su evento.
  token=trackingToken(crypto.getRandomValues(new Uint8Array(32)));
  const first=statuses[0]!;
  const row={user_id:owner,work_id:workId,token,status:first,description:'',promised_on:null,show_balance:false,revoked_at:null,updated_at:now};
  const saved=current.data?await db.from('pro_work_tracking').update({...row,created_at:now}).eq('user_id',owner).eq('work_id',workId):await db.from('pro_work_tracking').insert(row);
  if(saved.error)return {ok:false,error:'No se pudo activar el seguimiento. Intente de nuevo.'};
  const ev=await db.from('pro_work_tracking_events').insert({user_id:owner,work_id:workId,status:first,note:first===input.estado?input.nota:''});
  if(ev.error)return {ok:false,error:'Se activó el seguimiento, pero no se guardó el avance. Revise el trabajo.'};
  if(first!==input.estado){
   const up=await db.from('pro_work_tracking').update({status:input.estado,updated_at:now}).eq('user_id',owner).eq('work_id',workId);
   if(up.error)return {ok:false,error:'No se pudo cambiar el estado.'};
   const ev2=await db.from('pro_work_tracking_events').insert({user_id:owner,work_id:workId,status:input.estado,note:input.nota});
   if(ev2.error)return {ok:false,error:'El estado cambió, pero no se guardó la nota. Revise el trabajo.'};
  }
 }else if(current.data!.status===input.estado&&await s.ultimoAvanceIgual(db,owner,workId,input.estado,input.nota)){
  // «Confirmar» dos veces: el avance ya está guardado.
 }else{
  const up=await db.from('pro_work_tracking').update({status:input.estado,updated_at:now}).eq('user_id',owner).eq('work_id',workId);
  if(up.error)return {ok:false,error:'No se pudo cambiar el estado.'};
  const ev=await db.from('pro_work_tracking_events').insert({user_id:owner,work_id:workId,status:input.estado,note:input.nota});
  if(ev.error)return {ok:false,error:'El estado cambió, pero no se guardó la nota. Revise el trabajo.'};
 }
 return token;
}
export default defineTool({
 name:'actualizar_trabajo',
 group:'negocio',
 description:'Cambiar el estado de seguimiento de un trabajo (por ejemplo "en proceso", "listo", "entregado"), con una nota opcional para el cliente, solo cuando el profesional pide cambiar el estado. Un avance o trabajo hecho se anota con anotar_en_proyecto.',
 parameters:params({referencia:'Cliente o trabajo.',estado:'Nuevo estado con las palabras del profesional.',nota:'Nota corta sobre el avance que verá el cliente en el seguimiento; texto vacío si no la dijo.'},['nota']),
 input:z.object({
  referencia:textoObligatorio(160),
  estado:textoObligatorio(60),
  nota:texto(500),
  workId:texto(160).optional(),
 }),
 auth:'admin_pro',
 write:true,
 status:'live',
 backedBy:'pro_work_tracking + pro_work_tracking_events (migración 773, /api/pro/work-tracking) y plantillas de WhatsApp (src/lib/pro/field-flow.ts)',
 async propose(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO;
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a)return SIN_ACCESO;
   const r=await s.resolverTrabajo(a.db,a.owner,input.referencia,t=>!t.cancelled);if('question' in r)return r.question;
   const {loadFieldFlowPrefs,loadFieldFlowBusiness}=await import('@/lib/pro/field-flow-server');
   const objeto=await s.enObjeto(a.owner),prefs=objeto?await objeto.preferencesOf(a.owner):await loadFieldFlowPrefs(a.db,{id:a.owner});
   const estado=estadoDeSeguimiento(input.estado,prefs.trackingStatuses);
   if(!estado)return {kind:'question',text:`¿A cuál estado lo pasa? Sus estados son: ${prefs.trackingStatuses.join('; ')}.`};
   const [current,client,business]=await Promise.all([
    objeto?objeto.trackingOf(a.owner,r.workId).then(t=>({data:t&&{...t,revoked_at:null},error:null})):a.db.from('pro_work_tracking').select('status,token,revoked_at').eq('user_id',a.owner).eq('work_id',r.workId).maybeSingle(),
    r.trabajo.clientId?s.clientePorId(a.db,a.owner,r.trabajo.clientId):Promise.resolve(null),
    ctx.req?loadFieldFlowBusiness(a.db,a.owner,origin(ctx.req)):Promise.resolve({name:''}),
   ]);
   if(current.error)throw Error('tracking');
   const active=current.data&&!current.data.revoked_at?current.data:null;
   const enlace=active&&ctx.req?origin(ctx.req)+'/seguimiento/'+active.token:'(enlace de seguimiento)';
   const mensaje=aviso(prefs,{cliente:client?.name??r.trabajo.client,negocio:business.name,estado,enlace});
   return tarjeta('actualizar_trabajo','Actualizar seguimiento',[
    {label:'Trabajo',value:r.label},
    {label:'Estado actual',value:active?active.status:'Sin enlace de seguimiento: se activará al confirmar.'},
    {label:'Estado nuevo',value:estado},
    {label:'Nota para el cliente (se ve en el enlace de seguimiento)',value:input.nota},
    {label:'Avisar por WhatsApp',value:client?.phone?`Al confirmar le dejo listo este mensaje; usted lo envía: "${mensaje}"`:`El cliente no tiene teléfono guardado. Mensaje para copiar: "${mensaje}"`},
   ],{referencia:input.referencia,estado,nota:input.nota,workId:r.workId});
  }catch{return FALLO_LECTURA;}
 },
 async apply(input,ctx){
  try{
   if(!ctx.user?.isAdminPro||!ctx.req)return SIN_ACCESO_APPLY;
   if(!input.workId)return {ok:false,error:'Revise los datos antes de confirmar.'};
   const s=await import('@/lib/asistente/tools/negocio/_servidor');
   const a=await s.acceso(ctx);if(!a||!ctx.req)return SIN_ACCESO_APPLY;
   const work=await s.trabajoPorId(a.db,a.owner,input.workId);
   if(!work||work.cancelled)return {ok:false,error:'Ese trabajo no está disponible.'};
   const {loadFieldFlowPrefs,loadFieldFlowBusiness}=await import('@/lib/pro/field-flow-server');
   const objeto=await s.enObjeto(a.owner),prefs=objeto?await objeto.preferencesOf(a.owner):await loadFieldFlowPrefs(a.db,{id:a.owner}),statuses=prefs.trackingStatuses;
   if(!statuses.includes(input.estado))return {ok:false,error:'Elija un estado de la lista.'};
   const db=a.db,owner=a.owner,workId=work.id;
   let token:string;
   if(objeto){
    const saved=await objeto.advanceTracking(owner,workId,input.estado,input.nota);
    if(saved.error)return saved.error.code==='P0002'?{ok:false,error:'Ese trabajo no está disponible.'}:FALLO_GUARDADO;
    token=(saved.data as {token:string}).token;
   }else{
    const saved=await guardarAvance(s,db,owner,workId,statuses,input);
    if(typeof saved!=='string')return saved;
    token=saved;
   }
   const [client,business]=await Promise.all([work.clientId?s.clientePorId(db,owner,work.clientId):Promise.resolve(null),loadFieldFlowBusiness(db,owner,origin(ctx.req))]);
   const mensaje=aviso(prefs,{cliente:client?.name??work.client,negocio:business.name,estado:input.estado,enlace:origin(ctx.req)+'/seguimiento/'+token});
   const wa=whatsappUrl(client?.phone,mensaje);
   return wa
    ?{ok:true,text:`Estado actualizado: ${input.estado}. Para avisar al cliente, toque "Abrir": se abre WhatsApp con el mensaje y usted lo envía.`,href:wa}
    :{ok:true,text:`Estado actualizado: ${input.estado}. El cliente no tiene un teléfono de WhatsApp guardado. Mensaje para copiar: "${mensaje}"`,href:s.enlaces.trabajo(workId)};
  }catch{return FALLO_GUARDADO;}
 },
});
