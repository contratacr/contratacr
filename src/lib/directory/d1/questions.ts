import 'server-only';
import {areaRead} from '@/lib/data-d1';

// The door to the questions and visits of a place copied in Cloudflare D1 (docs/infra/preguntas-d1.md). The queries and their permissions are
// in questions-copy.ts, loaded only when the copy is on.
type Args=Record<string,unknown>;
type Client={rpc(name:string,args?:Args):unknown};
/** `db` for reading them: the same `db` while the copy is off. The person of `p_actor` must come from the session. */
export function readQuestions<T extends Client>(db:T):Pick<T,'rpc'>{
 if(!areaRead('preguntas'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=await import('./questions-copy').then(m=>m.questionsAnswerFromCopy(name,args)).catch(()=>undefined);
  return data===undefined?await (db.rpc(name,args) as PromiseLike<unknown>):{data,error:null};
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}
