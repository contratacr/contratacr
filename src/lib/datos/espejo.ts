import type {D1Database} from '../directory/d1/read';
import {claveDe} from './decidir';
import type {Sellado} from './lectura';
import {areaDeTabla,REGISTRO,tablaDe} from './registro';
import {abre,caja,limpia} from './sellos';
import type {AvisoConLlave,Entorno,Fila,Tabla} from './tipos';
import {guarda,saca} from './valores';

// What D1 saved goes to Supabase as rows, as they are now, so that going back is possible (migration 987: no trigger nor notice runs there). Each row is whole; one that needs another waits for it.

const POR_VEZ=100,INTENTOS=20;
type Espera={tabla:string;clave:string;v:number};
/** The rows with these keys, in the shape of the API, opened. */
async function filasPorClave(e:Entorno,t:Tabla,claves:readonly string[]):Promise<Map<string,Fila>>{
 const cols=Object.keys(t.columnas),keys=claves.map(k=>{const o=JSON.parse(k) as Fila;return t.clave.map(c=>guarda(t.columnas[c]!.tipo,o[c]));});
 const {results}=await e.db.prepare(`select ${cols.map((c,i)=>`t.${c} c${i}`).join(',')} from json_each(?1) j cross join ${t.en} t where ${t.clave.map((c,i)=>`t.${c}=j.value->>'$[${i}]'`).join(' and ')}`).bind(JSON.stringify(keys)).all<Fila>();
 const sellos:Sellado[]=[],out=new Map<string,Fila>();
 for(const r of results){
  const o:Fila={};for(const [i,c] of cols.entries())o[c]=t.selladas?.includes(c)?null:saca(t.columnas[c]!.tipo,r[`c${i}`]);
  const clave=claveDe(t,o);for(const [i,c] of cols.entries())if(t.selladas?.includes(c)&&r[`c${i}`]!=null)sellos.push({en:o,k:c,tipo:t.columnas[c]!.tipo,tabla:t.nombre,columna:c,ref:r[`c${i}`] as string,clave});
  for(const c of Object.keys(t.generadas??{}))delete o[c];
  out.set(JSON.stringify(Object.fromEntries(t.clave.map(c=>[c,o[c]]))),o);
 }
 await abre(()=>caja(e),sellos);return out;
}
export async function pide(e:Entorno,path:string,init:RequestInit={}):Promise<Response>{
 const f=e.fuente;if(!f)throw new Error('datos: without Supabase');
 return f.fetcher(`${f.url.replace(/\/+$/,'')}/rest/v1/${path}`,{...init,headers:{apikey:f.llave,authorization:`Bearer ${f.llave}`,'content-type':'application/json',...init.headers as Record<string,string>},signal:AbortSignal.timeout(20_000)});
}
/** What waits: of these tables, or all. */
export async function quedan(db:D1Database,tablas?:readonly string[]):Promise<number>{
 const {results}=await (tablas?db.prepare('select count(*) n from datos_espejo where tabla in(select value from json_each(?1))').bind(JSON.stringify(tablas)):db.prepare('select count(*) n from datos_espejo')).all<{n:number}>();return Number(results[0]!.n);
}
/** Sends what waits, a part. How many rows it sent; `mal`: how many Supabase did not take. They stay, and are tried again after the others. */
export async function refleja(e:Entorno):Promise<{enviadas:number;mal:number}>{
 const {results}=await e.db.prepare('select tabla,clave,v from datos_espejo order by intentos,at limit ?1').bind(POR_VEZ).all<Espera>();if(!results.length)return {enviadas:0,mal:0};
 const filas=new Map<string,Map<string,Fila>>(),mal=new Set<number>();
 for(const name of new Set(results.map(r=>r.tabla))){const t=tablaDe(name);if(!t)throw new Error(`datos: ${name} waits and nobody knows it`);filas.set(name,await filasPorClave(e,t,results.filter(r=>r.tabla===name).map(r=>r.clave)));}
 // Each area apart: one that Supabase refuses whole does not stop the others.
 let caida:string|null=null;
 for(const area of new Set(results.map(r=>areaDeTabla(r.tabla)))){
  const mine=results.map((x,i)=>({x,i})).filter(({x})=>areaDeTabla(x.tabla)===area);
  const r=await pide(e,'rpc/datos_espejo',{method:'POST',body:JSON.stringify({p_filas:mine.map(({x})=>({t:tablaDe(x.tabla)!.alla??x.tabla,k:JSON.parse(x.clave),r:filas.get(x.tabla)!.get(x.clave)??null}))})});
  if(!r.ok){caida=`datos: the mirror of ${area} answered ${r.status}`;for(const {i} of mine)mal.add(i);continue;}
  for(const b of await r.json() as {n:number;code:string}[]){mal.add(mine[b.n]!.i);console.error(JSON.stringify({datos:'espejo',tabla:mine[b.n]!.x.tabla,code:b.code}));}
 }
 // Only if it has not changed since it was read.
 const done=JSON.stringify(results.filter((_,i)=>!mal.has(i)).map(x=>[x.tabla,x.clave,x.v])),bad=JSON.stringify(results.filter((_,i)=>mal.has(i)).map(x=>[x.tabla,x.clave]));
 await e.db.batch([e.db.prepare("delete from datos_espejo where exists(select 1 from json_each(?1) j where j.value->>'$[0]'=tabla and j.value->>'$[1]'=clave and j.value->>'$[2]'=v)").bind(done),
  e.db.prepare(`update datos_espejo set intentos=min(intentos+1,${INTENTOS}) where exists(select 1 from json_each(?1) j where j.value->>'$[0]'=tabla and j.value->>'$[1]'=clave)`).bind(bad)]);
 if(caida)console.error(JSON.stringify({datos:'espejo',why:caida}));
 return {enviadas:results.length-mal.size,mal:mal.size};
}
/** Until nothing waits, or it does not move. */
export async function reflejaTodo(e:Entorno,partes=20):Promise<boolean>{
 for(let i=0;i<partes;i++){const r=await refleja(e);if(!r.enviadas)return !r.mal;if(r.enviadas+r.mal<POR_VEZ&&!r.mal)return true;}return false;
}

