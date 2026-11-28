// Team: five fictitious team-member accounts (created by core) join the company through the app's own invite/accept
// writers (pro_company_team_mutate: the owner invites, the member accepts with its verified e-mail), get a custom role
// (pro_custom_roles_mutate), and receive per-project grants (pro_team_mutate invite/accept) so task assignees,
// managers, crew, time entries and comments can name them. The invite e-mail is sent by the /api route only; the RPCs
// called here send nothing. Codes are derived deterministically, so a rerun replays the same actions.
import crypto from 'node:crypto';
import {must,uuid,appModules} from '../lib.mjs';

const S='team';
const CROCKFORD='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const companyCode=key=>[...crypto.createHash('sha256').update(`contratacr:pro-demo:v1:company-code:${key}`).digest()].slice(0,16).map(n=>CROCKFORD[n&31]).join('');
const jobCode=key=>crypto.createHash('sha256').update(`contratacr:pro-demo:v1:job-code:${key}`).digest('hex');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
// Company role (access level) + named custom role per member.
export const MEMBERS=[
 {key:'gerencia',baseRole:'admin',role:{key:'gerencia',name:'Gerencia',capabilities:['read','work.write','lead.write','sales.write','finance.write','company.write','settings.write','team.manage','inventory.write','price.write']}},
 {key:'administracion',baseRole:'manager',role:{key:'administracion',name:'Administración',capabilities:['read','lead.write','sales.write','finance.write','price.write','inventory.write']}},
 {key:'supervisor',baseRole:'member',role:{key:'supervisor',name:'Supervisor de obra',capabilities:['read','work.write','inventory.write']}},
 {key:'diseno',baseRole:'member',role:{key:'diseno',name:'Diseño',capabilities:['read','work.write','lead.write']}},
 {key:'lectura',baseRole:'read_only',role:{key:'lectura',name:'Solo lectura',capabilities:['read']}},
];
// Per-project grants (contributor can work on tasks; viewer reads).
const GRANTS={gerencia:['p1','p2','p3','p4','p5','p7','p8','p9','p10','p11'],administracion:['p1','p2','p4','p5','p8','p9','p10'],supervisor:['p1','p2','p4','p5','p8','p9','p10','p11'],diseno:['p1','p3','p5','p6','p7','p8'],lectura:['p1','p5']};
const grantRole=key=>key==='lectura'?'viewer':'contributor';

/** Reads the demo team from the database: {key:{userId,name,memberId,grants:{workId:grantId}}}. Safe to call from any section. */
export async function loadTeam(ctx){
 const out={};
 for(const m of MEMBERS){
  const acc=ctx.accounts?.[m.key];if(!acc)continue;
  const member=await must('member',ctx.db.from('pro_company_members').select('id,member_name').eq('owner_id',ctx.owner).eq('member_user_id',acc.id).eq('active',true).maybeSingle());
  const grants=await must('grants',ctx.db.from('pro_team_grants').select('id,work_id').eq('owner_id',ctx.owner).eq('member_user_id',acc.id).eq('active',true));
  out[m.key]={userId:acc.id,name:acc.name,email:acc.email,memberId:member?.id??null,grants:Object.fromEntries(grants.map(g=>[g.work_id,g.id]))};
 }
 return out;
}

