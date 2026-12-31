import {Falla,NoSabe} from './errores';
import {columnaDe,comoJson,comoTexto,condicion,permiso,puede,rutaDe,type Contexto} from './filtros';
import {pideDe,type Ajeno} from './fuera';
import type {Campo,Consulta,Dentro,Filtro} from './peticion';
import type {Fila,Relacion,Tabla,Tipo} from './tipos';
import {compara,saca} from './valores';

// A reading of the API as one question to SQLite, with what it embeds, and its rows back in the shape of the API.

/** The most rows of an answer: the setting of the project in Supabase. */
export const MAXIMO=1000;
/** Ordering by a text is done here, over all the rows. */
const PARA_ORDENAR=5000;
export type Busca=(nombre:string)=>Tabla|undefined;
/** Something encrypted in a row: where it goes when it is opened. */
export type Sellado={en:Fila;k:string;tipo:Tipo;tabla:string;columna:string;ref:string;clave:string};
export type Contextos=Contexto;
/** What is not known yet when the rows arrive: what is encrypted, and people who are still in Supabase. */
export type Luego={sellos:Sellado[];ajenos:Ajeno[]};
type Lector=(v:unknown[],l:Luego)=>Fila;
type Nivel=({en:string[];f:Filtro}|Dentro)[];
const deAdentro=(filtros:Nivel,f:{k:string;hija:string}):Nivel=>filtros.filter(x=>x.en[0]===f.k||x.en[0]===f.hija).map(x=>({...x,en:x.en.slice(1)}));

const cadena=(xs:string[]):string=>{const g:string[]=[];for(let i=0;i<xs.length;i+=30)g.push(`json_array(${xs.slice(i,i+30).join(',')})`);return `json_array(${g.join(',')})`;};// a function of D1 takes 32 values
/** Inside of another one SQLite may give it already open. */
const deCadena=(s:unknown)=>((typeof s==='string'?JSON.parse(s):s) as unknown[][]).flat();

/** The key of a row, written as claveDe writes it (decidir.ts): it is what the encrypted value was closed with. Inside of another one it comes already open. */
const llaveDe=(k:unknown)=>JSON.stringify(typeof k==='string'?JSON.parse(k):k);

export function relacionDe(t:Tabla,hija:string,pista:string|undefined,busca:Busca):{r:Relacion;t:Tabla}{
 const all=(t.relaciones??[]).filter(r=>(r.tabla===hija||r.aqui===hija)&&(!pista||pista===r.llave||pista===r.aqui||pista===r.alla));
 if(all.length>1)throw new Falla('PGRST201',`Could not embed because more than one relationship was found for '${t.nombre}' and '${hija}'`,{status:300});
 const child=all[0]&&busca(all[0].tabla);if(!child)throw new NoSabe(`${hija} inside ${t.nombre}`);
 return {r:all[0]!,t:child};
}

