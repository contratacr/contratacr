import type {Cambio} from './decidir';
import {Falla,NoSabe} from './errores';
import {columnaDe,deRegla,Valores} from './filtros';
import {donde,type Contextos} from './lectura';
import type {Consulta} from './peticion';
import type {Fila,Tabla} from './tipos';
import {guarda,valor} from './valores';

// insert, update, upsert and delete of the API, decided as any other change (decidir.ts).

const cuerpoDe=(s:string|null):unknown=>{try{return JSON.parse(s||'null');}catch{throw new Falla('PGRST102','Empty or invalid json',{status:400});}};
const esFila=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
/** Whether a row is one of those that a rule allows. */
const cabe=(t:Tabla,r:boolean|Fila,f:Fila)=>r===true||(r!==false&&Object.keys(r).length>0&&Object.entries(r).every(([k,v])=>v!=null&&guarda(columnaDe(t,k).tipo,f[k])===guarda(columnaDe(t,k).tipo,v)));
const regla=(c:Cambio,t:Tabla,que:'insert'|'update'|'delete'):boolean|Fila=>c.quien.rol==='service_role'?true:t.escribe?.(c.quien,que)??false;
const fuera=(t:Tabla)=>new Falla('42501',`new row violates row-level security policy for table "${t.nombre}"`);

export type Escrito={filas:Fila[];nuevas:number};
export async function escribe(c:Cambio,t:Tabla,metodo:string,q:Consulta,cuerpo:string|null,contexto:(p:Valores)=>Contextos):Promise<Escrito>{
 if(t.copia)throw new NoSabe(`writing ${t.nombre}, that is a copy`);
 if(t.negado&&c.quien.rol!=='service_role')throw new Falla('42501',`permission denied for table ${t.nombre}`);
 if(metodo==='POST')return mete(c,t,q,cuerpoDe(cuerpo));
 if(metodo!=='PATCH'&&metodo!=='DELETE')throw new NoSabe(metodo);
 if(q.tope!==null||q.desde||q.orden.length)throw new NoSabe('a change with an order or a limit');
 const que=metodo==='PATCH'?'update':'delete',r=regla(c,t,que),patch=metodo==='PATCH'?cuerpoDe(cuerpo):null;
 if(metodo==='PATCH'&&!esFila(patch))throw new Falla('PGRST102','Empty or invalid json',{status:400});
 if(r===false)return {filas:[],nuevas:0};
 // Whoever changes has to see it too, as with the policies of Postgres.
 const p=new Valores(),x=contexto(p),own=deRegla(t,'t',r,p),where=[own&&`(${own})`,donde(t,'t',q.filtros,q.campos,x,{n:0})].filter(Boolean).join(' and ')||'1';
 const rows=await c.filas(t,{sql:where,valores:p.v}),out:Fila[]=[];
 if(metodo==='DELETE'){for(const f of rows)await c.borra(t,f);return {filas:rows,nuevas:0};}
 if(!Object.keys(patch as Fila).length)return {filas:[],nuevas:0};
 for(const f of rows){const n=await c.cambia(t,f,patch as Fila);if(!cabe(t,r,n))throw fuera(t);out.push(n);}
 return {filas:out,nuevas:0};
}

async function mete(c:Cambio,t:Tabla,q:Consulta,body:unknown):Promise<Escrito>{
 const many=Array.isArray(body),rows=many?body:[body];if(!rows.every(esFila))throw new Falla('PGRST102','Empty or invalid json',{status:400});
 if(!rows.length)return {filas:[],nuevas:0};
 const keys=q.columnas??Object.keys(rows[0]!);
 if(!q.columnas&&many&&rows.some(r=>Object.keys(r).length!==keys.length||!keys.every(k=>Object.hasOwn(r,k))))throw new Falla('PGRST102','All object keys must match',{status:400});
 for(const k of keys)if(!Object.hasOwn(t.columnas,k))throw new Falla('PGRST204',`Could not find the '${k}' column of '${t.nombre}' in the schema cache`,{status:400});
 // With `columns`, what a row does not say is null, not what the table puts; unless it is asked for (missing=default).
 const datos=rows.map(r=>Object.fromEntries(keys.filter(k=>Object.hasOwn(r,k)||!q.faltanComoSuyas).map(k=>[k,r[k]??null])));
 const nueva=regla(c,t,'insert'),out:Fila[]=[];let n=0;
 const mete1=async(d:Fila)=>{const f=await c.inserta(t,d);if(!cabe(t,nueva,f))throw fuera(t);n++;out.push(f);};
 if(nueva===false)throw fuera(t);
 if(!q.repetidas){for(const d of datos)await mete1(d);return {filas:out,nuevas:n};}
 const by=q.conflicto??[...t.clave],same=(a:readonly string[])=>a.length===by.length&&a.every(k=>by.includes(k));
 if(!same(t.clave)&&!Object.values(t.unicas??{}).some(same))throw new Falla('42P10','there is no unique or exclusion constraint matching the ON CONFLICT specification');
 if(by.some(k=>t.selladas?.includes(k)))throw new NoSabe('an upsert by something encrypted');
 const tipos=by.map(k=>columnaDe(t,k).tipo),claves=datos.map(d=>by.map((k,i)=>guarda(tipos[i]!,Object.hasOwn(d,k)?valor(tipos[i]!,d[k]):null)));
 const there=await c.filas(t,{desde:`json_each(?1) j cross join ${t.en} t`,sql:by.map((k,i)=>`t.${k}=j.value->>'$[${i}]'`).join(' and '),valores:[JSON.stringify([...new Set(claves.map(k=>JSON.stringify(k)))].map(k=>JSON.parse(k)))]});
 const known=new Map(there.map(f=>[JSON.stringify(by.map((k,i)=>guarda(tipos[i]!,f[k]))),f])),done=new Set<string>(),cambia=regla(c,t,'update');
 for(const [i,d] of datos.entries()){
  const k=JSON.stringify(claves[i]),old=claves[i]!.includes(null)?undefined:known.get(k);
  if(done.has(k)&&!claves[i]!.includes(null)){if(q.repetidas==='ignora')continue;throw new Falla('21000','ON CONFLICT DO UPDATE command cannot affect row a second time',{hint:'Ensure that no rows proposed for insertion within the same command have duplicate constrained values.'});}
  done.add(k);
  if(!old){await mete1(d);continue;}
  if(q.repetidas==='ignora')continue;
  if(!cabe(t,cambia,old))throw fuera(t);
  const f=await c.cambia(t,old,d);if(!cabe(t,cambia,f))throw fuera(t);out.push(f);
 }
 return {filas:out,nuevas:n};
}
