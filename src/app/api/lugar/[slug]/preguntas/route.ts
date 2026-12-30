import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {areaWasFirst,writeArea} from '@/lib/data-d1';
import {readQuestions} from '@/lib/directory/d1/questions';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {cookies} from 'next/headers';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import type {z} from 'zod';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {inItsObject,mayInBusiness,memberOfDatabase} from '@/lib/pro/core/role-today';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {featureReasonText,qaPostSchema} from '@/lib/directory/place-features';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// LOCAL PRO ONLY (place features round, development only): questions & answers of a place.
//  GET  → dir_place_questions_public (published questions/answers, business answers first, no ids of people).
//  POST {type:'question'} → dir_question_ask; {type:'answer'} → dir_answer_post; {type:'flag'} → dir_qa_flag_create.
//  Signed in only. Name = profile name snapshot. A company member answering for the business works in the owner's Pro
//  workspace (cookie): the answer is posted as the owner's account with p_member = the member (SQL checks the role).
async function memberContext(db:ReturnType<typeof createAdminClient>,userId:string,slug:string){
 const owner=(await cookies()).get(PRO_WS_COOKIE)?.value;
 if(!owner||!/^[0-9a-f-]{36}$/i.test(owner)||owner===userId)return null;
 const place=await db.from('dir_places').select('id').eq('slug',slug).maybeSingle();if(!place.data)return null;
 const manages=await db.from('dir_place_managers').select('id').eq('place_id',place.data.id).eq('user_id',owner).eq('status','active').maybeSingle();
 return manages.data?owner:null;
}
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 const limited=await enforceRateLimit(req,'dir-qa-read',60,60_000);if(limited)return limited;
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const r=await readQuestions(createAdminClient()).rpc('dir_place_questions_public',{p_slug:slug});
 if(r.error)return dirDbError(r.error);return r.data?dirOk(r.data):dirFail(404,'not_found');
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'dir-qa',10,60_000);if(limited)return limited;
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const en=req.headers.get('accept-language')?.toLowerCase().startsWith('en')??false;
 let raw:unknown;try{raw=await proBoundedJson(req,4096);}catch{return dirFail(400,'invalid');}
 const body=qaPostSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const user=await knownPerson(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const db=createAdminClient();
 if(body.data.type==='flag'){
  const {type:_type,...flag}=body.data;void _type;
  // The answer of a business may still be on its way to the database (docs/infra/lo-del-dueno-primero-d1.md, section 9).
  if(areaWasFirst('preguntas')){
   if(flag.targetKind==='answer')await (await import('@/lib/directory/answer-write')).answerArrives(flag.targetId);
   else await (await import('@/lib/directory/community-write')).questionArrives(flag.targetId);
  }
  // The question/answer must belong to this place.
  const own=flag.targetKind==='question'?await db.from('dir_questions').select('dir_places!inner(slug)').eq('id',flag.targetId).maybeSingle()
   :await db.from('dir_answers').select('dir_questions!inner(dir_places!inner(slug))').eq('id',flag.targetId).maybeSingle();
  if(own.error)return dirFail(503,'unavailable');
  const ownSlug=own.data?(flag.targetKind==='question'?(own.data as unknown as {dir_places:{slug:string}}).dir_places.slug:(own.data as unknown as {dir_questions:{dir_places:{slug:string}}}).dir_questions.dir_places.slug):null;
  if(ownSlug!==slug)return dirFail(404,'not_found');
  const r=await db.rpc('dir_qa_flag_create',{p_actor:user.id,p_input:JSON.parse(JSON.stringify(flag))});
  return r.error?dirDbError(r.error):dirOk({ok:true});
 }
 if(body.data.type==='answer'){const suspended=await suspendedBusiness(req,user.id);if(suspended)return suspended;}
 if(areaWasFirst('preguntas')){
  const input=body.data,workspace=(await cookies()).get(PRO_WS_COOKIE)?.value,usual=()=>askOrAnswer(req,db,user.id,slug,input,en);
  // From the workspace of somebody else, only the database knows the role.
  if(!workspace||workspace===user.id){
   const page=await import('@/lib/directory/community-write');let r;
   if(input.type==='answer'){const {type:_t,...a}=input;void _t;r=await (await import('@/lib/directory/answer-write')).writeAnswer(user.id,slug,a,usual)??await page.writeInPage(user.id,slug,{reply:a},en,usual);}
   else{const {type:_t,...q}=input;void _t;r=await page.writeInPage(user.id,slug,{question:q},en,usual);}
   if(r)return r.response??(r.error?dirDbError(r.error):dirOk(r.value));
  }
 }
 return askOrAnswer(req,db,user.id,slug,body.data,en);
}
/** A question, or an answer: who writes, with what name, and the function of the database. A closed account can still hold an open session: it publishes nothing (saved first in D1, the
 * database refuses it, 917, and the answer comes from here). */
