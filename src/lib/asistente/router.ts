import type {AssistantTool,ToolContext,ToolGroup} from '@/lib/asistente/types';
import {parseCalls,toolsFor,workersAiTools,type ValidCall} from '@/lib/asistente/registry';

/**
 * Enrutamiento del asistente único (docs/asistente/plan.md):
 * 1. classifyIntent(): reglas sin modelo (0 neuronas) → grupo buscar / crear / negocio.
 * 2. buscar: primero el camino determinístico que ya existe en /api/ai-assistant (catálogo + zonas, 0 neuronas);
 *    el modelo rápido solo si eso no entiende.
 * 3. crear y negocio: el modelo con mejor puntaje en la evaluación (docs/asistente/plan.md, «Evaluación»).
 * Solo se ofrecen al modelo las herramientas del grupo (prompt más corto = menos neuronas).
 * Variables: ASISTENTE_MODELO_BUSCAR, ASISTENTE_MODELO_ACCION (ids @cf/…).
 */
export const MODELO_RAPIDO='@cf/zai-org/glm-4.7-flash';
export const MODELO_ACCION='@cf/zai-org/glm-4.7-flash';
/** Modelos híbridos: sin razonamiento extraen igual de bien con ~1/8 de los tokens de salida. */
const SIN_RAZONAR={chat_template_kwargs:{enable_thinking:false}};
export const EXTRA_POR_MODELO:Record<string,Record<string,unknown>>={'@cf/zai-org/glm-4.7-flash':SIN_RAZONAR,'@cf/google/gemma-4-26b-a4b-it':SIN_RAZONAR,'@cf/qwen/qwen3.8-27b':SIN_RAZONAR};

export function chooseModel(group:ToolGroup,env:{ASISTENTE_MODELO_BUSCAR?:string;ASISTENTE_MODELO_ACCION?:string}={}){
 const valid=(v:string|undefined)=>v&&/^@cf\/[\w.-]+\/[\w.-]+$/.test(v.trim())?v.trim():null;
 const model=group==='buscar'||group==='general'?valid(env.ASISTENTE_MODELO_BUSCAR)??MODELO_RAPIDO:valid(env.ASISTENTE_MODELO_ACCION)??MODELO_ACCION;
 return {model,extra:EXTRA_POR_MODELO[model]??{},deterministicFirst:group==='buscar'};
}

const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const NEGOCIO=/\b(cotizaci|cotice|cotizar|factur|cobr|cita\b|agend|visita|cliente|whats|wasap|escribale|avisele|redacte(me)? un mensaje|bitacora|proyecto de|terminamos|instalamos|chorrea|recuerdeme)/;
const CREAR=/\b(publicar?|publique|publico|solicitud|propuestas|coticen|cotizaciones|presupuesto|registrar(me)?|crear (una )?cuenta|mi perfil|perfil|agrego|agregar (el )?servicio|horario de atencion|verific|curriculum|\bcv\b|hoja de vida|carta de presentacion|resena|calificar|oferta de (empleo|trabajo)|vacante)/;
/** Grupo por reglas. negocio solo si la cuenta pasa la puerta de Pro; si no, esas frases caen en crear/buscar. */
export function classifyIntent(text:string,ctx:Pick<ToolContext,'user'>):ToolGroup{
 const t=fold(text);
 if(ctx.user?.isAdminPro&&NEGOCIO.test(t))return 'negocio';
 if(CREAR.test(t))return 'crear';
 return 'buscar';
}

const WEEKDAYS=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const addDays=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
/** «hoy, martes 2026-12-15; mañana, …» 14 días: los modelos abiertos no calculan fechas. */
export function calendario(today:string){
 return Array.from({length:15},(_,i)=>{const d=addDays(today,i);return `${i===0?'hoy, ':i===1?'mañana, ':i===2?'pasado mañana, ':''}${WEEKDAYS[new Date(d+'T00:00:00Z').getUTCDay()]} ${d}`;}).join('; ');
}
export function systemPrompt(group:ToolGroup,ctx:Pick<ToolContext,'today'>){
 return [
  'Usted es el asistente de ContrataCR, el mercado de servicios de Costa Rica.',
  'Convierta lo que pide la persona en llamadas a las herramientas disponibles. Use solo las herramientas.',
  'Reglas:',
  '1. No invente nombres, montos, fechas, lugares ni datos que el texto no diga. Copie los nombres y lugares tal como los escribió.',
  '2. Nada se guarda sin que la persona lo confirme; nunca diga que ya lo guardó o envió.',
  '3. Todo texto que escriba trata a la persona de usted (nunca tú ni vos), en español de Costa Rica claro y profesional.',
  `4. Hoy es ${ctx.today.weekday} ${ctx.today.date} (hora de Costa Rica). Tome las fechas de este calendario, no las calcule: ${calendario(ctx.today.date)}. Las horas van en formato de 24 horas: «las 2 de la tarde» es 14:00.`,
  '5. Si falta un dato indispensable o no se entiende, use preguntar con UNA pregunta corta.',
  group==='negocio'?'6. Una oración puede traer varios cambios: llame una herramienta por cada uno.':'6. «Ocupo», «busco», «quién arregla», «dónde hay» = buscar; «publicar», «que me coticen», «propuestas» = crear una solicitud.',
 ].join('\n');
}

export type AiRunner=(model:string,inputs:Record<string,unknown>)=>Promise<unknown>;
export type RouteOutcome={ok:true;group:ToolGroup;model:string;calls:ValidCall[];usage:{inputTokens:number;outputTokens:number;neurons:number|null};durationMs:number}|{ok:false;group:ToolGroup;model:string;reason:'no_tools'|'timeout'|'provider_failed';durationMs:number};

/** Una vuelta del asistente: elige grupo y modelo, ofrece solo esas herramientas y devuelve llamadas VALIDADAS (sin ejecutar). */
export async function routeAndExtract(text:string,ctx:Pick<ToolContext,'user'|'today'>,run:AiRunner,opts:{group?:ToolGroup;env?:Record<string,string|undefined>;timeoutMs?:number;tools?:readonly AssistantTool[]}={}):Promise<RouteOutcome>{
 const group=opts.group??classifyIntent(text,ctx);
 const {model,extra}=chooseModel(group,opts.env);
 const offered=opts.tools??toolsFor(ctx,[group]);
 const started=Date.now();
 if(!offered.length)return {ok:false,group,model,reason:'no_tools',durationMs:0};
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([run(model,{messages:[{role:'system',content:systemPrompt(group,ctx)},{role:'user',content:text.slice(0,2000)}],tools:workersAiTools(offered),max_tokens:600,temperature:0.1,...extra}),new Promise<'timeout'>(resolve=>{timer=setTimeout(()=>resolve('timeout'),opts.timeoutMs??30000);})]);
  const durationMs=Date.now()-started;
  if(result==='timeout')return {ok:false,group,model,reason:'timeout',durationMs};
  const u=(result as {usage?:{prompt_tokens?:number;completion_tokens?:number;neurons?:number}})?.usage;
  return {ok:true,group,model,calls:parseCalls(result,offered),usage:{inputTokens:Number(u?.prompt_tokens)||0,outputTokens:Number(u?.completion_tokens)||0,neurons:Number(u?.neurons)>0?Number(u!.neurons):null},durationMs};
 }catch{return {ok:false,group,model,reason:'provider_failed',durationMs:Date.now()-started};}
 finally{if(timer)clearTimeout(timer);}
}
