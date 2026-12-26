-- 810 (2026-12-24): saved lists and saved listings in their own area of the private copy (docs/infra/guardados-d1.md). Needs 809.
--  1. Four tables, only with the columns that their reads use. The log of list changes, and the seller, the description and the exact place
--     of a listing, are never sent.
--  2. The places and sections of 809 also carry the zone and the names that a list shows. Their copy is compared whole again.
-- Nothing changes for the current readers. Service role only. Undo: docs/infra/rollback/810_saved_copies.sql (before that of 809).
begin;
set local lock_timeout='5s';

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('dir_saved_lists','guardados','{id}','{id,owner_id,name,status,share_token,revision,created_at}'),
 ('dir_saved_list_items','guardados','{list_id,place_id}','{list_id,place_id,added_at,removed_at}'),
 ('dir_listing_saves','guardados','{listing_id,profile_id}','{listing_id,profile_id,created_at}'),
 ('dir_listings','guardados','{id}','{id,public_code,vertical,status,moderation_status,title,price_minor,currency,expires_at}');
insert into public.area_sync_state(area) values('guardados');
update public.area_sync_tables set cols=cols||'{locality,admin_area_1}'::text[] where tbl='dir_places';
update public.area_sync_tables set cols=cols||'{name_es,name_en}'::text[] where tbl='dir_verticals';
-- As if nobody had been reading: the next question of the copy answers `gap`, and it compares every row.
update public.area_sync_state set read_at=null where area='resenas';

-- The same three triggers as 809. Of the places and sections only the one that looks at the columns changes.
do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where area='guardados' or tbl in('dir_places','dir_verticals') loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  if t.area='guardados' then
   execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
   execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  else execute format('drop trigger area_sync_note_update on public.%I',t.tbl);end if;
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
