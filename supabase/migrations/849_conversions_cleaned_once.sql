-- 849 (2026-12-25): the two functions of 237 rewrote, in every run, each conversion sent more than a day ago, also those whose data was
-- already removed. Now only those that still have it (docs/infra/tareas-con-una-pregunta.md). Needs 237. What they do and return, and who may
-- call them, does not change. It does not depend on 847 nor 847 on it.
-- Undo: docs/infra/rollback/849_conversions_cleaned_once.sql (at any time).
begin;
set local lock_timeout='5s';
create or replace function public.claim_growth_conversions(batch_size integer default 25)
returns setof public.growth_conversion_events language plpgsql security definer set search_path = public as $$
begin
  update growth_conversion_events set status='expired', payload=null where status in ('pending','sending') and created_at < now()-interval '6 days';
  -- Personal matching data is short-lived; keep only the action receipt for deduplication.
  update growth_conversion_events set payload=null where status='sent' and payload is not null and sent_at < now()-interval '1 day';
  return query update growth_conversion_events e set status='sending', locked_at=now(), attempts=e.attempts+1
  where e.event_id in (select q.event_id from growth_conversion_events q
    where (q.status='pending' and q.next_attempt_at<=now()) or (q.status='sending' and q.locked_at<now()-interval '5 minutes')
    order by q.created_at for update skip locked limit greatest(1,least(batch_size,100))) returning e.*;
end $$;

create or replace function public.expire_growth_conversion_payloads()
returns void language sql security definer set search_path = public as $$
 update growth_conversion_events set status='expired',payload=null where status in ('pending','sending') and created_at<now()-interval '6 days';
 update growth_conversion_events set payload=null where status='sent' and payload is not null and sent_at<now()-interval '1 day';
$$;
commit;
