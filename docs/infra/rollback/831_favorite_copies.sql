-- Undo 831 (docs/infra/favoritos-d1.md), before the undo of 814. First FAVORITES_D1_READ and FAVORITES_D1_SYNC off and deployed. No favourite is touched.
begin;
set local lock_timeout='5s';
do $$ declare t text;begin
 foreach t in array array['saved_items','saved_professionals'] loop
  execute format('drop trigger if exists area_sync_favorite_insert on public.%1$I;drop trigger if exists area_sync_favorite_update on public.%1$I;drop trigger if exists area_sync_favorite_delete on public.%1$I',t);end loop;
end $$;
delete from public.area_sync_log where area='favoritos';
delete from public.area_sync_tables where area='favoritos';
delete from public.area_sync_state where area='favoritos';
drop view if exists public.saved_item_rows;
drop view if exists public.saved_professional_rows;
notify pgrst,'reload schema';
commit;
