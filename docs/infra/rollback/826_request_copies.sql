-- Undo 826 (docs/infra/solicitudes-d1.md), before the undo of 809. First REQUESTS_D1_SYNC and REQUESTS_D1_READ off and deployed.
-- No request is touched. The copy in D1 keeps what it had: it is private, so empty it (delete from projects and proposals in contratacr-datos).
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_note_insert on public.projects;drop trigger if exists area_sync_note_update on public.projects;drop trigger if exists area_sync_note_delete on public.projects;
drop trigger if exists area_sync_note_insert on public.proposals;drop trigger if exists area_sync_note_update on public.proposals;drop trigger if exists area_sync_note_delete on public.proposals;
delete from public.area_sync_log where area='solicitudes';
delete from public.area_sync_tables where area='solicitudes';
delete from public.area_sync_state where area='solicitudes';
notify pgrst,'reload schema';
commit;
