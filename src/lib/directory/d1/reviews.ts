import 'server-only';
import {areaRead} from '@/lib/data-d1';
import {fueraDeSupabase} from '@/lib/datos/puerta';

// The door to the reviews copied in Cloudflare D1. The queries and their permissions are in reviews-copy.ts, loaded only when the
// copy is on: every route that shows reviews carries this file.
type Row=Record<string,unknown>;
type Args=Record<string,unknown>;

/** `db` for the reads of reviews: the same `db` while the copy is off. The person of `p_actor` must come from the session, never
 * from the browser. A read that decides a write keeps using `db`. */
export function readReviews<T extends {rpc(name:string,args?:Args):unknown}>(db:T):Pick<T,'rpc'>{
 if(!areaRead('resenas')&&!areaRead('votos'))return db;
 const rpc=async(name:string,args:Args={})=>{
  // The votes and reactions on the reviews of professionals have their own area (review-votes-copy.ts).
  const pro=name==='review_helpful_state'||(name==='review_reaction_counts'&&args.p_kind==='pro');
  // With the reactions saved in the engine, their copies are behind.
  const data=name==='review_reaction_counts'&&await fueraDeSupabase('reacciones')||!areaRead(pro?'votos':'resenas')?undefined:pro?await (await import('./review-votes-copy')).votesFromCopy(name,args):await (await import('./reviews-copy')).reviewsFromCopy(name,args);
  return data===undefined?await (db.rpc(name,args) as PromiseLike<unknown>):{data,error:null};
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}

/** How many published reviews of 1 to 5 stars a place has, or null: count them in the database. */
export const reviewStarsFromCopy=async(placeId:string):Promise<number[]|null>=>areaRead('resenas')?(await import('./reviews-copy')).reviewStarsFromCopy(placeId):null;
/** The published reviews of a person with the name of each place, newest first, or null. `actor` comes from the session. */
export const reviewsByFromCopy=async(actor:string,limit:number):Promise<Row[]|null>=>areaRead('resenas')?(await import('./reviews-copy')).reviewsByFromCopy(actor,limit):null;
/** A review that `actor` (from getApiAdmin) may clearly moderate, with its answer, or null: ask the database (docs/infra/equipo-primero-d1.md). */
export const reviewToModerateFromCopy=async(actor:string,id:string):Promise<ReviewToModerate|null>=>areaRead('resenas')?(await import('./reviews-copy')).reviewToModerate(actor,id):null;
export type ReviewToModerate={name:string;status:string;reply:string|null;answered:number};
