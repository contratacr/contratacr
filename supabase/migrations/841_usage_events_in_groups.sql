-- 841 (2026-12-25): receives usage events in groups (docs/infra/eventos-en-grupo.md). Needs nothing of 840.
-- D1 receives each event first (USAGE_EVENTS_D1_WRITE, off by default) and the cron sends them here. A new function only: no
-- table, trigger or function that exists changes, and nothing calls it until the variable is on.
--  * Twice the same event is one: its identifier is made once, before it is saved anywhere.
--  * The rules of the tables still decide here: own activity (246), administrators (241, 251), kinds of event (242), accounts and
--    profiles that no longer exist. What they refuse is not saved, as today, and does not hold back the rest.
--  * It does not take the lock of the copies (8080001).
-- Service role only. Undo: docs/infra/rollback/841_usage_events_in_groups.sql
begin;
set local lock_timeout='5s';
create function public.usage_events_apply(p_interactions jsonb,p_journeys jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare total integer;kept integer:=0;n integer;e jsonb;kind text;one boolean:=false;
begin
 if jsonb_typeof(p_interactions) is distinct from 'array' or jsonb_typeof(p_journeys) is distinct from 'array' or p_until is null then raise exception 'Invalid events' using errcode='22023';end if;
 total:=jsonb_array_length(p_interactions)+jsonb_array_length(p_journeys);
 if total>1000 then raise exception 'Too many events' using errcode='22023';end if;
 -- Whoever sent it no longer waits for it, and an account may have been deleted since.
 if clock_timestamp()>p_until then raise exception 'Events too late' using errcode='57014';end if;
 begin
  insert into public.interaction_events(id,created_at,event_type,professional_id,viewer_user_id,visitor_hash,source,locale,category_id,metadata)
   select x.id,least(x.created_at,clock_timestamp()),x.event_type,x.professional_id,x.viewer_user_id,x.visitor_hash,x.source,x.locale,x.category_id,coalesce(x.metadata,'{}')
   from jsonb_to_recordset(p_interactions) x(id uuid,created_at timestamptz,event_type text,professional_id uuid,viewer_user_id uuid,visitor_hash text,source text,locale text,category_id text,metadata jsonb)
   where(x.viewer_user_id is null or exists(select 1 from public.profiles p where p.id=x.viewer_user_id)) and(x.professional_id is null or exists(select 1 from public.professionals p where p.id=x.professional_id))
   on conflict(id) do nothing;
  get diagnostics kept=row_count;
  insert into public.app_journey_events(event_id,created_at,action,target,section,value,viewer_user_id,visitor_hash,runtime)
   select x.event_id,least(x.created_at,clock_timestamp()),x.action,x.target,x.section,x.value,x.viewer_user_id,x.visitor_hash,x.runtime
   from jsonb_to_recordset(p_journeys) x(event_id uuid,created_at timestamptz,action text,target text,section text,value integer,viewer_user_id uuid,visitor_hash text,runtime text)
   where x.viewer_user_id is null or exists(select 1 from public.profiles p where p.id=x.viewer_user_id)
   on conflict(event_id) do nothing;
  get diagnostics n=row_count;kept:=kept+n;
 exception when integrity_constraint_violation or data_exception then one:=true;kept:=0;
 end;
 -- One of them cannot be saved: one by one, and only that one stays out.
 if one then
  for kind,e in select 'interaction',value from jsonb_array_elements(p_interactions) union all select 'journey',value from jsonb_array_elements(p_journeys) loop
   begin
    if kind='interaction' then
     insert into public.interaction_events(id,created_at,event_type,professional_id,viewer_user_id,visitor_hash,source,locale,category_id,metadata)
      values((e->>'id')::uuid,least((e->>'created_at')::timestamptz,clock_timestamp()),e->>'event_type',(e->>'professional_id')::uuid,(e->>'viewer_user_id')::uuid,e->>'visitor_hash',e->>'source',e->>'locale',e->>'category_id',coalesce(nullif(e->'metadata','null'),'{}'))
      on conflict(id) do nothing;
    else
     insert into public.app_journey_events(event_id,created_at,action,target,section,value,viewer_user_id,visitor_hash,runtime)
      values((e->>'event_id')::uuid,least((e->>'created_at')::timestamptz,clock_timestamp()),e->>'action',e->>'target',e->>'section',(e->>'value')::integer,(e->>'viewer_user_id')::uuid,e->>'visitor_hash',e->>'runtime')
      on conflict(event_id) do nothing;
    end if;
    get diagnostics n=row_count;kept:=kept+n;
   exception when integrity_constraint_violation or data_exception then null;
   end;
  end loop;
 end if;
 return jsonb_build_object('received',total,'saved',kept);
end $$;
revoke all on function public.usage_events_apply(jsonb,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.usage_events_apply(jsonb,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