async function askOrAnswer(req:Request,db:ReturnType<typeof createAdminClient>,userId:string,slug:string,input:Exclude<z.infer<typeof qaPostSchema>,{type:'flag'}>,en:boolean){
 const profile=await db.from('profiles').select('full_name,is_disabled').eq('id',userId).maybeSingle();
 if(profile.error)return dirFail(503,'unavailable',featureReasonText('unavailable',en));
 if(!profile.data||profile.data.is_disabled)return dirFail(403,'account_disabled',featureReasonText('account_disabled',en));
 const authorName=(profile.data.full_name as string|null)?.trim().slice(0,80)||(en?'ContrataCR user':'Persona usuaria de ContrataCR');
 if(input.type==='question'){
  const {type:_t,...q}=input;void _t;
  const r=await writeArea('preguntas',()=>db.rpc('dir_question_ask',{p_actor:userId,p_input:{...q,slug,authorName}}));
  return r.error?dirDbError(r.error):dirOk(r.data);
 }
 const {type:_t,...a}=input;void _t;
 // The question must belong to this place.
 const q=await db.from('dir_questions').select('dir_places!inner(slug)').eq('id',a.questionId).maybeSingle();
 if(q.error)return dirFail(503,'unavailable');if(!q.data||(q.data.dir_places as unknown as {slug:string}).slug!==slug)return dirFail(404,'not_found');
 const owner=await memberContext(db,userId,slug);
 let actor=userId,member:string|null=null,name=authorName;
 if(owner){
  const suspended=await suspendedBusiness(req,owner);if(suspended)return suspended;
  const there=await inItsObject(owner);if(there===null)return dirFail(503,'unavailable',featureReasonText('unavailable',en));
  actor=owner;member=await memberOfDatabase(userId,owner);
  // The role is looked at by the function of the database, or by the object when the team is there.
  if(there){const may=await mayInBusiness(db,userId,owner,'listing.publish','/api/lugar/[slug]/preguntas');if(may!=='yes')return may==='no'?dirDbError({code:'42501',hint:'dir_tool_role'}):dirFail(503,'unavailable',featureReasonText('unavailable',en));
   // Without them the function does not know who it is: nobody answers their own question.
   const asked=await db.from('dir_questions').select('author_id').eq('id',a.questionId).maybeSingle();if(asked.error)return dirFail(503,'unavailable',featureReasonText('unavailable',en));
   if(asked.data?.author_id===userId)return dirDbError({code:'42501',hint:'dir_qa_own_question'});}
  const biz=await db.from('dir_places').select('name').eq('slug',slug).maybeSingle();name=(biz.data?.name as string|undefined)?.slice(0,80)??authorName;
 }else{
  const managed=await db.from('dir_places').select('id,name,dir_place_managers!inner(user_id,status)').eq('slug',slug).eq('dir_place_managers.user_id',userId).eq('dir_place_managers.status','active').maybeSingle();
  if(managed.data)name=(managed.data.name as string).slice(0,80);
 }
 const r=await writeArea('preguntas',()=>db.rpc('dir_answer_post',{p_actor:actor,p_member:member,p_input:{...a,authorName:name}}));
 return r.error?dirDbError(r.error):dirOk(r.data);
}
