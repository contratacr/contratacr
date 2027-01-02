import type {D1Database} from '../directory/d1/read';
import {copias} from './copias';
import {decide,claveDe} from './decidir';
import {Detenida,estadoDe,Falla,Falta,NoSabe,razon} from './errores';
import {escribe,fuera,laVe} from './escritura';
import {Valores} from './filtros';
import {negociosDe} from './negocios/aqui';
import {historial} from './negocios/tablas';
import {lee as leeFuera,memoria,trae} from './fuera';
import type {Cambio} from './decidir';
import {MAXIMO,planea,type Contextos,type Luego,type Sellado} from './lectura';
import {lee,type Campo,type Consulta,type Peticion} from './peticion';
import {AQUI,areaDeTabla,buscaCon,cerca,DUENNAS,funcionDe,tablaDe} from './registro';
import {abre,caja,huellaDe} from './sellos';
import type {Columna,Entorno,Fila,Fuera,Lectura,Quien,Tabla} from './tipos';
import {compara,deMs,guarda,leeCuerpo,valor} from './valores';

// The engine (docs/infra/puerta-de-datos.md): a request that supabase-js makes to /rest/v1, answered from D1 with the shape, the permissions and the errors of the API. It does not know who
// asks: the door says it, already checked. What it does not know how to answer is an error, never an empty answer.

export type Estado='base'|'yendo'|'d1'|'volviendo';
/** `paso`: this area is not here; the door goes to Supabase. With `yendo` it may be here in a moment: the door does not remember it. */
export type Respuesta={paso:'base'|'yendo'}|{estado:number;cabeceras:Record<string,string>;cuerpo:string|null;/** Something was saved: there is something to send. */guardo?:boolean;/** There are notices to give. */avisos?:boolean};

/** How old a copy may be. */
const COPIA_MS=600_000;
const ESTADO="select 'area' k,estado v from datos_areas where area=?1 union all select area||' '||k,v from copy_state where area in(select value from json_each(?2)) and k in('schema','complete','hold','fresh_at')";
function mira(rows:Fila[],escribe:boolean,copias:readonly string[],now:number):'aqui'|'base'|'yendo'{
 const s=new Map(rows.map(r=>[String(r.k),String(r.v)])),e=(s.get('area')??'base') as Estado;
 if(e==='base')return 'base';if(e==='yendo'){if(escribe)throw new Detenida();return 'yendo';}if(e==='volviendo'&&escribe)throw new Detenida();
 for(const c of copias)if(s.get(`${c} schema`)!=='1'||s.get(`${c} complete`)!=='1'||s.get(`${c} hold`)!=='0'||!(Number(s.get(`${c} fresh_at`))>=now-COPIA_MS))throw new Detenida(`The copy ${c} is not up to date`);
 return 'aqui';
}
const tablasDeCopia=(names:readonly string[])=>[...new Set(names.map(n=>copias.find(t=>t.nombre===n)?.copia??(()=>{throw new Error(`datos: ${n} is not a copy`);})()))];

/** Who may ask at all: a session without its second factor, or of a closed account, does not. */
function entra(q:Quien){
 if(q.rol!=='authenticated')return;
 if(!q.persona||q.cerrada)throw new Falla('42501','ACCOUNT_CLOSED');if(q.sinFactor)throw new Falla('42501','MFA_REQUIRED');
}
const sellosDe=(f:unknown):string[]=>{const out:string[]=[],go=(x:unknown)=>{if(Array.isArray(x))x.forEach(go);else if(x&&typeof x==='object'){const o=x as Record<string,unknown>;if('op' in o&&(o.op==='eq'||o.op==='in'))out.push(...[o.v].flat() as string[]);Object.values(o).forEach(go);}};go(f);return out;};
/** The marks of the codes that a request looks for, before it is translated. */
async function huellas(t:Tabla,q:Consulta):Promise<(v:string)=>string>{
 const all=t.huellas?.length||q.filtros.some(f=>f.en.length)?[...new Set(sellosDe(q.filtros))].filter(x=>typeof x==='string'&&x.length<=200).slice(0,200):[],m=new Map(await Promise.all(all.map(async v=>[v,await huellaDe(v)] as const)));
 return v=>m.get(v)??(()=>{throw new NoSabe('that code');})();
}

