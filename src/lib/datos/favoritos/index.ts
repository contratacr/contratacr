import type {Area,Fila} from '../tipos';
import {items,profesionales} from './tablas';

type Suyo={fichas:string[];empleos:string[];promociones:string[]};
export const favoritos:Area={
 nombre:'favoritos',tablas:[items,profesionales],funciones:{},
 // Its profiles and what it published, as finalize_account_deletion counts them. This area goes first in the registry: the ones of the jobs and the promotions take those out afterwards.
 antesDeOlvidar:async(x,persona):Promise<Suyo>=>{
  const ids=async(ruta:string)=>(await x.lee(ruta)).map((r:Fila)=>String(r.id));
  const fichas=await ids(`professionals?select=id&profile_id=eq.${persona}`),contrata=await ids(`employer_profiles?select=id&profile_id=eq.${persona}`);
  const de=(columna:string,valores:string[])=>valores.length?`${columna}.in.(${valores.join(',')})`:null,empleos=[de('employer_id',fichas),de('employer_profile_id',contrata)].filter(Boolean);
  return {fichas,empleos:empleos.length?await ids(`job_posts?select=id&or=(${empleos.join(',')})`):[],promociones:fichas.length?await ids(`professional_offers?select=id&professional_id=in.(${fichas.join(',')})`):[]};
 },
 // What it saved, and what others saved of what goes away with it: its profile, its jobs and its promotions, with the cards that name them.
 olvida:async(c,persona,antes)=>{
  const {fichas,empleos,promociones}=antes as Suyo,en='in(select value from json_each(?2))',ids=JSON.stringify;
  for(const f of await c.filas(items,{sql:`t.user_id=?1 or (t.item_type='job' and t.item_id ${en}) or (t.item_type='offer' and t.item_id in(select value from json_each(?3)))`,valores:[persona,ids(empleos),ids(promociones)]}))await c.borra(items,f);
  for(const f of await c.filas(profesionales,{sql:`t.client_id=?1 or t.professional_id ${en}`,valores:[persona,ids(fichas)]}))await c.borra(profesionales,f);
 },
};
