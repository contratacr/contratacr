-- "Administrar mi negocio" in objects (docs/infra/negocio-en-objetos.md, section 6): with some businesses in their objects and others here, the reminders of appointments of the first
-- ones are given from their objects. This is pro_appointment_reminders_run (772) without them: the rows that stayed behind remind nobody. The one of 772 stays as it was, and is the
-- one that is called while no business is away. Undo: docs/infra/rollback/970_pro_reminders_except.sql.
create or replace function public.pro_appointment_reminders_run_except(p_as_of timestamptz,p_limit integer,p_except uuid[]) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare candidate record;current_source record;batch jsonb;lock_owner uuid;lock_profile uuid;lock_professional uuid;notice uuid;notice_type text;created integer:=0;invalidated integer:=0;
begin
 if p_as_of is null or not isfinite(p_as_of) or p_limit is null or p_limit<1 or p_limit>500 or p_except is null or array_position(p_except,null) is not null then raise exception 'Invalid reminder run' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(d) order by d.due_at,d.request_id,d.recipient_id),'[]'::jsonb) into batch from (
  select * from pro_appointment_reminder_due(p_as_of) where owner_id<>all(p_except) order by due_at,request_id,recipient_id limit p_limit
 )d;
 -- Moderation updates these rows without owner advisory locks. Lock identities
 -- first, before owner/appointment locks, then revalidate the candidate below.
 for lock_profile in select id from (
  select (value->>'owner_id')::uuid id from jsonb_array_elements(batch)
  union select (value->>'recipient_id')::uuid id from jsonb_array_elements(batch)
 )identities order by id loop
  perform 1 from profiles where id=lock_profile for share;
 end loop;
 for lock_professional in select distinct r.professional_id from pro_appointment_requests r
  join jsonb_array_elements(batch)b on (b.value->>'request_id')::uuid=r.id order by r.professional_id loop
  perform 1 from professionals where id=lock_professional for share;
 end loop;
 -- Acquire all owner locks first in a stable order. A recipient may also be an
 -- owner: never take their advisory lock after retaining a preference row lock.
 for lock_owner in select distinct (value->>'owner_id')::uuid from jsonb_array_elements(batch) order by 1 loop
  perform pg_advisory_xact_lock(hashtextextended(lock_owner::text,0));
 end loop;
 for candidate in select * from jsonb_to_recordset(batch) as x(request_id uuid,recipient_id uuid,owner_id uuid) loop
  -- Same ordering as appointment writers: owner advisory before request/work.
  perform 1 from pro_appointment_requests where id=candidate.request_id for update skip locked;
  if not found then continue;end if;
  perform 1 from pro_work where user_id=candidate.owner_id and id=(select work_id from pro_appointment_requests where id=candidate.request_id) for update skip locked;
  if not found then continue;end if;
  perform 1 from pro_appointment_reminder_rollout where owner_id=candidate.owner_id for share;
  perform 1 from pro_appointment_reminder_preferences where user_id=candidate.recipient_id for share;
  invalidated:=invalidated+pro_appointment_reminder_invalidate(candidate.request_id);
  select * into current_source from pro_appointment_reminder_due(p_as_of,candidate.request_id,candidate.recipient_id);
  if not found then continue;end if;
  insert into pro_appointment_reminder_receipts(request_id,scheduled_start,scheduled_end,recipient_id,owner_id,source_event_position,evaluated_as_of)
  values(current_source.request_id,current_source.scheduled_start,current_source.scheduled_end,current_source.recipient_id,current_source.owner_id,current_source.source_event_position,p_as_of) on conflict do nothing;
  if not found then continue;end if;
  notice_type:=case when current_source.recipient_id=current_source.owner_id then 'pro_appointment_reminder_provider' else 'pro_appointment_reminder_client' end;
  insert into notifications(user_id,type,title,message,data,read) values(current_source.recipient_id,notice_type,'Recordatorio de cita','Consulte la fecha y hora actuales de su cita.',jsonb_build_object('version',1,'request_id',current_source.request_id,'action','reminder_24h','invalidated',false,'link','/dashboard/profesional?tab='||case when current_source.recipient_id=current_source.owner_id then 'pro_agenda' else 'appointments' end||'&citaSolicitud='||current_source.request_id::text,'push_suppressed',false),false) returning id into notice;
  if notice is null then raise exception 'Reminder notice not inserted' using errcode='23514';end if;
  update pro_appointment_reminder_receipts set notification_id=notice where request_id=current_source.request_id and scheduled_start=current_source.scheduled_start and lead_minutes=1440 and recipient_id=current_source.recipient_id;
  created:=created+1;
 end loop;
 return jsonb_build_object('created',created,'invalidated',invalidated,'hasMore',exists(select 1 from pro_appointment_reminder_due(p_as_of) where owner_id<>all(p_except)));
end $$;
revoke all on function public.pro_appointment_reminders_run_except(timestamptz,integer,uuid[]) from public,anon,authenticated;
grant execute on function public.pro_appointment_reminders_run_except(timestamptz,integer,uuid[]) to service_role;
