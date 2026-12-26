-- 908 (2026-12-26): taking a block away, in one step (src/lib/direct-chat/bloqueo.ts). Needs 222 and 232. The conversations between the two are taken first, so a
-- block that arrives at that moment waits for this one, or is already seen here. If the other person blocks too, the conversation stays blocked, by them; a row of
-- theirs from before this block does not count, because the conversation was open with it. The site does the same step by step until this is applied.
-- Service role only: the route says whose session it is. Undo: docs/infra/rollback/908_unblock_in_one_step.sql.
begin;
set local lock_timeout='5s';
create function public.remove_user_block(p_blocker uuid,p_blocked uuid,p_conversation_id uuid default null) returns void
language plpgsql security definer set search_path='' as $$
declare mia timestamptz;suya timestamptz;vale boolean;
begin
 if p_blocker is null or p_blocked is null or p_blocker=p_blocked then raise exception 'Invalid block' using errcode='22023';end if;
 perform 1 from public.direct_conversations c where (c.client_id,c.professional_profile_id) in((p_blocker,p_blocked),(p_blocked,p_blocker)) order by c.id for update;
 delete from public.user_blocks where blocker_id=p_blocker and blocked_id=p_blocked returning created_at into mia;
 select created_at into suya from public.user_blocks where blocker_id=p_blocked and blocked_id=p_blocker;
 -- Five seconds: the two hours may come from different clocks.
 vale:=suya is not null and (mia is null or suya>=mia-interval '5 seconds');
 update public.direct_conversations c set status=case when vale then c.status else 'open' end,blocked_by=case when vale then p_blocked end,updated_at=now()
  where (c.client_id,c.professional_profile_id) in((p_blocker,p_blocked),(p_blocked,p_blocker)) and c.status='blocked' and c.blocked_by=p_blocker and (p_conversation_id is null or c.id=p_conversation_id);
end $$;
revoke all on function public.remove_user_block(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.remove_user_block(uuid,uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
