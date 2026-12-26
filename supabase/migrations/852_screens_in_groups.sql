-- 852 (2026-12-26): receives the screens seen in groups (docs/infra/eventos-en-grupo.md, section 8). Needs nothing of 841 to 851.
-- D1 receives each screen first (USAGE_SCREENS_D1_WRITE, off by default) and the cron sends them here. A new function only: nothing that
-- exists changes, and nobody calls it until the variable is on.
--  * Each one is saved by record_app_usage itself (244): its rules, its keys and what it does with the team are the same. Only the hour of
--    the rows that it adds is then the one of the visit. Twice the same screen is one, as today.
--  * One that is refused (an account that no longer exists) does not hold back the rest.
--  * It does not take the lock of the copies.
-- Service role only. Undo: docs/infra/rollback/852_screens_in_groups.sql
begin;
set local lock_timeout='5s';
create function public.usage_screens_apply(p_screens jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare e jsonb;kept integer:=0;seen timestamptz;person uuid;
begin
 if jsonb_typeof(p_screens) is distinct from 'array' or p_until is null then raise exception 'Invalid screens' using errcode='22023';end if;
 if jsonb_array_length(p_screens)>1000 then raise exception 'Too many screens' using errcode='22023';end if;
 -- Whoever sent it no longer waits for it, and an account may have been deleted since.
 if clock_timestamp()>p_until then raise exception 'Screens too late' using errcode='57014';end if;
 for e in select value from jsonb_array_elements(p_screens) with ordinality order by ordinality loop
  begin
   seen:=least((e->>'at')::timestamptz,now());person:=(e->>'user')::uuid;
   perform public.record_app_usage(e->>'visitor',person,(e->>'session')::uuid,(e->>'screen')::uuid,e->>'runtime',e->>'path',e->>'tab',coalesce((e->>'first')::boolean,false));
   -- now() is the same in the whole transaction: the rows that have it are those that were added just now.
   update public.app_usage_events set created_at=seen where created_at=now() and event_key in('session:'||(e->>'runtime')||':'||((e->>'session')::uuid),'screen:'||(e->>'runtime')||':'||((e->>'screen')::uuid),
    'access:'||(e->>'runtime')||':'||((e->>'session')::uuid)||':'||person,'first:'||(e->>'runtime')||':'||(e->>'visitor'));
   update public.app_registration_sources set captured_at=seen where user_id=person and captured_at=now();
   kept:=kept+1;
  exception when integrity_constraint_violation or data_exception or raise_exception then null;
  end;
 end loop;
 return jsonb_build_object('received',jsonb_array_length(p_screens),'saved',kept);
end $$;
revoke all on function public.usage_screens_apply(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.usage_screens_apply(jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
