import type {D1Database,D1Statement} from '../directory/d1/read';
import {claveDe} from './decidir';
import {razon} from './errores';
import type {Sellado} from './lectura';
import {areaDeTabla,REGISTRO,tablaDe} from './registro';
import {abre,caja,limpia} from './sellos';
import type {AvisoConLlave,Entorno,Fila,Tabla} from './tipos';
import {guarda,saca} from './valores';

// What D1 saved goes to Supabase as rows, as they are now, so that going back is possible (migration 987: no trigger nor notice runs there). Each row is whole; one that needs another waits for it.

const POR_VEZ=100,INTENTOS=1000;
/** From here on somebody has to look at it: it is counted in the log of each minute. */
const APARTADA=5;
/** What Supabase refuses of a row for what it says, and always will: a value, a key that is taken, a row that is missing, a rule of its own. Only what Postgres itself answered (SQLSTATE), and neither what passes
 * by itself (connection, lock, resources, somebody who stopped it) nor what is of the whole table (permissions, a column that is missing). */
const DE_LA_FILA=/^(?!08|0A|25|28|3D|3F|40|42|53|55|57|58|F0|HV|PT|XX|DATO5)[0-9A-Z]{5}$/;
type Espera={tabla:string;clave:string;v:number};
/** These rows as they are kept, by their key. */
async function crudas(e:Entorno,t:Tabla,claves:readonly unknown[][]):Promise<Fila[]>{
 const cols=Object.keys(t.columnas),keys=claves.map(k=>t.clave.map((c,i)=>guarda(t.columnas[c]!.tipo,k[i])));
 const {results}=await e.db.prepare(`select ${cols.map((c,i)=>`t.${c} c${i}`).join(',')} from json_each(?1) j cross join ${t.en} t where ${t.clave.map((c,i)=>`t.${c}=j.value->>'$[${i}]'`).join(' and ')}`).bind(JSON.stringify(keys)).all<Fila>();return results;
}
/** In the shape of the API, opened. */
async function abiertas(e:Entorno,t:Tabla,rows:readonly Fila[]):Promise<Fila[]>{
 const cols=Object.keys(t.columnas),sellos:Sellado[]=[],out=rows.map(r=>{
  const o:Fila={};for(const [i,c] of cols.entries())o[c]=t.selladas?.includes(c)?null:saca(t.columnas[c]!.tipo,r[`c${i}`]);
  const clave=claveDe(t,o);for(const [i,c] of cols.entries())if(t.selladas?.includes(c)&&r[`c${i}`]!=null)sellos.push({en:o,k:c,tipo:t.columnas[c]!.tipo,tabla:t.nombre,columna:c,ref:r[`c${i}`] as string,clave});
  for(const c of Object.keys(t.generadas??{}))delete o[c];return o;});
 await abre(()=>caja(e),sellos);return out;
}
export const deClave=(t:Tabla,o:Fila)=>JSON.stringify(Object.fromEntries(t.clave.map(c=>[c,o[c]])));
/** The rows with these keys, by their key. The ones that cannot be opened are apart: the others do not wait for them. */
export async function filasPorClave(e:Entorno,t:Tabla,claves:readonly unknown[][]):Promise<{filas:Map<string,Fila>;malas:Set<string>}>{
 const rows=await crudas(e,t,claves),filas=new Map<string,Fila>(),malas=new Set<string>(),add=(l:Fila[])=>{for(const o of l)filas.set(deClave(t,o),o);};
 try{add(await abiertas(e,t,rows));}
 catch{for(const r of rows)try{add(await abiertas(e,t,[r]));}catch{const cols=Object.keys(t.columnas);malas.add(deClave(t,Object.fromEntries(cols.map((c,i)=>[c,t.clave.includes(c)?saca(t.columnas[c]!.tipo,r[`c${i}`]):null]))));}}
 return {filas,malas};
}
export async function pide(e:Entorno,path:string,init:RequestInit={}):Promise<Response>{
 const f=e.fuente;if(!f)throw new Error('datos: without Supabase');
 return f.fetcher(`${f.url.replace(/\/+$/,'')}/rest/v1/${path}`,{...init,headers:{apikey:f.llave,authorization:`Bearer ${f.llave}`,'content-type':'application/json',...init.headers as Record<string,string>},signal:AbortSignal.timeout(20_000)});
}
/** What waits: of these tables, or all. `de`: only what the deletion of this account left. */
export async function quedan(db:D1Database,tablas?:readonly string[],de?:string):Promise<number>{
 const {results}=await db.prepare('select count(*) n from datos_espejo where (?1 is null or tabla in(select value from json_each(?1))) and (?2 is null or de=?2)').bind(tablas?JSON.stringify(tablas):null,de??null).all<{n:number}>();return Number(results[0]!.n);
}
/** Supabase has this number, and D1 had not given it yet when it was asked. */
class Atrasada extends Error{constructor(readonly mayor:number){super('datos: Supabase has later numbers');}}
/** D1 was restored to an earlier moment: its areas are marked (they do not go back until their rows come again), and its numbers go on after the last one of Supabase, so that none is given twice. If it only was
 * that another change came first, D1 has already given that number and nothing is done. */
