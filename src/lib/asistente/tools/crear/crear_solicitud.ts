import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import type {CardField,ToolContext,ToolResult} from '@/lib/asistente/types';
import {colones,fechaLarga,fechaValida,montos,prefijo,resolverLugar,resolverServicio,servidor} from '@/lib/asistente/tools/crear/_comun';

/**
 * Publicar una solicitud para que profesionales coticen. propose() arma la tarjeta «Confirmar» SIN guardar; apply()
 * publica con el MISMO código del formulario (POST /api/projects: sesión, cédula y WhatsApp de la cuenta, avisos a
 * profesionales del servicio en la zona). Si a la cuenta le falta un dato (WhatsApp o cédula), el error de la ruta
 * vuelve tal cual y la persona termina en el formulario.
 */
const DESCRIPCION_MAX=300; // PROJECT_DESCRIPTION_MAX_LENGTH de /api/projects
const URGENCIAS={hoy:'Para hoy',urgente:'Urgente',esta_semana:'Esta semana',este_mes:'Este mes',sin_prisa:'Sin prisa'} as const;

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
 const servicio=await resolverServicio(i.servicio);
 if(!servicio)return pregunta('¿Qué servicio necesita? Por ejemplo: fontanería, electricidad o pintura.');
 const {acceptsRequests,requestRefusalMessage}=await import('@/lib/data/accepts-requests');
 if(!acceptsRequests(servicio.id))return {ok:false,result:{kind:'answer',text:requestRefusalMessage(servicio.label),href:`${prefijo(ctx)}/servicios`,ctaLabel:'Ver el directorio'}};
 if(!i.lugar)return pregunta('¿En qué cantón o provincia es el trabajo?');
 const lugar=await resolverLugar(i.lugar);
 if(!lugar)return pregunta(`No encontré «${i.lugar}». ¿En qué cantón o provincia de Costa Rica es el trabajo?`);
 if(!i.detalle)return pregunta('Cuénteme brevemente qué hay que hacer.');
 const fecha=fechaValida(i.fecha,ctx.today.date);
 const urgencia=(URGENCIAS as Record<string,string>)[i.urgencia]??'';
 const cuando=fecha?`Para el ${fechaLarga(fecha)}`:urgencia;
 const [monto]=montos(i.presupuesto);
 const presupuesto=monto?colones(monto):'';
 const detalle=i.detalle.charAt(0).toUpperCase()+i.detalle.slice(1);
 const descripcion=[detalle.replace(/[.\s]+$/,'')+'.',cuando?`${cuando}.`:'',presupuesto?`Presupuesto: ${presupuesto}.`:''].filter(Boolean).join(' ');
 if(descripcion.length>DESCRIPCION_MAX)return pregunta(`La descripción quedó de ${descripcion.length} caracteres y el máximo es ${DESCRIPCION_MAX}. ¿Puede resumir qué hay que hacer?`);
 return {
  ok:true,
  body:{description:descripcion,categoryId:servicio.id,provinciaId:lugar.provinciaId,cantonId:lugar.cantonId,timeline:fecha||i.urgencia||null,budgetMax:monto??null},
  fields:[
   {label:'Servicio',value:servicio.label},
   {label:'Lugar',value:lugar.etiqueta},
   {label:'Descripción',value:descripcion},
   ...(cuando?[{label:'Cuándo',value:cuando}]:[]),
   ...(presupuesto?[{label:'Presupuesto',value:presupuesto}]:[]),
   {label:'Al confirmar',value:'Se publica y les avisa a profesionales de ese servicio en su zona.'},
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
  return {kind:'confirm',card:{tool:'crear_solicitud',title:'Revise su solicitud',fields:p.fields,input:i,confirmLabel:'Publicar solicitud'}};
 },
 async apply(i,ctx){
  const p=await preparar(i,ctx);
  if(!p.ok)return {ok:false,error:p.result.kind==='answer'||p.result.kind==='question'?p.result.text:'Revise los datos de la solicitud.'};
  const r=await servidor.ruta(async()=>(await import('@/app/api/projects/route')).POST,'/api/projects',p.body,ctx);
  const id=typeof r.data.id==='string'?r.data.id:'';
  if(!r.ok||!id){
   const motivo=typeof r.data.error==='string'?r.data.error:'No se pudo publicar la solicitud.';
   return {ok:false,error:`${motivo} También puede terminarla en «Publicar solicitud» de Mi panel.`};
  }
  return {ok:true,text:'Listo: su solicitud quedó publicada. Le avisaremos cuando lleguen propuestas.',href:`${prefijo(ctx)}/dashboard/profesional?mode=use&tab=sent_projects&project=${encodeURIComponent(id)}`};
 },
});
