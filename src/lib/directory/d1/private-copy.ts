import {value} from '@/lib/data-d1/read';

// What the readers of the private copy share (reviews-copy.ts, saved-copy.ts): the permission of a place and the checks of what
// they are asked. Loaded only when a copy is on.

/** The copy does not answer this: ask the database, which decides. */
export class Ask extends Error{}
export const uuid=(v:unknown):string=>{try{return value('id',v,'id') as string;}catch{throw new Ask();}};
/** Null is a visitor without an account: it matches no row. */
export const person=(v:unknown):string|null=>v==null?null:uuid(v);
const SLUG=/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/;
export const slugOf=(v:unknown):string=>typeof v==='string'&&SLUG.test(v)?v:(()=>{throw new Ask();})();
/** The answer, or undefined: ask the database. */
export const answer=async<T>(work:()=>Promise<T>):Promise<T|undefined>=>{try{return await work();}catch(e){if(e instanceof Ask)return undefined;throw e;}};

/** dir_place_public(slug) is not null, for the place `p`. */
export const PUBLIC="p.status in('published','closed_permanently') and exists(select 1 from dir_verticals v where v.id=p.vertical_id and v.active=1 and(v.requires_license=0 or p.verification_level='license_verified'))";
export const ACTIVE_MANAGER=(place:string,who:string)=>`exists(select 1 from dir_place_managers m where m.place_id=${place} and m.user_id=${who} and m.status='active')`;
