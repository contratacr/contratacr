-- 772: appointment reminders get a sender (owner 2026-12-14). Until now the 24-hour reminders (294) were in-app only
-- and nothing ran them on a remote database. Now:
--  * Send window 08:00-17:00 Costa Rica for every automation (owner rule): the reminder moment is 24 h before the
--    appointment, moved into the same day's window (before 08:00 -> 08:00; after 16:45 -> 16:45, so the 15-minute due
--    slot of pro_appointment_reminder_due still closes by 17:00). pro_appointment_reminder_send_at() is that rule.
--  * Delivery through the EXISTING push path: reminders are written with push_suppressed=false, so the notifications
--    trigger queues them in notification_push_outbox and /api/internal/push/drain delivers them (production Worker cron;
--    on test only a manual «Push outbox drain» run, and test only holds push tokens registered on test).
--  * Who runs it: the main Worker cron -> /api/internal/pro/appointment-reminders-tick (only where PRO_ENABLED, i.e. the
--    test Worker), every 5 minutes inside the window. Owners still opt in through pro_appointment_reminder_rollout and
--    each person through pro_appointment_reminder_preferences (both empty by default): nothing is sent until then.
-- No e-mail: the Pro transactional e-mail module is mock-only, and test mirrors production profiles.
begin;
create or replace function public.pro_appointment_reminder_send_at(p_start timestamptz) returns timestamptz
language sql immutable parallel safe security invoker set search_path=public,pg_temp as $$
 select case
  when (d at time zone 'America/Costa_Rica')::time<time '08:00' then (((d at time zone 'America/Costa_Rica')::date+time '08:00') at time zone 'America/Costa_Rica')
  when (d at time zone 'America/Costa_Rica')::time>time '16:45' then (((d at time zone 'America/Costa_Rica')::date+time '16:45') at time zone 'America/Costa_Rica')
  else d end
 from (select p_start-interval '24 hours' d) x $$;

alter table public.notifications drop constraint if exists pro_appointment_reminder_data_check;
alter table public.notifications add constraint pro_appointment_reminder_data_check check(
 type not in ('pro_appointment_reminder_provider','pro_appointment_reminder_client') or coalesce((
  data is not null and jsonb_typeof(data)='object' and data @> '{"version":1,"action":"reminder_24h"}'::jsonb
  and jsonb_typeof(data->'push_suppressed')='boolean'
  and data ?& array['version','request_id','action','invalidated','link','push_suppressed']
  and (data-array['version','request_id','action','invalidated','link','push_suppressed'])='{}'::jsonb
  and jsonb_typeof(data->'request_id')='string' and (data->>'request_id')~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and jsonb_typeof(data->'invalidated')='boolean'
  and jsonb_typeof(data->'link')='string' and data->>'link'='/dashboard/profesional?tab='||case when type='pro_appointment_reminder_provider' then 'pro_agenda' else 'appointments' end||'&citaSolicitud='||(data->>'request_id')
 ),false)
) not valid;
alter table public.notifications validate constraint pro_appointment_reminder_data_check;

create or replace function public.pro_appointment_reminder_due(p_as_of timestamptz,p_request uuid default null,p_recipient uuid default null)
returns table(request_id uuid,recipient_id uuid,owner_id uuid,scheduled_start timestamptz,scheduled_end timestamptz,source_event_position bigint,due_at timestamptz)
language sql stable security invoker set search_path=public,pg_temp as $$
 select r.id,recipient.id,r.owner_id,pro_instant(w.start),pro_instant(w."end"),e.position,pro_appointment_reminder_send_at(pro_instant(w.start))
 from pro_appointment_requests r
 join pro_work w on w.user_id=r.owner_id and w.id=r.work_id and w."bookingClientId"=r.client_user_id::text and w."clientId"='reservation-'||r.client_user_id::text
 join professionals professional on professional.id=r.professional_id and professional.profile_id=r.owner_id and not coalesce(professional.is_banned,false)
 join profiles owner on owner.id=r.owner_id and not coalesce(owner.is_disabled,false)
 join pro_appointment_reminder_rollout rollout on rollout.owner_id=r.owner_id and rollout.enabled
 cross join lateral(values(r.owner_id),(r.client_user_id)) recipient(id)
 join profiles actor on actor.id=recipient.id and not coalesce(actor.is_disabled,false)
 join pro_appointment_reminder_preferences pref on pref.user_id=recipient.id and pref.enabled
 join lateral(select event.position,event.at from pro_appointment_events event where event.request_id=r.id and event.status='confirmed'
  and event.action in ('create','confirm','accept','reschedule') and event.start_at=pro_instant(w.start) and event.end_at=pro_instant(w."end") order by event.position desc limit 1)e on true
 where r.status='confirmed' and w.stage='scheduled' and not w.cancelled and pro_instant(w.start)>p_as_of
  and pro_appointment_reminder_send_at(pro_instant(w.start))<=p_as_of and p_as_of<pro_appointment_reminder_send_at(pro_instant(w.start))+interval '15 minutes'
  and e.at<=pro_appointment_reminder_send_at(pro_instant(w.start)) and pref.enabled_since<=pro_appointment_reminder_send_at(pro_instant(w.start)) and rollout.enabled_since<=pro_appointment_reminder_send_at(pro_instant(w.start))
  and (p_request is null or r.id=p_request) and (p_recipient is null or recipient.id=p_recipient)
  and not exists(select 1 from pro_appointment_reminder_receipts sent where sent.request_id=r.id and sent.scheduled_start=pro_instant(w.start) and sent.lead_minutes=1440 and sent.recipient_id=recipient.id);
$$;

create or replace function public.pro_appointment_reminders_run(p_as_of timestamptz default now(),p_limit integer default 100) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare candidate record;current_source record;batch jsonb;lock_owner uuid;lock_profile uuid;lock_professional uuid;notice uuid;notice_type text;created integer:=0;invalidated integer:=0;
begin
 if p_as_of is null or not isfinite(p_as_of) or p_limit is null or p_limit<1 or p_limit>500 then raise exception 'Invalid reminder run' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(d) order by d.due_at,d.request_id,d.recipient_id),'[]'::jsonb) into batch from (
  select * from pro_appointment_reminder_due(p_as_of) order by due_at,request_id,recipient_id limit p_limit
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
 return jsonb_build_object('created',created,'invalidated',invalidated,'hasMore',exists(select 1 from pro_appointment_reminder_due(p_as_of)));
end $$;

revoke all on function public.pro_appointment_reminder_send_at(timestamptz) from public,anon,authenticated;
grant execute on function public.pro_appointment_reminder_send_at(timestamptz) to service_role;
revoke all on function pro_appointment_reminder_due(timestamptz,uuid,uuid),pro_appointment_reminders_run(timestamptz,integer) from public,anon,authenticated;
grant execute on function pro_appointment_reminder_due(timestamptz,uuid,uuid),pro_appointment_reminders_run(timestamptz,integer) to service_role;
notify pgrst,'reload schema';
commit;
