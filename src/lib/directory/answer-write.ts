import 'server-only';
import {settleArea,writeLed} from '@/lib/data-d1';
import type {AnswerWrite} from './d1/answers-first';
import {closeUnsaved} from './unsaved-changes';

// The answer of a business to a question of its page (docs/infra/lo-del-dueno-primero-d1.md, section 9). Only loaded where QUESTIONS_D1_WRITE was ever set; without it, the route does what it always did.
type Usual={response:Response;error:null};
type Result={value?:unknown;response?:Response;error:{code?:string;hint?:string;message:string}|null};
const first=()=>import('./d1/answers-first');

/** `actor` comes from the session; from the Pro workspace of somebody else, never here: the permissions by role are only in the database. `usual`: the whole of what the route does without D1, with
 * its own checks and its own writeArea. null: it is not of whoever manages this business, or D1 does not say, and the route goes on as always. An answer never lands on another one, so nothing has to be sent before. */
export async function writeAnswer(actor:string,slug:string,input:Omit<AnswerWrite,'authorName'>,usual:()=>Promise<Response>):Promise<Result|null>{
 const m=await first(),place=await m.managedPlace(actor,slug,input.questionId);if(!place)return null;
 const asAlways=async():Promise<Usual>=>({response:await usual(),error:null}),change=m.answerAct(actor,{...input,authorName:place.name.slice(0,80)});
 const r:Result=await writeLed<Usual>('preguntas',place.id,change,asAlways,[]);
 // It was sent while they waited: when the database did not take it, it says why now, and there is nothing to tell them later.
 if(change&&!r.error&&!r.response&&await m.wasRefused(place.id,input.actionId)){await closeUnsaved(actor,{part:'answers',placeId:place.id,at:Date.now()}).catch(()=>{});return asAlways();}
 return r;
}
/** Before somebody reports an answer that they see: the database has it. */
export async function answerArrives(answerId:string):Promise<void>{
 await settleArea('preguntas',[await (await first()).placeOfAnswer(answerId)],true);
}
