import type {D1Statement} from '../directory/d1/read';
import {idDeAviso} from './avisos';
import {Detenida,Falla,Falta,NoSabe} from './errores';
import {columnaDe,Valores} from './filtros';
import {abre,caja,guardaSellos,huellaDe,type Nuevo} from './sellos';
import {memoria} from './fuera';
import {AQUI,areaDeTabla,buscaCon,DUENNAS,hermanas} from './registro';
import {negociosDe} from './negocios/aqui';
import {historial} from './negocios/tablas';
import type {Sellado} from './lectura';
import type {AvisoConLlave,Entorno,Fila,Fuera,Quien,Tabla} from './tipos';
import {deMs,guarda,saca,valor,valorDe} from './valores';

// Read, decide, and one step that saves everything or nothing (docs/infra/puerta-de-datos.md). It takes the place of `for update` and the advisory locks: every reading of a decision is read
// again inside of the step, and if anything is different nothing is saved and it is decided again, from the beginning. What was read and is the same is what the locks promised.

const DE_ESTOS='t.place_id in(select value from json_each(?1))';
const VECES=40,ESPERA_MS=6,ESPERA_MAX_MS=120;
type Puesto={t:Tabla;clave:string;vieja:Fila|null;nueva:Fila|null};
type Leida={sql:string;valores:unknown[];dio:string};
const de=(o:object,k:string)=>Object.hasOwn(o,k);
export const claveDe=(t:Tabla,f:Fila)=>JSON.stringify(t.clave.map(k=>f[k]));
/** `json_array` in parts: a function of D1 takes 32 values. */
const lista=(xs:string[])=>{const g:string[]=[];for(let i=0;i<xs.length;i+=30)g.push(`json_array(${xs.slice(i,i+30).join(',')})`);return `json_array(${g.join(',')})`;};

export class Cambio{
 readonly ahora:string;
 private leidas:Leida[]=[];private leidasDe=new Set<string>();private puestos=new Map<string,Puesto>();private refs=new WeakMap<Fila,Record<string,string>>();
 readonly avisos:AvisoConLlave[]=[];
 /** What this decision may do and a direct change may not, as the set_config that the triggers of Postgres look at: `antes` of a table asks for it. */
 readonly marcas=new Set<string>();
 /** The account that is being deleted (`olvida`): its rows are waited for before the account goes. */
 persona:string|null=null;
 /** The API changing a table by itself, not a function: to somebody with a session Postgres does not say which value was repeated or missing. */
 directo=false;
 private get calla(){return this.directo&&this.quien.rol!=='service_role';}
 /** `fuera`: what is still in Supabase and the decision needs. Each thing is asked once in this decision, and again if it is decided again. */
 constructor(private readonly e:Entorno,readonly area:string,readonly quien:Quien,readonly ms:number,public busca:(n:string)=>Tabla|undefined,public fuera:Fuera=memoria(e)){this.ahora=deMs(ms);}
 /** This moment plus or minus, as the tables keep it. */
 hace(ms:number){return deMs(this.ms-ms);}

