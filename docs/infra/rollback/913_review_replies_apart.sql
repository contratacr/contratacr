-- Undo 913 (docs/infra/lo-del-dueno-primero-d1.md, section 7). First, in D1, `replies` of `respuestas` in 0, `pending_writes` without any `dir_place_replies`, and then `schema` of `respuestas` in 0: what is
-- still there could no longer reach this database. No review or answer is touched: they were always in dir_reviews.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_dir_place_replies(jsonb,jsonb);
drop trigger if exists area_sync_reply_insert on public.dir_reviews;
drop trigger if exists area_sync_reply_update on public.dir_reviews;
drop trigger if exists area_sync_reply_delete on public.dir_reviews;
delete from public.area_sync_log where area='respuestas';
delete from public.area_sync_tables where area='respuestas';
delete from public.area_sync_state where area='respuestas';
drop view if exists public.dir_place_replies;
notify pgrst,'reload schema';
commit;
