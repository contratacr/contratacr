import {pide,quedan,reflejaTodo,tablasDelArea} from './espejo';
import {guardaSellos,caja,huellaDe,type Nuevo} from './sellos';
import type {Estado} from './motor';
import type {Entorno,Fila,Tabla} from './tipos';
import {guarda,valor} from './valores';
import {claveDe} from './decidir';

// The trip of an area (docs/infra/puerta-de-datos.md). Somebody writes `yendo` or `volviendo` in datos_areas; each minute this does a part, and it goes on where it was.
//  yendo      Supabase closes its tables (987), its rows come here by pages, they are counted, and `d1`.
//             With `paso` = 'cancela', back to `base` without having moved.
//  volviendo  nobody writes; what waits is sent, Supabase opens its tables, and `base`. Nothing is copied: the mirror already has everything. The rows here are deleted.

const PAGINA=500,ESPERA_MS=15_000;
type Paso={i:number;/** The key of the last row that came. */tras:unknown[]|null;cerrada?:boolean;n:number};
const cierra=async(e:Entorno,area:string,si:boolean)=>{const r=await pide(e,'rpc/datos_cerrar',{method:'POST',body:JSON.stringify({p_area:area,p_cerrada:si})});if(!r.ok)throw new Error(`datos: datos_cerrar answered ${r.status}`);};
/** After this key, in its order, as a filter of the API. */
const despues=(c:readonly string[],v:readonly unknown[]):string=>c.length===1?`${c[0]}.gt.${String(v[0])}`:`${c[0]}.gt.${String(v[0])},and(${c[0]}.eq.${String(v[0])},${c.length===2?`${c[1]}.gt.${String(v[1])}`:`or(${despues(c.slice(1),v.slice(1))})`})`;

const parteDe=(s:string):[string,string]=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)];

