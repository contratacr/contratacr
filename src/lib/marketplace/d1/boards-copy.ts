import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {claveDeTramo,rangoDePrefijo,tramoFicha} from '@/lib/marketplace-url';
import {crTodayISO} from '@/lib/time-cr';
import type {Asking,Board,Published} from './boards';

// Jobs, promotions and requests from their copy in Cloudflare D1 (docs/infra/tableros-d1.md). Off unless BOARDS_D1_SYNC and BOARDS_D1_READ are 1. The
// copy only holds what was on a board when it was copied; the last day of a publication ends by the clock, so every query looks at `ends_on`.
const TABLE:Record<Board,string>={empleos:'board_jobs',promociones:'board_offers'};
const ask=async(what:string,sql:string,args:readonly unknown[],{shared}:Asking={})=>(await queryArea('tableros',what,[{sql,args}],shared))?.[0]??null;
const published=(r:Record<string,unknown>):Published=>{const {contact,...row}=JSON.parse(r.page as string) as Record<string,unknown>;return {row,ownerId:r.owner_id as string,contact:contact as Published['contact']};};
/** The ids that an address may be, or null. */
const range=(slug:string)=>{const k=claveDeTramo(slug);if(k.id)return [k.id,k.id];if(!k.prefijo)return null;const r=rangoDePrefijo(k.prefijo);return [r.desde,r.hasta];};

export async function wholeBoard(board:Board){
 const rows=await ask(board,`select owner_id,page from ${TABLE[board]} where ends_on is null or ends_on>=?1`,[crTodayISO()]);
 // Without what only the page of one publication reads.
 return rows&&rows.map(published).map(p=>{const {updated_at:_u,screening_questions:_q,...row}=p.row;void _u;void _q;return {...p,row};});
}
export async function onePublication(board:Board,slug:string,asking:Asking){
 const ids=range(slug);if(!ids)return null;
 const rows=await ask(`one of ${board}`,`select owner_id,page from ${TABLE[board]} where id>=?1 and id<=?2 and(ends_on is null or ends_on>=?3) limit 2`,[...ids,crTodayISO()],asking);
 // Two that begin alike, or a short address whose title is another: the database knows also those that are closed.
 if(rows?.length!==1)return null;
 const one=published(rows[0]!),asked=slug.trim().toLowerCase(),id=one.row.id as string;
 return board==='promociones'||ids[0]===ids[1]||/^[0-9a-f]{8}$/.test(asked)||asked.startsWith(tramoFicha(String(one.row.title??''),id))?one:null;
}
export async function requests(limit:number,offset:number,slug:string|undefined,asking:Asking){
 const ids=slug===undefined?null:range(slug);if(slug!==undefined&&!ids)return null;
 const rows=await ask('requests',`select page from board_requests${ids?' where id>=?3 and id<=?4':''} order by created_at desc,id desc limit ?1 offset ?2`,[limit,offset,...ids??[]],asking);
 return rows&&(!ids||rows.length)?rows.map(r=>JSON.parse(r.page as string) as Record<string,unknown>):null;
}