 /** Any reading of this base. `tablas`: which ones it reads; one that this same decision has already written is refused, because SQLite would answer as before of it. `cols`: the columns it gives, in order. */
 async lee(tablas:readonly string[],cols:readonly string[],sql:string,...valores:unknown[]):Promise<Fila[]>{
  for(const t of tablas){if([...this.puestos.values()].some(p=>p.t.en===t||p.t.nombre===t))throw new Error(`datos: ${t} is read after it was written: read it first`);this.leidasDe.add(t);}
  const one=`select json_group_array(json(x)) j from(select ${lista(cols.map((_,i)=>`c${i}`))} x from(${sql}))`,named=cols.length?one:'';if(!named)throw new Error('datos: a reading without columns');
  // The names of the columns are ours: the statement says them as c0, c1…
  const {results:[r]}=await this.e.db.prepare(named).bind(...valores).all<{j:string}>(),dio=r?.j??'[]';
  this.leidas.push({sql:named,valores,dio});
  return (JSON.parse(dio) as unknown[][][]).map(g=>{const v=g.flat();return Object.fromEntries(cols.map((c,i)=>[c,v[i]]));});
 }
 /** Whole rows. `donde`: over `t`; with an object, the rows with those values. */
 async filas(t:Tabla,donde:Fila|{sql:string;valores?:unknown[];desde?:string},{orden='',tope=0,yaEscrita=false}:{orden?:string;tope?:number;/** Only for `suelta`. */yaEscrita?:boolean}={}):Promise<Fila[]>{
  const names=Object.keys(t.columnas),raw=typeof donde.sql==='string'?donde as {sql:string;valores?:unknown[];desde?:string}:null;let where:string,vals:unknown[];
  if(raw){where=raw.sql;vals=raw.valores??[];}
  else{const p=new Valores();where=Object.entries(donde as Fila).map(([k,v])=>v===null?`t.${k} is null`:`t.${k}=${p.pone(guarda(columnaDe(t,k).tipo,valor(columnaDe(t,k).tipo,v)))}`).join(' and ')||'1';vals=p.v;}
  const rows=await this.lee(yaEscrita?[]:[t.en],names,`select ${names.map((n,i)=>`t.${n} c${i}`).join(',')} from ${raw?.desde??`${t.en} t`} where ${where}${orden?` order by ${orden}`:''}${tope?` limit ${tope}`:''}`,...vals);
  return this.abiertas(t,rows);
 }
 async una(t:Tabla,donde:Fila):Promise<Fila|null>{return (await this.filas(t,donde,{tope:1}))[0]??null;}
 async cuenta(t:Tabla,sql:string,...valores:unknown[]):Promise<number>{return Number((await this.lee([t.en],['n'],`select count(*) c0 from ${t.en} t where ${sql}`,...valores))[0]!.n);}
 private async abiertas(t:Tabla,rows:Fila[]):Promise<Fila[]>{
  const sellos:Sellado[]=[],out=rows.map(r=>{const o:Fila={},refs:Record<string,string>={};
   for(const [k,{tipo}] of Object.entries(t.columnas)){if(!t.selladas?.includes(k)){o[k]=saca(tipo,r[k]);continue;}o[k]=null;if(r[k]!=null)sellos.push({en:o,k,tipo,tabla:t.nombre,columna:k,ref:refs[k]=r[k] as string,clave:claveDe(t,r)});}
   this.refs.set(o,refs);return o;});
  await abre(()=>caja(this.e),sellos);return out;
 }

