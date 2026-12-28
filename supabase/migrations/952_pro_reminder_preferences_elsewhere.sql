-- 952: whoever asked a business that keeps its appointments outside the database (docs/infra/negocio-en-objetos.md) may also turn on their reminders.
-- The function of 294 takes one more value, false by default: without it everything answers as before. Only the service role runs it.
begin;
drop function if exists public.pro_appointment_reminder_preferences_record(uuid,jsonb);
create or replace function public.pro_appointment_reminder_preferences_record(p_actor uuid,p_input jsonb default null,p_elsewhere boolean default false) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare s pro_appointment_reminder_preferences;prior pro_appointment_reminder_preference_actions;aid uuid;available boolean;result jsonb;
begin
 if p_actor is null or not exists(select 1 from profiles where id=p_actor and not coalesce(is_disabled,false)) then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,0));
 available:=coalesce(p_elsewhere,false) or pro_appointment_reminder_available(p_actor);
 if p_input is not null then
  if jsonb_typeof(p_input) is distinct from 'object' or not(p_input ?& array['enabled','expectedRevision','actionId']) or (p_input-array['enabled','expectedRevision','actionId'])<>'{}'::jsonb
   or jsonb_typeof(p_input->'enabled') is distinct from 'boolean' or jsonb_typeof(p_input->'expectedRevision') is distinct from 'number' or (p_input->>'expectedRevision')!~'^[0-9]{1,9}$' then raise exception 'Invalid reminder preference' using errcode='22023';end if;
  aid:=(p_input->>'actionId')::uuid;if aid is null then raise exception 'Missing action identity' using errcode='22023';end if;
  select * into prior from pro_appointment_reminder_preference_actions where user_id=p_actor and action_id=aid;
  if found then
   if prior.input is distinct from p_input then raise exception 'Changed retry' using errcode='22023';end if;
   return prior.result||jsonb_build_object('available',available);
  end if;
 end if;
 select * into s from pro_appointment_reminder_preferences where user_id=p_actor for update;
 if p_input is not null then
  if (p_input->>'expectedRevision')::integer<>coalesce(s.revision,0) then raise exception 'Reminder preference changed' using errcode='40001';end if;
  if (p_input->>'enabled')::boolean and not available then raise exception 'Reminders are not enabled here' using errcode='42501';end if;
  insert into pro_appointment_reminder_preferences(user_id,enabled,revision,enabled_since)
  values(p_actor,(p_input->>'enabled')::boolean,coalesce(s.revision,0)+1,case when (p_input->>'enabled')::boolean then coalesce(s.enabled_since,clock_timestamp()) end)
  on conflict(user_id) do update set enabled=excluded.enabled,revision=excluded.revision,enabled_since=excluded.enabled_since,updated_at=now() returning * into s;
 end if;
 result:=jsonb_build_object('enabled',coalesce(s.enabled,false),'revision',coalesce(s.revision,0),'available',available);
 if p_input is not null then insert into pro_appointment_reminder_preference_actions values(p_actor,aid,p_input,result);end if;
 return result;
end $$;
revoke all on function public.pro_appointment_reminder_preferences_record(uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.pro_appointment_reminder_preferences_record(uuid,jsonb,boolean) to service_role;
notify pgrst,'reload schema';
commit;
