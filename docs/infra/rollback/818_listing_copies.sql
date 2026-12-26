-- Undo 818 (docs/infra/anuncios-d1.md), before the undo of 814. First LISTINGS_D1_READ and LISTINGS_D1_SYNC off and deployed. No data of a listing is touched.
begin;
set local lock_timeout='5s';
do $$ declare t text;begin
 foreach t in array array['dir_listings','dir_listing_vehicle','dir_listing_property','dir_listing_media','dir_listing_financing','dir_listing_limits','dir_listing_sellers','dir_places','ref_vehicle_makes','ref_vehicle_models'] loop
  execute format('drop trigger if exists area_sync_listing on public.%I',t);end loop;
end $$;
drop function if exists public.area_sync_note_listing();
delete from public.area_sync_log where area='anuncios';
delete from public.area_sync_tables where area='anuncios';
delete from public.area_sync_state where area='anuncios';
drop view if exists public.dir_listing_photo_files;
drop view if exists public.dir_listing_pages;
notify pgrst,'reload schema';
commit;