 /** The next number of a table that gives its own, outside of the step, as a sequence does. */
 private async numero(t:Tabla):Promise<number>{
  const {results:[r]}=await this.e.db.prepare('insert into datos_numeros(tabla,n) values(?1,?2+1) on conflict(tabla) do update set n=max(n,?2)+1 returning n').bind(t.nombre,t.desde??0).all<{n:number}>();return r!.n;
 }
 /** `null` in what is not there is not the same as leaving it out: only the second takes the value that the table puts. */
 async inserta(t:Tabla,datos:Fila):Promise<Fila>{
  this.escribe(t);const fila:Fila={};
  for(const k of Object.keys(datos))if(!de(t.columnas,k))throw new Falla('PGRST204',`Could not find the '${k}' column of '${t.nombre}' in the schema cache`,{status:400});else if(t.generadas&&de(t.generadas,k))throw new Falla('428C9',`cannot insert a non-DEFAULT value into column "${k}"`,{details:`Column "${k}" is a generated column.`});
  for(const [k,col] of Object.entries(t.columnas))if(de(datos,k)&&datos[k]!==undefined)fila[k]=valorDe(col,datos[k]);
  for(const k of Object.keys(t.columnas))if(!de(fila,k))fila[k]=k===t.auto?await this.numero(t):t.pone&&de(t.pone,k)?t.pone[k]!({ahora:this.ahora,fila}):null;
  const ready=t.antes?await t.antes(null,fila,this):fila;if(!ready)return fila;
  await this.revisa(t,null,ready);return this.pone(t,null,ready);
 }
 async cambia(t:Tabla,vieja:Fila,parche:Fila):Promise<Fila>{
  this.escribe(t);const nueva={...vieja};
  for(const [k,v] of Object.entries(parche)){if(!de(t.columnas,k))throw new Falla('PGRST204',`Could not find the '${k}' column of '${t.nombre}' in the schema cache`,{status:400});if(t.generadas&&de(t.generadas,k))throw new Falla('428C9',`column "${k}" can only be updated to DEFAULT`,{details:`Column "${k}" is a generated column.`});if(v!==undefined)nueva[k]=valorDe(columnaDe(t,k),v);}
  const ready=t.antes?await t.antes(vieja,nueva,this):nueva;if(!ready)return vieja;
  if(claveDe(t,ready)!==claveDe(t,vieja))throw new NoSabe(`changing the key of ${t.nombre}`);
  await this.revisa(t,vieja,ready);return this.pone(t,vieja,ready);
 }
 async borra(t:Tabla,vieja:Fila):Promise<void>{
  this.escribe(t);if(t.antes&&!await t.antes(vieja,null,this))return;
  for(const r of t.relaciones??[]){
   if(r.uno)continue;const child=this.busca(r.tabla);if(!child||!r.alBorrar)throw new NoSabe(`deleting from ${t.nombre}, that has ${r.tabla}`);
   const rows=await this.filas(child,{[r.alla]:vieja[r.aqui]});if(!rows.length)continue;
   if(r.alBorrar==='impide')throw new Falla('23503',`update or delete on table "${t.nombre}" violates foreign key constraint "${r.llave}" on table "${r.tabla}"`,{details:this.calla?`Key is still referenced from table "${r.tabla}".`:`Key (${r.aqui})=(${String(vieja[r.aqui])}) is still referenced from table "${r.tabla}".`});
   for(const row of rows)if(r.alBorrar==='borra')await this.borra(child,row);else await this.cambia(child,row,{[r.alla]:null});
  }
  for(const x of t.cuelgan??[])await this.suelta(x.tabla,x.columna,vieja.id);
  await this.pone(t,vieja,null);
 }
 private async suelta(tabla:string,columna:string,id:unknown):Promise<void>{
  const area=areaDeTabla(tabla);if(!area)return;
  // Where it is, read as part of the decision.
  const [a]=await this.lee(['datos_areas'],['estado'],'select estado c0 from datos_areas where area=?1',area);if(a?.estado!=='d1'&&a?.estado!=='volviendo')return;
  const t=this.busca(tabla)!;
  // Several rows may be deleted in one step, so this table is read also after it was written: nothing is saved until the end, and what this step already changed is taken from it.
  for(const f of await this.filas(t,{[columna]:id},{yaEscrita:true})){
   const p=this.puestos.get(`${t.nombre} ${claveDe(t,f)}`),v=p?p.nueva:f;if(v&&v[columna]===id)await this.cambia(t,v,{[columna]:null});
  }
 }
 /** A notice for a person, saved in this same step. The site gives it with avisar(), which gives each one once. */
 avisa(a:AvisoConLlave){this.avisos.push(a);}

