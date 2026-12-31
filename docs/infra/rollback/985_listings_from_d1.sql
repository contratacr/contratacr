-- Undoes 985 (docs/infra/anuncios-primero-d1.md). Before: `first:listings` in 0 and nothing of `listings` in `sealed_writes` of the encrypted base (what waits there is sent with this function), and 0076 of D1
-- undone (d1_0076_listing_states.sql): with the area still in D1, its copy would fail every minute.
begin;
set local lock_timeout='5s';
drop function if exists public.dir_first_apply_listing(text,uuid,jsonb,timestamptz);
do $$ declare t text;begin foreach t in array array['dir_listings','dir_listing_media','dir_listing_sellers','dir_place_managers','ref_vehicle_models'] loop
 execute format('drop trigger if exists area_sync_inventory_insert on public.%I',t);execute format('drop trigger if exists area_sync_inventory_update on public.%I',t);execute format('drop trigger if exists area_sync_inventory_delete on public.%I',t);
end loop;end $$;
delete from public.area_sync_log where area='inventario';
delete from public.area_sync_state where area='inventario';
delete from public.area_sync_tables where area='inventario';
drop view if exists public.listing_states;drop view if exists public.listing_photo_states;drop view if exists public.listing_sellers;drop view if exists public.listing_models;
notify pgrst,'reload schema';
commit;
