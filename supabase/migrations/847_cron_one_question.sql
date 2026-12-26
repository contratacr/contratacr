-- 847 (2026-12-25): one question a minute for everything the scheduled jobs look at (docs/infra/tareas-con-una-pregunta.md). Needs 167, 237, 245, 782, 793, 813.
-- cron_pending answers, only for what it is asked about, whether there is work: yes or no, and which areas of the copies. Never a row, a person or a text.
-- It takes nothing: the queues are still claimed by their own functions, that decide as always. "Yes" too often is harmless; "no" must be true, so
--  * every condition here is as wide as the one of the function that does the work, and what is due in the next seconds counts as due;
--  * a copy that is not being noted (nobody read for two days) is work.
-- No table, row, trigger or existing function changes. Nobody calls it while CRON_ONE_QUESTION is off. Service role only.
-- Undo: docs/infra/rollback/847_cron_one_question.sql (at any time: without it the jobs do everything as before).
begin;
set local lock_timeout='5s';

create function public.cron_pending(p_areas text[] default '{}',p_professionals boolean default false,p_directory boolean default false,p_queues text[] default '{}') returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare res jsonb:='{}';work boolean;soon timestamptz:=clock_timestamp()+interval '10 seconds';
begin
 if p_areas is null or p_professionals is null or p_directory is null or p_queues is null or not p_queues<@array['push','email','meta'] then raise exception 'Invalid cron request' using errcode='22023';end if;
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
 return res;
end $$;
revoke all on function public.cron_pending(text[],boolean,boolean,text[]) from public,anon,authenticated;
grant execute on function public.cron_pending(text[],boolean,boolean,text[]) to service_role;
notify pgrst,'reload schema';
commit;
