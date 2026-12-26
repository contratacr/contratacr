import type {ApplyResult,AssistantTool,ConfirmCard,ToolContext,ToolGroup,ToolResult} from '@/lib/asistente/types';
import {laHerramienta,vaALaHerramienta} from '@/lib/asistente/a-la-herramienta';
import {allowsAuth} from '@/lib/asistente/permiso';
import {FLUJOS,herramientaDeFlujo} from '@/lib/asistente/flujos/registro';
// Una línea por herramienta, en orden alfabético dentro de cada grupo. Cada herramienta vive en su propio archivo:
// quien implementa una solo edita ese archivo (y su test), así varios pueden trabajar en paralelo sin conflictos.
import buscar_empleos from '@/lib/asistente/tools/buscar/buscar_empleos';
import buscar_opciones from '@/lib/asistente/tools/buscar/buscar_opciones';
import buscar_promociones from '@/lib/asistente/tools/buscar/buscar_promociones';
import buscar_solicitudes from '@/lib/asistente/tools/buscar/buscar_solicitudes';
import ayuda_registro from '@/lib/asistente/tools/crear/ayuda_registro';
import configurar_perfil from '@/lib/asistente/tools/crear/configurar_perfil';
import redactar_carta from '@/lib/asistente/tools/crear/redactar_carta';
import redactar_cv from '@/lib/asistente/tools/crear/redactar_cv';
import redactar_resena from '@/lib/asistente/tools/crear/redactar_resena';
import abrir_herramienta from '@/lib/asistente/tools/general/abrir_herramienta';
import preguntar from '@/lib/asistente/tools/general/preguntar';
import ver_ficha from '@/lib/asistente/tools/general/ver_ficha';
import ver_precios from '@/lib/asistente/tools/general/ver_precios';
import actualizar_trabajo from '@/lib/asistente/tools/negocio/actualizar_trabajo';
import anotar_en_proyecto from '@/lib/asistente/tools/negocio/anotar_en_proyecto';
import crear_cita from '@/lib/asistente/tools/negocio/crear_cita';
import crear_cliente from '@/lib/asistente/tools/negocio/crear_cliente';
import crear_cotizacion from '@/lib/asistente/tools/negocio/crear_cotizacion';
import crear_factura from '@/lib/asistente/tools/negocio/crear_factura';
import crear_proyecto from '@/lib/asistente/tools/negocio/crear_proyecto';
import crear_tarea from '@/lib/asistente/tools/negocio/crear_tarea';
import redactar_whatsapp from '@/lib/asistente/tools/negocio/redactar_whatsapp';

/**
 * Registro compartido de herramientas del asistente único (docs/asistente/plan.md). Puro: sin imports del servidor.
 * Seguridad: el permiso (auth) se revisa al ofrecer la herramienta, al proponer y otra vez al aplicar; una herramienta
 * con write=true solo guarda por applyConfirmed(), que la ruta llama cuando la persona tocó «Confirmar».
 */
export const ALL_TOOLS:readonly AssistantTool[]=[
 buscar_empleos,buscar_opciones,buscar_promociones,buscar_solicitudes,ver_precios,
 ayuda_registro,configurar_perfil,redactar_carta,redactar_cv,redactar_resena,
 abrir_herramienta,preguntar,ver_ficha,
 actualizar_trabajo,anotar_en_proyecto,crear_cita,crear_cliente,crear_cotizacion,crear_factura,crear_proyecto,crear_tarea,redactar_whatsapp,
 // The guided flows (flujos/registro.ts): the assistant asks, shows the summary and does it.
 ...FLUJOS.map(herramientaDeFlujo),
] as unknown as readonly AssistantTool[];

const byName=new Map(ALL_TOOLS.map(tool=>[tool.name,tool]));
if(byName.size!==ALL_TOOLS.length)throw Error('nombres de herramientas repetidos');
export const getTool=(name:string)=>byName.get(name)??null;

/** Permission of a tool (permiso.ts, shared with the guided flows). */
export const allows=allowsAuth;
/** Herramientas que se ofrecen al modelo: implementadas, permitidas, del grupo pedido (más las generales). */
export function toolsFor(ctx:Pick<ToolContext,'user'>,groups:ToolGroup[]|'all'='all',opts:{includePlanned?:boolean}={}){
 return ALL_TOOLS.filter(tool=>(opts.includePlanned||tool.status==='live')&&allows(tool.auth,ctx.user)&&(groups==='all'||tool.group==='general'||groups.includes(tool.group)));
}
/** Definiciones estilo OpenAI para Workers AI (`tools` de ai.run). */
export function workersAiTools(tools:readonly AssistantTool[]){
 return tools.map(tool=>({type:'function' as const,function:{name:tool.name,description:tool.description,parameters:tool.parameters}}));
}

