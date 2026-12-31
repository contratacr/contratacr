import {Falla,Falta,NoSabe} from './errores';
import type {Filtro} from './peticion';
import type {Fila,Permisos,Quien,Regla,Tabla} from './tipos';
import {guarda,listaDe,valor} from './valores';

// A filter of the API as a condition of SQLite. Every value is a parameter; the names come from the definition of the table, never from the request.

/** D1 takes 100 values in a statement. */
export class Valores{
 readonly v:unknown[]=[];private otros=0;
 /** A name for one more table of this question. */
 alias():string{if(this.otros>20)throw new NoSabe('rules that look at each other');return `h${++this.otros}`;}
 pone(x:unknown):string{this.v.push(x);if(this.v.length>100)throw new NoSabe('more than 100 values in one question');return `?${this.v.length}`;}
}
/** `toca`: each table that is read. */
export type Contexto={p:Valores;huella:(v:string)=>string;quien:Quien;busca:(nombre:string)=>Tabla|undefined;toca:(t:Tabla)=>void};
const de=(o:object,k:string)=>Object.hasOwn(o,k);
export const columnaDe=(t:Tabla,c:string)=>{if(!de(t.columnas,c))throw new Falla('42703',`column ${t.nombre}.${c} does not exist`);return t.columnas[c]!;};
/** Whether this one may touch these columns of a table, as the GRANT of Postgres: with one that may not, the whole request is refused. Without columns: any of them. */
export function puede(t:Tabla,q:Quien,que:keyof Permisos,...cols:string[]):void{
 const p=t.permisos?.[q.rol],mine=p?p[que]:q.rol==='service_role';
 if(mine===true||(mine&&(cols.length?cols.every(c=>mine.includes(c)):mine.length)))return;
 throw new Falla('42501',`permission denied for table ${t.alla??t.nombre}`);
}
/** `'$."a"[0]'`: only letters, digits, - and _ arrive here (peticion.ts). */
const ruta=(c:readonly string[])=>`'$${c.map(x=>x.replace(/^->>?/,'')).map(x=>/^\d+$/.test(x)?`[${x}]`:`."${x}"`).join('')}'`;
/** What `->>` gives in Postgres: always text. */
export const comoTexto=(e:string,r:string)=>`(case json_type(${e},${r}) when 'true' then 'true' when 'false' then 'false' when 'null' then null else cast(${e}->>${r} as text) end)`;
export const comoJson=(e:string,r:string)=>`(${e}->${r})`;
export const rutaDe=ruta;

/** Upper case of Spanish; SQLite only knows the one of English. */
const TILDES=[...'ÁÉÍÓÚÜÑ'];
const minusculas=(e:string)=>`lower(${TILDES.reduce((s,c)=>`replace(${s},'${c}','${c.toLowerCase()}')`,e)})`;
/** `like` without the operator: D1 takes patterns of 50 bytes at most, and SQLite does not tell capitals apart. */
function parecido(e:string,patron:string,sinMayusculas:boolean,p:Valores):string{
 if(sinMayusculas&&/[^\x00-\x7fáéíóúüñÁÉÍÓÚÜÑ¿¡«»–—‘’“”₡·]/.test(patron))throw new NoSabe('ilike with letters that are not Spanish');
 const x=sinMayusculas?minusculas(e):e,trozos:{t:string;any?:boolean}[][]=[[]];
 for(let i=0;i<patron.length;i++){let c=patron[i]!;
  if(c==='%'||c==='*'){trozos.push([]);continue;}
  const last=trozos.at(-1)!;if(c==='_'){last.push({t:'_',any:true});continue;}
  if(c==='\\'){if(++i>=patron.length)throw new Falla('22025','LIKE pattern must not end with escape character');c=patron[i]!;}
  const end=last.at(-1);if(end&&!end.any)end.t+=c;else last.push({t:c});
 }
 const largo=(s:{t:string}[])=>s.reduce((n,y)=>n+[...y.t].length,0),val=(t:string)=>p.pone(sinMayusculas?t.toLowerCase():t);
 /** This piece, starting at `at` (an expression, from 1). */
 const aqui=(s:{t:string;any?:boolean}[],at:string)=>{let n=0;return s.flatMap(y=>{const l=[...y.t].length,k=n;n+=l;return y.any?[]:[`substr(${x},${at}+${k},${l})=${val(y.t)}`];});};
 const first=trozos[0]!,last=trozos.at(-1)!,out=[`${e} is not null`];
 if(trozos.length===1)return first.length===1&&!first[0]!.any?`${x}=${val(first[0]!.t)}`:`(length(${x})=${largo(first)}${aqui(first,'1').map(c=>` and ${c}`).join('')})`;
 out.push(`length(${x})>=${trozos.reduce((n,s)=>n+largo(s),0)}`,...aqui(first,'1'),...aqui(last,`length(${x})-${largo(last)-1}`));
 const middle=trozos.slice(1,-1).filter(s=>s.length);if(middle.length>1||middle.some(s=>s.some(y=>y.any)))throw new NoSabe(`the pattern ${patron.replace(/[^%*_]/g,'x')}`);
 for(const s of middle)out.push(largo(first)||largo(last)?`instr(substr(${x},${largo(first)+1},length(${x})-${largo(first)+largo(last)}),${val(s[0]!.t)})>0`:`instr(${x},${val(s[0]!.t)})>0`);
 // Nothing said of a null is null, also after `not`.
 return `(case when ${e} is null then null else ${out.slice(1).join(' and ')} end)`;
}
/** `@>` of jsonb. */
function contiene(e:string,r:string,v:unknown,p:Valores,deep=0):string{
 if(deep>4)throw new NoSabe('a containment that deep');
 const kind=`json_type(${e},${r})`;
 if(v===null)return `coalesce(${kind}='null',0)`;
 if(Array.isArray(v))return `(coalesce(${kind}='array',0)${v.map(x=>{const a=`e${deep}`;
  // Each element of the other side has to be in some element of this one.
  return ` and exists(select 1 from json_each(${e},${r}) ${a} where ${typeof x==='object'&&x!==null?`${a}.type in('object','array') and ${contiene(`${a}.value`,"'$'",x,p,deep+1)}`:igual(`${a}.type`,`${a}.value`,x,p)})`;}).join('')})`;
 if(typeof v==='object')return `(coalesce(${kind}='object',0)${Object.entries(v).map(([k,x])=>{if(!/^[\w -]+$/.test(k))throw new NoSabe('a containment with that name');return ` and ${contiene(e,`${r.slice(0,-1)}."${k}"'`,x,p,deep)}`;}).join('')})`;
 return `coalesce(${igual(kind,`${e}->>${r}`,v,p)},0)`;
}
const igual=(kind:string,e:string,v:unknown,p:Valores)=>v===null?`${kind}='null'`:typeof v==='boolean'?`${kind}='${v}'`:typeof v==='number'?`(${kind} in('integer','real') and ${e}=${p.pone(v)})`:`(${kind}='text' and ${e}=${p.pone(v)})`;

