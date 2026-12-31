import type {Cambio} from '../decidir';
import {enTexto,recibo,texto,uuidDe} from '../directorio';
import {Falla,NoSabe} from '../errores';
import type {Fila} from '../tipos';
import {retrato} from './encargados';
import {encargados,historial,horas,lugares,origen,recibos} from './tablas';

// The move of imported places from one section to another (dir_import_reclassify, 771 of Supabase), for scripts/directory/osm-reclassify-cleanup and taxonomy-reclassify. The source and the sections are still
// asked of Supabase. The rest of the bulk imports (stage, commit and the old businesses) is not here: with the area in D1 the closed tables refuse them.
const IMPORTADOR='c0a7f0e5-0000-4000-8000-000000000536';
/** One step of D1 has its limits: more than this is sent in several calls (the scripts do). Postgres takes 5000. */
export const FILAS_POR_PEDIDO=100;
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const invalido=(m:string)=>new Falla('22023',m);
const DE=(columna:string)=>`t.${columna} in(select value from json_each(?1))`;

export async function reclasifica(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>invalido('Invalid reclassification');
 if(typeof p_actor!=='string'||!objeto(p_input)||!Array.isArray(p_input.rows)||p_input.rows.length<1||p_input.rows.length>5000||Object.keys(p_input).some(k=>!['actionId','sourceId','from','to','rows','lean'].includes(k)))throw mal();
 const i=p_input,aid=uuidDe(i,'actionId'),pedidas=i.rows as unknown[];
 if(!aid)throw mal();
 const previo=await recibo(c,recibos,p_actor,aid,i);if(previo)return previo;
 if(pedidas.length>FILAS_POR_PEDIDO)throw new NoSabe(`more than ${FILAS_POR_PEDIDO} places in one reclassification`);
 const una=async(tabla:string,q:Record<string,string>)=>(await c.fuera.lee(`${tabla}?${new URLSearchParams(q)}`))[0];
 const src=texto(i,'sourceId'),ds=await una('dir_data_sources',{select:'id,kind',id:`eq.${src??''}`,active:'is.true'});
 if(!ds||!['osm','official','partner'].includes(String(ds.kind)))throw invalido('Unknown import source');
 const vertical=(id:string|null,mas:Record<string,string>={})=>una('dir_verticals',{select:'id,attribute_keys',id:`eq.${id??''}`,...mas});
 const vf=await vertical(texto(i,'from')),vt=await vertical(texto(i,'to'),{active:'is.true'});
 if(!vf||!vt||vf.id===vt.id)throw invalido('Invalid vertical');
 const llaves=(vt.attribute_keys??[]) as string[];
 const filas=pedidas.map((r,k)=>{
  const ref=objeto(r)?texto(r,'ref')??'':'';
  if(!objeto(r)||!/^[A-Za-z0-9:/._-]{1,120}$/.test(ref))throw invalido(`Invalid reclassification row ${k+1}`);
  const dados=objeto(r.attributes)?r.attributes:{};
  if(new TextEncoder().encode(enTexto(dados)).length>16_384||Object.keys(dados).some(x=>!llaves.includes(x)))throw invalido(`Invalid attributes in row ${k+1}`);
  return {ref,dados};
 });
 // Everything is read before anything is written: who each reference is (dir_import_ref_place), its place, its hours and whether somebody manages it.
 const nombres=await c.filas(origen,{sql:`t.source_id=?1 and t.field='name' and t.source_ref in(select value from json_each(?2))`,valores:[ds.id,JSON.stringify(filas.map(f=>f.ref))]},{orden:'t.id'});
 const ids=JSON.stringify([...new Set(nombres.map(x=>String(x.place_id)))]);
 const sitios=new Map((await c.filas(lugares,{sql:DE('id'),valores:[ids]})).map(p=>[String(p.id),p]));
 const semana=await c.filas(horas,{sql:DE('place_id'),valores:[ids]},{orden:'t.weekday,t.seq'});
 const conDuenno=new Set((await c.filas(encargados,{sql:`t.status='active' and ${DE('place_id')}`,valores:[ids]})).map(m=>String(m.place_id)));
 const omitidas:Record<string,number>={},llamadas:Fila[]=[],lean=texto(i,'lean')==='true'&&p_actor===IMPORTADOR;let movidas=0;
 for(const {ref,dados} of filas){
  // The removed one goes first, then the oldest name.
  const suyas=nombres.filter(x=>x.source_ref===ref).map(x=>sitios.get(String(x.place_id))).filter((p):p is Fila=>!!p);
  const p=suyas.find(x=>x.status==='removed')??suyas[0];
  const porque=!p?'not_found':p.status==='removed'?'removed':p.vertical_id===vt.id?'already_moved':p.vertical_id!==vf.id?'other_vertical':p.claim_status!=='unclaimed'||conDuenno.has(String(p.id))?'claimed_kept':null;
  if(porque||!p){omitidas[porque!]=(omitidas[porque!]??0)+1;continue;}
  const id=String(p.id),h=semana.filter(x=>x.place_id===p.id),antes=retrato(p,h);
  const attributes={...Object.fromEntries(Object.entries((p.attributes??{}) as Fila).filter(([k])=>llaves.includes(k))),...dados};
  const n=await c.cambia(lugares,p,{vertical_id:vt.id,attributes,revision:Number(p.revision)+1,updated_at:c.ahora});
  sitios.set(id,n);movidas++;
  for(const field of ['vertical',...Object.keys(dados).length?['attributes']:[]])await c.inserta(origen,{place_id:id,field,source_id:ds.id,source_ref:ref,action_id:aid});
  const despues=retrato(n,h);
  if(lean)llamadas.push({placeId:id,ref,revision:n.revision,before:antes,after:despues});
  else await c.inserta(historial,{place_id:id,action_id:aid,actor_id:p_actor,action:'update',revision:n.revision,before:antes,after:despues});
 }
 const result={from:vf.id,to:vt.id,moved:movidas,skipped:omitidas};
 if(lean)return {...result,lean:true,audit:{calls:llamadas}};
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result});
 return result;
}