 private escribe(t:Tabla){if(t.copia||t.fuera)throw new Error(`datos: ${t.nombre} is a copy: it is only read`);}
 private async revisa(t:Tabla,vieja:Fila|null,f:Fila):Promise<void>{
  for(const [k,g] of Object.entries(t.generadas??{}))f[k]=g(f);
  for(const [k,c] of Object.entries(t.columnas))if(!c.nula&&f[k]==null)throw new Falla('23502',`null value in column "${k}" of relation "${t.alla??t.nombre}" violates not-null constraint`);
  const bad=t.revisa?.(f);if(bad)throw new Falla('23514',`new row for relation "${t.alla??t.nombre}" violates check constraint "${bad}"`);
  for(const r of t.relaciones??[]){
   if(!r.uno||!r.llave||f[r.aqui]==null||(vieja&&vieja[r.aqui]===f[r.aqui]))continue;
   const parent=this.busca(r.tabla);if(!parent||parent.fuera)continue;
   if([...this.puestos.values()].some(p=>p.t===parent&&p.nueva?.[r.alla]===f[r.aqui]))continue;
   const v=guarda(columnaDe(parent,r.alla).tipo,f[r.aqui]);
   // Its own row may have changed in this step, but it is there: only that is asked.
   if(!await this.hay(parent,r.alla,v))throw new Falla('23503',`insert or update on table "${t.nombre}" violates foreign key constraint "${r.llave}"`,{details:this.calla?`Key is not present in table "${r.tabla}".`:`Key (${r.aqui})=(${String(f[r.aqui])}) is not present in table "${r.tabla}".`});
  }
 }
 private async hay(t:Tabla,columna:string,v:unknown):Promise<boolean>{
  const mine=[...this.puestos.values()].filter(p=>p.t===t&&guarda(columnaDe(t,columna).tipo,(p.vieja??p.nueva)![columna])===v);if(mine.length)return mine.some(p=>p.nueva);
  const sql=`select json_group_array(json(x)) j from(select json_array(1) x from ${t.en} where ${columna}=?1 limit 1)`,{results:[r]}=await this.e.db.prepare(sql).bind(v).all<{j:string}>(),dio=r?.j??'[]';
  this.leidas.push({sql,valores:[v],dio});return dio!=='[]';
 }
 private async pone(t:Tabla,vieja:Fila|null,nueva:Fila|null):Promise<Fila>{
  const clave=claveDe(t,(nueva??vieja)!),k=`${t.nombre} ${clave}`,before=this.puestos.get(k);
  if(before&&!vieja&&before.nueva)throw this.repetida(t,t.clave,nueva!);
  this.puestos.set(k,{t,clave,vieja:before?before.vieja:vieja,nueva});
  if(nueva&&vieja){const r=this.refs.get(vieja);if(r)this.refs.set(nueva,Object.fromEntries(Object.entries(r).filter(([c])=>JSON.stringify(nueva[c])===JSON.stringify(vieja[c]))));}
  if(t.despues)await t.despues(vieja,nueva,this);
  return nueva??vieja!;
 }
 /** Refuses a row whose key is already there. For a rule of `antes` that would be broken at the same time: Postgres names the key first. */
 async llaveLibre(t:Tabla,f:Fila):Promise<void>{
  if((await this.filas(t,Object.fromEntries(t.clave.map(c=>[c,f[c]])))).length)throw this.repetida(t,t.clave,f);
 }
 /** Whether another area already has this key in the table that they share: here, or in Supabase. It could never get in there. */
 async deOtra(t:Tabla,clave:Fila):Promise<boolean>{
  if(!t.parte)return false;const vals=t.clave.map(k=>guarda(columnaDe(t,k).tipo,clave[k]));
  // All of them in one reading: the operations of a change do not grow with each area.
  const otras=hermanas(t),mismas=t.clave.map((k,i)=>`t.${k}=?${i+1}`).join(' and ');
  if(otras.length&&(await this.lee(otras.map(x=>x.en),['si'],`select 1 c0 where ${otras.map(x=>`exists(select 1 from ${x.en} t where ${mismas})`).join(' or ')}`,...vals)).length)return true;
  const q=new URLSearchParams({select:t.clave.join(','),...Object.fromEntries(t.clave.map((k,i)=>[k,`eq.${String(vals[i])}`]))}),ruta=`${t.alla??t.nombre}?${q}`;if(!(await this.fuera.lee(ruta)).length)return false;
  // It is there: ours, that the mirror has just taken, or of another one.
  const i=t.parte.indexOf('=');return !(await this.fuera.lee(`${ruta}&${new URLSearchParams([[t.parte.slice(0,i),t.parte.slice(i+1)]])}`)).length;
 }
 private repetida(t:Tabla,cols:readonly string[],f:Fila|null){
  const name=cols.every(c=>t.clave.includes(c))&&cols.length===t.clave.length?t.pk??`${t.nombre}_pkey`:Object.entries(t.unicas??{}).find(([,c])=>c.length===cols.length&&c.every(x=>cols.includes(x)))?.[0]??`${t.nombre}_${cols.join('_')}_key`;
  return new Falla('23505',`duplicate key value violates unique constraint "${name}"`,{details:f&&!this.calla?`Key (${cols.join(', ')})=(${cols.map(c=>String(f[c])).join(', ')}) already exists.`:null});
 }

