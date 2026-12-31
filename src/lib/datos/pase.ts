import {razon} from './errores';
import {aparta,compruebaNumeros,porApartar,deClave,filasPorClave,pide,quedan,reflejaTodo,tablasDelArea} from './espejo';
import {guardaSellos,caja,huellaDe,type Nuevo} from './sellos';
import type {D1Statement} from '../directory/d1/read';
import type {Estado} from './motor';
import type {Entorno,Fila,Tabla} from './tipos';
import {canonica,guarda,valorDe} from './valores';
import {claveDe} from './decidir';

// The trip of an area (docs/infra/puerta-de-datos.md). Somebody writes `yendo` or `volviendo` in datos_areas; each minute this does a part, and it goes on where it was.
//  yendo      Supabase closes its tables (987), its rows come here by pages, every one is compared with the one there, and `d1`.
//             With `paso` = 'cancela', back to `base` without having moved.
//  volviendo  nobody writes; what waits is sent, every row is compared with the one there, Supabase opens its tables, and `base`. What is different or missing is sent again; what Supabase will never
//             take is put aside (datos_apartadas) and `aviso` says how many. The rows here are deleted. With a D1 that was restored it does not go: back to `d1`.
// Two passes at once (a minute that takes longer than a minute): only the one with the turn. And each step is one batch that asks for its state, its turn and the step before it: a pass that lost its
// turn, or a person who changed their mind, stops it without anything half done.

const PAGINA=500,BUSCA=50,ESPERA_MS=15_000,TURNO_MS=90_000;
type Paso={i:number;/** The key of the last row that came. */tras:unknown[]|null;cerrada?:boolean;n:number;/** Now they are compared. */compara?:boolean;/** Of each table, the rows of there that were put aside here. */s?:Record<string,number>;/** Rows that were different and were sent again. */otra?:number;/** The rows of a table here are looked for there: some are missing. */busca?:boolean};
class SinTurno extends Error{}
/** The turn of an area, and its steps. */
class Viaje{
 paso:string|null;
 constructor(readonly e:Entorno,readonly area:string,readonly estado:Estado,paso:string|null,readonly turno:string,/** The number of this pass: Supabase does not listen to one that is before the last (datos_cerrar). */readonly viaje:number){this.paso=paso;}
 static async toma(e:Entorno,area:string,estado:Estado,now:number):Promise<{v:Viaje;desde:number}|null>{
  const turno=crypto.randomUUID(),{results:[r]}=await e.db.prepare('update datos_areas set turno=?2,turno_hasta=?3+?4,viaje=max(viaje+1,?3) where area=?1 and estado=?5 and (turno is null or turno_hasta<?3) returning paso,desde,viaje').bind(area,turno,now,TURNO_MS,estado).all<{paso:string|null;desde:number;viaje:number}>();
  return r?{v:new Viaje(e,area,estado,r.paso,turno,Number(r.viaje)),desde:Number(r.desde)}:null;
 }
 /** What is given and the next step, or nothing. */
 async da(all:readonly D1Statement[],estado:Estado,paso:Paso|null,mas:{desde?:number;aviso?:string|null}={}):Promise<void>{
  const next=paso&&JSON.stringify(paso),db=this.e.db,now=(this.e.ahora??Date.now)();
  try{await db.batch([db.prepare('insert into datos_choque(x) select 1 where not exists(select 1 from datos_areas where area=?1 and estado=?2 and turno=?3 and paso is ?4)').bind(this.area,this.estado,this.turno,this.paso),...all,
   db.prepare('update datos_areas set estado=?2,paso=?3,desde=coalesce(?4,desde),aviso=?5,turno_hasta=?6,restaurada=case when ?7 then 0 else restaurada end where area=?1').bind(this.area,estado,next,mas.desde??null,mas.aviso??null,now+TURNO_MS,estado==='base'||this.estado==='yendo'?1:0)]);}
  catch(x){if(/lo_leido_cambio/.test(x instanceof Error?x.message:''))throw new SinTurno();throw x;}
  this.paso=next;
 }
 async suelta(){await this.e.db.prepare('update datos_areas set turno=null,turno_hasta=0 where area=?1 and turno=?2').bind(this.area,this.turno).run();}
}
const cierra=async({e,area,viaje}:Viaje,si:boolean)=>{const r=await pide(e,'rpc/datos_cerrar',{method:'POST',body:JSON.stringify({p_area:area,p_cerrada:si,p_viaje:viaje})});
 if(!r.ok&&(await r.clone().json().catch(()=>null) as {code?:string}|null)?.code==='DATO4')throw new SinTurno();if(!r.ok)throw new Error(`datos: datos_cerrar answered ${r.status}`);
 /** How many tables of the area Supabase knows. */
 return await r.json().catch(()=>null) as unknown;};
