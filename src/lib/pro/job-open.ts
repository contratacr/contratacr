/** What the list already knows of a project, so opening it paints its name, customer and dates in the same frame (owner 2026-12-29:
 * no flicker between the list and the project). Memory of this page only; a project says its own data as soon as it arrives. */
export type JobSeed={id:string;name:string;client:string;start:string;end:string};
const seeds=new Map<string,JobSeed>(),told=new Set<()=>void>();
const MAX=300;
export function rememberJobs(jobs:readonly {id:string;name:string;client:string;start?:string|null;end?:string|null}[]){
 let changed=false;
 for(const job of jobs){
  const next={id:job.id,name:job.name,client:job.client,start:job.start??'',end:job.end??''},old=seeds.get(job.id);
  if(old&&old.name===next.name&&old.client===next.client&&old.start===next.start&&old.end===next.end)continue;
  seeds.delete(job.id);seeds.set(job.id,next);changed=true;
 }
 while(seeds.size>MAX)seeds.delete(seeds.keys().next().value!);
 if(changed)for(const tell of [...told])tell();
}
export const jobSeed=(id:string|null|undefined)=>id?seeds.get(id)??null:null;
export function onJobSeeds(tell:()=>void){told.add(tell);return()=>{told.delete(tell);};}
/** Another account in the same page must not see them. */
export function forgetJobs(){seeds.clear();}

/** The arrow of the panel's header while a project is open: the project answers it (unsaved changes, an open section, where it came from). */
export const PRO_JOB_BACK='ccr:pro-job-back';

/** Dates of a project in one line; the date once when it starts and ends the same day. */
export function jobDate(value:string,en:boolean){
 if(!value.trim())return en?'Not scheduled':'Sin programar';
 const at=Date.parse(value);if(!Number.isFinite(at))return en?'Date unavailable':'Fecha no disponible';
 return new Intl.DateTimeFormat(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',dateStyle:'medium',timeStyle:'short'}).format(new Date(at));
}
const crDay=(value:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
export function jobDateSpan(start:string,end:string,en:boolean){
 const from=jobDate(start,en),to=jobDate(end,en);if(!start.trim()||!end.trim())return start.trim()?from:to;
 const sameDay=Number.isFinite(Date.parse(start))&&Number.isFinite(Date.parse(end))&&crDay(start)===crDay(end);
 return from+' – '+(sameDay?new Intl.DateTimeFormat(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',timeStyle:'short'}).format(new Date(end)):to);
}
