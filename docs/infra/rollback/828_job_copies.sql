-- Undo 828 (docs/infra/empleos-d1.md), before the undo of 809. First JOBS_D1_SYNC and JOBS_D1_READ off and deployed.
-- No job or application is touched. The copy in D1 keeps what it had: it is private, so empty it (delete from job_posts and job_applications in contratacr-datos).
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_note_insert on public.job_posts;drop trigger if exists area_sync_note_update on public.job_posts;drop trigger if exists area_sync_note_delete on public.job_posts;
drop trigger if exists area_sync_note_insert on public.job_applications;drop trigger if exists area_sync_note_update on public.job_applications;drop trigger if exists area_sync_note_delete on public.job_applications;
delete from public.area_sync_log where area='empleos';
delete from public.area_sync_tables where area='empleos';
delete from public.area_sync_state where area='empleos';
notify pgrst,'reload schema';
commit;
