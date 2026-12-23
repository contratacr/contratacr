-- 792 (infra, 2026-12-23): 249 schedules «journey-retention» only where pg_cron already existed, and production got pg_cron
-- later: the audit of 2026-12-23 lists two jobs there and this is not one of them. The privacy text promises that detailed
-- journeys are kept up to 90 days (/privacidad), so the job must exist. Same name, hour and command as 249; cron.schedule
-- with a name that exists only updates it. The oldest production row is of 2026-10-20: nothing is deleted before 2027-01-18.
-- Undo: select cron.unschedule('journey-retention').
do $$begin
 if to_regnamespace('cron') is null then return;end if;
 perform cron.schedule('journey-retention','23 8 * * *',$job$delete from public.app_journey_events where created_at < now()-interval '90 days'$job$);
end $$;