 /** Whether what was read is still so. A "no" decided over something that changed meanwhile is not a "no": the same request, sent twice at once, gets the answer of the first. */
 async sigueIgual():Promise<boolean>{
  if(!this.leidas.length)return true;const db=this.e.db,r=await db.batch<{x:number}>(this.leidas.map(l=>db.prepare(`select (${l.sql}) is ?${l.valores.length+1} x`).bind(...l.valores,l.dio)));return r.every(x=>x.results[0]?.x===1);
 }
 get vacio(){return !this.puestos.size&&!this.avisos.length;}
 get cambiadas(){return [...this.puestos.values()];}
 /** All or nothing. False: something that was read has changed, and it has to be decided again. */
 async guarda():Promise<boolean>{
  if(this.vacio)return true;
  const db=this.e.db,sellos:Nuevo[]=[],sobras:string[]=[],tablas=new Map<Tabla,{nuevas:unknown[][];cambios:unknown[][];fuera:unknown[][]}>(),espejo:string[][]=[];
  for(const p of this.puestos.values()){
   if(!p.vieja&&!p.nueva)continue;
   const g=tablas.get(p.t)??{nuevas:[],cambios:[],fuera:[]};tablas.set(p.t,g);
   const mine=p.nueva?this.refs.get(p.nueva)??{}:{},old=p.vieja?this.refs.get(p.vieja)??{}:{};
   for(const [c,ref] of Object.entries(old))if(mine[c]!==ref)sobras.push(ref);
   espejo.push([p.t.nombre,JSON.stringify(Object.fromEntries(p.t.clave.map(c=>[c,(p.nueva??p.vieja)![c]])))]);
   const key=p.t.clave.map(c=>guarda(p.t.columnas[c]!.tipo,(p.nueva??p.vieja)![c]));
   if(!p.nueva){g.fuera.push(key);continue;}
   const row:unknown[]=[];
   for(const [c,{tipo}] of Object.entries(p.t.columnas)){
    const v=p.nueva[c];if(!p.t.selladas?.includes(c)){row.push(guarda(tipo,v));continue;}
    let ref:string|null=null;if(v!=null){ref=mine[c]??null;if(!ref){ref=crypto.randomUUID();sellos.push({ref,tabla:p.t.nombre,columna:c,fila:p.clave,tipo,valor:v});}}row.push(ref);
    if(p.t.huellas?.includes(c))row.push(v==null?null:await huellaDe(String(v)));
   }
   (p.vieja?g.cambios:g.nuevas).push(row);
  }
  const avisos:string[][]=[];
  for(const a of this.avisos){const id=a.id??await idDeAviso(`${a.llave}:${a.user_id}`),ref=crypto.randomUUID();avisos.push([id,ref]);sellos.push({ref,tabla:'datos_avisos',columna:'cuerpo',fila:JSON.stringify([id]),tipo:'json',valor:{...a,id}});}
  if(sellos.length)await guardaSellos(caja(this.e),sellos,this.ms);

  const all:D1Statement[]=[db.prepare("insert into datos_choque(x) select 0 where not exists(select 1 from datos_areas where area=?1 and estado='d1')").bind(this.area)];
  const how:(null|{t:Tabla;filas:Fila[]})[]=[null],add=(s:D1Statement,h:(typeof how)[number]=null)=>{all.push(s);how.push(h);};
  for(const l of this.leidas)add(db.prepare(`insert into datos_choque(x) select 1 where(${l.sql}) is not ?${l.valores.length+1}`).bind(...l.valores,l.dio));
  const json=(x:unknown)=>{const s=JSON.stringify(x);if(s.length>1_900_000)throw new NoSabe('that many rows in one step');return s;},at=(i:number)=>`value->>'$[${i}]'`;
  for(const [t,g] of tablas){
   const cols=Object.keys(t.columnas).flatMap(c=>t.huellas?.includes(c)?[c,`${c}_h`]:[c]),filas=[...this.puestos.values()].filter(p=>p.t===t&&p.nueva).map(p=>p.nueva!);
   if(g.fuera.length)add(db.prepare(`delete from ${t.en} where (${t.clave.join(',')}) in(select ${t.clave.map((_,i)=>at(i)).join(',')} from json_each(?1))`).bind(json(g.fuera)));
   if(g.cambios.length)add(db.prepare(`update ${t.en} set ${cols.map((c,i)=>t.clave.includes(c)?'':`${c}=j.${at(i)}`).filter(Boolean).join(',')} from json_each(?1) j where ${t.clave.map(c=>`${t.en}.${c}=j.${at(cols.indexOf(c))}`).join(' and ')}`).bind(json(g.cambios)),{t,filas});
   if(g.nuevas.length)add(db.prepare(`insert into ${t.en}(${cols.join(',')}) select ${cols.map((_,i)=>at(i)).join(',')} from json_each(?1)`).bind(json(g.nuevas)),{t,filas});
  }
  // After every row of the step is written.
  for(const t of tablas.keys()){
   const x=t.total?.([...this.puestos.values()].filter(p=>p.t===t).map(p=>[p.vieja,p.nueva] as const),this);if(!x)continue;
   add(db.prepare(x.sql).bind(...x.valores));for(const k of x.claves)espejo.push([x.en,JSON.stringify(k)]);
  }
  if(espejo.length){
   // One number for every change of this base: a row that is sent twice, or late, never goes back (datos_versiones, 987).
   add(db.prepare("insert into datos_numeros(tabla,n) values('espejo',1) on conflict(tabla) do update set n=n+1"));
   add(db.prepare(`insert into datos_espejo(tabla,clave,v,at,de) select ${at(0)},${at(1)},(select n from datos_numeros where tabla='espejo'),?2,?3 from json_each(?1) where 1 on conflict(tabla,clave) do update set v=excluded.v,at=excluded.at,intentos=0,de=coalesce(excluded.de,de)`).bind(json(espejo),this.ms,this.persona));
  }
  if(sobras.length)add(db.prepare('insert or ignore into datos_sobras(ref,at) select value,?2 from json_each(?1)').bind(json(sobras),this.ms));
  if(avisos.length)add(db.prepare(`insert or ignore into datos_avisos(id,cuerpo,at) select ${at(0)},${at(1)},?2 from json_each(?1)`).bind(json(avisos),this.ms));
  try{await db.batch(all);return true;}
  catch(e){
   const m=e instanceof Error?e.message:String(e);
   if(/lo_leido_cambio/.test(m)){const {results}=await db.prepare('select estado from datos_areas where area=?1').bind(this.area).all<{estado:string}>();if(results[0]?.estado!=='d1')throw new Detenida();return false;}
   const u=/UNIQUE constraint failed: ([\w., ]+)/.exec(m);
   if(u){const cols=u[1]!.trim().split(/,\s*/).map(x=>x.split('.')),t=[...tablas.keys()].find(x=>x.en===cols[0]![0]);
    if(t){const names=cols.map(c=>c[1]!.replace(/_h$/,x=>t.huellas?.includes(c[1]!.slice(0,-2))?'':x)),h=how.find(x=>x?.t===t),f=h?.filas.length===1?h.filas[0]!:null,nuevas=tablas.get(t)!.nuevas,all=Object.keys(t.columnas).flatMap(c=>t.huellas?.includes(c)?[c,`${c}_h`]:[c]);
     // Two keys at once: as Postgres, the one of the table is named first.
     const {results}=nuevas.length&&!names.every(n=>t.clave.includes(n))?await db.prepare(`select 1 from json_each(?1) j join ${t.en} t on ${t.clave.map(c=>`t.${c}=j.${at(all.indexOf(c))}`).join(' and ')} limit 1`).bind(json(nuevas)).all():{results:[]};
     throw this.repetida(t,results.length?t.clave:names,f);}}
   throw e;
  }
 }
}

