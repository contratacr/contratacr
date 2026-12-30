import {Falla,NoSabe} from './errores';

// What a request to /rest/v1 asks, read from its address and headers as PostgREST reads them. Only the shapes that the site uses (docs/infra/puerta-de-datos.md, section 7); any other is refused.

export type Peticion={metodo:string;/** What follows `/rest/v1/`. */ruta:string;consulta:string;/** In lower case. */cabeceras:Record<string,string>;cuerpo:string|null};
export type Filtro={y:Filtro[];no?:boolean}|{o:Filtro[];no?:boolean}|{columna:string;camino:string[];op:string;v:string|string[];no?:boolean};
export type Campo={k:string;columna:string;camino:string[]}|{todo:true}|{cuenta:true;k:string}|{k:string;hija:string;pista?:string;adentro:boolean;campos:Campo[]};
export type Orden={columna:string;baja:boolean;nulosPrimero:boolean};
/** `en`: the embed it is of; empty, the table itself. */
export type Dentro={en:string[];orden:Orden[];tope:number|null;desde:number};
export type Consulta={campos:Campo[];filtros:{en:string[];f:Filtro}[];/** Order and limit of what is embedded. */dentro:Dentro[];orden:Orden[];tope:number|null;desde:number;conflicto:string[]|null;columnas:string[]|null;
 uno:boolean;cuenta:boolean;devuelve:boolean;repetidas:'junta'|'ignora'|null;faltanComoSuyas:boolean;extra:Record<string,string>};

const NOMBRE=/^[a-z_][a-z0-9_]*$/i;
const nombre=(s:string)=>{const q=/^"([^"]+)"$/.exec(s.trim())?.[1]??s.trim();if(!NOMBRE.test(q))throw new Falla('PGRST100',`"failed to parse (${s})"`,{status:400});return q;};
const OPS=new Set(['eq','neq','gt','gte','lt','lte','like','ilike','is','in','cs','cd','ov']);

/** `a,b(c,d),"e,f"` in its parts: a comma counts only outside of parentheses, brackets, braces and quotes. */
export function partes(s:string):string[]{
 const out:string[]=[];let deep=0,quoted=false,one='';
 for(let i=0;i<s.length;i++){const c=s[i]!;
  if(quoted){if(c==='\\'){one+=c+(s[++i]??'');continue;}if(c==='"')quoted=false;}
  else if(c==='"')quoted=true;else if('({['.includes(c))deep++;else if(')}]'.includes(c))deep--;
  else if(c===','&&deep===0){out.push(one);one='';continue;}
  one+=c;}
 if(quoted||deep!==0)throw new Falla('PGRST100',`"failed to parse (${s.slice(0,80)})"`,{status:400});
 if(one!==''||out.length)out.push(one);return out;
}
const suelta=(s:string)=>s.length>1&&s[0]==='"'&&s.endsWith('"')?s.slice(1,-1).replace(/\\(.)/g,'$1'):s;
function camino(s:string):{columna:string;camino:string[]}{
 const [c,...rest]=s.split(/(->>|->)/),path:string[]=[];
 for(let i=0;i<rest.length;i+=2){const k=rest[i+1]!;if(!/^[\w-]+$/.test(k)||(rest[i]==='->>'&&i+2<rest.length))throw new NoSabe(`the path ${s}`);path.push(rest[i]!+k);}
 return {columna:nombre(c!),camino:path};
}
function comparacion(s:string):{op:string;v:string|string[];no?:boolean}{
 const no=s.startsWith('not.'),rest=no?s.slice(4):s,at=rest.indexOf('.'),op=rest.slice(0,at),raw=rest.slice(at+1);
 if(at<0||!OPS.has(op)){if(/^\w+(\(\w+\))?\./.test(rest))throw new NoSabe(`the filter ${rest.slice(0,at)}`);throw new Falla('PGRST100',`"failed to parse filter (${s.slice(0,80)})"`,{status:400,details:null});}
 if(op==='in'){if(!/^\([\s\S]*\)$/.test(raw))throw new Falla('PGRST100',`"failed to parse filter (${s.slice(0,80)})"`,{status:400});return {op,v:raw==='()'?[]:enParentesis(raw.slice(1)),no};}
 return {op,v:raw,no};
}
/** The values of `(…)`, as PostgREST reads them: quotes count only around a whole value, and the first ) outside of them ends the list. */
function enParentesis(s:string):string[]{
 const out:string[]=[];let i=0;
 for(;;){
  const q=/^"((?:[^"\\]|\\[\s\S])*)"(?=[,)])/.exec(s.slice(i));
  if(q){out.push(q[1]!.replace(/\\([\s\S])/g,'$1'));i+=q[0].length;}else{const r=/^[^,)]*/.exec(s.slice(i))![0];out.push(r);i+=r.length;}
  if(s[i]!==',')return out;i++;
 }
}
/** `(a.eq.1,and(b.is.null,c.gt.2))`. */
function logica(s:string,todas:boolean,no:boolean):Filtro{
 const m=/^\(([\s\S]*)\)$/.exec(s.trim());if(!m||!m[1])throw new Falla('PGRST100',`"failed to parse logic tree (${s.slice(0,80)})"`,{status:400});
 const all=partes(m[1]).map((p):Filtro=>{
  const g=/^(not\.)?(and|or)(\([\s\S]*\))$/.exec(p.trim());if(g)return logica(g[3]!,g[2]==='and',!!g[1]);
  const at=p.indexOf('.');if(at<1)throw new Falla('PGRST100',`"failed to parse logic tree (${s.slice(0,80)})"`,{status:400});
  const c=comparacion(p.slice(at+1));return {...camino(p.slice(0,at)),...c,v:typeof c.v==='string'?suelta(c.v):c.v};
 });
 return todas?{y:all,no}:{o:all,no};
}
function campos(s:string):Campo[]{
 return partes(s).filter(p=>p!=='').map((p):Campo=>{
  if(p==='*')return {todo:true};if(p.startsWith('...'))throw new NoSabe('a spread embed');if(/::/.test(p))throw new NoSabe(`the cast ${p}`);
  const as=/^("?[\w-]+"?):(?!:)([\s\S]+)$/.exec(p),what=as?as[2]!:p,k=as?suelta(as[1]!):null,child=/^([^()]+)\(([\s\S]*)\)$/.exec(what);
  if(child){
   const [name,...marks]=child[1]!.split('!').map(x=>x.trim()),hint=marks.filter(x=>x!=='inner'&&x!=='left');if(hint.length>1)throw new NoSabe(p);
   if(name==='count'&&!child[2])return {cuenta:true,k:k??'count'};if(/\.\w+$/.test(name!))throw new NoSabe(`the total ${p}`);
   return {k:k??name!,hija:nombre(name!),pista:hint[0],adentro:marks.includes('inner'),campos:campos(child[2]!)};
  }
  if(what==='count')return {cuenta:true,k:k??'count'};
  const c=camino(what);return {k:k??(c.camino.length?c.camino.at(-1)!.replace(/^->>?/,''):c.columna),...c};
 });
}
const entero=(v:string|null|undefined,name:string)=>{if(v==null)return null;if(!/^\d+$/.test(v))throw new Falla('PGRST100',`"failed to parse ${name} parameter (${v})"`,{status:400});return Number(v);};

