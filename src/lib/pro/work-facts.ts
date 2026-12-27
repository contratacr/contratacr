// The header of a job (/api/pro/work-header), asked once for every block that shows it: the line under the title, the summary, the next step and the side column.
// Whoever asks in the same instant shares ONE request that has not left yet, so nobody gets an answer older than its own question. Whoever asks after it left makes another
// one, and the last to leave is the one that stays: what was read before saving never covers what was read after. Everybody on screen sees the same answer at once.
export type WorkFacts={workId:string;phase:string;planStart:string|null;planEnd:string|null;contractStatus:'draft'|'shared'|'accepted'|'declined'|null;estimateAccepted:boolean;estimateAwaitingContinue?:boolean};
export type WorkFactsState={facts:WorkFacts|null;failed:boolean};
export const NO_FACTS:WorkFactsState={facts:null,failed:false};
/** What can change it from somewhere else. */
export const WORK_FACTS_EVENTS=['focus','ccr:pro-quote-changed','ccr:pro-schedule-changed'] as const;

type Entry={state:WorkFactsState;shown:Set<()=>void>;waiting:boolean;turn:number;stop:()=>void};
export function workFactsStore(read:(workId:string)=>Promise<unknown>,target:Pick<Window,'addEventListener'|'removeEventListener'>){
 const jobs=new Map<string,Entry>();
 const put=(entry:Entry,state:WorkFactsState)=>{entry.state=state;for(const tell of [...entry.shown])tell();};
 async function leave(workId:string,entry:Entry){
  entry.waiting=false;if(!entry.shown.size)return;
  const turn=++entry.turn;
  try{
   const body=await read(workId) as WorkFacts|null;if(turn!==entry.turn)return;
   if(body?.workId!==workId)throw Error();
   put(entry,{facts:body,failed:false});
  }catch{if(turn===entry.turn)put(entry,{facts:entry.state.facts,failed:true});}
 }
 /** Read it again. Only for a job that somebody is showing. */
 const ask=(workId:string)=>{const entry=jobs.get(workId);if(!entry||entry.waiting)return;entry.waiting=true;queueMicrotask(()=>void leave(workId,entry));};
 return{
  ask,
  /** By hand, after a failure: it is loading again, not failed. */
  retry(workId:string){const entry=jobs.get(workId);if(entry?.state.failed)put(entry,{facts:entry.state.facts,failed:false});ask(workId);},
  state:(workId:string)=>jobs.get(workId)?.state??NO_FACTS,
  /** The last block that leaves takes the answer with it: a job that is opened again is read again. */
  show(workId:string,tell:()=>void){
   let entry=jobs.get(workId);
   if(!entry){
    const again=()=>ask(workId);for(const name of WORK_FACTS_EVENTS)target.addEventListener(name,again);
    entry={state:NO_FACTS,shown:new Set(),waiting:false,turn:0,stop:()=>{for(const name of WORK_FACTS_EVENTS)target.removeEventListener(name,again);}};jobs.set(workId,entry);
   }
   const mine=entry;mine.shown.add(tell);
   return()=>{mine.shown.delete(tell);if(mine.shown.size)return;mine.turn++;mine.stop();if(jobs.get(workId)===mine)jobs.delete(workId);};
  },
 };
}
