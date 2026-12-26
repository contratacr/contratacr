import 'server-only';
import {areaRead} from '@/lib/data-d1';

// The door to the jobs, promotions and requests that are on their boards now, copied in Cloudflare D1 (docs/infra/tableros-d1.md). The queries are
// in boards-copy.ts, loaded only when the copy is on. Every answer may be null: ask the database, as always. Of one publication, null also means
// that it is not there (closed, retired, of a blocked account, past its last day, or published a moment ago): the database decides what is shown.
export type Board='empleos'|'promociones';
export type Published={/** As the database answers it, with whoever published it. Never a number, nor a salary that its owner hides. */row:Record<string,unknown>;ownerId:string;
 /** Whether it has a number of its own, and whether whoever published it has WhatsApp and takes calls. */contact:{number:boolean;whatsapp:boolean;calls:boolean}};
/** `shared`: the answer is kept for everybody (the picture of a shared link, the sitemap), so the person who asks is not looked at. */
export type Asking={shared?:boolean};
const copy=<T>(work:(m:typeof import('./boards-copy'))=>Promise<T|null>):Promise<T|null>|null=>areaRead('tableros')?import('./boards-copy').then(work).catch(()=>null):null;

/** Every job or promotion on its board. */
export const boardFromCopy=async(board:Board):Promise<Published[]|null>=>copy(m=>m.wholeBoard(board));
/** One, by the end of its address. */
export const publicationFromCopy=async(board:Board,slug:string,asking:Asking={}):Promise<Published|null>=>copy(m=>m.onePublication(board,slug,asking));
/** Requests, newest first, or the one of an address. */
export const requestsFromCopy=async(limit:number,offset:number,slug:string|undefined,asking:Asking={}):Promise<Record<string,unknown>[]|null>=>copy(m=>m.requests(limit,offset,slug,asking));