async function sube(e:Entorno,mayor:number):Promise<void>{
 const es="(select coalesce(max(n),0) from datos_numeros where tabla='espejo')<?1",[r]=await e.db.batch<{area:string}>([e.db.prepare(`update datos_areas set restaurada=1 where estado in('d1','volviendo') and ${es} returning area`).bind(mayor),
  e.db.prepare(`update datos_espejo set v=?1+1 where ${es}`).bind(mayor),e.db.prepare("insert into datos_numeros(tabla,n) values('espejo',?1+1) on conflict(tabla) do update set n=excluded.n where n<?1").bind(mayor)]);
 if(r!.results.length)console.error(JSON.stringify({datos:'restaurada',areas:r!.results.map(a=>a.area)}));
}
/** Whether the numbers of D1 are the last ones, although there is nothing to send. */
export async function compruebaNumeros(e:Entorno):Promise<void>{
 const {results}=await e.db.prepare("select n from datos_numeros where tabla='espejo'").all<{n:number}>();try{await manda(e,[],Number(results[0]?.n??0));}catch(x){if(!(x instanceof Atrasada))throw x;await sube(e,x.mayor);}
}
type Envio={a:string;t:string;k:Fila;r:Fila|null;v:number};
/** Which ones Supabase did not take. A delivery that it refuses whole is sent again in halves, until only the row that it cannot read is left out. Throws if it does not answer. */
async function manda(e:Entorno,all:{i:number;x:Envio}[],n:number):Promise<Map<number,string>>{
 const r=await pide(e,'rpc/datos_espejo',{method:'POST',body:JSON.stringify({p_filas:all.map(a=>a.x),p_numero:n})});
 if(r.ok){const said=await r.json() as {n:number;code:string;v?:number}[]|{mayor:number};if(!Array.isArray(said))throw new Atrasada(said.mayor);return new Map(said.map(b=>[all[b.n]!.i,b.code==='DATO5'?`${b.code} ${b.v}`:b.code]));}
 if(![400,413,422].includes(r.status))throw new Error(`datos: the mirror of ${all[0]!.x.a} answered ${r.status}`);
 const code=String((await r.json().catch(()=>null) as {code?:string}|null)?.code??r.status);
 // It is not a row: the table is open, or it is not one of the mirror.
 if(['55000','42501','PGRST202'].includes(code))throw new Error(`datos: the mirror of ${all[0]!.x.a} answered ${code}`);
 if(all.length===1)return new Map([[all[0]!.i,code]]);
 const m=all.length>>1;return new Map([...await manda(e,all.slice(0,m),n),...await manda(e,all.slice(m),n)]);
}
/** Sends what waits, a part. How many rows it sent; `mal`: how many Supabase did not take. They stay, and are tried again after the others. `de`: only of this account. */
export async function refleja(e:Entorno,de?:string):Promise<{enviadas:number;mal:number;/** Of those, how many have to go again. */otra?:number}>{
 const {results}=await e.db.prepare("select tabla,clave,v,(select n from datos_numeros where tabla='espejo') n from datos_espejo where (?2 is null or de=?2) order by intentos,at limit ?1").bind(POR_VEZ,de??null).all<Espera&{n:number|null}>();if(!results.length)return {enviadas:0,mal:0};
 const mal=new Map<number,string>();
 // Each area apart: one that Supabase refuses whole does not stop the others.
 for(const area of new Set(results.map(r=>areaDeTabla(r.tabla)))){
  const mine=results.map((x,i)=>({x,i})).filter(({x})=>areaDeTabla(x.tabla)===area);
  try{
   if(!area)throw new Error('datos: a table that nobody knows');const envios:{i:number;x:Envio}[]=[];
   for(const name of new Set(mine.map(m=>m.x.tabla))){
    const t=tablaDe(name)!,rows=mine.filter(m=>m.x.tabla===name),{filas,malas}=await filasPorClave(e,t,rows.map(m=>{const o=JSON.parse(m.x.clave) as Fila;return t.clave.map(c=>o[c]);}));
    for(const {x,i} of rows)if(malas.has(x.clave))mal.set(i,'sealed');else envios.push({i,x:{a:area,t:t.alla??t.nombre,k:JSON.parse(x.clave) as Fila,r:filas.get(x.clave)??null,v:x.v}});
   }
   envios.sort((x,y)=>x.i-y.i);if(envios.length)for(const [i,code] of await manda(e,envios,Number(results[0]!.n??0)))mal.set(i,code);
  }catch(x){if(x instanceof Atrasada){await sube(e,x.mayor);return {enviadas:0,mal:0,otra:results.length};}for(const {i} of mine)if(!mal.has(i))mal.set(i,'whole');console.error(JSON.stringify({datos:'espejo',area,why:razon(x)}));}
 }
 // Supabase already has a later change of these. Of one that is still waiting with this number, the numbers went back (D1 was restored): they go on after that one, and it is sent again.
 const pasadas=[...mal].filter(([,c])=>c.startsWith('DATO5')).map(([i,c])=>({x:results[i]!,v:Number(c.slice(6)),i}));for(const p of pasadas)mal.delete(p.i);
 for(const [i,code] of mal)if(code!=='whole')console.error(JSON.stringify({datos:'espejo',tabla:results[i]!.tabla,code}));
 // Only if it has not changed since it was read.
 const done=JSON.stringify(results.filter((_,i)=>!mal.has(i)&&!pasadas.some(p=>p.i===i)).map(x=>[x.tabla,x.clave,x.v])),bad=JSON.stringify(results.flatMap((x,i)=>mal.has(i)?[[x.tabla,x.clave,x.v,DE_LA_FILA.test(mal.get(i)!)?mal.get(i):null]]:[]));
 const those="exists(select 1 from json_each(?1) j where j.value->>'$[0]'=tabla and j.value->>'$[1]'=clave and j.value->>'$[2]'=v)";
 await e.db.batch([e.db.prepare(`delete from datos_espejo where ${those}`).bind(done),e.db.prepare(`update datos_espejo set intentos=min(intentos+1,${INTENTOS}),motivo=(select j.value->>'$[3]' from json_each(?1) j where j.value->>'$[0]'=tabla and j.value->>'$[1]'=clave) where ${those}`).bind(bad),
  ...pasadas.length?[e.db.prepare("insert into datos_numeros(tabla,n) values('espejo',?1+1) on conflict(tabla) do update set n=max(n,?1)+1").bind(Math.max(...pasadas.map(p=>p.v))),e.db.prepare(`update datos_espejo set v=(select n from datos_numeros where tabla='espejo') where ${those}`).bind(JSON.stringify(pasadas.map(p=>[p.x.tabla,p.x.clave,p.x.v])))]:[]]);
 return {enviadas:results.length-mal.size,mal:mal.size,...pasadas.length?{otra:pasadas.length}:{}};
}
/** Until nothing waits, or it does not move. */
export async function reflejaTodo(e:Entorno,partes=20,de?:string):Promise<boolean>{
 for(let i=0;i<partes;i++){const r=await refleja(e,de);if(!r.enviadas&&!r.otra)return !r.mal;if(r.enviadas+r.mal<POR_VEZ&&!r.mal&&!r.otra)return true;}return false;
}
/** What needs somebody to look at it: rows that Supabase has refused several times, and notices that nobody could give. */
export async function apartadas(db:D1Database):Promise<{espejo:number;tablas:string[];avisos:number;aparte:number}>{
 const [a,b,c]=await db.batch<{tabla:string;n:number}>([db.prepare('select tabla,count(*) n from datos_espejo where intentos>=?1 group by tabla order by tabla').bind(APARTADA),db.prepare('select count(*) n from datos_avisos where intentos>=?1').bind(APARTADA),db.prepare('select count(*) n from datos_apartadas')]);
 return {espejo:a!.results.reduce((s,r)=>s+Number(r.n),0),tablas:a!.results.map(r=>r.tabla),avisos:Number(b!.results[0]!.n),aparte:Number(c!.results[0]!.n)};
}