const ok=(estado:number,cuerpo:unknown,cabeceras:Record<string,string>={}):Extract<Respuesta,{estado:number}>=>({estado,cabeceras:{'content-type':'application/json; charset=utf-8',...cabeceras},cuerpo:cuerpo===undefined?null:JSON.stringify(cuerpo)});
const uno=(filas:Fila[])=>{if(filas.length!==1)throw new Falla('PGRST116','Cannot coerce the result to a single JSON object',{status:406,details:`The result contains ${filas.length} rows`});return filas[0]!;};
const rango=(desde:number,n:number,total:number|null)=>`${n?`${desde}-${desde+n-1}`:'*'}/${total??'*'}`;

/** `ensayo`: before saving, to know that it can be answered afterwards. */
async function filasDe(e:Entorno,t:Tabla,q:Consulta,quien:Quien,solo:boolean,area:string|null,ensayo=false):Promise<{filas:Fila[];total:number|null}|{paso:'base'|'yendo'}>{
 let gente=false;const busca=buscaCon(new Set(cerca(t.nombre)?(await e.db.prepare(AQUI).bind(JSON.stringify(DUENNAS)).all<{c0:string}>()).results.map(r=>r.c0):[]));
 const h=await huellas(t,q),copias=new Set<string>(),nuevo=():Contextos=>({p:new Valores(),huella:h,quien,busca,toca:x=>{if(x.fuera)gente=true;else if(x.copia)copias.add(x.copia);else if(area&&areaDeTabla(x.nombre)!==area)otras.add(areaDeTabla(x.nombre)!);}}),otras=new Set<string>();
 const plan=planea(t,q,nuevo,solo),db=e.db,now=(e.ahora??Date.now)(),all=[...area?[db.prepare(ESTADO).bind(area,JSON.stringify([...copias]))]:[],...otras.size?[db.prepare("select count(*) n from datos_areas where estado not in('d1','volviendo') and area in(select value from json_each(?1))").bind(JSON.stringify([...otras]))]:[],...[plan.cuenta,plan.filas].filter(x=>x!==null).map(x=>x.valores.length?db.prepare(x.sql).bind(...x.valores):db.prepare(x.sql))];
 const r=(await db.batch<Fila>(all)).map(x=>x.results);
 if(area){const m=mira(r.shift()!,false,[...copias],now);if(m!=='aqui')return {paso:m};}
 if(otras.size&&Number(r.shift()![0]!.n))throw new NoSabe(`${t.nombre} with an area that is not here`);
 const total=plan.cuenta?Number(r.shift()![0]!.n):null,l:Luego={sellos:[],ajenos:[]},filas=plan.filas?plan.lee(r.shift()!,l):[];
 await Promise.all([abre(()=>caja(e),l.sellos),l.ajenos.length?trae(e,l.ajenos,quien):null]);
 if(ensayo&&gente&&!l.ajenos.length)await leeFuera(e,'professionals?select=id&limit=1');
 return {filas,total};
}
const planos=(c:readonly Campo[])=>c.every(f=>'todo' in f||('columna' in f&&!f.camino.length));

/** What is known of a row without asking anybody. */
const sinHijas=(t:Tabla,campos:readonly Campo[],f:Fila):Fila=>Object.assign({},...campos.map(c=>{
 if('todo' in c)return Object.fromEntries(Object.keys(t.columnas).map(k=>[k,f[k]]));if('cuenta' in c)return {};
 if('hija' in c)return {[c.k]:t.relaciones?.find(r=>r.tabla===c.hija||r.aqui===c.hija)?.uno?null:[]};
 let v:unknown=f[c.columna];for(const s of c.camino)v=v&&typeof v==='object'?(v as Fila)[s.replace(/^->>?/,'')]:null;v??=null;
 return {[c.k]:v!==null&&c.camino.at(-1)?.startsWith('->>')?typeof v==='object'?JSON.stringify(v):String(v):v};}));

