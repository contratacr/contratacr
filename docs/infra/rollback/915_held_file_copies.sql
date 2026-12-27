-- Undo 915 (docs/infra/archivos-retenidos-d1.md), before that of 848. First HELD_FILES_D1_READ and HELD_FILES_D1_SYNC in 0 and deployed. No file is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.area_sync_note_held_file() cascade;
delete from public.area_sync_log where area='retenidos';
delete from public.area_sync_tables where area='retenidos';
delete from public.area_sync_state where area='retenidos';
drop view if exists public.held_files;
notify pgrst,'reload schema';
commit;
