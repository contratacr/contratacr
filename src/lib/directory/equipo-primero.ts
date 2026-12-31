import 'server-only';
import {firstHere,saidNo,waitingOf,type Waiting} from '@/lib/contact/first';
import {claimToDecideFromCopy} from './d1/claims';
import {reportToResolveFromCopy} from './d1/queues';
import {reviewToModerateFromCopy} from './d1/reviews';

// What the team decides of a claim, a review or a report, saved first in the encrypted base (docs/infra/equipo-primero-d1.md). Only loaded where TEAM_D1_WRITE was ever set, and only by the route that
// has just checked the administrator with their second step (getApiAdmin): with the accounts away, nobody decides anything, here either. The immutable log is written by the same function as always, in
// the same transaction as the decision; 986 looks again at who decides when it arrives.
type Result={data:unknown;error:{code?:string;hint?:string;message:string}|null};
type Input=Record<string,unknown>&{actionId:string};
export type TeamKind='claim'|'review'|'report';
const CALL={claim:'dir_admin_claim_decide',review:'dir_admin_review_moderate',report:'dir_admin_report_resolve'} as const,ID={claim:'claimId',review:'reviewId',report:'reportId'} as const;
export const isTeamKind=(k:string):k is TeamKind=>Object.hasOwn(CALL,k);
const /** One with documents lasts 30 days: with less than this left, the database says whether it expired. */CLAIM_MS=29*86_400_000;
const CLOSED:Record<string,string>={hide:'hidden',close:'closed_permanently',remove:'removed'};

/** Where a copy is off or old, or something is not clearly allowed, null: Supabase decides. */
const judge:Record<TeamKind,(actor:string,i:Input)=>Promise<{answer:unknown;name:string|null}|null>>={
 async claim(actor,i){
  // A dispute, or a place that somebody manages, takes it away from somebody: the database decides it.
  const c=await claimToDecideFromCopy(actor,String(i.claimId));
  return c&&Date.now()-Date.parse(String(c.created_at))<CLAIM_MS?{answer:{claimId:i.claimId,status:i.decision==='approve'?'approved':'rejected'},name:String(c.name)}:null;
 },
 async review(actor,i){
  const r=await reviewToModerateFromCopy(actor,String(i.reviewId));
  if(!r||(i.target==='reply'&&r.answered!==1))return null;
  const now=i.target==='reply'?r.reply:r.status,next=i.decision==='hide'?'hidden':i.decision==='restore'?'published':now;
  if(now!==i.expectedStatus||(i.decision!=='dismiss'&&next===now))return null;
  return{answer:{reviewId:i.reviewId,status:i.target==='review'?next:r.status,replyStatus:i.target==='reply'?next:r.reply},name:String(r.name)};
 },
 async report(actor,i){
  // To correct a place or move it to another section, the database looks at every detail.
  const closes=CLOSED[String(i.decision)];if(!closes&&i.decision!=='reject')return null;
  const r=await reportToResolveFromCopy({id:actor},String(i.reportId));
  if(!r||(closes&&(r.revision!==i.revision||r.status===closes)))return null;
  return{answer:{reportId:i.reportId,status:i.decision==='reject'?'rejected':'resolved'},name:String(r.name)};
 }};

/** `usual`: the call to Supabase, as always. `waits`: it is saved and logged when it arrives; until then the site stays as it is. */
export async function teamFirst(actor:string,kind:TeamKind,input:Input,usual:()=>PromiseLike<Result>):Promise<Result&{waits?:true}>{
 const r=await firstHere<Result>({part:'team',actor,act:input.actionId,item:`${kind}:${String(input[ID[kind]])}`,call:CALL[kind],input,usual,ok:a=>!a.error?true:saidNo(a.error.code)?false:null,judge:()=>judge[kind](actor,input)});
 return 'usual' in r?r.usual:'error' in r?{data:null,error:r.error}:{...r,error:null};
}
/** The queue without what this same administrator has just decided. For anybody else it is still there: if they decide it too, what was before goes first. What was put aside is shown again, to everybody. */
export async function withoutDecided<T>(actor:string,kind:TeamKind,items:T[]):Promise<T[]>{
 const waits=(await waitingOf(actor,'team')).filter((w:Waiting)=>!w.parked&&w.call===CALL[kind]);if(!waits.length)return items;
 const gone=new Set(waits.map(w=>String(w.input[ID[kind]]).toLowerCase()));
 return items.filter(i=>{const v=i as {id?:unknown;claimId?:unknown;reviewId?:unknown;reportId?:unknown};return!gone.has(String(v[ID[kind]]??v.id).toLowerCase());});
}
