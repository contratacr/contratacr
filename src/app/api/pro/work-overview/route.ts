import {z} from 'zod';
import {proActor,proDbError,proFail,proInternalFinanceAllowed,proQuery,proRouteHeaders} from '@/lib/pro/route-common';
import {workOverviewParts,workOverviewSchemas,type WorkOverviewPart} from '@/lib/pro/work-overview';
import {PRO_ENABLED} from '@/lib/pro/enabled';

// Round 4A: job overview widgets (owner only, read-only). `parts=client,schedule,…` answers the widgets of one screen in one request: one
// permission check instead of one for each, and at most two questions to the database at a time.
const workId=z.string().trim().min(1).max(160);
const query=z.union([z.object({workId,part:z.enum(workOverviewParts)}).strict(),
 z.object({workId,parts:z.string().max(120).transform(value=>value.split(',')).pipe(z.array(z.enum(workOverviewParts)).min(1).max(workOverviewParts.length).refine(list=>new Set(list).size===list.length))}).strict()]);
type Db=NonNullable<Awaited<ReturnType<typeof proActor>>['db']>;
async function readPart(db:Db,actor:string,work:string,part:WorkOverviewPart):Promise<{body:unknown}|{fail:Response}>{
 const result=await db.rpc('pro_work_overview_read',{p_actor:actor,p_work:work,p_part:part});
 if(result.error)return {fail:proDbError(result.error,'El trabajo cambió. Actualice.')};
 if(!result.data)return {fail:proFail(404,'Trabajo no disponible.')};
 let body=result.data as Record<string,unknown>;
 if(part==='open'){
  // Round 5: overdue / upcoming installments and a plan waiting for the customer (owner only, read-only).
  const plan=await db.rpc('pro_payment_plan_notices',{p_actor:actor,p_work:work});
  if(plan.error)return {fail:proDbError(plan.error,'El trabajo cambió. Actualice.')};
  const n=(plan.data??{}) as {overdueCount?:number;overdueCents?:number;upcomingCount?:number;awaitingAcceptance?:boolean};
  body={...body,paymentOverdue:n.overdueCount??0,paymentOverdueCents:n.overdueCents??0,paymentUpcoming:n.upcomingCount??0,paymentAwaiting:n.awaitingAcceptance??false};
 }
 if(part==='finance'&&!await proInternalFinanceAllowed())body={...body,costCents:null,committedCents:null,resultCents:null,resultWithCommittedCents:null,resultBasis:null,uncostedCount:0,costsHidden:true};
 return {body:workOverviewSchemas[part].parse(body)};
}
export async function GET(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 try{
  const a=await proActor(req);if(a.error)return a.error;const raw=proQuery(req);const q=raw?query.safeParse(raw):null;
  if(!q?.success)return proFail(400,'Consulta inválida.');const input=q.data;
  if('part' in input){const one=await readPart(a.db,a.user.id,input.workId,input.part);return 'fail' in one?one.fail:Response.json(one.body,{headers:proRouteHeaders});}
  // A part that fails is left out: its widget offers «Reintentar» and the others stay.
  const parts:Partial<Record<WorkOverviewPart,unknown>>={},pending=[...input.parts];let failed:Response|null=null;
  const lane=async()=>{for(let part=pending.shift();part;part=pending.shift()){const one=await readPart(a.db,a.user.id,input.workId,part).catch(()=>({fail:proFail(503,'No se pudo cargar el resumen. Reintente.')}));if('fail' in one)failed=one.fail;else parts[part]=one.body;}};
  await Promise.all([lane(),lane()]);
  return failed&&!Object.keys(parts).length?failed:Response.json({parts},{headers:proRouteHeaders});
 }catch{return proFail(503,'No se pudo cargar el resumen. Reintente.');}
}