type RawCall={name?:unknown;arguments?:unknown;parameters?:unknown;function?:{name?:unknown;arguments?:unknown}};
/** Las dos formas de respuesta de Workers AI ({tool_calls} y choices[0].message.tool_calls) y el JSON escrito como texto. */
export function rawToolCalls(result:unknown):{name:string;args:unknown}[]{
 const r=(result??{}) as {tool_calls?:RawCall[];choices?:{message?:{tool_calls?:RawCall[];content?:unknown}}[];response?:unknown};
 let list:RawCall[]=Array.isArray(r.tool_calls)?r.tool_calls:Array.isArray(r.choices?.[0]?.message?.tool_calls)?r.choices![0]!.message!.tool_calls!:[];
 if(!list.length){
  const text=typeof r.response==='string'?r.response:typeof r.choices?.[0]?.message?.content==='string'?r.choices[0]!.message!.content as string:'';
  const m=/\[?\s*\{[\s\S]*"name"[\s\S]*\}\s*\]?/.exec(text);
  if(m){try{const parsed=JSON.parse(m[0]);list=Array.isArray(parsed)?parsed:[parsed];}catch{/* no es JSON */}}
 }
 return list.flatMap(call=>{const name=call?.function?.name??call?.name;return typeof name==='string'?[{name,args:call?.function?.arguments??call?.arguments??call?.parameters}]:[];});
}
export type ValidCall={tool:AssistantTool;input:Record<string,unknown>};
/** Solo llamadas a herramientas OFRECIDAS y con argumentos válidos; lo demás se descarta. Máximo 8. */
export function parseCalls(result:unknown,offered:readonly AssistantTool[]):ValidCall[]{
 const allowed=new Map(offered.map(tool=>[tool.name,tool]));
 const out:ValidCall[]=[];
 for(const call of rawToolCalls(result).slice(0,8)){
  const tool=allowed.get(call.name);if(!tool)continue;
  let args=call.args;if(typeof args==='string'){try{args=JSON.parse(args);}catch{continue;}}
  const parsed=tool.input.safeParse(args??{});if(parsed.success)out.push({tool,input:parsed.data as Record<string,unknown>});
 }
 return out;
}

const dicho=(ctx:ToolContext,es:string,en:string)=>({es,en})[ctx.locale];
/** Ejecuta la parte «proponer». Por contrato propose() nunca guarda: las de escritura devuelven una tarjeta «Confirmar». */
export async function proposeCall(call:ValidCall,ctx:ToolContext):Promise<ToolResult>{
 const tool=getTool(call.tool.name);
 // The screens of Mi negocio are named only to who can open them.
 if(vaALaHerramienta(call.tool.name)&&(tool?.group!=='negocio'||allows(tool.auth,ctx.user)))return laHerramienta(call.tool.name,ctx);
 if(!tool||tool.status!=='live'||!allows(tool.auth,ctx.user))return {kind:'answer',text:dicho(ctx,'Esa función del asistente no está disponible para su cuenta.','That assistant feature is not available for your account.')};
 const parsed=tool.input.safeParse(call.input);if(!parsed.success)return {kind:'question',text:dicho(ctx,'Me faltan datos. ¿Puede decirlo de otra forma?','I am missing some details. Can you say it another way?')};
 return tool.propose(parsed.data as Record<string,unknown>,ctx);
}
/** Única puerta de escritura: la ruta la llama SOLO después de «Confirmar». Revalida entrada y permiso. */
export async function applyConfirmed(card:Pick<ConfirmCard,'tool'|'input'>,ctx:ToolContext):Promise<ApplyResult>{
 const tool=getTool(card.tool);
 if(!tool||tool.status!=='live'||!tool.write||!tool.apply)return {ok:false,error:dicho(ctx,'Esta acción no se puede confirmar.','This action cannot be confirmed.')};
 if(!allows(tool.authParaAplicar??tool.auth,ctx.user))return {ok:false,error:dicho(ctx,'No tiene acceso a esta acción.','You do not have access to this action.')};
 const parsed=tool.input.safeParse(card.input);if(!parsed.success)return {ok:false,error:dicho(ctx,'Revise los datos antes de confirmar.','Check the details before confirming.')};
 return tool.apply(parsed.data as Record<string,unknown>,ctx);
}
