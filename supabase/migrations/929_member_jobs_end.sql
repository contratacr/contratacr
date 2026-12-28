-- 929 (2026-12-27): whoever is taken out of a business, or leaves it, also loses the invitations to single jobs of that business (docs/pro/team-roles-local.md). Needs 307.
--  * In the same transaction as the removal: the grants of that person in the jobs of that owner end, and the invitations to a job that they had not accepted are revoked.
--    Everything that a grant opens looks at it in each request, so what is already open stops answering in the next one.
--  * Only of that owner and of that person. Whoever was never a member has no row there, and never comes through here: customers, subcontractors and people invited to one job.
--  * Joining the business again gives back the role in it, not those grants: each job needs a new invitation.
--  * Applying it changes no row by itself.
-- Service role only. Undo: docs/infra/rollback/929_member_jobs_end.sql (at any time; what was ended stays ended).
begin;

create or replace function public.pro_company_member_jobs_end(p_owner uuid,p_member uuid,p_email text,p_actor uuid) returns void
language plpgsql set search_path=public,pg_temp as $$
declare wid text;g public.pro_team_grants;i public.pro_team_invites;emails text[];
begin
 select array_agg(distinct lower(btrim(e))) into emails from unnest(array[p_email,(select p.email from public.profiles p where p.id=p_member)]) e where btrim(coalesce(e,''))<>'';
 for wid in select x.work_id from (select work_id from public.pro_team_grants where owner_id=p_owner and member_user_id=p_member and active
   union select work_id from public.pro_team_invites where owner_id=p_owner and status='pending' and recipient_email=any(emails)) x order by 1 loop
  -- The same lock as pro_team_mutate, always in the same order: an invitation that is being accepted now ends too.
  perform pg_advisory_xact_lock(hashtextextended('pro-work-tasks:'||p_owner::text||':'||wid,0));
  for i in update public.pro_team_invites set status='revoked',revision=revision+1 where owner_id=p_owner and work_id=wid and status='pending' and recipient_email=any(emails) returning * loop
   insert into public.pro_team_events(owner_id,work_id,actor_id,actor_name,action_id,action,role,before_projected,after_projected)
   values(p_owner,wid,p_actor,public.pro_team_name(p_actor),gen_random_uuid(),'cancel_invite',i.role,jsonb_build_object('role',i.role,'status','pending','revision',i.revision-1),jsonb_build_object('role',i.role,'status',i.status,'revision',i.revision));
  end loop;
  for g in update public.pro_team_grants set active=false,revision=revision+1,updated_at=now() where owner_id=p_owner and work_id=wid and member_user_id=p_member and active returning * loop
   insert into public.pro_team_events(owner_id,work_id,actor_id,actor_name,action_id,action,grant_id,role,before_projected,after_projected)
   values(p_owner,wid,p_actor,public.pro_team_name(p_actor),gen_random_uuid(),'revoke',g.id,g.role,jsonb_build_object('role',g.role,'active',true,'revision',g.revision-1),jsonb_build_object('role',g.role,'active',false,'revision',g.revision));
  end loop;
 end loop;
end $$;
revoke all on function public.pro_company_member_jobs_end(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.pro_company_member_jobs_end(uuid,uuid,text,uuid) to service_role;

-- One line more in the function that takes somebody out, over its definition of today (307, with the codes of 842). Running this again changes nothing.
do $m$
declare def text:=pg_get_functiondef('public.pro_company_team_mutate(uuid,jsonb,text)'::regprocedure);line text:=$l$  if act in('remove','leave') then perform public.pro_company_member_jobs_end(owner,m.member_user_id,m.member_email,p_actor);end if;$l$||chr(10);
 mark text:=$k$  after_state:=public.pro_company_member_json(m);answer:=jsonb_build_object('member',after_state);
 end if;$k$;
begin
 if position('pro_company_member_jobs_end' in def)>0 then return;end if;
 if (length(def)-length(replace(def,mark,'')))/length(mark)<>1 then raise exception '929: pro_company_team_mutate is not the expected one';end if;
 execute replace(def,mark,line||mark);
end $m$;

commit;