/** After this key, in its order, as a filter of the API. */
const despues=(c:readonly string[],v:readonly unknown[]):string=>c.length===1?`${c[0]}.gt.${String(v[0])}`:`${c[0]}.gt.${String(v[0])},and(${c[0]}.eq.${String(v[0])},${c.length===2?`${c[1]}.gt.${String(v[1])}`:`or(${despues(c.slice(1),v.slice(1))})`})`;

const parteDe=(s:string):[string,string]=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)];

/** The rows of Supabase after a key, as the columns say. */
async function deAlla(e:Entorno,t:Tabla,tras:unknown[]|null):Promise<Fila[]>{
 const q=new URLSearchParams({select:Object.keys(t.columnas).join(','),order:t.clave.map(c=>`${c}.asc`).join(','),limit:String(PAGINA)});
 if(tras)q.set('or',`(${despues(t.clave,tras)})`);if(t.parte)q.set(...parteDe(t.parte));
 const r=await pide(e,`${t.alla??t.nombre}?${q}`);if(!r.ok)throw new Error(`datos: ${t.nombre} answered ${r.status}`);
 return (await r.json() as Fila[]).map(raw=>Object.fromEntries(Object.entries(t.columnas).map(([c,col])=>[c,valorDe(col,raw[c])])));
}
const sigue=(t:Tabla,rows:Fila[])=>rows.length<PAGINA?null:t.clave.map(c=>rows.at(-1)![c]);

