-- Undo 839 (docs/infra/escrituras-d1.md), before that of 837 and of 810. First SAVED_D1_WRITE in 0 and deployed, and `pending_writes` without anything of
-- `guardados` in D1: what is still there could no longer reach this database. No list is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_dir_saved_lists(jsonb,jsonb);
drop function if exists public.apply_dir_saved_list_items(jsonb,jsonb);
notify pgrst,'reload schema';
commit;
