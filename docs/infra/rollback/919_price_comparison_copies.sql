-- Undo 919 (docs/infra/comparador-d1.md), before the undo of 848 and of 829. First COMPARE_D1_READ and COMPARE_D1_SYNC in 0 and deployed. No product or price is touched.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 foreach t in array array['price_catalog','price_stores','price_offers_current'] loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_note_%s on public.%I',f,t);end loop;
 end loop;
end $$;
drop trigger if exists area_sync_price_replaced_update on public.price_observations;
delete from public.area_sync_log where area='comparador';
delete from public.area_sync_tables where area='comparador';
delete from public.area_sync_state where area='comparador';
drop view if exists public.price_replaced;
notify pgrst,'reload schema';
commit;