const orden=(v:string):Orden[]=>partes(v).map(o=>{const [c,...m]=o.split('.');if(m.some(x=>!/^(asc|desc|nullsfirst|nullslast)$/.test(x))||/[()>]/.test(c!))throw new NoSabe(`the order ${o}`);const baja=m.includes('desc');return {columna:nombre(c!),baja,nulosPrimero:m.includes('nullsfirst')||(baja&&!m.includes('nullslast'))};});

export function lee(p:Peticion):Consulta{
 const q=new URLSearchParams(p.consulta),h=p.cabeceras,accept=h.accept??'',prefer=(h.prefer??'').split(',').map(x=>x.trim()).filter(Boolean),out:Consulta={campos:[{todo:true}],filtros:[],dentro:[],orden:[],tope:null,desde:0,conflicto:null,columnas:null,
  uno:false,cuenta:false,devuelve:false,repetidas:null,faltanComoSuyas:false,extra:{}};
 for(const [k,name] of [['accept-profile','a schema'],['content-profile','a schema']] as const)if(h[k]&&h[k]!=='public')throw new NoSabe(name);
 if(/nulls=stripped|text\/csv|geo\+json|pgrst\.plan/.test(accept))throw new NoSabe(`the format ${accept}`);
 out.uno=accept.includes('vnd.pgrst.object');
 for(const x of prefer){
  if(x==='count=exact')out.cuenta=true;else if(x==='return=representation')out.devuelve=true;else if(x==='resolution=merge-duplicates')out.repetidas='junta';else if(x==='resolution=ignore-duplicates')out.repetidas='ignora';
  else if(x==='missing=default')out.faltanComoSuyas=true;else if(!/^(return=(minimal|headers-only)|missing=null|handling=lenient)$/.test(x))throw new NoSabe(`the preference ${x}`);
 }
 if(h.range&&!/^0-$/.test(h.range))throw new NoSabe('the header Range');
 const rpc=p.ruta.startsWith('rpc/');
 for(const [k,v] of q){
  if(k==='select')out.campos=campos(v);
  else if(k==='order')out.orden=orden(v);
  else if(k==='limit')out.tope=entero(v,'limit');else if(k==='offset')out.desde=entero(v,'offset')??0;
  else if(k==='on_conflict')out.conflicto=partes(v).map(nombre);
  else if(k==='columns')out.columnas=partes(v).map(nombre);
  else if(/^(.*\.)?(not\.)?(and|or)$/.test(k)){const m=/^(?:(.*)\.)??(not\.)?(and|or)$/.exec(k)!;out.filtros.push({en:m[1]?m[1].split('.').map(nombre):[],f:logica(v,m[3]==='and',!!m[2])});}
  else if(rpc&&(p.metodo.toUpperCase()==='GET'||k.includes('.')||!/^(not\.)?(eq|neq|in|is)\./.test(v)))out.extra[k]=v;
  else{const jsonAt=k.indexOf('->'),head=jsonAt<0?k:k.slice(0,jsonAt),path=head.split('.'),last=path.pop()!;if(/^(order|limit|offset)$/.test(last)&&path.length){
    const en=path.map(nombre);let d=out.dentro.find(x=>x.en.join('.')===en.join('.'));if(!d)out.dentro.push(d={en,orden:[],tope:null,desde:0});
    if(last==='order')d.orden=orden(v);else if(last==='limit')d.tope=entero(v,'limit');else d.desde=entero(v,'offset')??0;continue;
   }
   out.filtros.push({en:path.map(nombre),f:{...camino(last+(jsonAt<0?'':k.slice(jsonAt))),...comparacion(v)}});}
 }
 return out;
}