async function tabla(e:Entorno,p:Peticion,quien:Quien,t:Tabla,area:string,log:(line:string)=>void):Promise<Respuesta>{
 const m=p.metodo.toUpperCase();
 if(m==='GET'||m==='HEAD'){
  entra(quien);const q=lee(p),r=await filasDe(e,t,q,quien,m==='HEAD',area);if('paso' in r)return r;
  if(r.total!==null&&q.desde>r.total)throw new Falla('PGRST103','Requested range not satisfiable',{status:416,details:`An offset of ${q.desde} was requested, but there are only ${r.total} rows.`});
  const cuerpo=q.uno?uno(r.filas):r.filas,n=r.filas.length,head=m==='HEAD';
  return {...ok(r.total!==null&&!head&&n<r.total?206:200,head?undefined:cuerpo,{'content-range':head?`*/${r.total??'*'}`:rango(q.desde,n,r.total),...q.uno?{'content-type':'application/vnd.pgrst.object+json; charset=utf-8'}:{}})};
 }
 const no=await base(e,area,true,[]);if('paso' in no)return no;
 entra(quien);const q=lee(p),h=await huellas(t,q);let c0:Cambio|undefined;
 if(q.devuelve&&q.uno&&q.campos.some(f=>'hija' in f&&f.adentro))throw new NoSabe('only one, with an embed that must exist');
 const plano=planos(q.campos),k=t.clave[0]!,otra=(rows:Fila[]):Consulta=>({...q,filtros:[...q.filtros.filter(x=>x.en.length),{en:[],f:{columna:k,camino:[],op:'in',v:rows.map(f=>String(f[k]))}}],orden:[],tope:null,desde:0,cuenta:false,uno:false});
 if(q.devuelve&&!plano&&m==='DELETE')throw new NoSabe('embeds in what was deleted');
 if(q.devuelve&&!plano&&t.clave.length!==1)throw new NoSabe('embeds in what was saved with a key of two columns');
 const {dio,c}=await decide(e,area,quien,tablaDe,async c=>{
  const quien=c.quien;c.directo=true;c0=c;if(q.devuelve)planea(t,q,()=>({p:new Valores(),huella:h,quien,busca:c.busca,toca:()=>{}}),false);// what cannot be given back is refused before it is saved
  const w=await escribe(c,t,m,q,p.cuerpo,v=>({p:v,huella:h,quien,busca:c.busca,toca:x=>{if(areaDeTabla(x.nombre)!==area)throw new NoSabe('a change that looks at another area');}}));
  // As RETURNING: whoever does not see what is being saved does not save it either.
  if(q.devuelve&&m!=='DELETE')for(const f of w.filas)if(!await laVe(c,t,f))throw fuera(t);
  if(q.uno&&q.devuelve)uno(w.filas);
  // And whatever cannot be answered, for any reason, is known here: with what was saved there is no going back.
  if(q.devuelve&&!plano&&'paso' in await filasDe(e,t,otra(w.filas),quien,false,area,true))throw new Detenida();
  return w;
 });
 let filas:Fila[]=[];
 if(q.devuelve&&dio.filas.length){
  if(plano)filas=dio.filas.map(f=>Object.assign({},...q.campos.map(x=>'todo' in x?Object.fromEntries(Object.keys(t.columnas).map(k=>[k,f[k]])):{[(x as {k:string}).k]:f[(x as {columna:string}).columna]})));
  else{
   // It is saved: from here on there is no "no". What cannot be read now goes back empty, and the log says it.
   try{const r=await filasDe(e,t,otra(dio.filas),c0!.quien,false,null);if('paso' in r||r.filas.length!==dio.filas.length)throw new Detenida('What was saved could not be read');filas=r.filas;}
   catch(x){log(JSON.stringify({datos:`${m} ${t.nombre}`,code:'DESPUES',why:razon(x)}));filas=dio.filas.map(f=>sinHijas(t,q.campos,f));}
  }
 }
 const estado=m==='POST'?q.repetidas==='junta'&&!dio.nuevas?200:201:q.devuelve?200:204;
 return {...ok(estado,q.devuelve?q.uno?uno(filas):filas:undefined,{'content-range':`*/${q.cuenta?dio.filas.length:'*'}`}),guardo:!c.vacio,avisos:c.avisos.length>0};
}
/** `paso`: it is not here. Otherwise, which of the areas that bring a copy are here, seen at the same moment (`duennas`: only asked for who reads by hand). */
async function base(e:Entorno,area:string,escribe:boolean,copias:readonly string[],duennas:readonly string[]=[]):Promise<{paso:'base'|'yendo'}|Set<string>>{
 const [r,a]=(await e.db.batch<Fila>([e.db.prepare(ESTADO).bind(area,JSON.stringify(copias)),...duennas.length?[e.db.prepare(AQUI).bind(JSON.stringify(duennas))]:[]])).map(x=>x.results);
 const m=mira(r!,escribe,copias,(e.ahora??Date.now)());return m==='aqui'?new Set((a??[]).map(x=>String(x.c0))):{paso:m};
}

