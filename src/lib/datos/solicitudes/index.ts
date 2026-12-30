import type {Cambio} from '../decidir';
import {todasMisFichas} from '../fuera';
import {argumentos,type Area,type Fila,type Tabla} from '../tipos';
import {propuestas,respaldos,solicitudes as pedidos} from './tablas';

/** The requests with what hangs from them already taken out: several at once, and the engine does not read again what it has written. */
const solos:Tabla={...pedidos,relaciones:pedidos.relaciones!.filter(r=>r.uno)};
const NO={hecha:false,ya:false,title:null,cuando:null,otros:[]};
/** request_choose (995): the request, the proposal that is chosen and the ones that are not, in one step. Asked again for the one that is already chosen, it says the same as the first time. */
async function elige(c:Cambio,{p_proposal,p_client,p_instead_of}:Fila):Promise<unknown>{
 const x=p_proposal?await c.una(propuestas,{id:p_proposal}):null,r=x&&await c.una(pedidos,{id:x.project_id});if(!x||!r||r.client_id!==p_client)return NO;
 const todas=await c.filas(propuestas,{project_id:r.id}),de=(l:readonly Fila[])=>l.map(p=>String(p.professional_id)).sort(),ids=(l:readonly Fila[])=>l.filter(p=>p.id!==x.id);
 if(r.status==='in_progress'&&r.accepted_professional_id===x.professional_id&&x.status==='accepted'&&r.chosen_at!==null)return {hecha:true,ya:true,title:r.title,cuando:r.chosen_at,otros:de(ids(todas).filter(p=>p.status==='declined'&&p.updated_at===r.chosen_at))};
 const cambia=p_instead_of!==null;
 if(x.withdrawn_at!==null||(cambia?r.status!=='in_progress'||r.accepted_professional_id!==p_instead_of||x.status!=='declined'||x.professional_id===p_instead_of:r.status!=='open'||x.status!=='pending'))return NO;
 const otras=ids(todas).filter(p=>p.status===(cambia?'accepted':'pending')),at=c.ahora;
 await c.cambia(pedidos,r,{status:'in_progress',accepted_professional_id:x.professional_id,chosen_at:at,updated_at:at});
 await c.cambia(propuestas,x,{status:'accepted',updated_at:at});for(const p of otras)await c.cambia(propuestas,p,{status:'declined',updated_at:at});
 return {hecha:true,ya:false,title:r.title,cuando:at,otros:[...new Set([...de(otras),...cambia?[String(p_instead_of)]:[]])].sort()};
}
export const solicitudes:Area={
 nombre:'solicitudes',tablas:[pedidos,propuestas,respaldos],funciones:{request_choose:{args:argumentos('p_proposal:uuid p_client:uuid p_instead_of:uuid?'),pueden:['service_role'],escribe:elige}},
 antesDeOlvidar:(x,persona)=>todasMisFichas(x,{rol:'authenticated',persona}),
 // As the cascades: what it asked for with its proposals, the proposals of its profiles, and its profiles and itself in what is of others.
 olvida:async(c,persona,antes)=>{
  const fichas=JSON.stringify(antes),en='in(select value from json_each(?1))',suyos=await c.filas(pedidos,{client_id:persona}),ids=JSON.stringify(suyos.map(p=>p.id)),mio=new Set(suyos.map(p=>p.id));
  const van=await c.filas(propuestas,{sql:`t.project_id ${en} or t.professional_id in(select value from json_each(?2))`,valores:[ids,fichas]}),fueron=new Set(van.map(p=>p.id)),firmadas=await c.filas(propuestas,{professional_user_id_snapshot:persona});
  const nombran=await c.filas(pedidos,{sql:`t.accepted_professional_id ${en} or t.target_professional_id ${en}`,valores:[fichas]}),respaldo=await c.filas(respaldos,{sql:`t.project_id ${en}`,valores:[ids]}),es=new Set(antes as string[]);
  for(const f of van)await c.borra(propuestas,f);for(const f of respaldo)await c.borra(respaldos,f);for(const f of suyos)await c.borra(solos,f);
  c.marcas.add('moderacion');for(const f of firmadas)if(!fueron.has(f.id))await c.cambia(propuestas,f,{professional_user_id_snapshot:null});
  for(const f of nombran)if(!mio.has(f.id))await c.cambia(pedidos,f,Object.fromEntries(['accepted_professional_id','target_professional_id'].filter(k=>es.has(String(f[k]))).map(k=>[k,null])));
 },
};
