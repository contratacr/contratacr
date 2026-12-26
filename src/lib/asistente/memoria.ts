import {z} from 'zod';
import {getCategoryLabel} from '@/lib/data/categories';
import {partesDeZona} from '@/lib/asistente/flujos/leer';
import type {ToolResult} from '@/lib/asistente/types';

/**
 * What the last list said, so that «hay más?», «el segundo» or «más barato» are about it. The server keeps nothing: each search
 * answer carries `busqueda`, the browser sends back that search, its names in order and every link already shown, and all of it
 * is checked again here. Pure.
 */
export const BUSQUEDAS=['buscar_opciones','buscar_empleos','buscar_solicitudes','buscar_promociones'] as const;
export type Busqueda={tool:typeof BUSQUEDAS[number];input:Record<string,string>};
export type Memoria=Busqueda&{items:{title:string;subtitle?:string;href:string}[];/** Links already shown in this chat. */vistos:string[];/** The one the person asked about last. */foco:string|null};
export const esBusqueda=(tool:string):tool is Busqueda['tool']=>(BUSQUEDAS as readonly string[]).includes(tool);
/** Set by the server on each search and never kept from one to the next. */
const DE_UN_TURNO=['excluir','sin_precio','detalle','orden'];
export const busquedaDe=(tool:Busqueda['tool'],input:Record<string,unknown>):Busqueda=>({tool,input:Object.fromEntries(Object.entries(input).filter((e):e is [string,string]=>typeof e[1]==='string'&&!!e[1]&&!DE_UN_TURNO.includes(e[0])))});

const enlace=z.string().max(220).regex(/^\/[a-z0-9][a-zA-Z0-9/_-]*$/);
const esquema=z.object({
 tool:z.enum(BUSQUEDAS),
 input:z.record(z.string().regex(/^[a-z_]{2,30}$/),z.string().max(200)).refine(o=>Object.keys(o).length<=12),
 items:z.array(z.object({title:z.string().min(1).max(200),subtitle:z.string().max(300).optional(),href:enlace})).max(8),
 vistos:z.array(enlace).max(80).default([]),
 foco:enlace.nullable().optional().default(null),
});
export function memoriaDe(raw:unknown):Memoria|null{const r=esquema.safeParse(raw);return r.success?{...r.data,input:busquedaDe(r.data.tool,r.data.input).input}:null;}

/** «/en/negocios/soda-lupita» → the page ver_ficha reads. */
export function fichaDeEnlace(href:string):{tipo:'negocio'|'profesional';slug:string}|null{
 const m=/^\/(?:en\/)?(negocios|profesionales)\/([a-z0-9][a-z0-9-]{1,120})$/.exec(href);
 return m?{tipo:m[1]==='negocios'?'negocio':'profesional',slug:m[2]!}:null;
}
/** An answer that nobody does that is not a list: the next message is not about its category (cabe.ts). */
const SIN_LISTA=new WeakSet<object>();
export const sinLista=<T extends object>(r:T):T=>{SIN_LISTA.add(r);return r;};
export const conBusqueda=<T extends ToolResult>(r:T,b:Busqueda):T=>r.kind==='answer'&&!SIN_LISTA.has(r)?{...r,busqueda:b}:r;
/** With a request open and no list yet, its service and its place are what «¿cuánto me sale?» is about. */
export function memoriaDelFlujo(e:{datos:Record<string,unknown>}|undefined,locale:'es'|'en'):Memoria|null{
 const s=e?.datos.servicio;if(typeof s!=='string'||!s)return null;
 const que=getCategoryLabel(s,locale);if(que===s)return null;
 return {tool:'buscar_opciones',input:{que,lugar:partesDeZona(e!.datos.zona as string|undefined)?.etiqueta.split(',')[0]??''},items:[],vistos:[],foco:''};
}
