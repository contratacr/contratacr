import {businessSchema} from './business';
import {crTodayISO} from '@/lib/time-cr';

/**
 * A new job through the existing agenda writer (GET then PATCH /api/pro/agenda -> saveAppointment -> pro_patch_core).
 * Shared by «Crear proyecto» and by «¿Ya aceptó el cliente?», so accepting a quote never sends the person to another
 * section to type the customer and the title again. `id` is one identity per attempt: a retry after a lost answer finds
 * the saved job instead of creating another. `retry` says there was an earlier attempt: only then is there something to look
 * for (asking on the first one always answered 404).
 */
export type NewWork={id:string;clientId:string;clientName:string;service:string;start:string;end:string;retry?:boolean};
export type CreateWorkResult='saved'|'conflict'|'invalid'|'uncertain'|'failed';
type Fetch=(url:string,init?:RequestInit)=>Promise<Response>;
export async function createWork(actor:string,input:NewWork,request:Fetch=(url,init)=>fetch(url,init)):Promise<CreateWorkResult>{
 try{
  if(input.retry){
   const existing=await request('/api/pro/agenda?'+new URLSearchParams({id:input.id}),{cache:'no-store'});
   if(existing.ok){const body=await existing.json();if(body.userId!==actor)return 'uncertain';businessSchema.shape.work.element.parse(body.work);return 'saved';}
   if(existing.status!==404)return 'uncertain';
  }
  const day=crTodayISO(),page=await request('/api/pro/agenda?'+new URLSearchParams({day,month:day.slice(0,7),mode:'day'}),{cache:'no-store'});
  if(!page.ok)return 'uncertain';
  const current=await page.json();if(current.userId!==actor||!Number.isInteger(current.revision))return 'uncertain';
  const work={id:input.id,client:input.clientName,service:input.service,stage:input.start?'scheduled':'new',start:input.start,end:input.end,clientId:input.clientId,cancelled:false};
  const saved=await request('/api/pro/agenda',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:current.revision,work})});
  if(saved.ok)return 'saved';
  // A server failure after sending may still have saved it; the retry checks first.
  return saved.status===409?'conflict':saved.status===400?'invalid':saved.status>=500?'uncertain':'failed';
 }catch{return 'uncertain';}
}
