import {ATTR_QUESTION_KEYS,attrKnown} from '../../directory/place-questions';
import {PUBLICO} from '../copias';
import type {Cambio} from '../decidir';
import {administra,DIA,esPedido,texto} from '../directorio';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Lectura} from '../tipos';
import {respuestas as tabla} from './tablas';

const TOPE=60,T=tabla.en,esObjeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const preguntadas=(seccion:unknown)=>ATTR_QUESTION_KEYS[String(seccion)]??[];
/** dir_place_attribute_state. A key is confirmed with three answers that agree in three of every four; what the business already says is not asked. */
function estado(seccion:unknown,attributes:Fila,cuentas:readonly Fila[],mias:readonly string[]):Fila{
 const keys=preguntadas(seccion),confirmed:Record<string,boolean>={};
 for(const f of cuentas){const k=String(f.key),y=Number(f.y),n=Number(f.n);if(keys.includes(k)&&!attrKnown(attributes,k)&&y+n>=3&&4*Math.max(y,n)>=3*(y+n))confirmed[k]=y>n;}
 return {confirmed,answered:[...mias].sort((a,b)=>a.toLowerCase()<b.toLowerCase()?-1:1)};
}
type Antes={maneja:Set<string>;lugar:{vertical_id:string;attributes:Fila}|null};
/** dir_place_attribute_answer. What the business says of itself is asked of Supabase, not of the copy. */
async function contesta(c:Cambio,{p_actor,p_input}:Fila,antes:unknown):Promise<unknown>{
 if(p_actor===null||!esPedido(p_input,'slug','key','answer')||!['yes','no','unsure'].includes(texto(p_input,'answer')??''))throw new Falla('22023','Invalid answer');
 const {maneja,lugar}=antes as Antes,quien=p_actor as string,k=texto(p_input,'key'),answer=texto(p_input,'answer');
 const L=c.busca('dir_places')!.en,p=(await c.lee([L],['id','open'],`select p.id c0,${PUBLICO} c1 from ${L} p where p.slug=?1`,texto(p_input,'slug')))[0];if(!p?.open||!lugar)throw new Falla('P0002','Place not found');
 const keys=preguntadas(lugar.vertical_id);if(k===null?!keys.length:!keys.includes(k)||attrKnown(lugar.attributes,k))throw new Falla('22023','Not asked here',{hint:'dir_attr_not_asked'});
 if(maneja.has(String(p.id)))throw new Falla('42501','The business edits its own details',{hint:'dir_attr_own_place'});
 const una=k===null?null:await c.una(tabla,{place_id:p.id,key:k,user_id:quien});
 if(!una&&await c.cuenta(tabla,'t.user_id=?1 and t.updated_at>?2',quien,c.hace(DIA))>=TOPE)throw new Falla('54000','Too many answers today',{hint:'dir_attr_cap'});
 // The others first, and then this one: what is counted is what there is when it is saved.
 const cuentas=await c.lee([T],['key','y','n'],`select key c0,sum(answer='yes') c1,sum(answer='no') c2 from ${T} where place_id=?1 and not(user_id=?2 and key=?3) group by key`,p.id,quien,k??''),mias=await c.filas(tabla,{place_id:p.id,user_id:quien});
 if(una)await c.cambia(tabla,una,{answer,updated_at:c.ahora});else await c.inserta(tabla,{place_id:p.id,key:k,user_id:quien,answer});
 const mia=cuentas.find(f=>f.key===k)??(()=>{const f:Fila={key:k,y:0,n:0};cuentas.push(f);return f;})();if(answer==='yes')mia.y=Number(mia.y)+1;if(answer==='no')mia.n=Number(mia.n)+1;
 return {ok:true,state:estado(lugar.vertical_id,lugar.attributes,cuentas,[...new Set([...mias.map(f=>String(f.key)),k!])])};
}
/** dir_place_attribute_state */
async function ve(x:Lectura,{p_slug,p_actor}:Fila):Promise<unknown>{
 // With `negocios` here the place keeps its own details; while it is not, they are in their copy.
 const L=x.en('dir_places'),propia=L!=='dir_places';
 const [p,l]=await x.db.batch<Fila>([x.db.prepare(`select p.vertical_id,${propia?'p':'d'}.attributes from ${L} p${propia?'':' join dir_place_details d on d._k=p._k'} where p.slug=?1 and ${PUBLICO}`).bind(p_slug),
  x.db.prepare(`select a.key,sum(a.answer='yes') y,sum(a.answer='no') n,max(a.user_id is ?2) mia from ${T} a where a.place_id=(select p.id from ${L} p where p.slug=?1) group by a.key`).bind(p_slug,p_actor)]);
 const o=p!.results[0];return o?estado(o.vertical_id,JSON.parse(String(o.attributes??'{}')) as Fila,l!.results,p_actor===null?[]:l!.results.filter(f=>f.mia===1).map(f=>String(f.key))):null;
}
export const atributos:Area={
 nombre:'atributos',tablas:[tabla],
 funciones:{
  dir_place_attribute_answer:{args:argumentos('p_actor:uuid p_input:json'),pueden:['service_role'],copias:['dir_places'],escribe:contesta,antes:async(x,{p_actor,p_input}):Promise<Antes>=>{
   const slug=esObjeto(p_input)?texto(p_input,'slug'):null,[maneja,l]=await Promise.all([administra(x,p_actor),slug===null?[]:x.negocios?x.negocios.lugares('slug',[slug]):x.lee(`dir_places?${new URLSearchParams({select:'vertical_id,attributes',slug:`eq.${slug}`})}`)]);return {maneja,lugar:(l[0]??null) as Antes['lugar']};}},
  dir_place_attribute_state:{args:argumentos('p_slug:texto p_actor:uuid?'),pueden:['service_role'],copias:['dir_places','dir_place_details'],lee:ve},
 },
 // What it said goes on counting, of nobody: Supabase leaves the code of the account that is no longer there.
 olvida:async(c,persona)=>{const nadie=crypto.randomUUID();for(const f of await c.filas(tabla,{user_id:persona})){await c.borra(tabla,f);await c.inserta(tabla,{...f,user_id:nadie});}},
};
