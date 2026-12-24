-- Undo 822 (docs/infra/actividad-d1.md), before the undo of 809. First ACTIVITY_D1_*, SENDS_D1_* and COSTS_D1_* off and deployed.
-- No row of any of these tables is touched.
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_note_insert on public.interaction_events;drop trigger if exists area_sync_note_update on public.interaction_events;drop trigger if exists area_sync_note_delete on public.interaction_events;
drop trigger if exists area_sync_note_insert on public.app_journey_events;drop trigger if exists area_sync_note_update on public.app_journey_events;drop trigger if exists area_sync_note_delete on public.app_journey_events;
drop trigger if exists area_sync_note_insert on public.growth_conversion_events;drop trigger if exists area_sync_note_update on public.growth_conversion_events;drop trigger if exists area_sync_note_delete on public.growth_conversion_events;
drop trigger if exists area_sync_note_insert on public.email_deliveries;drop trigger if exists area_sync_note_update on public.email_deliveries;drop trigger if exists area_sync_note_delete on public.email_deliveries;
drop trigger if exists area_sync_note_insert on public.email_delivery_suppressions;drop trigger if exists area_sync_note_update on public.email_delivery_suppressions;drop trigger if exists area_sync_note_delete on public.email_delivery_suppressions;
drop trigger if exists area_sync_note_insert on public.email_cuota_diaria;drop trigger if exists area_sync_note_update on public.email_cuota_diaria;drop trigger if exists area_sync_note_delete on public.email_cuota_diaria;
drop trigger if exists area_sync_note_insert on public.admin_campaign_sends;drop trigger if exists area_sync_note_update on public.admin_campaign_sends;drop trigger if exists area_sync_note_delete on public.admin_campaign_sends;
drop trigger if exists area_sync_note_insert on public.admin_cost_services;drop trigger if exists area_sync_note_update on public.admin_cost_services;drop trigger if exists area_sync_note_delete on public.admin_cost_services;
drop trigger if exists area_sync_note_insert on public.admin_cost_entries;drop trigger if exists area_sync_note_update on public.admin_cost_entries;drop trigger if exists area_sync_note_delete on public.admin_cost_entries;
delete from public.area_sync_log where area in('actividad','envios','costos');
delete from public.area_sync_tables where area in('actividad','envios','costos');
delete from public.area_sync_state where area in('actividad','envios','costos');
notify pgrst,'reload schema';
commit;
