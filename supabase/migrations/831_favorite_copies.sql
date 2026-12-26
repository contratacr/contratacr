-- 831 (2026-12-25): one more area of the private copy, `favoritos` (docs/infra/favoritos-d1.md). Needs 814; independent of 815 to 830.
--  saved_item_rows: the promotions, jobs and requests that each person saved. saved_professional_rows: the professionals.
-- `snapshot` is the card as it was when it was saved, written by the browser of its owner. One of more than 16 KB is not sent (`whole` is false):
-- whoever reads the copy leaves that list to the database. A card is under 2 KB.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- Undo: docs/infra/rollback/831_favorite_copies.sql (before that of 814).
begin;
set local lock_timeout='5s';

create view public.saved_item_rows with(security_invoker=true) as
 select s.id,s.user_id,s.item_type,s.item_id,s.created_at,case when x.whole then s.snapshot end snapshot,x.whole
 from public.saved_items s cross join lateral(select coalesce(octet_length(s.snapshot::text)<=16384,true) whole) x;
create view public.saved_professional_rows with(security_invoker=true) as
 select s.id,s.client_id,s.professional_id,s.created_at,case when x.whole then s.snapshot end snapshot,x.whole
 from public.saved_professionals s cross join lateral(select coalesce(octet_length(s.snapshot::text)<=16384,true) whole) x;
revoke all on public.saved_item_rows,public.saved_professional_rows from public,anon,authenticated,service_role;
grant select on public.saved_item_rows,public.saved_professional_rows to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('saved_item_rows','favoritos','{id}'),('saved_professional_rows','favoritos','{id}');
insert into public.area_sync_state(area) values('favoritos');

do $$ declare t record;begin
 for t in select * from(values('saved_items','saved_item_rows'),('saved_professionals','saved_professional_rows')) x(src,view) loop
  execute format('create trigger area_sync_favorite_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.view);
  execute format('create trigger area_sync_favorite_update after update on public.%I for each row when(old.* is distinct from new.*) execute function public.area_sync_note_view(%L,''id'')',t.src,t.view);
  execute format('create trigger area_sync_favorite_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.view);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