export type AvisoPendiente=AvisoConLlave&{id:string};
/** The notices that nobody has given yet. */
export async function avisosPendientes(e:Entorno,most=100):Promise<AvisoPendiente[]>{
 const {results}=await e.db.prepare('select id,cuerpo from datos_avisos order by at limit ?1').bind(most).all<{id:string;cuerpo:string}>();if(!results.length)return [];
 const out=results.map(()=>({} as Fila));
 await abre(()=>caja(e),results.map((r,i)=>({en:out[i]!,k:'a',tipo:'json' as const,tabla:'datos_avisos',columna:'cuerpo',ref:r.cuerpo,clave:JSON.stringify([r.id])})));
 return out.map(o=>o.a as AvisoPendiente);
}
export async function avisosDados(e:Entorno,ids:readonly string[]):Promise<void>{
 const j=JSON.stringify(ids);await e.db.batch([e.db.prepare('insert or ignore into datos_sobras(ref,at) select cuerpo,?2 from datos_avisos where id in(select value from json_each(?1))').bind(j,(e.ahora??Date.now)()),e.db.prepare('delete from datos_avisos where id in(select value from json_each(?1))').bind(j)]);
}

/** The encrypted texts that no row names. */
export async function limpiaSellos(e:Entorno):Promise<number>{
 if(!e.contacto||!e.claves)return 0;
 return limpia(e.db,caja(e),(e.ahora??Date.now)(),async all=>{
  const used=new Set<string>(),groups=new Map<string,typeof all>();for(const s of all){const k=`${s.tabla} ${s.columna}`;groups.set(k,[...groups.get(k)??[],s]);}
  for(const g of groups.values()){
   const {tabla,columna}=g[0]!,t=tabla==='datos_avisos'?{en:'datos_avisos',clave:['id'],columnas:null}:tablaDe(tabla);if(!t)throw new Error(`datos: ${tabla} has something encrypted and nobody knows it`);
   const keys=g.map(s=>[s.ref,...(JSON.parse(s.fila) as unknown[]).map((v,i)=>t.columnas?guarda(t.columnas[t.clave[i]!]!.tipo,v):v)]);
   const {results}=await e.db.prepare(`select t.${columna} ref from json_each(?1) j cross join ${t.en} t where ${t.clave.map((c,i)=>`t.${c}=j.value->>'$[${i+1}]'`).join(' and ')} and t.${columna}=j.value->>'$[0]'`).bind(JSON.stringify(keys)).all<{ref:string}>();
   for(const r of results)used.add(r.ref);
  }return used;});
}
export const tablasDelArea=(area:string)=>REGISTRO.find(a=>a.nombre===area)?.tablas??[];
