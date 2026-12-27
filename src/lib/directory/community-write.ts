import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {settleArea,writeLed} from '@/lib/data-d1';
import {avisarNoSeGuardo} from '@/lib/notifications/no-se-guardo';
import type {Ask,Part,Reply,Ruled} from './d1/community-first';

// What anybody with an account leaves on the page of a business (docs/infra/comunidad-primero-d1.md). Only loaded where QUESTIONS_D1_WRITE was ever set; without it, the routes do what they always did.
// `actor` comes from the session; from the Pro workspace of somebody else, never here. `usual`: the whole of what the route does without D1, with its own checks and its own writeArea.
type Result={value?:unknown;response?:Response;error:{code?:string;hint?:string;message:string}|null};
type Usual=()=>Promise<Response>;
const first=()=>import('./d1/community-first');
const body=(r:Response)=>r.clone().json().catch(()=>null) as Promise<Record<string,unknown>|null>;

/** The database does it, as always, and what D1 would have said is counted. It never changes the answer. */
async function compared(part:Part,place:string,ruled:Ruled|null,usual:Usual,differs?:(answer:Record<string,unknown>|null)=>boolean|Promise<boolean>):Promise<Response>{
 const m=await first(),would=ruled?await m.wouldTake(place,ruled):undefined,response=await usual();
 // Nothing to compare when either of them did not say.
 if(would!==undefined&&response.status<500)try{
  const how=would!==response.ok?would?'db_no':'d1_no':response.ok&&differs&&await differs(await body(response))?'other':'same';
  await m.counted(part,how);if(how!=='same')console.warn('[areas-d1] compared',part,how,response.status);
 }catch{/* only a count */}
 return response;
}
/** In D1 first. When the database did not take it while they waited, it says why now, as always. */
async function led(actor:string,place:string,ruled:Ruled|null,usual:Usual):Promise<Result>{
 const asAlways=async()=>({response:await usual(),error:null});
 const r:Result=await writeLed('preguntas',place,ruled?.act??null,asAlways,[]);
 return ruled&&!r.error&&!r.response&&await (await first()).refusedNow(actor,place,ruled.act.act)?asAlways():r;
}
/** A question, or an answer of somebody who does not manage the business. null: D1 does not decide it, and the route goes on as always. */
export async function writeInPage(actor:string,slug:string,what:{question:Ask}|{reply:Reply},en:boolean,usual:Usual):Promise<Result|null>{
 const m=await first();
 // The question may be on its way still: the database has it before anybody answers it.
 if('reply' in what&&!await questionArrives(what.reply.questionId))return {error:{message:'write pending'}};
 const page=await m.pageOf(slug,'asks');if(!page||(page.mode!=='1'&&page.mode!=='compare'))return null;
 const ruled='question' in what?m.questionAct(actor,slug,what.question,en):m.replyAct(actor,what.reply,en);
 return page.mode==='compare'?{response:await compared('asks',page.id,ruled,usual),error:null}:led(actor,page.id,ruled,usual);
}
/** "Estoy aquí". `at`: where the person says they are; only whether it is near is kept. */
export async function writeVisit(actor:string,slug:string,at:{lat?:number;lng?:number},usual:Usual):Promise<Result|null>{
 const m=await first(),page=await m.pageOf(slug,'visits');if(!page||(page.mode!=='1'&&page.mode!=='compare'))return null;
 // Without the promotions of the visit, the database gives the whole answer.
 const now=Date.now(),day=m.today(now),verified=m.near(page,at),offers=await m.visitOffers(page.id,day);if(!offers)return null;
 const ruled=m.visitAct(actor,verified,now);
 if(page.mode==='compare')return {response:await compared('visits',page.id,ruled,usual,x=>(verified&&x?.verified!==true)||JSON.stringify((x?.offers as {id:string}[]|undefined)?.map(o=>o.id).sort())!==JSON.stringify(offers.map(o=>o.id).sort())),error:null};
 const r=await led(actor,page.id,ruled,usual);if(r.error||r.response)return r;
 const v=r.value as {at:string;verified:boolean},left=await m.visitNow(actor,page.id,day);
 return {value:{checkedIn:true,verified:left?left.verified===1:v.verified,at:left?.at??v.at,day,offers},error:null};
}
/** Before somebody answers or reports a question that they see: the database has it. False: it could not be sent now. */
export async function questionArrives(id:string):Promise<boolean>{
 return settleArea('preguntas',[await (await first()).waitingQuestion(id)],true);
}

const GROUP=20,/** Six hours of trying are enough. */LATE_MS=6*3_600_000;
/** What somebody was told that was saved and the database refused later: they hear it once, in their notices. How many. */
export async function tellRefused(admin:Pick<SupabaseClient,'from'>,now=Date.now()):Promise<number>{
 const db=await (await import('@/lib/data-d1/copy')).database();if(!db)return 0;
 const {results}=await db.prepare("select r.actor,r.place_id place,r.at,p.slug,p.name from refused_changes r left join dir_places p on p.id=r.place_id where r.part='community' and r.at<=?1 order by r.at limit ?2").bind(now,GROUP).all<{actor:string;place:string;at:number;slug:string|null;name:string|null}>();
 let told=0;
 for(const r of results){
  const said=await avisarNoSeGuardo(admin,{que:'aporte',llave:`aporte:${r.place}:${r.at}`,userId:r.actor,nombre:r.name,link:r.slug?`/negocios/${encodeURIComponent(r.slug)}`:'/negocios'});
  if(!said&&now-r.at<LATE_MS)continue;
  await db.prepare("delete from refused_changes where actor=?1 and part='community' and place_id=?2 and at=?3").bind(r.actor,r.place,r.at).run();
  if(said)told++;
 }
 return told;
}
