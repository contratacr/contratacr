-- Undo 816 (docs/infra/reclamos-d1.md). First set CLAIMS_D1_READ and CLAIMS_D1_SYNC to 0 and deploy. It goes before the undo of 814.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 foreach t in array array['dir_place_claims','dir_brand_claims','dir_brand_managers','dir_brands'] loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_claim_%s on public.%I',f,t);end loop;
 end loop;
end $$;
delete from public.area_sync_log where area='reclamos';
delete from public.area_sync_state where area='reclamos';
delete from public.area_sync_tables where area='reclamos';
drop view if exists public.dir_claim_states,public.dir_brand_claims_waiting,public.dir_claimed_brands;
notify pgrst,'reload schema';
commit;