/** The columns of a level: the expressions of SQLite, and who turns their values into the object of the API. */
export function columnasDe(t:Tabla,a:string,campos:readonly Campo[],filtros:Nivel,c:Contextos,n:{n:number}):{sql:string[];lee:Lector}{
 const sql:string[]=[],pasos:((v:unknown[],o:Fila,l:Luego)=>void)[]=[];
 const add=(e:string)=>sql.push(e)-1;
 const columna=(k:string,name:string)=>{
  const {tipo}=columnaDe(t,name);puede(t,c.quien,'select',name);
  if(!t.selladas?.includes(name)){const i=add(`${a}.${name}`);pasos.push((v,o)=>{o[k]=saca(tipo,v[i]);});return;}
  const i=add(`${a}.${name}`),j=add(`json_array(${t.clave.map(x=>`${a}.${x}`).join(',')})`);
  pasos.push((v,o,l)=>{o[k]=null;if(v[i]!==null)l.sellos.push({en:o,k,tipo,tabla:t.nombre,columna:name,ref:v[i] as string,clave:llaveDe(v[j])});});
 };
 for(const f of campos){
  if('todo' in f){for(const k of Object.keys(t.columnas))columna(k,k);continue;}
  if('cuenta' in f)throw new NoSabe('a total as a column');
  if('columna' in f){
   if(!f.camino.length){columna(f.k,f.columna);continue;}
   if(columnaDe(t,f.columna).tipo!=='json')throw new NoSabe(`a path of ${f.columna}`);puede(t,c.quien,'select',f.columna);
   const text=f.camino.at(-1)!.startsWith('->>'),i=add((text?comoTexto:comoJson)(`${a}.${f.columna}`,rutaDe(f.camino)));
   pasos.push((v,o)=>{o[f.k]=v[i]==null?null:text?v[i]:JSON.parse(v[i] as string);});continue;
  }
  const {r,t:child}=relacionDe(t,f.hija,f.pista,c.busca),b=`t${++n.n}`,own=deAdentro(filtros,f);puede(t,c.quien,'select',r.aqui);if(!child.fuera)puede(child,c.quien,'select',r.alla);
  if(child.fuera){c.toca(child);
   if(!r.uno||own.length)throw new NoSabe(`narrowing ${t.nombre} by ${f.hija}, that is in another place`);
   const pide=pideDe(child,f.campos),i=add(`${a}.${r.aqui}`);pasos.push((v,o,l)=>{o[f.k]=null;if(v[i]!==null)l.ajenos.push({en:o,k:f.k,t:child,alla:r.alla,valor:v[i] as string,pide});});continue;
  }
  const suyo=own.find((x):x is Dentro=>!x.en.length&&'orden' in x);
  if(f.campos.some(x=>'cuenta' in x)){
   if(r.uno||f.campos.length!==1||suyo)throw new NoSabe(`the total of ${f.hija}`);
   const key=(f.campos[0] as {k:string}).k,i=add(`(select count(*) from ${child.en} ${b} where ${donde(child,b,own,f.campos,c,n,`${b}.${r.alla}=${a}.${r.aqui}`)})`);
   pasos.push((v,o)=>{o[f.k]=[{[key]:v[i]}];});continue;
  }
  const inner=columnasDe(child,b,f.campos,own,c,n),where=donde(child,b,own,f.campos,c,n,`${b}.${r.alla}=${a}.${r.aqui}`);
  if(r.uno&&suyo&&(suyo.desde||suyo.tope===0))throw new NoSabe(`the limit of ${f.hija}, that is only one`);
  const by=[...(suyo?.orden??[]).map(o=>{const {tipo}=columnaDe(child,o.columna);puede(child,c.quien,'select',o.columna);if(!r.uno&&(child.selladas?.includes(o.columna)||['texto','json','lista'].includes(tipo)))throw new NoSabe(`the order by ${o.columna} inside ${t.nombre}`);return `${b}.${o.columna} ${o.baja?'desc':'asc'} nulls ${o.nulosPrimero?'first':'last'}`;}),...child.clave.filter(k=>!suyo?.orden.some(o=>o.columna===k)).map(k=>`${b}.${k}`)].join(',');
  const i=add(r.uno?`(select ${cadena(inner.sql)} from ${child.en} ${b} where ${where} limit 1)`
   :`(select json_group_array(json(x)) from(select ${cadena(inner.sql)} x from ${child.en} ${b} where ${where} order by ${by} limit ${Math.min(suyo?.tope??MAXIMO,MAXIMO)}${suyo?.desde?` offset ${suyo.desde}`:''}))`);
  pasos.push((v,o,l)=>{const x=v[i];o[f.k]=r.uno?x===null?null:inner.lee(deCadena(x),l):((typeof x==='string'?JSON.parse(x):x??[]) as unknown[][][]).map(y=>inner.lee(y.flat(),l));});
 }
 return {sql,lee:(v,l)=>{const o:Fila={};for(const p of pasos)p(v,o,l);return o;}};
}
/** What narrows a level: the permission, its filters and the embeds that must exist. */
export function donde(t:Tabla,a:string,filtros:Nivel,campos:readonly Campo[],c:Contextos,n:{n:number},junta?:string):string{
 c.toca(t);const out=junta?[junta]:[],who=permiso(t,a,c);if(who)out.push(`(${who})`);
 const hijas=campos.filter(f=>'hija' in f);
 for(const x of filtros){
  if(!x.en.length){if('f' in x)out.push(condicion(t,a,x.f,c));}
  else if(!hijas.some(h=>h.k===x.en[0]||h.hija===x.en[0]))throw new Falla('PGRST108',`'${x.en[0]}' is not an embedded resource in this request`,{status:400,hint:`Verify that '${x.en[0]}' is included in the 'select' query parameter.`});
 }
 for(const f of hijas)if(f.adentro){
  const {r,t:child}=relacionDe(t,f.hija,f.pista,c.busca),b=`t${++n.n}`,own=deAdentro(filtros,f);
  // It is there whenever its key says so; what a person may not see of it is known only in Supabase.
  if(child.fuera){if(!r.uno||own.length||c.quien.rol!=='service_role')throw new NoSabe(`narrowing ${t.nombre} by ${f.hija}, that is in another place`);out.push(`${a}.${r.aqui} is not null`);continue;}
  out.push(`exists(select 1 from ${child.en} ${b} where ${donde(child,b,own,f.campos,c,n,`${b}.${r.alla}=${a}.${r.aqui}`)})`);
 }
 return out.length?out.join(' and '):'1';
}

