// Client side: the fictitious client account (core: Gabriela Rojas Vargas, @contratacr.test) is linked to her
// project p1 the way the app does it: the owner creates a project invitation (pro_work_client_invitations_mutate)
// and the client accepts it (pro_work_client_invitation_accept → pro_work_client_link_apply, which creates the
// confirmed appointment request whose id client-side writers need: approvals, selections, messages, dashboard).
// The invitation e-mail is sent only by the /api route; the RPCs here send nothing ('project_link' is not a notice).
import crypto from 'node:crypto';
import {must,uuid,tid} from '../lib.mjs';

const S='client';
export const CLIENT_LINKS=[{project:'p1'}];
const token=key=>crypto.createHash('sha256').update(`contratacr:pro-demo:v1:client-token:${key}`).digest('base64url');
const tokenHash=t=>crypto.createHash('sha256').update('ccr-work-invite:v1:'+t,'utf8').digest('hex');

/** {workId:requestId} of the demo client's confirmed links. Safe to call from any section. */
export async function loadClientLinks(ctx){
 const c=ctx.accounts?.cliente;if(!c)return {};
 const rows=await must('client links',ctx.db.from('pro_appointment_requests').select('id,work_id').eq('owner_id',ctx.owner).eq('client_user_id',c.id).in('status',['confirmed','completed']));
 return Object.fromEntries(rows.filter(r=>r.work_id).map(r=>[r.work_id,r.id]));
}

export async function seed(ctx){
 const {db,apply,owner,log}=ctx;
 const client=ctx.accounts?.cliente;let writes=0;
 const links=await loadClientLinks(ctx);
 for(const l of CLIENT_LINKS){
  const workId=tid(l.project);
  if(links[workId])continue;
  writes++;if(!apply||!client)continue;
  const invitationId=uuid(`${S}:invite:${l.project}`),t=token(l.project);
  const existing=await must('invitation',db.from('pro_work_client_invitations').select('id').eq('id',invitationId).maybeSingle());
  if(!existing)await must('invite',db.rpc('pro_work_client_invitations_mutate',{p_actor:owner,p_input:{action:'create',actionId:uuid(`${S}:invite-action:${l.project}`),workId,invitationId,expiresInDays:30,tokenHash:tokenHash(t)}}));
  await must('accept',db.rpc('pro_work_client_invitation_accept',{p_actor:client.id,p_input:{action:'accept',actionId:uuid(`${S}:accept:${l.project}`),tokenHash:tokenHash(t)}}));
 }
 ctx.clientLinks=await loadClientLinks(ctx);
 ctx.counts.clientLinks=apply?Object.keys(ctx.clientLinks).length:CLIENT_LINKS.length;
 log(S,apply?`${writes} writes`:`dry run: ${writes} writes pending`);
}
