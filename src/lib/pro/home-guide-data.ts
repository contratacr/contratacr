import 'server-only';
import type {createAdminClient} from '@/lib/supabase/admin';
import type {Capability} from './team-roles';
import {crTodayISO} from '@/lib/time-cr';
import {inObject,outside} from './core/door';
import {RULES,STEPS,STEP_KEYS,type HomeGuide,type RuleKey,type StepKey,type Suggestion} from './home-guide';

type Db=ReturnType<typeof createAdminClient>;
/** Null for the owner, who sees everything. */
export type HomeAccess={role:string;capabilities:readonly string[];denied:Record<string,string[]>}|null;
export function homeAllows(access:HomeAccess,needs:Capability,module:string,finance=false){
 if(!access)return true;
 if(finance&&access.role!=='admin'&&access.role!=='manager')return false;
 const denied=access.denied[module]??[];
 return access.capabilities.includes(needs)&&!denied.includes('view')&&!denied.includes('edit');
}
/** What a member's role allows in that business; undefined when it cannot be known. */
export async function homeAccess(db:Db,owner:string,member:string|null):Promise<HomeAccess|undefined>{
 if(!member)return null;
 const {data,error}=await db.rpc('pro_team_workspace_resolve',{p_member:member,p_owner:owner});if(error||!data)return undefined;
 const role=data as {role:string;capabilities:string[]|null;denied:Record<string,string[]>|null};
 return {role:role.role,capabilities:role.capabilities??[],denied:role.denied??{}};
}
const DAY=86400000,PER_KIND=5;
const ago=(value:string,now:number)=>Math.max(0,Math.floor((now-Date.parse(value))/DAY));
const one=<T,>(value:T|T[]|null|undefined):T|null=>Array.isArray(value)?value[0]??null:value??null;
type Row=Omit<Suggestion,'kind'>;

const rows=async <T,>(query:PromiseLike<{data:T[]|null;error:unknown}>):Promise<T[]>=>{const {data,error}=await query;if(error)throw Object.assign(Error('home guide'),{cause:error});return data??[];};
const some=async(query:PromiseLike<{data:unknown[]|null;error:unknown}>)=>(await rows(query)).length>0;

/** With the business in its object: the same, already read there (core/home.ts). One question for the steps and the suggestions of a request. */
type There={steps:Record<'customer'|'quote'|'appointment'|'project',boolean>;suggestions:Partial<Record<RuleKey,Row[]>>};
const asked=new WeakMap<Db,Promise<There>>();
function there(db:Db):Promise<There>{
 const now=asked.get(db)??Promise.resolve(db.rpc('pro_home_guide_read' as never)).then(({data,error})=>{if(error)throw Object.assign(Error('home guide'),{cause:error});return data as unknown as There;});
 asked.set(db,now);return now;
}
/** The first steps `access` may do. Null: none is theirs. Undefined: one could not be read, and nothing is said without knowing. */
export async function readHomeSteps(db:Db,owner:string,access:HomeAccess):Promise<HomeGuide['steps']>{
 const steps:Record<StepKey,()=>Promise<{done:boolean;missing:'details'|'logo'|null}>>={
  business:async()=>{
   const account=inObject(db)?outside(db):db;
   const [profile,brand,person]=await Promise.all([
    rows(db.from('professionals').select('business_name,call_phone,whatsapp').eq('profile_id',owner).limit(1)),
    rows(db.from('pro_document_branding').select('logo_path').eq('owner_id',owner).limit(1)),
    rows(account.from('profiles').select('full_name,phone,avatar_url').eq('id',owner).limit(1))]);
   const p=profile[0] as {business_name:string|null;call_phone:string|null;whatsapp:string|null}|undefined,me=person[0] as {full_name:string|null;phone:string|null;avatar_url:string|null}|undefined;
   // What the account already filled in counts (owner 2026-12-31): the person's name and phone, and the profile photo as the logo.
   const details=!!(p?.business_name?.trim()||me?.full_name?.trim())&&!!(p?.call_phone?.trim()||p?.whatsapp?.trim()||me?.phone?.trim()),logo=!!(brand[0] as {logo_path:string|null}|undefined)?.logo_path||!!me?.avatar_url?.trim();
   return {done:details&&logo,missing:!details&&!logo?null:!details?'details':!logo?'logo':null};
  },
  product:async()=>({done:await some(db.from('pro_products').select('id').eq('user_id',owner).eq('archived',false).limit(1)),missing:null}),
  customer:async()=>({done:await some(db.from('pro_clients').select('id').eq('user_id',owner).eq('archived',false).limit(1)),missing:null}),
  quote:async()=>({done:await some(db.from('pro_private_estimates').select('id').eq('owner_id',owner).limit(1)),missing:null}),
  appointment:async()=>({done:await some(db.from('pro_work').select('id').eq('user_id',owner).neq('start','').limit(1)),missing:null}),
  // A project is the work with no date yet, the one of a quote, or the one already finished.
  project:async()=>{const [work,invoice]=await Promise.all([some(db.from('pro_work').select('id').eq('user_id',owner).or('start.eq.,quoteId.neq.,stage.eq.completed').limit(1)),some(db.from('pro_invoice_drafts').select('id').eq('user_id',owner).limit(1))]);return {done:work||invoice,missing:null};},
 };
 if(inObject(db)){const products=outside(db);steps.product=async()=>({done:await some(products.from('pro_products').select('id').eq('user_id',owner).eq('archived',false).limit(1)),missing:null});for(const key of ['customer','quote','appointment','project'] as const)steps[key]=async()=>({done:(await there(db)).steps[key],missing:null});}
 const mine=STEP_KEYS.filter(key=>homeAllows(access,STEPS[key].needs,STEPS[key].module));
 const done=await Promise.all(mine.map(async key=>({key,...await steps[key]()}))).catch(()=>undefined);
 return done&&!done.length?null:done;
}

