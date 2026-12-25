-- Undo 835 (docs/infra/enlaces-d1.md), before the undo of 814. First LINKS_D1_READ and LINKS_D1_SYNC off and deployed. No address or link is
-- touched. The read permission of the service role on professional_slug_aliases stays: it holds only public addresses.
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_link_banned on public.professionals;
drop function if exists public.area_sync_note_addresses();
drop trigger if exists area_sync_link_insert on public.professional_slug_aliases;
drop trigger if exists area_sync_link_delete on public.professional_slug_aliases;
drop trigger if exists area_sync_link_insert on public.dir_place_legacy_links;
drop trigger if exists area_sync_link_update on public.dir_place_legacy_links;
drop trigger if exists area_sync_link_delete on public.dir_place_legacy_links;
delete from public.area_sync_log where area='enlaces';
delete from public.area_sync_tables where area='enlaces';
delete from public.area_sync_state where area='enlaces';
drop view if exists public.moved_profile_rows;
drop view if exists public.profile_address_rows;
notify pgrst,'reload schema';
commit;
