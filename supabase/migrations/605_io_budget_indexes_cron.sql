-- 605 (infra, 2026-11-30, Supabase IO budget; diagnostic run 46356183987, docs/infra/supabase-io-budget.md):
-- * Drop two directory indexes that the diagnostic shows were never used since the stats reset of 2026-08-25
--   (idx_scan = 0) while every place import, edit and history row still pays to maintain them:
--   dir_places_search (GIN on search_tsv, 3.5 MB; dir_search filters with the search_haystack prefilter of 544 and
--   evaluates search_tsv only on the candidate rows) and dir_place_history_place (5.2 MB; history is read by
--   primary key and by action, never by place range).
-- * pro-identity-quota-prune ran every minute (1,441 runs a day, each one an insert + update in cron.job_run_details,
--   the busiest writer after Realtime). pro_identity_quota_take already deletes expired rows on every use, so the job
--   is only a sweep for idle keys: hourly is enough.
-- * cron.job_run_details keeps every run forever: a daily job keeps 7 days.
-- Idempotent; the cron part is skipped where pg_cron is not installed.
begin;
drop index if exists public.dir_places_search;
drop index if exists public.dir_place_history_place;
do $$begin
 if to_regnamespace('cron') is null then return;end if;
 if exists(select 1 from cron.job where jobname='pro-identity-quota-prune') then
  perform cron.schedule('pro-identity-quota-prune','17 * * * *','select public.pro_identity_quota_prune()');
 end if;
 perform cron.schedule('cron-job-run-details-purge','41 3 * * *',$q$delete from cron.job_run_details where end_time < now() - interval '7 days'$q$);
end $$;
commit;
