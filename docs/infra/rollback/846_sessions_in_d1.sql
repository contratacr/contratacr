-- Undo 846 (docs/infra/sesion-en-d1.md), before those of 843, 814, 813 and 808. First SESSIONS_D1_READ and SESSIONS_D1_SYNC in 0 and deployed: until
-- then the copy only stops being up to date and Supabase answers. No account, session or second factor is touched.
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_session_insert on public.profiles;
drop trigger if exists area_sync_session_update on public.profiles;
drop trigger if exists area_sync_session_delete on public.profiles;
drop trigger if exists area_sync_session_update on auth.users;
drop trigger if exists area_sync_session_insert on auth.mfa_factors;
drop trigger if exists area_sync_session_update on auth.mfa_factors;
drop trigger if exists area_sync_session_delete on auth.mfa_factors;
drop trigger if exists area_sync_session_insert on auth.sessions;
drop trigger if exists area_sync_session_update on auth.sessions;
drop trigger if exists area_sync_session_delete on auth.sessions;
delete from public.area_sync_log where area='sesiones';
delete from public.area_sync_tables where area='sesiones';
delete from public.area_sync_state where area='sesiones';
drop view if exists public.session_rows;
drop view if exists public.session_accounts;
notify pgrst,'reload schema';
commit;