/** Decides as many times as it takes: another one may have been first. */
export async function decide<T>(e:Entorno,area:string,quien:Quien,busca:(n:string)=>Tabla|undefined,work:(c:Cambio)=>Promise<T>):Promise<{dio:T;c:Cambio;veces:number}>{
 for(let n=1;;n++){
  // Nothing that was asked of Supabase is kept from one time to the next one: it may be what changed.
  const fuera=memoria(e),sabe=new Map<Tabla,Fila>();let c:Cambio,dio:T|undefined,no:unknown;
  for(;;){
   c=new Cambio(e,area,{...quien,sabe},(e.ahora??Date.now)(),busca,fuera);dio=undefined;no=null;
   try{
    // Which of the two tables of a name the relations mean: read as part of the decision, so that a change of state decides again.
    if(DUENNAS.length){const aqui=new Set((await c.lee(['datos_areas'],['area'],AQUI,JSON.stringify(DUENNAS))).map(x=>String(x.area))),mio=c;c.busca=buscaCon(aqui);
     // Who manages a place is then read as part of the decision, not asked of Supabase.
     if(aqui.has(areaDeTabla('dir_places')!))c.fuera={...fuera,negocios:negociosDe((t,cols,sql,...v)=>mio.lee([t].flat(),cols,sql,...v),ids=>mio.filas(historial,{sql:DE_ESTOS,valores:[JSON.stringify(ids)]}))};}
    dio=await work(c);
   }catch(x){no=x;}
   const t=no instanceof Falta?no.tabla as Tabla:null;if(!t?.sabe||sabe.has(t))break;sabe.set(t,await t.sabe(fuera,quien));
  }
  if(no!==null){if(!(no instanceof Falla)||no instanceof NoSabe||no instanceof Detenida||await c.sigueIgual())throw no;}
  else if(await c.guarda())return {dio:dio as T,c,veces:n};
  if(n>=VECES)throw new Detenida('Too many changes of the same at once. Try again.');
  await new Promise(r=>setTimeout(r,Math.random()*Math.min(ESPERA_MAX_MS,ESPERA_MS*n)));
 }
}