/** The receipts of an account that is being deleted whose key is of another area there: that row is not this area's, so there is nothing of it to change in Supabase. They are deleted here and nobody waits for them. */
export async function sueltaAjenas(e:Entorno,tablas:readonly Tabla[],persona:string):Promise<void>{
 const {results}=await e.db.prepare("select distinct tabla from datos_espejo where de=?1 and motivo='DATO3'").bind(persona).all<{tabla:string}>();
 for(const t of tablas.filter(x=>results.some(r=>r.tabla===x.nombre))){
  const which=`from ${t.en} as t where exists(select 1 from datos_espejo s where s.tabla='${t.nombre}' and s.de=?1 and s.motivo='DATO3' and ${t.clave.map(c=>`t.${c}=s.clave->>'$.${c}'`).join(' and ')})`;
  await e.db.batch([...(t.selladas??[]).map(c=>e.db.prepare(`insert or ignore into datos_sobras(ref,at) select t.${c},?2 ${which} and t.${c} is not null`).bind(persona,(e.ahora??Date.now)())),e.db.prepare(`delete ${which}`).bind(persona),e.db.prepare("delete from datos_espejo where tabla=?2 and de=?1 and motivo='DATO3'").bind(persona,t.nombre)]);
 }
}
/** Whether a row is still being refused for what it says, not as many times as it takes. */
export const porApartar=async(db:D1Database,tablas:readonly string[]):Promise<boolean>=>!!(await db.prepare(`select 1 x from datos_espejo where motivo is not null and intentos<${APARTADA} and tabla in(select value from json_each(?1)) limit 1`).bind(JSON.stringify(tablas)).all()).results.length;
/** Coming back, a row that Supabase will never take does not keep everybody else waiting: it is put aside whole, with its reason, and somebody looks at it (datos_apartadas). What it has encrypted stays with it. */
export async function aparta(e:Entorno,tablas:readonly Tabla[],at:number):Promise<D1Statement[]>{
 const {results}=await e.db.prepare(`select tabla,count(*) n from datos_espejo where motivo is not null and intentos>=${APARTADA} and tabla in(select value from json_each(?1)) group by tabla`).bind(JSON.stringify(tablas.map(t=>t.nombre))).all<{tabla:string}>();
 return tablas.filter(t=>results.some(r=>r.tabla===t.nombre)).flatMap(t=>{
  const mine=`s.tabla='${t.nombre}' and s.motivo is not null and s.intentos>=${APARTADA}`,key=t.clave.map(c=>`t.${c}=s.clave->>'$.${c}'`).join(' and '),cols=Object.keys(t.columnas);
  // A function of D1 takes 32 values. A null is left out.
  let fila='';for(let i=0;i<cols.length;i+=15){const g=`json_object(${cols.slice(i,i+15).map(c=>`'${c}',t.${c}`).join(',')})`;fila=fila?`json_patch(${fila},${g})`:g;}
  return [e.db.prepare(`insert into datos_apartadas(tabla,clave,fila,refs,motivo,at) select s.tabla,s.clave,case when t.${t.clave[0]} is null then null else ${fila} end,json_array(${(t.selladas??[]).map(c=>`t.${c}`).join(',')}),s.motivo,?1 from datos_espejo s left join ${t.en} t on ${key} where ${mine} on conflict(tabla,clave) do update set fila=excluded.fila,refs=excluded.refs,motivo=excluded.motivo,at=excluded.at`).bind(at),
   e.db.prepare(`delete from ${t.en} as t where exists(select 1 from datos_espejo s where ${mine} and ${key})`),e.db.prepare(`delete from datos_espejo as s where ${mine}`)];});
}