/** One page comes: its rows and the step, together. What it leaves encrypted without a row, if it stops, is deleted by limpia(). */
async function pagina(v:Viaje,t:Tabla,p:Paso,at:number):Promise<Paso>{
 const {e}=v,cols=Object.keys(t.columnas),rows=await deAlla(e,t,p.tras),sellos:Nuevo[]=[],names=cols.flatMap(c=>t.huellas?.includes(c)?[c,`${c}_h`]:[c]);
 const values=await Promise.all(rows.map(async f=>{const out:unknown[]=[];
  for(const c of cols){if(!t.selladas?.includes(c)){out.push(guarda(t.columnas[c]!.tipo,f[c]));continue;}
   let ref:string|null=null;if(f[c]!=null){ref=crypto.randomUUID();sellos.push({ref,tabla:t.nombre,columna:c,fila:claveDe(t,f),tipo:t.columnas[c]!.tipo,valor:f[c]});}out.push(ref);if(t.huellas?.includes(c))out.push(f[c]==null?null:await huellaDe(String(f[c])));}
  return out;}));
 if(sellos.length)await guardaSellos(caja(e),sellos,at);
 const tras=rows.length?sigue(t,rows):null,next:Paso={...p,n:p.n+rows.length,tras,i:tras?p.i:p.i+1};
 await v.da(rows.length?[e.db.prepare(`insert into ${t.en}(${names.join(',')}) select ${names.map((_,i)=>`value->>'$[${i}]'`).join(',')} from json_each(?1)`).bind(JSON.stringify(values))]:[],'yendo',next);return next;
}
/** One page is compared, whole. Which keys are different. */
async function distintas(e:Entorno,t:Tabla,tras:unknown[]|null,/** What was put aside in this trip: what is left of another one says nothing of this. */desde:number):Promise<{claves:string[];n:number;tras:unknown[]|null;aparte:number}>{
 const rows=await deAlla(e,t,tras),{filas}=await filasPorClave(e,t,rows.map(f=>t.clave.map(c=>f[c]))),out:string[]=[];
 for(const f of rows){const k=deClave(t,f),mine=filas.get(k);for(const c of Object.keys(t.generadas??{}))delete f[c];if(!mine||canonica(mine)!==canonica(f))out.push(k);}
 const aparte=out.length?new Set((await e.db.prepare('select clave from datos_apartadas where tabla=?1 and at>=?3 and clave in(select value from json_each(?2))').bind(t.nombre,JSON.stringify(out),desde).all<{clave:string}>()).results.map(r=>r.clave)):new Set<string>();
 return {claves:out.filter(k=>!aparte.has(k)),aparte:aparte.size,n:rows.length,tras:rows.length?sigue(t,rows):null};
}
/** The rows of an area that is not here any more, with what they had encrypted: nobody would take them away when an account is deleted. */
function vacia(e:Entorno,tablas:readonly Tabla[],at:number):D1Statement[]{
 return tablas.flatMap(t=>[...(t.selladas??[]).map(c=>e.db.prepare(`insert or ignore into datos_sobras(ref,at) select ${c},?1 from ${t.en} where ${c} is not null`).bind(at)),e.db.prepare(`delete from ${t.en}`)]);
}
async function cuantas(e:Entorno,t:Tabla):Promise<[aqui:number,alla:number,mayor:number]>{
 const q=new URLSearchParams({select:t.clave[0]!});if(t.parte)q.set(...parteDe(t.parte));
 const r=await pide(e,`${t.alla??t.nombre}?${q}`,{method:'HEAD',headers:{prefer:'count=exact'}}),n=Number(/\/(\d+)$/.exec(r.headers.get('content-range')??'')?.[1]??NaN);
 const {results}=await e.db.prepare(`select count(*) n,${t.auto?`max(${t.auto})`:'0'} m from ${t.en}`).all<{n:number;m:number|null}>();return [Number(results[0]!.n),n,Number(results[0]!.m??0)];
}
/** Some rows of here, after a key: which ones are not there. */
async function faltan(e:Entorno,t:Tabla,tras:unknown[]|null):Promise<{claves:string[];tras:unknown[]|null}>{
 const cs=t.clave,{results}=await e.db.prepare(`select ${cs.join(',')} from ${t.en}${tras?` where (${cs.join(',')})>(${cs.map((_,i)=>`?${i+1}`).join(',')})`:''} order by ${cs.join(',')} limit ${BUSCA}`).bind(...tras??[]).all<Fila>();if(!results.length)return {claves:[],tras:null};
 const v=(x:unknown)=>`"${String(x).replace(/[\\"]/g,'\\$&')}"`,q=new URLSearchParams({select:cs.join(','),limit:String(BUSCA)});
 if(cs.length===1)q.set(cs[0]!,`in.(${results.map(r=>v(r[cs[0]!])).join(',')})`);else q.set('or',`(${results.map(r=>`and(${cs.map(c=>`${c}.eq.${v(r[c])}`).join(',')})`).join(',')})`);if(t.parte)q.append(...parteDe(t.parte));
 const r=await pide(e,`${t.alla??t.nombre}?${q}`);if(!r.ok)throw new Error(`datos: ${t.nombre} answered ${r.status}`);
 const there=new Set((await r.json() as Fila[]).map(f=>deClave(t,Object.fromEntries(cs.map(c=>[c,valorDe(t.columnas[c]!,f[c])])))));
 return {claves:results.map(f=>deClave(t,f)).filter(k=>!there.has(k)),tras:results.length<BUSCA?null:cs.map(c=>results.at(-1)![c])};
}
/** Again to Supabase, with a new number. */
const otraVez=(e:Entorno,t:Tabla,claves:readonly string[],now:number):D1Statement[]=>claves.length?[e.db.prepare("insert into datos_numeros(tabla,n) values('espejo',1) on conflict(tabla) do update set n=n+1"),e.db.prepare("insert into datos_espejo(tabla,clave,v,at) select ?1,value,(select n from datos_numeros where tabla='espejo'),?3 from json_each(?2) where 1 on conflict(tabla,clave) do update set v=excluded.v,at=excluded.at,intentos=0,motivo=null").bind(t.nombre,JSON.stringify(claves),now)]:[];
/** Every row, one by one, and how many there are. False: there is more to compare in the next pass. With something different, throws; coming back, it is also sent again. */
async function compara(v:Viaje,tablas:readonly Tabla[],p:Paso,partes:number,desde:number):Promise<Paso|null>{
 const {e}=v,{estado}=v;
 for(let k=0;k<partes&&p.i<tablas.length;k++){
  if(p.busca){const t=tablas[p.i]!,f=await faltan(e,t,p.tras),otra=(p.otra??0)+f.claves.length;await v.da(otraVez(e,t,f.claves,(e.ahora??Date.now)()),estado,p={...p,tras:f.tras,otra});if(!f.tras)break;continue;}
  const t=tablas[p.i]!,d=await distintas(e,t,p.tras,desde),now=(e.ahora??Date.now)();let otra=p.otra??0;if(d.aparte)p={...p,s:{...p.s,[t.nombre]:(p.s?.[t.nombre]??0)+d.aparte}};
  if(d.claves.length){
   if(estado==='yendo'){await v.da(vacia(e,tablas,now),'yendo',null);throw new Error(`datos: ${t.nombre} came with ${d.claves.length} different rows: it begins again`);}
   otra+=d.claves.length;
   await v.da(otraVez(e,t,d.claves,now),estado,p={...p,tras:d.tras,i:d.tras?p.i:p.i+1,n:p.n+d.n,otra});continue;
  }
  await v.da([],estado,p={...p,tras:d.tras,i:d.tras?p.i:p.i+1,n:p.n+d.n});
 }
 if(p.busca?p.tras:p.i<tablas.length)return p;
 if(p.otra){await v.da([],estado,null);throw new Error(`datos: ${p.otra} rows were different in Supabase: they are sent again and compared once more`);}
 for(const [i,t] of tablas.entries()){const [aqui,cs]=await cuantas(e,t),alla=cs-(p.s?.[t.nombre]??0);if(aqui!==alla){
  if(estado==='volviendo'&&aqui>alla&&!p.busca){await v.da([],estado,p={i,tras:null,n:0,compara:true,busca:true});return p;}
  await v.da(estado==='yendo'?vacia(e,tablas,(e.ahora??Date.now)()):[],estado,null);throw new Error(`datos: ${t.nombre}: ${aqui} rows here and ${alla} there`);}}
 return null;
}
const RESTAURADA='this D1 was restored to an earlier moment: its rows have to come again from Supabase (docs/infra/puerta-de-datos.md, "Restaurar D1")';
const SIN_SQL='Supabase does not have every table of this area: apply its SQL and start the trip again (docs/infra/puerta-de-datos.md)';
const atrasada=async(e:Entorno,area:string)=>!!(await e.db.prepare('select restaurada r from datos_areas where area=?1').bind(area).all<{r:number}>()).results[0]?.r;
type Fue={area:string;estado:Estado;aviso?:string};
async function pasada(v:Viaje,desde:number,partes:number):Promise<Estado>{
 const {e,area,estado}=v,now=(e.ahora??Date.now)(),tablas=tablasDelArea(area),names=tablas.map(t=>t.nombre);
 if(!tablas.length)throw new Error('datos: the engine does not know this area');
 // Somebody changed their mind on the way: Supabase never stopped being the good one.
 if(v.paso==='cancela'){await cierra(v,false);await v.da(vacia(e,tablas,now),'base',null,{desde:now});return 'base';}
 let p:Paso=v.paso?JSON.parse(v.paso):{i:0,tras:null,n:0};
 if(estado==='volviendo'){
  // `desde` 0: somebody has just written the mark by hand. A request that had begun may still be saving.
  if(!desde){await v.da([],'volviendo',null,{desde:now});return 'volviendo';}if(now-desde<ESPERA_MS)return 'volviendo';
  if(!p.compara){
   // What is in a D1 restored to an earlier moment is older than Supabase: taking it back would delete what came later.
   await compruebaNumeros(e);if(await atrasada(e,area)){await v.da([],'d1',null,{desde:now,aviso:RESTAURADA});return 'd1';}
   for(let i=0;i<50&&!await reflejaTodo(e)&&await porApartar(e.db,names);i++);
   const aside=await aparta(e,tablas,now);if(aside.length)await v.da(aside,'volviendo',v.paso?p:null);
   if(await quedan(e.db,names))throw new Error('datos: there are rows that Supabase has not taken');await v.da([],'volviendo',p={i:0,tras:null,n:0,compara:true});}
  if(await compara(v,tablas,p,partes,desde))return 'volviendo';
  const {results:[a]}=await e.db.prepare('select count(*) n from datos_apartadas where tabla in(select value from json_each(?1))').bind(JSON.stringify(names)).all<{n:number}>();
  await cierra(v,false);await v.da(vacia(e,tablas,now),'base',null,{desde:now,aviso:Number(a!.n)?`${a!.n} rows were put aside: they are in datos_apartadas and not in Supabase`:null});return 'base';
 }
 if(!p.cerrada){
  if(await quedan(e.db,names))throw new Error('datos: there are rows of the last time that Supabase has not taken');
  // A table that Supabase does not close would go on being written there, and its mirror would be refused with the whole area.
  const cerradas=await cierra(v,true);
  if(typeof cerradas==='number'&&cerradas<tablas.filter(t=>!t.parte).length){await cierra(v,false);await v.da(vacia(e,tablas,now),'base',null,{desde:now,aviso:SIN_SQL});return 'base';}
  await compruebaNumeros(e);await v.da(vacia(e,tablas,now),'yendo',p={i:0,tras:null,n:0,cerrada:true},{desde:desde||now});
 }
 if(!p.compara){
  let k=0;for(;k<partes&&p.i<tablas.length;k++)p=await pagina(v,tablas[p.i]!,p,now);
  if(p.i<tablas.length)return 'yendo';await v.da([],'yendo',p={...p,i:0,tras:null,n:0,compara:true});
 }
 // The door believes "it is in Supabase" for ten seconds: before that nobody may find it here.
 if(await compara(v,tablas,p,partes,desde)||!desde||now-desde<ESPERA_MS)return 'yendo';
 const last:D1Statement[]=[];for(const t of tablas)if(t.auto)last.push(e.db.prepare(`insert into datos_numeros(tabla,n) select ?1,max(coalesce(max(${t.auto}),0),?2) from ${t.en} where 1 on conflict(tabla) do update set n=max(n,excluded.n)`).bind(t.nombre,t.desde??0));
 for(const t of tablas)last.push(...t.llega?.(e.db,now)??[]);
 await v.da(last,'d1',null,{desde:now});return 'd1';
}
/** One part of the trips there are. `partes`: pages of this time. */
export async function viaja(e:Entorno,partes=10):Promise<Fue[]>{
 const {results}=await e.db.prepare("select area,estado from datos_areas where estado in('yendo','volviendo')").all<{area:string;estado:Estado}>(),out:Fue[]=[];
 for(const a of results){
  const t=await Viaje.toma(e,a.area,a.estado,(e.ahora??Date.now)());if(!t)continue;
  try{out.push({area:a.area,estado:await pasada(t.v,t.desde,partes)});}
  catch(x){
   if(x instanceof SinTurno){out.push({area:a.area,estado:a.estado});continue;}
   const aviso=razon(x).replace(/^datos: /,'');await e.db.prepare('update datos_areas set aviso=?2 where area=?1 and turno=?3').bind(a.area,aviso,t.v.turno).run();out.push({area:a.area,estado:a.estado,aviso});
  }finally{await t.v.suelta();}
 }
 return out;
}
/** Each minute: what is saved here has to be closed there. A table that somebody opened (or a restored Supabase) would take changes that nobody sees: it is closed again, and the log says it. */
export async function vigila(e:Entorno):Promise<string[]>{
 const {results}=await e.db.prepare("select area from datos_areas where estado='d1'").all<{area:string}>();if(!results.length)return [];
 const r=await pide(e,'rpc/datos_abiertas',{method:'POST',body:JSON.stringify({p_areas:results.map(a=>a.area)})});if(!r.ok)throw new Error(`datos: datos_abiertas answered ${r.status}`);
 const out:string[]=[];
 for(const area of await r.json() as string[]){
  // With a turn: if it is already coming back, this does not close it.
  const t=await Viaje.toma(e,area,'d1',(e.ahora??Date.now)());if(!t)continue;
  try{await cierra(t.v,true);out.push(area);console.error(JSON.stringify({datos:'abierta',area}));}catch(x){if(!(x instanceof SinTurno))console.error(JSON.stringify({datos:'abierta',area,why:razon(x)}));}finally{await t.v.suelta();}
 }
 return out;
}
