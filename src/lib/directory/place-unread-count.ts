import 'server-only';
import {businessPlaces,type BusinessDb} from '@/lib/directory/business-access';
import {unreadThreadsFromCopy} from '@/lib/directory/d1/contacts';
import type {PlaceThreadSummary} from '@/lib/directory/place-messages';

/**
 * Conversations with businesses that have something unread for this person: as the customer and as manager of each
 * claimed place. The single source of the badge count: GET /api/mis-mensajes?conteo=1 answers with it and the root
 * layout seeds the header/bottom-bar badge with it, so both always say the same number. `null` = could not tell.
 */
/**
 * The same count for the root layout, in at most TWO parallel round trips so signed-in pages stay fast: first the
 * customer side and the person's active manager rows at once; then, only for managers, each place's business side
 * together with the claim check of those places (the same filter businessPlaces applies), so the number matches
 * GET /api/mis-mensajes?conteo=1 exactly. `null` = could not tell (the browser asks, as before).
 */
export async function contarSinLeerParaElDiseno(db:BusinessDb,actor:string):Promise<number|null>{
 const copied=await unreadThreadsFromCopy(actor);if(copied!==null)return copied;
 const [cliente,gestion]=await Promise.all([
  db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'customer',p_place:null}).then(r=>r.error?null:(r.data??[]) as PlaceThreadSummary[]),
  db.from('dir_place_managers').select('place_id').eq('user_id',actor).eq('status','active').then(r=>r.error?null:((r.data??[]) as {place_id:string}[]).map(x=>x.place_id)),
 ]);
 if(cliente===null||gestion===null)return null;
 const propios=cliente.filter(t=>t.unread).length;
 if(!gestion.length)return propios;
 const ids=[...new Set(gestion)];
 const [lugares,...listas]=await Promise.all([
  db.from('dir_places').select('id,claim_status,status').in('id',ids).then(r=>r.error?null:(r.data??[]) as {id:string;claim_status:string;status:string}[]),
  ...ids.map(id=>db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'business',p_place:id}).then(r=>r.error?null:(r.data??[]) as PlaceThreadSummary[])),
 ]);
 if(lugares===null)return null;
 const validos=new Set((lugares as {id:string;claim_status:string;status:string}[]).filter(p=>p.claim_status==='claimed'&&p.status!=='removed').map(p=>p.id));
 let negocio=0;
 for(const [i,id] of ids.entries()){
  if(!validos.has(id))continue;
  const lista=listas[i] as PlaceThreadSummary[]|null;
  if(lista===null)return null;
  negocio+=lista.filter(t=>t.unread).length;
 }
 return propios+negocio;
}

export async function contarConversacionesDeNegocioSinLeer(db:BusinessDb,actor:string):Promise<number|null>{
 const copied=await unreadThreadsFromCopy(actor);if(copied!==null)return copied;
 const places=await businessPlaces(db,actor);
 const lists=await Promise.all([
  db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'customer',p_place:null}).then(r=>r.error?null:(r.data??[]) as PlaceThreadSummary[]),
  ...places.map(p=>db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'business',p_place:p.id}).then(r=>r.error?null:(r.data??[]) as PlaceThreadSummary[])),
 ]);
 if(lists.some(l=>l===null))return null;
 return (lists.flat() as PlaceThreadSummary[]).filter(t=>t.unread).length;
}