const SIGNO:Record<string,string>={eq:'=',neq:'<>',gt:'>',gte:'>=',lt:'<',lte:'<='};
export function condicion(t:Tabla,a:string,f:Filtro,c:Contexto):string{
 const p=c.p,no=(s:string)=>f.no?`(not ${s})`:s;
 if('y' in f)return no(`(${f.y.map(x=>condicion(t,a,x,c)).join(' and ')})`);
 if('o' in f)return no(`(${f.o.map(x=>condicion(t,a,x,c)).join(' or ')})`);
 const col=columnaDe(t,f.columna);puede(t,c.quien,'select',f.columna);const v=f.v,raw=`${a}.${f.columna}`;
 if(f.op==='is'){
  const w=String(v).toLowerCase();if(f.camino.length&&w!=='null')throw new NoSabe('is of something inside a JSON');
  const e=f.camino.length?(f.camino.at(-1)!.startsWith('->>')?comoTexto(raw,ruta(f.camino)):comoJson(raw,ruta(f.camino))):raw;
  if(w==='null')return no(`(${e} is null)`);if(w==='not_null')return no(`(${e} is not null)`);
  if((w==='true'||w==='false')&&col.tipo==='si')return no(`(${e} is ${w==='true'?1:0})`);
  throw new Falla('PGRST100',`"failed to parse filter (is.${w})"`,{status:400});
 }
 if(t.selladas?.includes(f.columna)){
  if(!t.huellas?.includes(f.columna)||f.camino.length||(f.op!=='eq'&&f.op!=='in'))throw new NoSabe(`${f.op} of ${t.nombre}.${f.columna}, which is encrypted`);
  const hs=[v].flat().map(c.huella);return no(hs.length===1?`(${raw}_h=${p.pone(hs[0])})`:`(${raw}_h in(select value from json_each(${p.pone(JSON.stringify(hs))})))`);
 }
 let tipo=col.tipo,e=raw;
 if(f.camino.length){if(tipo!=='json')throw new NoSabe(`a path of ${f.columna}`);if(!f.camino.at(-1)!.startsWith('->>'))throw new NoSabe('comparing a JSON');tipo='texto';e=comoTexto(raw,ruta(f.camino));}
 switch(f.op){
  case 'eq':case 'neq':if(tipo==='json')throw new NoSabe(`${f.op} of a JSON`);return no(`(${e}${SIGNO[f.op]}${p.pone(guarda(tipo,valor(tipo,v,true)))})`);
  case 'gt':case 'gte':case 'lt':case 'lte':if(tipo==='texto'||tipo==='json'||tipo==='lista')throw new NoSabe(`${f.op} of text`);return no(`(${e}${SIGNO[f.op]}${p.pone(guarda(tipo,valor(tipo,v,true)))})`);
  case 'in':if(tipo==='json')throw new NoSabe('in of a JSON');return no(`(${e} in(select value from json_each(${p.pone(JSON.stringify((v as string[]).map(x=>guarda(tipo,valor(tipo,x,true)))))})))`);
  case 'like':case 'ilike':if(tipo!=='texto')throw new Falla('42883',`operator does not exist: ${tipo} ~~ unknown`);return no(parecido(e,v as string,f.op==='ilike',p));
  case 'cs':if(tipo==='lista')return no(`(case when ${e} is null then null else ${listaDe(v as string).map(x=>x===null?'0':`exists(select 1 from json_each(${e}) where value=${p.pone(x)})`).join(' and ')||'1'} end)`);
   if(tipo!=='json')break;return no(`(case when ${e} is null then null else ${contiene(e,"'$'",valor('json',v,true),p)} end)`);
  case 'ov':if(tipo==='lista')return no(`(case when ${e} is null then null else exists(select 1 from json_each(${e}) where value in(select value from json_each(${p.pone(JSON.stringify(listaDe(v as string).filter(x=>x!==null)))}))) end)`);
 }
 throw new NoSabe(`${f.op} of ${tipo}`);
}