export type Pregunta={sql:string;valores:unknown[]};
export type Plan={filas:Pregunta|null;cuenta:Pregunta|null;/** The rows of this answer, in order and in their shape. */lee:(rows:Fila[],l:Luego)=>Fila[]};
/** `nuevos`: a context with its own values, one for each statement. */
export function planea(t:Tabla,q:Consulta,nuevo:()=>Contextos,soloCuenta:boolean):Plan{
 const nivel:Nivel=[...q.filtros,...q.dentro];
 const cuenta=(()=>{if(!q.cuenta)return null;const c=nuevo();const w=donde(t,'t0',nivel,q.campos,c,{n:0});return {sql:`select count(*) n from ${t.en} t0 where ${w}`,valores:c.p.v};})();
 if(soloCuenta){if(!cuenta)columnasDe(t,'t0',q.campos,nivel,nuevo(),{n:0});return {filas:cuenta?null:{sql:`select 1 x from ${t.en} t0 where 0`,valores:[]},cuenta,lee:()=>[]};}
 const c=nuevo(),n={n:0},cols=columnasDe(t,'t0',q.campos,nivel,c,n),where=donde(t,'t0',nivel,q.campos,c,n),tope=Math.min(q.tope??MAXIMO,MAXIMO);
 const orden=q.orden.map(o=>{const {tipo}=columnaDe(t,o.columna);puede(t,c.quien,'select',o.columna);if(t.selladas?.includes(o.columna)||tipo==='json'||tipo==='lista')throw new NoSabe(`the order by ${o.columna}`);return {...o,tipo};}),aqui=orden.some(o=>o.tipo==='texto');
 // What does not say its order comes by its key: always the same.
 const by=[...orden.map(o=>`t0.${o.columna} ${o.baja?'desc':'asc'} nulls ${o.nulosPrimero?'first':'last'}`),...t.clave.filter(k=>!orden.some(o=>o.columna===k)).map(k=>`t0.${k}`)].join(',');
 const extra=aqui?orden.map((o,i)=>`t0.${o.columna} o${i}`):[];
 const sql=`select ${[...cols.sql.map((e,i)=>`${e} c${i}`),...extra].join(',')||'1 x'} from ${t.en} t0 where ${where} order by ${by} limit ${aqui?PARA_ORDENAR+1:tope}${!aqui&&q.desde?` offset ${q.desde}`:''}`;
 return {filas:{sql,valores:c.p.v},cuenta,lee:(rows,l)=>{
  let all=rows;
  if(aqui){
   if(all.length>PARA_ORDENAR)throw new NoSabe(`ordering more than ${PARA_ORDENAR} rows by a text`);
   all=[...all].sort((x,y)=>{for(const [i,o] of orden.entries()){const u=x[`o${i}`],v=y[`o${i}`];if(u===v)continue;if(u==null||v==null)return (u==null)===o.nulosPrimero?-1:1;const d=compara(o.tipo,u,v);if(d)return o.baja?-d:d;}return 0;}).slice(q.desde,q.desde+tope);
  }
  return all.map(r=>cols.lee(cols.sql.map((_,i)=>r[`c${i}`]),l));
 }};
}
