import type {Fuera,Negocios,Fila} from '../tipos';
import {encargados,lugares,reclamos} from './tablas';

// `dir_places` and `dir_place_managers` for whoever decides or shows with `negocios` here: the tables of the area, never what Supabase has, which is as late as the mirror.
// `lee`: how they are read (with what tables). In a decision it is its own reading (decidir.ts), so whoever is taken off a place between deciding and saving is decided again.
const COLUMNAS=['id','slug','name','status','claim_status','vertical_id','verification_level','attributes'];
/** `historia`: the history of some places, opened: its snapshots are encrypted, so whether one was ever public is looked at here and not in the statement. */
export const negociosDe=(lee:(tabla:string|string[],columnas:readonly string[],sql:string,...valores:unknown[])=>Promise<Fila[]>,historia:(lugares:readonly string[])=>Promise<Fila[]>):Negocios=>({
 lugares:async(por,valores)=>(await lee(lugares.en,COLUMNAS,`select ${COLUMNAS.map((c,i)=>`p.${c} c${i}`)} from ${lugares.en} p where p.${por} in(select value from json_each(?1))`,JSON.stringify(valores))).map(p=>({...p,attributes:JSON.parse(String(p.attributes))})),
 // 'active' as it is written, and not as a value: the indexes of the managers are only of those.
 manejados:async(persona,lugar)=>(await lee(encargados.en,['place_id'],`select m.place_id c0 from ${encargados.en} m where m.user_id=?1 and m.status='active'${lugar===undefined?'':' and m.place_id=?2'} limit 1000`,...lugar===undefined?[persona]:[persona,lugar])).map(m=>String(m.place_id)),
 // 996, without its question about profiles: those are still in Supabase (`lugaresDeBorrador`).
 borradores:async persona=>{const filas=(await lee([reclamos.en,lugares.en,encargados.en],['place_id','claimant_id'],`select distinct c.place_id c0,c.claimant_id c1 from ${reclamos.en} c join ${lugares.en} p on p.id=c.place_id
  where c.id in(select id from ${reclamos.en} where claimant_id=?1 union select o.id from ${encargados.en} m join ${reclamos.en} o on o.place_id=m.place_id where m.user_id=?1)
  and (c.method='owner_created' or c.self_signup=1) and p.status in('draft','hidden','removed') and p.name<>'Cuenta eliminada'
  and not exists(select 1 from ${encargados.en} m where m.place_id=p.id and m.status='active' and m.user_id<>?1)
  and not exists(select 1 from ${reclamos.en} o where o.place_id=p.id and o.claimant_id<>?1 and o.status in('open','code_sent')) order by 1,2`,persona)).map(r=>({place_id:String(r.place_id),claimant_id:String(r.claimant_id)}));
  if(!filas.length)return filas;
  const publico=(s:unknown)=>!!s&&['published','closed_permanently'].includes(String((s as Fila).status));
  const fueron=new Set((await historia([...new Set(filas.map(f=>f.place_id))])).filter(h=>publico(h.after)||publico(h.before)).map(h=>String(h.place_id)));
  return filas.filter(f=>!fueron.has(f.place_id));},
});

/** dir_account_draft_places (996) with `negocios` here: the places whose draft the erasing of an account takes away. Whoever only manages one counts if who claimed it has no profile any more. */
export async function lugaresDeBorrador(x:Fuera,persona:string):Promise<string[]>{
 const filas=await x.negocios!.borradores(persona),ajenos=[...new Set(filas.map(f=>f.claimant_id).filter(c=>c!==persona))];
 const siguen=new Set(!ajenos.length?[]:(await x.lee(`profiles?select=id&id=in.(${ajenos.join(',')})`)).map(p=>String(p.id)));
 return [...new Set(filas.filter(f=>!siguen.has(f.claimant_id)).map(f=>f.place_id))];
}