/** What the rules of a table have to know (Tabla.sabe). */
export function sabe(t:Tabla,q:Quien):Fila{if(!t.sabe)return {};const s=q.sabe?.get(t);if(!s)throw new Falta(t);return s;}
/** What a person sees of a table. */
export function permiso(t:Tabla,a:string,c:Contexto):string|null{
 puede(t,c.quien,'select');return c.quien.rol==='service_role'?null:deRegla(t,a,t.lee?.(c.quien,sabe(t,c.quien))??false,c);
}
type Otras={p:Valores;busca:Contexto['busca'];toca:Contexto['toca'];quien:Quien};
/** `$…` goes alone: `{owner_id:x,$o:[…]}` would say two things, and only one would be looked at. */
export const sola=(r:object)=>{const k=Object.keys(r);if(k.length>1&&k.some(x=>x[0]==='$'))throw new NoSabe('a rule with $ next to something else: put them together with $y');};
/** What a person sees of the other table of `$hay`: a policy that looks at another table looks with its policies too, unless it does it with a function that skips them (`libre`). */
export const reglaDe=(t:Tabla,q:Quien,libre:unknown,...cols:string[]):Regla=>{if(libre===true||q.rol==='service_role')return true;puede(t,q,'select',...cols);return t.lee?.(q,sabe(t,q))??false;};
const SIGNOS:Record<string,string>={'=':'=','<>':'<>','<':'<','<=':'<=','>':'>','>=':'>='};
/** A rule as a condition. Null: every row. As in Postgres, what compares with a null is null, also after `$no`. */
export function deRegla(t:Tabla,a:string,r:Regla,c:Otras):string|null{
 if(r===true)return null;if(r===false)return '0';sola(r);
 const de1=(x:Regla)=>deRegla(t,a,x,c)??'1',col=(k:string)=>{if(t.selladas?.includes(k))throw new NoSabe('a rule over something encrypted');return columnaDe(t,k).tipo;};
 if('$y' in r)return `(${(r.$y as Regla[]).map(de1).join(' and ')||'1'})`;if('$o' in r)return `(${(r.$o as Regla[]).map(de1).join(' or ')||'0'})`;if('$no' in r)return `(not ${de1(r.$no as Regla)})`;
 if('$es' in r){
  const [k,s,v]=r.$es as [string,string,unknown],tipo=col(k),e=`${a}.${k}`;if(s==='nula')return `(${e} is null)`;if(s==='llena')return `(${e} is not null)`;
  if(s==='en')return `(${e} in(select value from json_each(${c.p.pone(JSON.stringify((v as unknown[]).map(x=>guarda(tipo,valor(tipo,x)))))})))`;
  if(!SIGNOS[s]||(!['=','<>'].includes(s)&&['texto','json','lista'].includes(tipo)))throw new NoSabe(`the rule ${s} over ${t.nombre}.${k}`);return v==null?'null':`(${e}${SIGNOS[s]}${c.p.pone(guarda(tipo,valor(tipo,v)))})`;
 }
 if('$hay' in r){const {tabla,une,y=true,libre}=r.$hay as {tabla:string;une:Record<string,string>;y?:Regla;libre?:true},child=c.busca(tabla);if(!child||child.fuera)throw new NoSabe(`a rule that looks at ${tabla}`);c.toca(child);
  const b=c.p.alias(),more=deRegla(child,b,{$y:[y,reglaDe(child,c.quien,libre,...Object.keys(une))]},c);return `exists(select 1 from ${child.en} ${b} where ${Object.entries(une).map(([k,x])=>{columnaDe(child,k);col(x);return `${b}.${k}=${a}.${x}`;}).join(' and ')}${more?` and ${more}`:''})`;}
 const all=Object.entries(r);if(!all.length)return '0';
 return `(${all.map(([k,v])=>{const tipo=col(k);return v==null?'null':`${a}.${k}=${c.p.pone(guarda(tipo,valor(tipo,v)))}`;}).join(' and ')})`;
}
