import {administra,DIA} from '../directorio';
import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {retirados} from '../fuera';
import {retirado} from '../moderacion';
import {resenas as deNegocios} from '../resenas/tablas';
import {ficha,resenas as dePerfiles} from '../resenas_pro/tablas';
import {argumentos,type Area,type Fila,type Lectura} from '../tipos';
import {intentaUuid} from '../valores';
import {REACCIONES,reacciones} from './tablas';

// review_react and review_reaction_counts (720). The reviews are of `resenas` and `resenas_pro`, that are in D1 before this one and come back after it (D1 0119).

const TOPE=120;
const noEsta=()=>new Falla('P0002','Not found');
const tipo=(k:unknown)=>k==='place'||k==='pro';

async function reacciona(c:Cambio,{p_actor,p_kind,p_review_id,p_reaction,p_on}:Fila,maneja:unknown):Promise<unknown>{
 if(p_actor===null)throw new Falla('42501','Sign in to react',{hint:'review_reaction_login'});
 if(!tipo(p_kind)||p_review_id===null||p_on===null||!(REACCIONES as readonly unknown[]).includes(p_reaction))throw new Falla('22023','Invalid reaction');
 let autor:unknown;
 if(p_kind==='place'){
  const r=await c.una(deNegocios,{id:p_review_id});if(r?.moderation_status!=='published')throw noEsta();
  if((maneja as Set<string>).has(String(r.place_id)))throw new Falla('42501','Own place',{hint:'review_reaction_self'});autor=r.author_id;
 }else{
  const r=await c.una(dePerfiles,{id:p_review_id}),p=r?.moderation_status==='published'&&!await retirado(c,'review',String(r.id))?await ficha(c,r.professional_id):null;if(!p)throw noEsta();
  if(p.profile_id===p_actor)throw new Falla('42501','Own profile',{hint:'review_reaction_self'});autor=r!.client_id;
 }
 if(autor===p_actor)throw new Falla('42501','Own review',{hint:'review_reaction_own'});
 const clave={review_kind:p_kind,review_id:p_review_id,user_id:p_actor,reaction:p_reaction},ya=await c.una(reacciones,clave);
 let n=await c.cuenta(reacciones,'t.review_kind=?1 and t.review_id=?2 and t.reaction=?3',p_kind,p_review_id,p_reaction),mia=!!ya;
 if(p_on&&!ya){
  if(await c.cuenta(reacciones,'t.user_id=?1 and t.created_at>?2',p_actor,c.hace(DIA))>=TOPE)throw new Falla('54000','Too many reactions',{hint:'review_reaction_cap'});
  await c.inserta(reacciones,clave);n++;mia=true;
 }else if(!p_on&&ya){await c.borra(reacciones,ya);n--;mia=false;}
 return {reviewId:p_review_id,reaction:p_reaction,count:n,mine:mia};
}

/** One entry per published review among the ones asked; of a professional, also not taken down. */
async function cuentas(x:Lectura,{p_kind,p_ids,p_actor}:Fila):Promise<unknown>{
 if(!tipo(p_kind))throw new Falla('22023','Invalid kind');
 const pedidos=(p_ids??[]) as (string|null)[];if(!pedidos.length)return {};
 if(pedidos.length>200)throw new Falla('22023','Too many ids');
 const ids=pedidos.flatMap(v=>{if(v===null)return [];const id=intentaUuid(v);if(!id)throw new Falla('22P02',`invalid input syntax for type uuid: "${v}"`);return [id];});
 const R=x.en(p_kind==='place'?'dir_reviews':'reviews'),fuera=JSON.stringify(p_kind==='pro'?await retirados(x.fuera,'review'):[]);
 const publicadas=`select r.id from ${R} r where r.id in(select value from json_each(?1)) and r.moderation_status='published' and r.id not in(select value from json_each(?2))`,L=x.en('review_reactions');
 const [r,a]=await x.db.batch<Fila>([
  x.db.prepare(publicadas).bind(JSON.stringify(ids),fuera),
  x.db.prepare(`select a.review_id id,a.reaction,count(*) n,max(a.user_id is ?4) mia from ${L} a where a.review_kind=?3 and a.review_id in(${publicadas}) group by a.review_id,a.reaction order by a.reaction`).bind(JSON.stringify(ids),fuera,p_kind,p_actor),
 ]);
 const out=Object.fromEntries(r!.results.map(f=>[String(f.id),{gracias:0,me_encanta:0,uy:0,mine:[] as string[]} as Record<string,unknown>&{mine:string[]}]));
 for(const f of a!.results){const de=out[String(f.id)]!;de[String(f.reaction)]=f.n;if(p_actor!==null&&f.mia===1)de.mine.push(String(f.reaction));}
 return out;
}

const SITIO=['service_role'] as const;
export const reaccionesArea:Area={
 nombre:'reacciones',tablas:[reacciones],
 funciones:{
  review_react:{args:argumentos('p_actor:uuid p_kind:texto p_review_id:uuid p_reaction:texto p_on:si'),pueden:SITIO,escribe:reacciona,antes:(x,{p_actor})=>administra(x,p_actor)},
  review_reaction_counts:{args:argumentos('p_kind:texto p_ids:lista p_actor:uuid?'),pueden:SITIO,lee:cuentas},
 },
 // Its foreign key to the account (720).
 olvida:async(c,persona)=>{for(const f of await c.filas(reacciones,{user_id:persona}))await c.borra(reacciones,f);},
};
