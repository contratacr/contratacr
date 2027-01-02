import {anunciosArea} from './anuncios';
import {atributos} from './atributos';
import {buzon} from './buzon';
import {copias} from './copias';
import {costos} from './costos';
import {curriculum} from './curriculum';
import {empleos} from './empleos';
import {favoritos} from './favoritos';
import {instagram} from './instagram';
import {horario} from './horario';
import {ajenas} from './fuera';
import {listas} from './listas';
import {moderacion} from './moderacion';
import {negocios} from './negocios';
import {precios} from './precios';
import {preguntas} from './preguntas';
import {promociones} from './promociones';
import {reaccionesArea} from './reacciones';
import {registros} from './registros';
import {reservasArea} from './reservas';
import {resenas} from './resenas';
import {resenasPro} from './resenas_pro';
import {rondas} from './rondas';
import {seguimientos} from './seguimientos';
import {solicitudes} from './solicitudes';
import {vitrina} from './vitrina';
import type {Area,Funcion,Tabla} from './tipos';

// The areas that the engine knows. Being here moves nothing: datos_areas says where each one is. Only the Worker of the engine loads this file.
export const REGISTRO:readonly Area[]=[/* first: at an account deletion it asks what the others are about to take out */favoritos,listas,preguntas,resenas,atributos,curriculum,seguimientos,rondas,moderacion,promociones,empleos,solicitudes,vitrina,negocios,reservasArea,registros,instagram,costos,horario,precios,buzon,anunciosArea,resenasPro,reaccionesArea];
const tablas=new Map<string,{area:string|null;t:Tabla}>();
for(const t of [...copias,...ajenas])tablas.set(t.nombre,{area:null,t});
// An area may bring the whole of a table that others read as a copy (copias.ts): the copy goes on serving them while the area is in Supabase, and its own once it is here.
const deCopia=new Map<string,Tabla>();
for(const a of REGISTRO)for(const t of a.tablas){const antes=tablas.get(t.nombre);if(antes){if(antes.area!==null||!antes.t.copia)throw new Error(`datos: ${t.nombre} twice`);deCopia.set(t.nombre,antes.t);}tablas.set(t.nombre,{area:a.nombre,t});}
/** The one of its area, when there are two: what a request for it asks. */
export const tablaDe=(n:string):Tabla|undefined=>tablas.get(n)?.t;
export const areaDeTabla=(n:string):string|null=>tablas.get(n)?.area??null;
/** The areas that bring the whole of a copy. Empty: nothing is asked. */
export const DUENNAS:readonly string[]=[...new Set([...deCopia.keys()].map(n=>areaDeTabla(n)!))];
/** Whether a request for this table may come to one of them, by itself or embedding: only then is their state asked. */
export const cerca=(n:string,visto=new Set<string>()):boolean=>deCopia.has(n)||(!visto.has(n)&&!!visto.add(n)&&!!tablaDe(n)?.relaciones?.some(r=>cerca(r.tabla,visto)));
/** Their state, to ask it in the same step as what depends on it. */
export const AQUI="select area c0 from datos_areas where estado in('d1','volviendo') and area in(select value from json_each(?1))";
/** For what another table points at or embeds: the copy while its area is not here (the table of the area is empty then). Statements written by hand over a copy go on reading the copy. */
export const buscaCon=(aqui:ReadonlySet<string>)=>(n:string):Tabla|undefined=>{const c=deCopia.get(n);return c&&!aqui.has(areaDeTabla(n)!)?c:tablaDe(n);};
export const funcionDe=(n:string):{area:Area;f:Funcion}|undefined=>{for(const area of REGISTRO)if(Object.hasOwn(area.funciones,n))return {area,f:area.funciones[n]!};};
/** The parts that other areas keep here of the same table of Supabase. */
export const hermanas=(t:Tabla):Tabla[]=>REGISTRO.flatMap(a=>a.tablas).filter(x=>x!==t&&!!x.parte&&(x.alla??x.nombre)===(t.alla??t.nombre));
export const areaDeNombre=(n:string)=>REGISTRO.find(a=>a.nombre===n);
