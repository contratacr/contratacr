-- 835 (2026-12-25): one more area of the private copy, `enlaces` (docs/infra/enlaces-d1.md). Needs 809 and 814; independent of 815 to 834.
--  profile_address_rows: every address that a professional has or had (professional_slug_aliases, 256), except of a suspended profile, as its
--                        public policy says. `tail` is its last part: old links are also found by it.
--  moved_profile_rows:   the profiles that are now a business (dir_place_legacy_links, 670) and whose link the team confirmed. Never the
--                        earlier row that is kept there, how it was matched, or who decided.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/835_public_link_copies.sql (before that of 814).
begin;
set local lock_timeout='5s';

create view public.profile_address_rows with(security_invoker=true) as
 select a.slug,a.professional_id,lower(a.slug) address,lower(regexp_replace(a.slug,'^.*-','')) tail
 from public.professional_slug_aliases a join public.professionals p on p.id=a.professional_id where not coalesce(p.is_banned,false);
create view public.moved_profile_rows with(security_invoker=true) as
 select l.professional_id,l.place_id,l.legacy_slug from public.dir_place_legacy_links l where l.status='confirmed';
revoke all on public.profile_address_rows,public.moved_profile_rows from public,anon,authenticated,service_role;
grant select on public.profile_address_rows,public.moved_profile_rows to service_role;
-- The views read with the rights of whoever asks: the copy must be able to read the table of 256.
grant select on public.professional_slug_aliases to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('profile_address_rows','enlaces','{slug,professional_id}'),('moved_profile_rows','enlaces','{professional_id}');
insert into public.area_sync_state(area) values('enlaces');

create trigger area_sync_link_insert after insert on public.professional_slug_aliases referencing new table as changed for each statement execute function public.area_sync_note_view('profile_address_rows','slug','professional_id');
create trigger area_sync_link_delete after delete on public.professional_slug_aliases referencing old table as changed for each statement execute function public.area_sync_note_view('profile_address_rows','slug','professional_id');
create trigger area_sync_link_insert after insert on public.dir_place_legacy_links referencing new table as changed for each statement execute function public.area_sync_note_view('moved_profile_rows','professional_id');
create trigger area_sync_link_update after update on public.dir_place_legacy_links for each row when(
 (old.place_id,old.legacy_slug,old.status) is distinct from (new.place_id,new.legacy_slug,new.status)) execute function public.area_sync_note_view('moved_profile_rows','professional_id');
create trigger area_sync_link_delete after delete on public.dir_place_legacy_links referencing old table as changed for each statement execute function public.area_sync_note_view('moved_profile_rows','professional_id');

-- A profile that is suspended, or no longer is, takes its addresses with it.
create function public.area_sync_note_addresses() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.area_sync_active('enlaces') then
  insert into public.area_sync_log(area,tbl,k) select 'enlaces','profile_address_rows',jsonb_build_array(a.slug,a.professional_id)::text from public.professional_slug_aliases a where a.professional_id=new.id;
 end if;
 return null;
end $$;
revoke all on function public.area_sync_note_addresses() from public,anon,authenticated;
create trigger area_sync_link_banned after update of is_banned on public.professionals for each row when(old.is_banned is distinct from new.is_banned) execute function public.area_sync_note_addresses();
notify pgrst,'reload schema';
commit;
