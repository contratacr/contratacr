import 'server-only';
import {businessPlaces,type BusinessDb} from '@/lib/directory/business-access';
import type {PlaceThreadSummary} from '@/lib/directory/place-messages';

/**
 * Conversations with businesses that have something unread for this person: as the customer and as manager of each
 * claimed place. The single source of the badge count: GET /api/mis-mensajes?conteo=1 answers with it and the root
 * layout seeds the header/bottom-bar badge with it, so both always say the same number. `null` = could not tell.
 */
export async function contarConversacionesDeNegocioSinLeer(db:BusinessDb,actor:string):Promise<number|null>{
 const places=await businessPlaces(db,actor);
 const lists=await Promise.all([
  db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'customer',p_place:null}).then(r=>r.error?null:(r.data??[]) as PlaceThreadSummary[]),
  ...places.map(p=>db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'business',p_place:p.id}).then(r=>r.error?null:(r.data??[]) as PlaceThreadSummary[])),
 ]);
 if(lists.some(l=>l===null))return null;
 return (lists.flat() as PlaceThreadSummary[]).filter(t=>t.unread).length;
}
