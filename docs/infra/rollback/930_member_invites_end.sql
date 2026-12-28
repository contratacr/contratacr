-- Undo of 930: taking somebody out of a business leaves the invitations to it that were waiting. What was already cancelled is not given back. In any order with the undo of 929.
begin;
do $m$
declare def text:=pg_get_functiondef('public.pro_company_team_mutate(uuid,jsonb,text)'::regprocedure);
begin
 if position('pro_company_member_invites_end' in def)>0 then execute replace(def,$l$  if act in('remove','leave') then perform public.pro_company_member_invites_end(owner,m.member_user_id,m.member_email,p_actor);end if;$l$||chr(10),'');end if;
 if position('pro_company_member_invites_end' in pg_get_functiondef('public.pro_company_team_mutate(uuid,jsonb,text)'::regprocedure))>0 then raise exception '930: the line is still there';end if;
end $m$;
drop function if exists public.pro_company_member_invites_end(uuid,uuid,text,uuid);
commit;
