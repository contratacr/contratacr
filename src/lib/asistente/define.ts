import {z} from 'zod';
import type {AssistantTool,ToolParameters,ToolResult} from '@/lib/asistente/types';

/** Ayudas para declarar herramientas sin repetir código. Puro (sin servidor). */
export function defineTool<I extends Record<string,unknown>>(tool:AssistantTool<I>):AssistantTool<I>{
 if(!/^[a-z][a-z0-9_]{2,40}$/.test(tool.name))throw Error('nombre de herramienta inválido: '+tool.name);
 if(tool.write&&tool.status==='live'&&!tool.apply)throw Error(tool.name+': write=true necesita apply()');
 return tool;
}
/** Parámetros: todos string; los que no están en `optional` son obligatorios. */
export function params(properties:Record<string,string|{description:string;enum:readonly string[]}>,optional:string[]=[]):ToolParameters{
 const props=Object.fromEntries(Object.entries(properties).map(([key,value])=>[key,typeof value==='string'?{type:'string' as const,description:value}:{type:'string' as const,...value}]));
 return {type:'object',properties:props,required:Object.keys(properties).filter(key=>!optional.includes(key))};
}
/** Texto que el modelo puede mandar vacío, «null» o «ninguno»: queda como ''. */
export const texto=(max=400)=>z.preprocess(v=>v===null||v===undefined?'':typeof v==='number'?String(v):v,z.string().trim().max(max)).transform(v=>/^(null|none|ninguno|ninguna|n\/a|-)$/i.test(v)?'':v);
export const textoObligatorio=(max=400)=>texto(max).refine(v=>v.length>0,'requerido');
/** Respuesta de las herramientas que todavía son esqueleto (no se ofrecen al modelo; esto es solo por si acaso). */
export async function pendiente():Promise<ToolResult>{
 return {kind:'answer',text:'Esa función del asistente todavía no está disponible.'};
}
