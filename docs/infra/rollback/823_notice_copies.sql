-- Undo 823 (docs/infra/avisos-d1.md), before the undo of 808. First NOTICES_D1_SYNC and NOTICES_D1_READ off and deployed.
-- No notice is touched. The copy in D1 keeps what it had: it is personal data, so empty it (delete from notifications).
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_note_insert on public.notifications;drop trigger if exists area_sync_note_update on public.notifications;drop trigger if exists area_sync_note_delete on public.notifications;
delete from public.area_sync_log where area='avisos';
delete from public.area_sync_tables where area='avisos';
delete from public.area_sync_state where area='avisos';
notify pgrst,'reload schema';
commit;
