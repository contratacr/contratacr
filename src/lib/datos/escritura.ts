import type {Cambio} from './decidir';
import {Falla,NoSabe} from './errores';
import {columnaDe,deRegla,puede,reglaDe,sabe,sola,Valores} from './filtros';
import {donde,type Contextos} from './lectura';
import type {Consulta} from './peticion';
import type {Fila,Regla,Tabla} from './tipos';
import {compara,guarda,leeCuerpo,valorDe} from './valores';

// insert, update, upsert and delete of the API, decided as any other change (decidir.ts).

const esFila=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
/** Whether a row, that may not be saved yet, is one of those that a rule allows; null, as in Postgres, is not. The same as deRegla (filtros.ts), over what the row will be. */
async function cumple(c:Cambio,t:Tabla,r:Regla,f:Fila):Promise<boolean|null>{
 if(typeof r==='boolean')return r;sola(r);
 const es=(k:string,s:string,v:unknown):boolean|null=>{
  const col=columnaDe(t,k),x=guarda(col.tipo,f[k]);if(t.selladas?.includes(k))throw new NoSabe('a rule over something encrypted');if(s==='nula')return x===null;if(s==='llena')return x!==null;if(x===null||v==null)return null;
  if(s==='en')return (v as unknown[]).some(y=>guarda(col.tipo,valorDe(col,y))===x);const y=guarda(col.tipo,valorDe(col,v));if(s==='=')return x===y;if(s==='<>')return x!==y;
  if(['texto','json','lista'].includes(col.tipo))throw new NoSabe(`the rule ${s} over ${t.nombre}.${k}`);const d=compara(col.tipo,x,y);return s==='<'?d<0:s==='<='?d<=0:s==='>'?d>0:d>=0;};
 const y=(all:(boolean|null)[])=>all.includes(false)?false:all.includes(null)?null:true;
 if('$y' in r)return y(await Promise.all((r.$y as Regla[]).map(x=>cumple(c,t,x,f))));if('$no' in r){const x=await cumple(c,t,r.$no as Regla,f);return x===null?null:!x;}
 if('$o' in r){const all=await Promise.all((r.$o as Regla[]).map(x=>cumple(c,t,x,f)));return all.includes(true)?true:all.includes(null)?null:false;}
 if('$es' in r){const [k,s,v]=r.$es as [string,string,unknown];return es(k,s,v);}
 if('$hay' in r){
  const {tabla,une,y:mas=true,libre}=r.$hay as {tabla:string;une:Record<string,string>;y?:Regla;libre?:true},p=new Valores(),child=c.busca(tabla);if(!child||child.fuera||c.busca(tabla)?.copia)throw new NoSabe(`a rule that looks at ${tabla}`);const read=new Set([child.en]);
  const w=Object.entries(une).map(([k,x])=>f[x]==null?'0':`h0.${k}=${p.pone(guarda(columnaDe(child,k).tipo,f[x]))}`),more=deRegla(child,'h0',{$y:[mas,reglaDe(child,c.quien,libre,...Object.keys(une))]},{p,quien:c.quien,busca:c.busca,toca:x=>{read.add(x.en);}});
  return (await c.lee([...read],['hay'],`select exists(select 1 from ${child.en} h0 where ${[...w,...more?[more]:[]].join(' and ')}) c0`,...p.v))[0]!.hay===1;
 }
 const all=Object.entries(r);return all.length?y(all.map(([k,v])=>es(k,'=',v))):false;
}
const cabe=async(c:Cambio,t:Tabla,r:Regla,f:Fila)=>await cumple(c,t,r,f)===true;
/** Whether who asks will see the row as it will be. Postgres asks for it whenever the change also reads: it has a filter, or gives back what it saved. */
export const laVe=async(c:Cambio,t:Tabla,f:Fila)=>c.quien.rol==='service_role'||cabe(c,t,t.lee?.(c.quien,sabe(t,c.quien))??false,f);
const regla=(c:Cambio,t:Tabla,que:'insert'|'update'|'delete'):Regla=>c.quien.rol==='service_role'?true:t.escribe?.(c.quien,que,sabe(t,c.quien))??false;
export const fuera=(t:Tabla)=>new Falla('42501',`new row violates row-level security policy for table "${t.nombre}"`);

export type Escrito={filas:Fila[];nuevas:number};
export async function escribe(c:Cambio,t:Tabla,metodo:string,q:Consulta,cuerpo:string|null,contexto:(p:Valores)=>Contextos):Promise<Escrito>{
 if(t.copia)throw new NoSabe(`writing ${t.nombre}, that is a copy`);
 if(metodo==='POST')return mete(c,t,q,leeCuerpo(cuerpo,'null'));
 if(metodo!=='PATCH'&&metodo!=='DELETE')throw new NoSabe(metodo);
 if(q.tope!==null||q.desde||q.orden.length)throw new NoSabe('a change with an order or a limit');
 const que=metodo==='PATCH'?'update':'delete',r=regla(c,t,que),patch=metodo==='PATCH'?leeCuerpo(cuerpo,'null'):null;
 if(metodo==='PATCH'&&!esFila(patch))throw new Falla('PGRST102','Empty or invalid json',{status:400});
 if(metodo==='PATCH')for(const k of Object.keys(patch as Fila))if(!Object.hasOwn(t.columnas,k))throw new Falla('PGRST204',`Could not find the '${k}' column of '${t.nombre}' in the schema cache`,{status:400});
 puede(t,c.quien,que,...metodo==='PATCH'?Object.keys(patch as Fila):[]);if(q.filtros.length||q.devuelve)puede(t,c.quien,'select');
 if(r===false)return {filas:[],nuevas:0};
 // Whoever changes has to see it too, as with the policies of Postgres.
 const p=new Valores(),x=contexto(p),own=deRegla(t,'t',r,x),reads=q.filtros.length>0||q.devuelve,where=[own&&`(${own})`,reads&&donde(t,'t',q.filtros,q.campos,x,{n:0})].filter(Boolean).join(' and ')||'1';
 const rows=await c.filas(t,{sql:where,valores:p.v}),out:Fila[]=[];
 if(metodo==='DELETE'){for(const f of rows)await c.borra(t,f);return {filas:rows,nuevas:0};}
 if(!Object.keys(patch as Fila).length)return {filas:[],nuevas:0};
 for(const f of rows){const n=await c.cambia(t,f,patch as Fila);if(!await cabe(c,t,r,n)||(reads&&!await laVe(c,t,n)))throw fuera(t);out.push(n);}
 return {filas:out,nuevas:0};
}

