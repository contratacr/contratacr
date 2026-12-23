import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import type {CardField,ToolContext,ToolResult} from '@/lib/asistente/types';
import {l,colones,fechaLarga,fechaValida,montos,prefijo,resolverLugar,resolverServicio,servidor} from '@/lib/asistente/tools/crear/_comun';

/**
 * Publicar una solicitud para que profesionales coticen. propose() arma la tarjeta «Confirmar» SIN guardar; apply()
 * publica con el MISMO código del formulario (POST /api/projects: sesión, cédula y WhatsApp de la cuenta, avisos a
 * profesionales del servicio en la zona). Si a la cuenta le falta un dato (WhatsApp o cédula), el error de la ruta
 * vuelve tal cual y la persona termina en el formulario.
 */
const DESCRIPCION_MAX=300; // PROJECT_DESCRIPTION_MAX_LENGTH de /api/projects
const URGENCIAS={hoy:'Para hoy',urgente:'Urgente',esta_semana:'Esta semana',este_mes:'Este mes',sin_prisa:'Sin prisa'} as const;
const URGENCIAS_EN:Record<keyof typeof URGENCIAS,string>={hoy:'For today',urgente:'Urgent',esta_semana:'This week',este_mes:'This month',sin_prisa:'No rush'};

const input=z.object({
 servicio:textoObligatorio(200),
 lugar:texto(200),
 detalle:texto(2000),
 fecha:texto(20),
 urgencia:texto(40),
 presupuesto:texto(120),
});
type Entrada=z.infer<typeof input>;

type Listo={ok:true;body:Record<string,unknown>;fields:CardField[]};
/** Lo mismo en propose y en apply: valida, resuelve servicio y lugar y arma el cuerpo de /api/projects. */
async function preparar(i:Entrada,ctx:ToolContext):Promise<Listo|{ok:false;result:ToolResult}>{
 const pregunta=(text:string)=>({ok:false as const,result:{kind:'question' as const,text}});
 const servicio=await resolverServicio(i.servicio,ctx.locale);
 if(!servicio)return pregunta(l(ctx,'¿Qué servicio necesita? Por ejemplo: fontanería, electricidad o pintura.','Which service do you need? For example: plumbing, electrical work or painting.'));
 const {acceptsRequests,requestRefusalMessage}=await import('@/lib/data/accepts-requests');
 if(!acceptsRequests(servicio.id))return {ok:false,result:{kind:'answer',text:requestRefusalMessage(servicio.label,ctx.locale),href:`${prefijo(ctx)}/servicios`,ctaLabel:l(ctx,'Ver el directorio','See categories')}};
 if(!i.lugar)return pregunta(l(ctx,'¿En qué cantón o provincia es el trabajo?','In which canton or province is the job?'));
 const lugar=await resolverLugar(i.lugar);
 if(!lugar)return pregunta(l(ctx,`No encontré "${i.lugar}". ¿En qué cantón o provincia de Costa Rica es el trabajo?`,`I could not find "${i.lugar}". In which canton or province of Costa Rica is the job?`));
 if(!i.detalle)return pregunta(l(ctx,'Cuénteme brevemente qué hay que hacer.','Tell me briefly what needs to be done.'));
 const fecha=fechaValida(i.fecha,ctx.today.date);
 const urgencia=({es:URGENCIAS,en:URGENCIAS_EN}[ctx.locale] as Record<string,string>)[i.urgencia]??'';
 const cuando=fecha?l(ctx,`Para el ${fechaLarga(fecha)}`,`For ${fecha}`):urgencia;
 const [monto]=montos(i.presupuesto);
 const presupuesto=monto?colones(monto):'';
 const detalle=i.detalle.charAt(0).toUpperCase()+i.detalle.slice(1);
 const descripcion=[detalle.replace(/[.\s]+$/,'')+'.',cuando?`${cuando}.`:'',presupuesto?`${l(ctx,'Presupuesto','Budget')}: ${presupuesto}.`:''].filter(Boolean).join(' ');
 if(descripcion.length>DESCRIPCION_MAX)return pregunta(l(ctx,`La descripción quedó de ${descripcion.length} caracteres y el máximo es ${DESCRIPCION_MAX}. ¿Puede resumir qué hay que hacer?`,`The description has ${descripcion.length} characters and the maximum is ${DESCRIPCION_MAX}. Can you summarize what needs to be done?`));
 return {
  ok:true,
  body:{description:descripcion,categoryId:servicio.id,provinciaId:lugar.provinciaId,cantonId:lugar.cantonId,timeline:fecha||i.urgencia||null,budgetMax:monto??null},
  fields:[
   {label:l(ctx,'Servicio','Service'),value:servicio.label},
   {label:l(ctx,'Lugar','Location'),value:lugar.etiqueta},
   {label:l(ctx,'Descripción','Description'),value:descripcion},
   ...(cuando?[{label:l(ctx,'Cuándo','When'),value:cuando}]:[]),
   ...(presupuesto?[{label:l(ctx,'Presupuesto','Budget'),value:presupuesto}]:[]),
   {label:l(ctx,'Al confirmar','When you confirm'),value:l(ctx,'Se publica y les avisa a quienes ofrecen ese servicio en su zona.','It is posted, and those who offer that service in your area are notified.')},
  ],
 };
}

