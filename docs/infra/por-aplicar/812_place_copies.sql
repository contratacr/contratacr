-- 812 (2026-12-24): the rest of the public page of a place in its own area of the private copy (docs/infra/ficha-d1.md). Needs 809.
--  1. Eleven tables, only with the columns that their reads use. Who moderated or edited something and why, the fingerprint of a
--     photo, and the source of a dish, are never sent.
--  2. The places of 809 also carry whether they are claimed, their currency, canton and coordinates (all public). Their copy is
--     compared whole again.
-- Nothing changes for the current readers. Service role only. Undo: docs/infra/rollback/812_place_copies.sql (before that of 809).
begin;
set local lock_timeout='5s';

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('dir_place_media','ficha','{id}','{id,place_id,kind,url,origin,uploader_id,status,category,caption,sort,photo_store,path_1600,path_800,path_320,attribution,created_at}'),
 ('dir_brands','ficha','{id}','{id,slug,name,website,description_es,description_en,status,merged_into,claim_status}'),
 ('dir_place_brands','ficha','{place_id}','{place_id,brand_id}'),
 ('dir_reservation_settings','ficha','{place_id}','{place_id,enabled,waitlist_enabled,party_max,horizon_days,min_notice_minutes,slots}'),
 ('dir_events','ficha','{id}','{id,place_id,title,starts_at,ends_at,price_text,description,status,moderation_status}'),
 ('dir_place_offers','ficha','{id}','{id,place_id,title,terms,starts_on,ends_on,on_checkin,status,created_at}'),
 ('dir_place_about','ficha','{place_id}','{place_id,about}'),
 ('dir_place_order_links','ficha','{place_id}','{place_id,channel,value}'),
 ('pro_menu_settings','ficha','{place_id}','{place_id,prices_include_iva,prices_include_service,service_charge,iva_bps,service_bps,updated_at}'),
 ('pro_menu_sections','ficha','{id}','{id,place_id,name_es,name_en,description_es,description_en,sort,status,created_at}'),
 ('pro_menu_items','ficha','{id}','{id,section_id,name_es,name_en,description_es,description_en,price_minor,dietary,availability,available_from,available_until,photo_url,photo_alt_es,photo_alt_en,sort,status,created_at}');
insert into public.area_sync_state(area) values('ficha');
update public.area_sync_tables set cols=cols||'{admin_area_2,claim_status,currency,lat,lng}'::text[] where tbl='dir_places';
-- As if nobody had been reading: the next question of the copy answers `gap`, and it compares every row.
update public.area_sync_state set read_at=null where area='resenas';

-- The same three triggers as 809. Of the places only the one that looks at the columns changes.
do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where area='ficha' or tbl='dir_places' loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  if t.area='ficha' then
   execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
   execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  else execute format('drop trigger area_sync_note_update on public.%I',t.tbl);end if;
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
