-- Undo 829 (docs/infra/precios-d1.md), before the undo of 814. First PRICES_D1_SYNC and PRICES_D1_READ off and deployed.
-- No product or price is touched. The copy in D1 keeps what it had: empty it (price_items, price_published and price_report_queue in contratacr-datos).
begin;
set local lock_timeout='5s';
do $$ declare f text;v text;begin
 foreach f in array array['insert','update','delete'] loop
  execute format('drop trigger if exists area_sync_note_%s on public.price_items',f);
  foreach v in array array['price_published','price_report_queue'] loop execute format('drop trigger if exists area_sync_%s_%s on public.price_observations',v,f);end loop;
 end loop;
end $$;
delete from public.area_sync_log where area='precios';
delete from public.area_sync_tables where area='precios';
delete from public.area_sync_state where area='precios';
drop view if exists public.price_published,public.price_report_queue;
notify pgrst,'reload schema';
commit;