async function pagina(e:Entorno,t:Tabla,p:Paso,at:number):Promise<unknown[]|null>{
 const cols=Object.keys(t.columnas),q=new URLSearchParams({select:cols.join(','),order:t.clave.map(c=>`${c}.asc`).join(','),limit:String(PAGINA)});
 if(p.tras)q.set('or',`(${despues(t.clave,p.tras)})`);if(t.parte)q.set(...parteDe(t.parte));
 const r=await pide(e,`${t.alla??t.nombre}?${q}`);if(!r.ok)throw new Error(`datos: ${t.nombre} answered ${r.status}`);
 const rows=await r.json() as Fila[];if(!rows.length)return null;
 const sellos:Nuevo[]=[],names=cols.flatMap(c=>t.huellas?.includes(c)?[c,`${c}_h`]:[c]);
 const values=await Promise.all(rows.map(async raw=>{const f=Object.fromEntries(cols.map(c=>[c,valor(t.columnas[c]!.tipo,raw[c])])),out:unknown[]=[];
  for(const c of cols){if(!t.selladas?.includes(c)){out.push(guarda(t.columnas[c]!.tipo,f[c]));continue;}
   let ref:string|null=null;if(f[c]!=null){ref=crypto.randomUUID();sellos.push({ref,tabla:t.nombre,columna:c,fila:claveDe(t,f),tipo:t.columnas[c]!.tipo,valor:f[c]});}out.push(ref);if(t.huellas?.includes(c))out.push(f[c]==null?null:await huellaDe(String(f[c])));}
  return out;}));
 if(sellos.length)await guardaSellos(caja(e),sellos,at);
 // The same page twice, after a cut, leaves the same.
 await e.db.prepare(`insert or replace into ${t.en}(${names.join(',')}) select ${names.map((_,i)=>`value->>'$[${i}]'`).join(',')} from json_each(?1)`).bind(JSON.stringify(values)).run();
 p.n+=rows.length;const last=rows.at(-1)!;return rows.length<PAGINA?null:t.clave.map(c=>last[c]);
}
/** The rows of an area that is not here any more, with what they had encrypted: nobody would take them away when an account is deleted. */
async function vacia(e:Entorno,tablas:readonly Tabla[]):Promise<void>{
 await e.db.batch(tablas.map(t=>e.db.prepare(`delete from ${t.en}`)));
 if(tablas.some(t=>t.selladas?.length))await caja(e).db.prepare('delete from datos_sellados where tabla in(select value from json_each(?1))').bind(JSON.stringify(tablas.map(t=>t.nombre))).run();
}
async function cuantas(e:Entorno,t:Tabla):Promise<[aqui:number,alla:number,mayor:number]>{
 const q=new URLSearchParams({select:t.clave[0]!});if(t.parte)q.set(...parteDe(t.parte));
 const r=await pide(e,`${t.alla??t.nombre}?${q}`,{method:'HEAD',headers:{prefer:'count=exact'}}),n=Number(/\/(\d+)$/.exec(r.headers.get('content-range')??'')?.[1]??NaN);
 const {results}=await e.db.prepare(`select count(*) n,${t.auto?`max(${t.auto})`:'0'} m from ${t.en}`).all<{n:number;m:number|null}>();return [Number(results[0]!.n),n,Number(results[0]!.m??0)];
}
/** One part of the trips there are. `partes`: pages of this time. */
export async function viaja(e:Entorno,partes=10):Promise<{area:string;estado:Estado;aviso?:string}[]>{
 const {results}=await e.db.prepare("select area,estado,desde,paso from datos_areas where estado in('yendo','volviendo')").all<{area:string;estado:Estado;desde:number;paso:string|null}>(),out:{area:string;estado:Estado;aviso?:string}[]=[];
 for(const a of results){
  const now=(e.ahora??Date.now)(),set=(estado:Estado,paso:Paso|null,aviso:string|null=null,desde=a.desde||now)=>e.db.prepare('update datos_areas set estado=?2,paso=?3,aviso=?4,desde=?6 where area=?1 and estado=?5').bind(a.area,estado,paso&&JSON.stringify(paso),aviso,a.estado,desde).run();
  const tablas=tablasDelArea(a.area);
  try{
   if(a.estado==='volviendo'){
    // `desde` 0: somebody has just written the mark by hand. A request that had begun may still be saving.
    if(!a.desde||now-a.desde<ESPERA_MS){if(!a.desde)await set('volviendo',null);out.push({area:a.area,estado:'volviendo'});continue;}
    if(!await reflejaTodo(e)||await quedan(e.db,tablas.map(t=>t.nombre)))throw new Error('there are rows that Supabase has not taken');
    await cierra(e,a.area,false);await set('base',null,null,now);await vacia(e,tablas);out.push({area:a.area,estado:'base'});continue;
   }
   // Somebody changed their mind on the way: Supabase never stopped being the good one.
   if(a.paso==='cancela'){await cierra(e,a.area,false);await set('base',null,null,now);await vacia(e,tablas);out.push({area:a.area,estado:'base'});continue;}
   // The door believes "it is in Supabase" for ten seconds: before that nobody may find it here.
   const espera=!a.desde||now-a.desde<ESPERA_MS;
   if(!tablas.length)throw new Error('the engine does not know this area');
   let p:Paso=a.paso?JSON.parse(a.paso):{i:0,tras:null,n:0};
   if(!p.cerrada){
    if(await quedan(e.db,tablas.map(t=>t.nombre)))throw new Error('there are rows of the last time that Supabase has not taken');
    await cierra(e,a.area,true);
    await vacia(e,tablas);
    p={i:0,tras:null,n:0,cerrada:true};await set('yendo',p);
   }
   for(let k=0;k<partes&&p.i<tablas.length;k++){p.tras=await pagina(e,tablas[p.i]!,p,now);if(!p.tras)p.i++;await set('yendo',p);}
   if(p.i<tablas.length||espera){out.push({area:a.area,estado:'yendo'});continue;}
   for(const t of tablas){const [aqui,alla,mayor]=await cuantas(e,t);if(aqui!==alla){await set('yendo',null);throw new Error(`${t.nombre}: ${aqui} rows here and ${alla} there`);}
    if(t.auto)await e.db.prepare('insert into datos_numeros(tabla,n) values(?1,?2) on conflict(tabla) do update set n=max(n,excluded.n)').bind(t.nombre,mayor).run();}
   await set('d1',null,null,now);out.push({area:a.area,estado:'d1'});
  }catch(x){const aviso=x instanceof Error?x.message.slice(0,300):'failed';await e.db.prepare('update datos_areas set aviso=?2 where area=?1').bind(a.area,aviso).run();out.push({area:a.area,estado:a.estado,aviso});}
 }
 return out;
}
