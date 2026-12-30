import {openText,sealText,type Keys} from '../contact/seal';
import type {D1Database} from '../directory/d1/read';
import {Detenida} from './errores';
import type {Sellado} from './lectura';
import {guarda,saca} from './valores';
import type {Tipo} from './tipos';

// What goes encrypted in the other base. A step of D1 does not reach two bases, so the order is fixed: first the encrypted text, with a new `ref`; then, in one step, the row that names it.
// Cut in between, what is left is a text that no row names: nobody reads it, and a minute later limpia() deletes it.

export type Caja={db:D1Database;claves:Keys};
export const caja=(e:{contacto?:D1Database;claves?:Keys|null}):Caja=>{if(!e.contacto||!e.claves)throw new Detenida('The encrypted base is not available');return {db:e.contacto,claves:e.claves};};
const de=(tabla:string,columna:string)=>`datos:${tabla}.${columna}`;
/** The mark by which a code is found. Only for random codes (Tabla.huellas). */
export async function huellaDe(v:string):Promise<string>{return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))].map(b=>b.toString(16).padStart(2,'0')).join('');}

export type Nuevo={ref:string;tabla:string;columna:string;fila:string;tipo:Tipo;valor:unknown};
const MAX_MS=60_000;
/** 1 of 2. `vigente` stays at 0 until limpia() sees its row. */
export async function guardaSellos(c:Caja,all:readonly Nuevo[],at:number):Promise<void>{
 if(!all.length)return;
 const rows=await Promise.all(all.map(async n=>{const {key,sealed}=await sealText(c.claves,de(n.tabla,n.columna),n.ref,n.fila,String(guarda(n.tipo,n.valor)));return [n.ref,n.tabla,n.columna,n.fila,key,sealed];}));
 await c.db.prepare("insert into datos_sellados(ref,tabla,columna,fila,key,sealed,vigente,at) select value->>'$[0]',value->>'$[1]',value->>'$[2]',value->>'$[3]',value->>'$[4]',value->>'$[5]',0,?2 from json_each(?1)").bind(JSON.stringify(rows),at).run();
}
/** Puts each value in its place. One that is missing stops the answer: never an empty value instead of a phone. */
export async function abre(c:()=>Caja,all:readonly Sellado[]):Promise<void>{
 if(!all.length)return;
 const {db,claves}=c(),{results}=await db.prepare('select ref,key,sealed from datos_sellados where ref in(select value from json_each(?1))').bind(JSON.stringify([...new Set(all.map(s=>s.ref))])).all<{ref:string;key:string;sealed:string}>();
 const found=new Map(results.map(r=>[r.ref,r]));
 await Promise.all(all.map(async s=>{const r=found.get(s.ref);if(!r)throw new Detenida('Something encrypted is missing');s.en[s.k]=saca(s.tipo,await openText(claves,de(s.tabla,s.columna),s.ref,s.clave,r.key,r.sealed));}));
}
/** `nombra`: which of these refs a row still names. */
export async function limpia(db:D1Database,c:Caja,at:number,nombra:(all:{ref:string;tabla:string;columna:string;fila:string}[])=>Promise<Set<string>>,vueltas=20):Promise<number>{
 const {results:loose}=await c.db.prepare('select ref,tabla,columna,fila from datos_sellados where vigente=0 and at<?1 order by at limit 500').bind(at-MAX_MS).all<{ref:string;tabla:string;columna:string;fila:string}>();
 let n=0;
 if(loose.length){
  const used=await nombra(loose),yes=loose.filter(l=>used.has(l.ref)).map(l=>l.ref),no=loose.filter(l=>!used.has(l.ref)).map(l=>l.ref);n+=no.length;
  await c.db.batch([c.db.prepare('update datos_sellados set vigente=1 where ref in(select value from json_each(?1))').bind(JSON.stringify(yes)),c.db.prepare('delete from datos_sellados where vigente=0 and ref in(select value from json_each(?1))').bind(JSON.stringify(no))]);
 }
 const {results:old}=await db.prepare('select ref from datos_sobras where at<?1 order by at limit 500').bind(at-MAX_MS).all<{ref:string}>();
 if(old.length){const refs=JSON.stringify(old.map(o=>o.ref));n+=old.length;
  await c.db.prepare('delete from datos_sellados where ref in(select value from json_each(?1))').bind(refs).run();await db.prepare('delete from datos_sobras where ref in(select value from json_each(?1))').bind(refs).run();}
 // An area that went back leaves many at once.
 return old.length===500&&vueltas>1?n+await limpia(db,c,at,nombra,vueltas-1):n;
}