/** What there is to suggest: only of `owner`, and only the questions `access` may see. */
export async function readHomeSuggestions(db:Db,owner:string,access:HomeAccess):Promise<Suggestion[]>{
 const now=Date.now(),today=crTodayISO(),shift=(days:number)=>new Date(Date.parse(today+'T12:00:00Z')+days*DAY).toISOString().slice(0,10);
 const names=async(ids:string[])=>{const unique=[...new Set(ids.filter(Boolean))];if(!unique.length)return new Map<string,string>();
  return new Map((await rows(db.from('pro_clients').select('id,name').eq('user_id',owner).in('id',unique))).map(row=>[(row as {id:string}).id,(row as {name:string}).name]));};
 const shared=async(statuses:string[],before?:string)=>{
  let query=db.from('pro_private_estimate_publications').select('id,estimate_id,client_id,created_at,pro_private_estimate_publication_states!inner(status)').eq('owner_id',owner).in('pro_private_estimate_publication_states.status',statuses);
  if(before)query=query.lte('created_at',before);
  return await rows(query.order('created_at',{ascending:true}).limit(30)) as unknown as {id:string;estimate_id:string;client_id:string;created_at:string}[];
 };
 const rules:Record<RuleKey,()=>Promise<Row[]>>={
  invoice_overdue:async()=>{
   const drafts=(await rows(db.from('pro_invoice_drafts').select('id,receiver_name,pro_invoice_preparation!inner(planned_date,credit_days),pro_invoice_draft_management(archived)').eq('user_id',owner).lt('pro_invoice_preparation.planned_date',today).order('created_at',{ascending:true}).limit(60)) as unknown as {id:string;receiver_name:string;pro_invoice_preparation:{planned_date:string;credit_days:number}|{planned_date:string;credit_days:number}[];pro_invoice_draft_management:{archived:boolean}|{archived:boolean}[]|null}[])
    .flatMap(row=>{const plan=one(row.pro_invoice_preparation);if(!plan?.planned_date||one(row.pro_invoice_draft_management)?.archived)return [];const due=Date.parse(plan.planned_date+'T12:00:00Z')+plan.credit_days*DAY,days=Math.round((Date.parse(today+'T12:00:00Z')-due)/DAY);return days>0?[{id:row.id,name:row.receiver_name,days}]:[];})
    .sort((a,b)=>b.days-a.days).slice(0,12);
   // What is still open is the same number the reports of the business use.
   const open=await Promise.all(drafts.map(async row=>{const {data,error}=await db.rpc('pro_report_draft_open',{p_owner:owner,p_draft:row.id});if(error)throw Object.assign(Error('home guide'),{cause:error});return Number(data)>0;}));
   return drafts.filter((_,index)=>open[index]);
  },
  appointment_tomorrow:async()=>{
   const from=shift(1)+'T00:00:00-06:00',to=shift(2)+'T00:00:00-06:00';
   const list=await rows(db.from('pro_appointment_requests').select('id,client_name,requested_start,proposed_start').eq('owner_id',owner).in('status',['requested','proposed']).or(`and(proposed_start.gte.${from},proposed_start.lt.${to}),and(proposed_start.is.null,requested_start.gte.${from},requested_start.lt.${to})`).limit(PER_KIND)) as {id:string;client_name:string}[];
   return list.map(row=>({id:row.id,name:row.client_name,days:null}));
  },
  quote_accepted:async()=>{
   const list=await shared(['accepted']);if(!list.length)return [];
   const ids=list.map(row=>row.id),[agreed,recorded]=await Promise.all([
    rows(db.from('pro_private_estimate_work_agreements').select('publication_id').eq('owner_id',owner).in('publication_id',ids)),
    rows(db.from('pro_quote_recorded_acceptances').select('publication_id').eq('owner_id',owner).not('work_id','is',null).in('publication_id',ids))]);
   const taken=new Set([...agreed,...recorded].map(row=>(row as {publication_id:string}).publication_id)),rest=list.filter(row=>!taken.has(row.id)).slice(0,PER_KIND),who=await names(rest.map(row=>row.client_id));
   return rest.map(row=>({id:row.estimate_id,name:who.get(row.client_id)??'',days:null}));
  },
  quote_waiting:async()=>{
   const list=(await shared(['awaiting_claim','shared'],new Date(now-3*DAY).toISOString())).slice(0,PER_KIND),who=await names(list.map(row=>row.client_id));
   return list.map(row=>({id:row.estimate_id,name:who.get(row.client_id)??'',days:ago(row.created_at,now)}));
  },
  project_without_invoice:async()=>{
   const list=await rows(db.from('pro_work').select('id,client').eq('user_id',owner).eq('stage','completed').not('cancelled','is',true).order('position',{ascending:false}).limit(30)) as {id:string;client:string}[];if(!list.length)return [];
   const billed=new Set((await rows(db.from('pro_invoice_drafts').select('work_id').eq('user_id',owner).in('work_id',list.map(row=>row.id)))).map(row=>(row as {work_id:string}).work_id));
   return list.filter(row=>!billed.has(row.id)).slice(0,PER_KIND).map(row=>({id:row.id,name:row.client,days:null}));
  },
  customer_without_contact:async()=>(await rows(db.from('pro_clients').select('id,name').eq('user_id',owner).eq('archived',false).eq('phone','').eq('email','').order('position',{ascending:false}).limit(PER_KIND)) as {id:string;name:string}[]).map(row=>({...row,days:null})),
  product_without_price:async()=>(await rows(outside(db).from('pro_products').select('id,name').eq('user_id',owner).eq('archived',false).eq('price',0).order('position',{ascending:false}).limit(PER_KIND)) as {id:string;name:string}[]).map(row=>({...row,days:null})),
  expense_without_receipt:async()=>{
   const list=await rows(db.from('pro_internal_expenses').select('id,concept').eq('user_id',owner).gte('expense_date',shift(-60)).order('created_at',{ascending:false}).limit(30)) as {id:string;concept:string}[];if(!list.length)return [];
   const kept=new Set((await rows(db.from('pro_expense_receipts').select('expense_id').eq('user_id',owner).eq('archived',false).in('expense_id',list.map(row=>row.id)))).map(row=>(row as {expense_id:string}).expense_id));
   return list.filter(row=>!kept.has(row.id)).slice(0,PER_KIND).map(row=>({id:row.id,name:row.concept,days:null}));
  },
  // Only for who already has customers: a new business completes its first steps before.
  team_invite:async()=>{
   const [members,invites,clients]=await Promise.all([some(db.from('pro_company_members').select('id').eq('owner_id',owner).limit(1)),some(db.from('pro_company_invites').select('id').eq('owner_id',owner).limit(1)),rows(db.from('pro_clients').select('id').eq('user_id',owner).eq('archived',false).limit(3))]);
   return !members&&!invites&&clients.length>=3?[{id:'team',name:'',days:null}]:[];
  },
 };
 // One that fails is only missing: the others are still true.
 if(inObject(db))for(const kind of Object.keys(rules) as RuleKey[])if(kind!=='product_without_price')rules[kind]=async()=>(await there(db)).suggestions[kind]??[];
 const safe=async(read:()=>Promise<Row[]>)=>{try{return await read();}catch(error){console.error('[home-guide]',(error as {cause?:{code?:string}}).cause?.code??'');return [];}};
 const mine=(Object.keys(RULES) as RuleKey[]).filter(kind=>homeAllows(access,RULES[kind].needs,RULES[kind].module,RULES[kind].finance));
 return (await Promise.all(mine.map(kind=>safe(rules[kind]).then(list=>list.map(row=>({kind,...row,name:row.name.slice(0,200)})))))).flat();
}
