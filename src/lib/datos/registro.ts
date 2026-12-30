import {atributos} from './atributos';
import {copias} from './copias';
import {curriculum} from './curriculum';
import {empleos} from './empleos';
import {ajenas} from './fuera';
import {listas} from './listas';
import {moderacion} from './moderacion';
import {negocios} from './negocios';
import {preguntas} from './preguntas';
import {promociones} from './promociones';
import {resenas} from './resenas';
import {rondas} from './rondas';
import {seguimientos} from './seguimientos';
import {solicitudes} from './solicitudes';
import {vitrina} from './vitrina';
import type {Area,Funcion,Tabla} from './tipos';

// The areas that the engine knows. Being here moves nothing: datos_areas says where each one is. Only the Worker of the engine loads this file.
export const REGISTRO:readonly Area[]=[listas,preguntas,resenas,atributos,curriculum,seguimientos,rondas,moderacion,promociones,empleos,solicitudes,vitrina,negocios];
const tablas=new Map<string,{area:string|null;t:Tabla}>();
for(const t of [...copias,...ajenas])tablas.set(t.nombre,{area:null,t});
for(const a of REGISTRO)for(const t of a.tablas){if(tablas.has(t.nombre))throw new Error(`datos: ${t.nombre} twice`);tablas.set(t.nombre,{area:a.nombre,t});}
export const tablaDe=(n:string):Tabla|undefined=>tablas.get(n)?.t;
export const areaDeTabla=(n:string):string|null=>tablas.get(n)?.area??null;
export const funcionDe=(n:string):{area:Area;f:Funcion}|undefined=>{for(const area of REGISTRO)if(Object.hasOwn(area.funciones,n))return {area,f:area.funciones[n]!};};
/** The parts that other areas keep here of the same table of Supabase. */
export const hermanas=(t:Tabla):Tabla[]=>REGISTRO.flatMap(a=>a.tablas).filter(x=>x!==t&&!!x.parte&&(x.alla??x.nombre)===(t.alla??t.nombre));
export const areaDeNombre=(n:string)=>REGISTRO.find(a=>a.nombre===n);
