import 'server-only';
import {areaWasFirst} from '@/lib/data-d1';
import type {RefusedPart} from '@/lib/data-d1/tables';
import {withPromiseTimeout} from '@/lib/promise-timeout';

// What somebody was told that was saved in Mi negocio and the database refused later (docs/infra/lo-del-dueno-primero-d1.md, section 6). Only the person of the session reads or closes
// their own. Nothing, not even a question, while D1 was never first.
export type UnsavedChange={part:RefusedPart;placeId:string;place:string|null;at:number};
const database=async()=>areaWasFirst('ficha')||areaWasFirst('preguntas')?(await import('@/lib/data-d1/copy')).database():null;

/** Of the screen that somebody opens, also when they no longer manage that business. Never holds it back. */
export async function unsavedChanges(actor:string,parts:readonly RefusedPart[]):Promise<UnsavedChange[]>{
 try{
  const db=await database();if(!db)return [];
  const {results}=await withPromiseTimeout(db.prepare('select r.part,r.place_id placeId,(select p.name from dir_places p where p.id=r.place_id limit 1) place,r.at from refused_changes r where r.actor=?1 and r.part in(select value from json_each(?2)) order by r.at desc limit 5')
   .bind(actor.toLowerCase(),JSON.stringify(parts)).all<UnsavedChange>(),1_500,'read timeout');
  return results;
 }catch{return [];}
}
/** They have read it. One that came after what they saw stays. */
export async function closeUnsaved(actor:string,c:{part:string;placeId:string;at:number}):Promise<void>{
 await (await database())?.prepare('delete from refused_changes where actor=?1 and part=?2 and place_id=?3 and at<=?4').bind(actor.toLowerCase(),c.part,c.placeId.toLowerCase(),c.at).run();
}