/** What a function gave, narrowed as a table: here, over all its rows. */
function recorta(name:string,cols:Readonly<Record<string,Columna>>,all:Fila[],q:Consulta):Extract<Respuesta,{estado:number}>{
 const tipo=(c:string)=>{if(!Object.hasOwn(cols,c))throw new Falla('42703',`column record.${c} does not exist`);return cols[c]!.tipo;};
 let out=all;
 for(const {en,f} of q.filtros){
  if(en.length||!('op' in f)||f.camino.length)throw new NoSabe(`that filter over ${name}`);const t=tipo(f.columna),lista=(f.op==='is'?[]:[f.v].flat()).map(x=>guarda(t,valor(t,x,true))),nulo=f.op==='is';
  if(t==='json'||t==='lista'||!['eq','neq','in','is'].includes(f.op)||(nulo&&f.v!=='null'))throw new NoSabe(`${f.op} over ${name}`);
  out=out.filter(r=>{const v=guarda(t,r[f.columna]);if(nulo)return (v===null)!==!!f.no;return v!==null&&(lista.includes(v)===(f.op!=='neq'))!==!!f.no;});
 }
 const orden=q.orden.map(o=>({...o,tipo:tipo(o.columna)}));if(orden.some(o=>o.tipo==='json'||o.tipo==='lista'))throw new NoSabe(`that order of ${name}`);
 if(orden.length)out=[...out].sort((x,y)=>{for(const o of orden){const u=x[o.columna]??null,v=y[o.columna]??null;if(u===v)continue;if(u===null||v===null)return (u===null)===o.nulosPrimero?-1:1;const d=compara(o.tipo,u,v);if(d)return o.baja?-d:d;}return 0;});
 const total=out.length;out=out.slice(q.desde,q.desde+Math.min(q.tope??MAXIMO,MAXIMO));
 out=out.map(r=>Object.assign({},...q.campos.map(c=>{if('todo' in c)return r;if(!('columna' in c)||c.camino.length)throw new NoSabe(`that column of ${name}`);tipo(c.columna);return {[c.k]:r[c.columna]};})));
 if(q.cuenta&&q.desde>total)throw new Falla('PGRST103','Requested range not satisfiable',{status:416,details:`An offset of ${q.desde} was requested, but there are only ${total} rows.`});
 return ok(q.cuenta&&out.length<total?206:200,q.uno?uno(out):out,{'content-range':rango(q.desde,out.length,q.cuenta?total:null)});
}