/** The row that was asked for, with what the table puts, only to look at its rule: nothing is numbered, saved nor run. */
const propuesta=(c:Cambio,t:Tabla,d:Fila):Fila=>{const f:Fila={};for(const [k,col] of Object.entries(t.columnas))f[k]=d[k]!==undefined?valorDe(col,d[k]):t.pone&&Object.hasOwn(t.pone,k)?t.pone[k]!({ahora:c.ahora,fila:f}):null;return f;};

async function mete(c:Cambio,t:Tabla,q:Consulta,body:unknown):Promise<Escrito>{
 const many=Array.isArray(body),rows=many?body:[body];if(!rows.every(esFila))throw new Falla('PGRST102','Empty or invalid json',{status:400});
 if(!rows.length)return {filas:[],nuevas:0};
 const keys=q.columnas??Object.keys(rows[0]!);
 if(!q.columnas&&many&&rows.some(r=>Object.keys(r).length!==keys.length||!keys.every(k=>Object.hasOwn(r,k))))throw new Falla('PGRST102','All object keys must match',{status:400});
 for(const k of keys)if(!Object.hasOwn(t.columnas,k))throw new Falla('PGRST204',`Could not find the '${k}' column of '${t.nombre}' in the schema cache`,{status:400});
 puede(t,c.quien,'insert',...keys);if(q.repetidas){puede(t,c.quien,'select',...q.conflicto??t.clave);if(q.repetidas==='junta')puede(t,c.quien,'update',...keys);}
 // With `columns`, what a row does not say is null, not what the table puts; unless it is asked for (missing=default).
 const datos=rows.map(r=>Object.fromEntries(keys.filter(k=>Object.hasOwn(r,k)||!q.faltanComoSuyas).map(k=>[k,r[k]??null])));
 const nueva=regla(c,t,'insert'),out:Fila[]=[];let n=0;
 const mete1=async(d:Fila)=>{const f=await c.inserta(t,d);if(!await cabe(c,t,nueva,f)||(q.repetidas&&!await laVe(c,t,f)))throw fuera(t);n++;out.push(f);};
 if(nueva===false)throw fuera(t);
 if(!q.repetidas){for(const d of datos)await mete1(d);return {filas:out,nuevas:n};}
 const by=q.conflicto??[...t.clave],same=(a:readonly string[])=>a.length===by.length&&a.every(k=>by.includes(k));
 if(!same(t.clave)&&!Object.values(t.unicas??{}).some(same))throw new Falla('42P10','there is no unique or exclusion constraint matching the ON CONFLICT specification');
 if(by.some(k=>t.selladas?.includes(k)))throw new NoSabe('an upsert by something encrypted');
 const tipos=by.map(k=>columnaDe(t,k).tipo),claves=datos.map(d=>by.map((k,i)=>guarda(tipos[i]!,Object.hasOwn(d,k)?valorDe(columnaDe(t,k),d[k]):t.pone&&Object.hasOwn(t.pone,k)?t.pone[k]!({ahora:c.ahora,fila:d}):null)));
 const there=await c.filas(t,{desde:`json_each(?1) j cross join ${t.en} t`,sql:by.map((k,i)=>`t.${k}=j.value->>'$[${i}]'`).join(' and '),valores:[JSON.stringify([...new Set(claves.map(k=>JSON.stringify(k)))].map(k=>JSON.parse(k)))]});
 const known=new Map(there.map(f=>[JSON.stringify(by.map((k,i)=>guarda(tipos[i]!,f[k]))),f])),done=new Set<string>(),cambia=regla(c,t,'update');
 for(const [i,d] of datos.entries()){
  const k=JSON.stringify(claves[i]),old=claves[i]!.includes(null)?undefined:known.get(k);
  if(done.has(k)&&!claves[i]!.includes(null)){if(q.repetidas==='ignora')continue;throw new Falla('21000','ON CONFLICT DO UPDATE command cannot affect row a second time',{hint:'Ensure that no rows proposed for insertion within the same command have duplicate constrained values.'});}
  done.add(k);
  if(!old){await mete1(d);continue;}
  // A row of somebody else: the new one is asked first, as Postgres does before it looks for a conflict. Without this, the answer would tell whether the other one has it.
  const ajena=!await laVe(c,t,old)||!await cabe(c,t,cambia,old);
  if(ajena&&!await cabe(c,t,nueva,propuesta(c,t,d)))throw fuera(t);
  if(q.repetidas==='ignora')continue;
  // The row that is already there is not one this person may change: Postgres says which of its two expressions refused.
  if(ajena)throw new Falla('42501',`new row violates row-level security policy (USING expression) for table "${t.nombre}"`);
  const f=await c.cambia(t,old,d);if(!await cabe(c,t,cambia,f)||!await laVe(c,t,f))throw fuera(t);out.push(f);
 }
 return {filas:out,nuevas:n};
}
