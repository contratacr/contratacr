-- Undo 914 (docs/infra/lo-del-dueno-primero-d1.md, section 8). First, in D1, `hours` and `attributes` of `horarios` in 0, `pending_writes` without any `dir_place_facts`, and then `schema` of `horarios`
-- in 0: what is still there could no longer reach this database. No business is touched: its hours and services were always in dir_place_hours and dir_places.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_dir_place_facts(jsonb,jsonb);
drop trigger if exists area_sync_facts_insert on public.dir_places;
drop trigger if exists area_sync_facts_update on public.dir_places;
drop trigger if exists area_sync_facts_delete on public.dir_places;
delete from public.area_sync_log where area='horarios';
delete from public.area_sync_tables where area='horarios';
delete from public.area_sync_state where area='horarios';
drop view if exists public.dir_place_facts;
notify pgrst,'reload schema';
commit;
