-- 930 (2026-12-27): whoever is taken out of a business, or leaves it, also loses the invitations to that same business that were still waiting (docs/pro/team-roles-local.md). Needs 307 and 842; it does not depend on 929.
--  * In the same transaction as the removal, and only the pending ones of that owner for the email of that person: the one they joined with and the one of their account.
--  * An invitation made afterwards works as always. Accepted and cancelled ones stay as they are. Applying it changes no row by itself.
--  * If that invitation is being accepted at that very moment, one of the two waits or fails, and can be tried again.
-- Service role only. Undo: docs/infra/rollback/930_member_invites_end.sql (at any time; what was cancelled stays cancelled).
begin;

create or replace function public.pro_company_member_invites_end(p_owner uuid,p_member uuid,p_email text,p_actor uuid) returns void
language plpgsql set search_path=public,pg_temp as $$
declare b public.pro_company_invites;a public.pro_company_invites;
begin
 for b in select * from public.pro_company_invites where owner_id=p_owner and status='pending'
   and email in(select lower(btrim(e)) from unnest(array[p_email,(select p.email from public.profiles p where p.id=p_member)]) e where btrim(coalesce(e,''))<>'') order by id for update loop
  update public.pro_company_invites set status='cancelled',revision=revision+1,updated_at=now() where owner_id=p_owner and id=b.id returning * into a;
  insert into public.pro_company_team_events(owner_id,actor_id,actor_name,action_id,action,invite_id,before_state,after_state)
  values(p_owner,p_actor,public.pro_team_name(p_actor),gen_random_uuid(),'cancel_invite',b.id,public.pro_company_invite_json(b),public.pro_company_invite_json(a));
 end loop;
end $$;
revoke all on function public.pro_company_member_invites_end(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.pro_company_member_invites_end(uuid,uuid,text,uuid) to service_role;

-- One line more in the function that takes somebody out, over its definition of today. Running this again changes nothing.
do $m$
declare def text:=pg_get_functiondef('public.pro_company_team_mutate(uuid,jsonb,text)'::regprocedure);line text:=$l$  if act in('remove','leave') then perform public.pro_company_member_invites_end(owner,m.member_user_id,m.member_email,p_actor);end if;$l$||chr(10);
 mark text:=$k$  after_state:=public.pro_company_member_json(m);answer:=jsonb_build_object('member',after_state);
 end if;$k$;
begin
 if position('pro_company_member_invites_end' in def)>0 then return;end if;
 if (length(def)-length(replace(def,mark,'')))/length(mark)<>1 then raise exception '930: pro_company_team_mutate is not the expected one';end if;
 execute replace(def,mark,line||mark);
end $m$;

commit;