export type AvisoPendiente=AvisoConLlave&{id:string};
/** The notices that nobody has given yet; the ones that failed, after the others. */
export async function avisosPendientes(e:Entorno,most=100):Promise<AvisoPendiente[]>{
 const {results}=await e.db.prepare('select id,cuerpo from datos_avisos order by intentos,at limit ?1').bind(most).all<{id:string;cuerpo:string}>();if(!results.length)return [];
 const open=async(rs:typeof results)=>{const out=rs.map(()=>({} as Fila));await abre(()=>caja(e),rs.map((r,i)=>({en:out[i]!,k:'a',tipo:'json' as const,tabla:'datos_avisos',columna:'cuerpo',ref:r.cuerpo,clave:JSON.stringify([r.id])})));return out.map(o=>o.a as AvisoPendiente);};
 try{return await open(results);}
 // One that cannot be opened does not hide the others.
 catch{const out:AvisoPendiente[]=[],bad:string[]=[];for(const r of results)try{out.push(...await open([r]));}catch{bad.push(r.id);}await avisosDados(e,[],bad);return out;}
}
/** `fallaron`: they stay, for later. */
export async function avisosDados(e:Entorno,ids:readonly string[],fallaron:readonly string[]=[]):Promise<void>{
 const j=JSON.stringify(ids);await e.db.batch([e.db.prepare('insert or ignore into datos_sobras(ref,at) select cuerpo,?2 from datos_avisos where id in(select value from json_each(?1))').bind(j,(e.ahora??Date.now)()),e.db.prepare('delete from datos_avisos where id in(select value from json_each(?1))').bind(j),
  e.db.prepare('update datos_avisos set intentos=intentos+1 where id in(select value from json_each(?1))').bind(JSON.stringify(fallaron))]);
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
  }
  const {results}=await e.db.prepare('select j.value ref from json_each(?1) j where exists(select 1 from datos_apartadas a,json_each(a.refs) r where r.value=j.value)').bind(JSON.stringify(all.map(s=>s.ref))).all<{ref:string}>();for(const r of results)used.add(r.ref);
  return used;});
}
export const tablasDelArea=(area:string)=>REGISTRO.find(a=>a.nombre===area)?.tablas??[];