export async function seed(ctx){
 const {db,apply,owner,log}=ctx;
 const app=appModules("export {customRoleMutationSchema} from './src/lib/pro/operations';export {companyTeamMutationSchema} from './src/lib/pro/team-roles';export {teamMutationSchema} from './src/lib/pro/team';");
 const rpc=async(name,args)=>must(name,db.rpc(name,args));
 let writes=0,members=0,roles=0,grants=0;
 for(const m of MEMBERS){
  const acc=ctx.accounts?.[m.key];
  // 1. Custom role.
  const roleId=uuid(`${S}:role:${m.role.key}`);
  const role=await must('role',db.from('pro_company_custom_roles').select('id').eq('owner_id',owner).eq('id',roleId).maybeSingle());
  if(!role){writes++;if(apply)await rpc('pro_custom_roles_mutate',{p_actor:owner,p_owner:owner,p_input:app.customRoleMutationSchema.parse({action:'save',actionId:uuid(`${S}:role:${m.role.key}:save`),roleId,revision:0,name:m.role.name,baseRole:m.baseRole,capabilities:m.role.capabilities})});}
  roles++;
  if(!acc){writes+=1+GRANTS[m.key].length;continue;}
  // 2. Company membership: owner invites, member accepts (verified e-mail must match the invitation).
  let member=await must('member',db.from('pro_company_members').select('id,active').eq('owner_id',owner).eq('member_user_id',acc.id).maybeSingle());
  if(!member?.active){
   writes++;
   if(apply){
    const code=companyCode(m.key),invite=uuid(`${S}:company-invite:${m.key}`);
    const existing=await must('invite',db.from('pro_company_invites').select('id').eq('owner_id',owner).eq('id',invite).maybeSingle());
    if(!existing){const parsed=app.companyTeamMutationSchema.parse({action:'invite',actionId:invite,email:acc.email,role:m.baseRole,code,locale:'es'});const {code:_c,...rest}=parsed;
     await rpc('pro_company_team_mutate',{p_actor:owner,p_input:{...rest,codeHash:sha(code)},p_verified_email:null});}
    await rpc('pro_company_team_mutate',{p_actor:acc.id,p_input:{action:'accept',actionId:uuid(`${S}:company-accept:${m.key}`),codeHash:sha(code)},p_verified_email:acc.email});
    member=await must('member',db.from('pro_company_members').select('id,active').eq('owner_id',owner).eq('member_user_id',acc.id).maybeSingle());
   }
  }
  if(member?.active)members++;
  // 3. Named custom role on the member.
  if(member){
   const assigned=await must('assigned',db.from('pro_company_member_custom_roles').select('custom_role_id').eq('owner_id',owner).eq('member_id',member.id).maybeSingle());
   if(assigned?.custom_role_id!==roleId){writes++;if(apply)await rpc('pro_custom_roles_mutate',{p_actor:owner,p_owner:owner,p_input:app.customRoleMutationSchema.parse({action:'assign',actionId:uuid(`${S}:role-assign:${m.key}`),memberId:member.id,roleId})});}
  }
  // 4. Per-project grants.
  for(const p of GRANTS[m.key]){
   const workId=`ejemplo-${p}`;
   const g=await must('grant',db.from('pro_team_grants').select('id').eq('owner_id',owner).eq('work_id',workId).eq('member_user_id',acc.id).eq('active',true).maybeSingle());
   if(g){grants++;continue;}
   writes++;if(!apply)continue;
   const code=jobCode(`${m.key}:${p}`),invite=uuid(`${S}:job-invite:${m.key}:${p}`);
   const existing=await must('job invite',db.from('pro_team_invites').select('id').eq('owner_id',owner).eq('id',invite).maybeSingle());
   if(!existing){const parsed=app.teamMutationSchema.parse({action:'invite',actionId:invite,workId,role:grantRole(m.key),email:acc.email,code});const {code:_c,...rest}=parsed;
    await rpc('pro_team_mutate',{p_actor:owner,p_input:{...rest,codeHash:sha(parsed.code)},p_verified_email:null});}
   await rpc('pro_team_mutate',{p_actor:acc.id,p_input:{action:'accept',actionId:uuid(`${S}:job-accept:${m.key}:${p}`),codeHash:sha(code)},p_verified_email:acc.email});
   grants++;
  }
 }
 Object.assign(ctx.counts,{customRoles:roles,teamMembers:apply?members:MEMBERS.length,projectGrants:apply?grants:Object.values(GRANTS).flat().length});
 ctx.team=apply||ctx.owner?await loadTeam(ctx):{};
 log(S,apply?`${writes} writes`:`dry run: ${writes} writes pending`);
}