async function funcion(e:Entorno,p:Peticion,quien:Quien,name:string):Promise<Respuesta>{
 const {area,f}=funcionDe(name)!,copias=tablasDeCopia(f.copias??[]);
 const aqui=await base(e,area.nombre,'escribe' in f,copias,'lee' in f?DUENNAS:[]);if('paso' in aqui)return aqui;
 entra(quien);if(!f.pueden.includes(quien.rol))throw new Falla('42501',`permission denied for function ${name}`);
 if(p.metodo!=='POST')throw new NoSabe('a function asked with GET');
 const q=lee(p),solo=!q.filtros.length&&!q.orden.length&&q.tope===null&&!q.desde&&!q.uno&&!q.cuenta&&'todo' in q.campos[0]!;if(Object.keys(q.extra).length||q.dentro.length||(!solo&&!f.filas))throw new NoSabe(`narrowing the answer of ${name}`);
 const da=(v:unknown,mas:Partial<Extract<Respuesta,{estado:number}>>={}):Respuesta=>({...solo?ok(200,v??null):recorta(name,f.filas!,(v??[]) as Fila[],q),...mas});
 const body=leeCuerpo(p.cuerpo,'{}');
 const given=body as Fila,names=Object.keys(f.args),args:Fila={};
 if(typeof body!=='object'||!body||Array.isArray(body)||Object.keys(given).some(k=>!Object.hasOwn(f.args,k))||names.some(k=>!f.args[k]!.opcional&&!Object.hasOwn(given,k)))
  throw new Falla('PGRST202',`Could not find the function public.${name}(${Object.keys(given??{}).sort().join(', ')}) in the schema cache`,{status:404});
 for(const k of names)args[k]=valor(f.args[k]!.tipo,given[k]);
 if('escribe' in f){const {dio,c}=await decide(e,area.nombre,quien,tablaDe,async c=>{const v=await f.escribe(c,args,f.antes?await f.antes(c.fuera,args):null);if(!solo)recorta(name,f.filas!,(v??[]) as Fila[],q);return v;});return {...da(dio,{guardo:!c.vacio,avisos:c.avisos.length>0}),...f.nada&&solo?{estado:204,cuerpo:null}:{}};}
// A reading asks and shows the places with the tables that are good now.
 const abrir:Lectura['abre']=async(t,rows)=>{
  const sellos:Sellado[]=[],out=rows.map(r=>{const o={...r};for(const c of t.selladas??[])if(o[c]!=null){sellos.push({en:o,k:c,tipo:t.columnas[c]!.tipo,tabla:t.nombre,columna:c,ref:o[c] as string,clave:claveDe(t,r)});o[c]=null;}return o;});
  await abre(()=>caja(e),sellos);return out;};
 const todas=async(sql:string,v:unknown[])=>(await e.db.prepare(sql).bind(...v).all<Fila>()).results;
 const busca=buscaCon(aqui),propias=aqui.has(areaDeTabla('dir_places')!),con=(f:Fuera):Fuera=>propias?{...f,negocios:negociosDe(async(_,cols,sql,...v)=>(await todas(sql,v)).map(r=>Object.fromEntries(cols.map((c,i)=>[c,r[`c${i}`]]))),
  async ids=>abrir(historial,await todas(`select t.id,t.place_id,t.before,t.after from ${historial.en} t where t.place_id in(select value from json_each(?1))`,[JSON.stringify(ids)])))}:f;
 const x:Lectura={en:n=>busca(n)!.en,fuera:con(memoria(e)),dados:new Set(Object.keys(given)),db:e.db,quien,ahora:deMs((e.ahora??Date.now)()),huella:huellaDe,abre:abrir};
 return da(await f.lee(x,args,f.antes?await f.antes(con(memoria(e)),args):null));
}

/** One request. Never throws: what cannot be done is an answer with its error, as from the API. */
export async function atiende(e0:Entorno,p:Peticion,quien0:Quien,log:(line:string)=>void=console.error):Promise<Respuesta>{
 const what=/^rpc\/(\w+)$/.exec(p.ruta)?.[1],t=what?undefined:tablaDe(p.ruta),area=t&&areaDeTabla(t.nombre),shape=`${p.metodo} ${p.ruta}`;
 const e:Entorno={...e0,ajeno:memoria(e0)},sabe=new Map<Tabla,Fila>(),quien:Quien={...quien0,sabe};
 try{
  if(what?!funcionDe(what):!t||!area)throw new NoSabe(p.ruta);
  for(;;)try{return what?await funcion(e,p,quien,what):await tabla(e,p,quien,t!,area!,log);}
  // Always before anything is saved.
  catch(x){const falta=x instanceof Falta?x.tabla as Tabla:null;if(!falta?.sabe||sabe.has(falta))throw x;sabe.set(falta,await falta.sabe(e.ajeno!,quien));}
 }catch(x){
  // What is still in Supabase is never refused here.
  const mine=what?funcionDe(what)?.area.nombre:area;if(mine&&!(x instanceof Detenida)){const no=await base(e,mine,false,[]).catch(()=>null);if(no&&'paso' in no)return no;}
  const f=x instanceof Falla?x:new Falla('XX000','The data engine could not do it',{status:503});
  // Without what was asked nor for whom: only the shape.
  if(!(x instanceof Falla)||x instanceof NoSabe||x instanceof Detenida)log(JSON.stringify({datos:shape,code:f.code,why:razon(x)}));
  return ok(estadoDe(f,quien.rol),p.metodo==='HEAD'?undefined:{code:f.code,details:f.mas.details??null,hint:f.mas.hint??null,message:f.message});
 }
}
/** Where an area is, for the memory of the door. */
export async function estadoDeArea(db:D1Database,area:string):Promise<Estado>{const {results}=await db.prepare('select estado from datos_areas where area=?1').bind(area).all<{estado:Estado}>();return results[0]?.estado??'base';}