export default defineTool({
 name:'crear_solicitud',
 group:'crear',
 description:'Preparar una solicitud para que profesionales coticen un trabajo (servicio, lugar, detalle, fecha o urgencia y presupuesto). Se publica solo cuando la persona toca «Confirmar».',
 parameters:params({
  servicio:'Servicio que necesita, con las palabras de la persona (por ejemplo «fontanero», «pintar la casa»).',
  lugar:'Cantón o provincia de Costa Rica tal como lo escribió; texto vacío si no lo dijo.',
  detalle:'Qué hay que hacer, en una o dos oraciones con las palabras de la persona y sin inventar; texto vacío si no lo dijo.',
  fecha:'Fecha AAAA-MM-DD tomada del calendario si dijo un día; texto vacío si no.',
  urgencia:{description:'Qué tan pronto lo ocupa; texto vacío si no lo dijo.',enum:['','hoy','urgente','esta_semana','este_mes','sin_prisa']},
  presupuesto:'Presupuesto en colones tal como lo dijo («50 mil»); texto vacío si no lo dijo.',
 },['lugar','detalle','fecha','urgencia','presupuesto']),
 input,
 auth:'signed_in',
 write:true,
 status:'live',
 backedBy:'POST /api/projects (publish-project-modal) y actionHref publish_request de /api/ai-assistant',
 async propose(i,ctx){
  const p=await preparar(i,ctx);
  if(!p.ok)return p.result;
  return {kind:'confirm',card:{tool:'crear_solicitud',title:l(ctx,'Revise su solicitud','Review your request'),fields:p.fields,input:i,confirmLabel:l(ctx,'Publicar solicitud','Post request')}};
 },
 async apply(i,ctx){
  const p=await preparar(i,ctx);
  if(!p.ok)return {ok:false,error:p.result.kind==='answer'||p.result.kind==='question'?p.result.text:l(ctx,'Revise los datos de la solicitud.','Check the details of the request.')};
  const r=await servidor.ruta(async()=>(await import('@/app/api/projects/route')).POST,'/api/projects',p.body,ctx);
  const id=typeof r.data.id==='string'?r.data.id:'';
  if(!r.ok||!id){
   const motivo=typeof r.data.error==='string'?r.data.error:l(ctx,'No se pudo publicar la solicitud.','The request could not be posted.');
   return {ok:false,error:l(ctx,`${motivo} También puede terminarla en "Publicar solicitud" de Mi panel.`,`${motivo} You can also finish it in "Post a request" in My panel.`)};
  }
  return {ok:true,text:l(ctx,'Listo: su solicitud quedó publicada. Le avisaremos cuando lleguen propuestas.','Done: your request is posted. We will notify you when proposals arrive.'),href:`${prefijo(ctx)}/dashboard/profesional?mode=use&tab=sent_projects&project=${encodeURIComponent(id)}`};
 },
});
