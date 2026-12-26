-- Undo 858 (docs/infra/empleos-d1.md, section 11), before that of 837 and of 828. First JOBS_D1_WRITE in 0 and deployed, and `pending_writes` without
-- anything of `empleos` in D1: what is still there could no longer reach this database. No application is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_job_applications(jsonb,jsonb);
notify pgrst,'reload schema';
commit;
