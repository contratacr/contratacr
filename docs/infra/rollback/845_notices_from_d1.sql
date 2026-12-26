-- Undo 845 (docs/infra/avisos-primero-d1.md), before those of 843, 837, 823 and 814. First NOTICES_D1_WRITE in 0 and deployed, and `pending_writes`
-- without anything of `avisos` in D1: what is still there could no longer reach this database. No notice, push or account is touched.
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_account_state_insert on public.profiles;
drop trigger if exists area_sync_account_state_update on public.profiles;
drop trigger if exists area_sync_account_state_delete on public.profiles;
delete from public.area_sync_log where area='avisos' and tbl='account_states';
delete from public.area_sync_tables where tbl='account_states';
drop view if exists public.account_states;
drop function if exists public.apply_notifications(jsonb,jsonb);
notify pgrst,'reload schema';
commit;
