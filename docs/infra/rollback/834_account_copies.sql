-- Undo 834 (docs/infra/cuenta-d1.md), before the undo of 828, 826, 822 and 814. First STATS_D1_*, QUOTES_D1_* and SUPPORT_D1_* off and deployed.
-- No promotion, quote or case is touched.
begin;
set local lock_timeout='5s';
do $$ declare t text;e text;begin
 foreach t in array array['professional_offers','quotes','support_tickets','support_ticket_messages'] loop
  foreach e in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_account_%s on public.%I',e,t);end loop;
 end loop;
end $$;
drop trigger if exists area_sync_account_thread on public.support_tickets;
drop function if exists public.area_sync_note_support_thread();
delete from public.area_sync_log where area in('estadisticas','cotizaciones','soporte');
delete from public.area_sync_tables where area in('estadisticas','cotizaciones','soporte');
delete from public.area_sync_state where area in('estadisticas','cotizaciones','soporte');
drop view if exists public.own_offer_rows;
drop view if exists public.quote_rows;
drop view if exists public.support_message_rows;
drop view if exists public.support_case_rows;
notify pgrst,'reload schema';
commit;
