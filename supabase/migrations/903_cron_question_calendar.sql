-- 903 (2026-12-26): the question of the minute (847, 857) also answers for the reminders of appointments and the hourly digest of Pro
-- (docs/infra/tareas-con-una-pregunta.md, section 9). Needs 857 and 849.
--  cron_pending: the same, with two more queues, `reminders` and `digest`. What it already answered does not change. Nobody asks for them until `more` is `all` in D1.
--  An index of the conversions that were sent and still have their data: the minute asks for them too, and without it that is the whole table. Almost always empty.
-- Undo: docs/infra/rollback/903_cron_question_calendar.sql, with `more` off in D1.
begin;
set local lock_timeout='5s';

create index if not exists growth_conversion_events_leftover on public.growth_conversion_events(sent_at) where status='sent' and payload is not null;
create or replace function public.cron_pending(p_areas text[] default '{}',p_professionals boolean default false,p_directory boolean default false,p_queues text[] default '{}') returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare res jsonb:='{}';work boolean;local timestamp;soon timestamptz:=clock_timestamp()+interval '10 seconds';
begin
 if p_areas is null or p_professionals is null or p_directory is null or p_queues is null or not p_queues<@array['push','email','meta','notices','reminders','digest'] then raise exception 'Invalid cron request' using errcode='22023';end if;
 if cardinality(p_areas)>0 then res:=res||jsonb_build_object('areas',public.area_sync_pending(p_areas));end if;
 -- As the first lines of prof_sync_changes and dir_sync_changes, which also say that somebody is still reading.
 if p_professionals then
  work:=not public.prof_sync_active() or exists(select 1 from public.prof_sync_log);
  if not work then update public.prof_sync_state set read_at=clock_timestamp() where read_at<clock_timestamp()-interval '10 minutes';end if;
  res:=res||jsonb_build_object('professionals',work);
 end if;
 if p_directory then
  work:=not public.dir_sync_active() or exists(select 1 from public.dir_sync_log);
  if not work then update public.dir_sync_state set read_at=clock_timestamp() where read_at<clock_timestamp()-interval '10 minutes';end if;
  res:=res||jsonb_build_object('directory',work);
 end if;
 -- claim_notification_push_outbox (201) and, with the queue in objects, what was left halfway four minutes ago (src/lib/push/cola.ts).
 if 'push'=any(p_queues) then res:=res||jsonb_build_object('push',exists(select 1 from public.notification_push_outbox o where o.status in('pending','processing')
  and(o.status='pending' and(o.available_at<=soon or o.created_at<soon-interval '6 hours') or o.status='processing' and o.locked_at<soon-interval '4 minutes')));end if;
 -- drainEmailDeliveries (src/lib/email/outbox.ts): what expired, what was left halfway and what is due. With `min` it reads the index of what waits; with `exists`, the whole table.
 if 'email'=any(p_queues) then res:=res||jsonb_build_object('email',coalesce((select least(min(e.available_at),min(e.expires_at)) from public.email_deliveries e where e.status in('queued','retry'))<=soon,false)
  or exists(select 1 from public.email_deliveries e where e.status='sending' and e.lease_until<soon));end if;
 -- expire_growth_conversion_payloads and claim_growth_conversions (237).
 if 'meta'=any(p_queues) then res:=res||jsonb_build_object('meta',exists(select 1 from public.growth_conversion_events g where g.status in('pending','sending')
  and(g.created_at<soon-interval '6 days' or g.status='pending' and g.next_attempt_at<=soon or g.status='sending' and g.locked_at<soon-interval '5 minutes'))
  or exists(select 1 from public.growth_conversion_events g where g.status='sent' and g.payload is not null and g.sent_at<soon-interval '1 day'));end if;
 -- notice_dues_take (857).
 if 'notices'=any(p_queues) then res:=res||jsonb_build_object('notices',exists(select 1 from public.notice_dues d where d.next_at<=soon));end if;
 -- pro_appointment_reminders_run (772) does nothing without one of these. If it cannot be known, there is work.
 if 'reminders'=any(p_queues) then
  begin
   work:=exists(select 1 from public.pro_appointment_reminder_due(clock_timestamp())) or exists(select 1 from public.pro_appointment_reminder_due(soon));
  exception when others then work:=true;end;
  res:=res||jsonb_build_object('reminders',work);
 end if;
 -- pro_notification_digest_tick (438): the first line of its loop.
 if 'digest'=any(p_queues) then
  local:=clock_timestamp() at time zone 'America/Costa_Rica';
  begin
   work:=exists(select 1 from public.pro_notification_schedule s where s.digest_frequency<>'off' and s.digest_hour=extract(hour from local)::integer and(s.digest_frequency='daily' or s.digest_weekday=extract(isodow from local)::integer));
  exception when others then work:=true;end;
  res:=res||jsonb_build_object('digest',work);
 end if;
 return res;
end $$;
notify pgrst,'reload schema';
commit;
