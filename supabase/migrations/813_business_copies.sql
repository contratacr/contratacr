-- 813 (2026-12-24): the data of a business (contact, address, hours, details), and the questions, visits and reports of a place, in two more
-- areas of the private copy (docs/infra/negocio-d1.md, preguntas-d1.md). Needs 812.
--  1. dir_place_details: a view with one row per place, its hours and where each field came from included. The copy then has one row
--     per place and not one per opening period and per edit. Read only by the copy. The history and the receipts are never sent.
--  2. The answers of visitors about a place, and the list of data sources.
--  3. The sections of 809 also carry their addresses, the managers their role, and the photos of 812 their descriptions. Their copies are
--     compared whole again.
--  4. Questions, answers and visits; of the reports, only what the counters of the panel need: never who reported nor what they wrote.
--  5. area_sync_pending: one question a minute for every area together, instead of one for each.
-- Nothing changes for the current readers. Service role only. Undo: docs/infra/rollback/813_business_copies.sql (before that of 812).
begin;
set local lock_timeout='5s';

create view public.dir_place_details with(security_invoker=true) as
 select p.id,p.name_normalized,p.country_code,p.admin_area_3,p.address_line,p.location_precision,p.phone,p.website,p.email,p.attributes,p.revision,p.updated_at,
  coalesce((select jsonb_agg(jsonb_build_object('weekday',h.weekday,'opens',to_char(h.opens,'HH24:MI'),'closes',to_char(h.closes,'HH24:MI')) order by h.weekday,h.seq)
   from public.dir_place_hours h where h.place_id=p.id),'[]') hours,
  -- The source of each field: that of its last edit.
  coalesce((select jsonb_object_agg(f.field,f.source_id) from(select distinct on(x.field) x.field,x.source_id from public.dir_field_provenance x where x.place_id=p.id order by x.field,x.id desc) f),'{}') sources
 from public.dir_places p;
revoke all on public.dir_place_details from public,anon,authenticated,service_role;
grant select on public.dir_place_details to service_role;

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('dir_place_details','negocio','{id}','{id,name_normalized,country_code,admin_area_3,address_line,location_precision,phone,website,email,attributes,revision,updated_at,hours,sources}'),
 ('dir_place_attribute_answers','negocio','{place_id,key,user_id}','{place_id,key,user_id,answer}'),
 ('dir_data_sources','negocio','{id}','{id,name,kind,license,attribution,url,public_attribution}'),
 -- A question, an answer or a visit: who wrote the first two stays in the source.
 ('dir_questions','preguntas','{id}','{id,place_id,author_name_snapshot,body,status,created_at}'),
 ('dir_answers','preguntas','{id}','{id,question_id,author_name_snapshot,is_owner,body,status,created_at}'),
 ('dir_place_checkins','preguntas','{id}','{id,place_id,user_id,day,verified,created_at}'),
 ('dir_reports','preguntas','{id}','{id,status,created_at}'),
 ('dir_review_flags','preguntas','{id}','{id,review_id,status}');
insert into public.area_sync_state(area) values('negocio'),('preguntas');
update public.area_sync_tables set cols=cols||'{path_es,path_en}'::text[] where tbl='dir_verticals';
update public.area_sync_tables set cols=cols||'{role}'::text[] where tbl='dir_place_managers';
update public.area_sync_tables set cols=cols||'{alt_es,alt_en}'::text[] where tbl='dir_place_media';
-- As if nobody had been reading: the next question of the copy answers `gap`, and it compares every row.
update public.area_sync_state set read_at=null where area in('resenas','ficha');

-- The same three triggers as 809. Of the tables of other areas only the one that looks at the columns changes.
do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where area='preguntas' or tbl in('dir_place_attribute_answers','dir_data_sources','dir_verticals','dir_place_managers','dir_place_media') loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  if t.area in('negocio','preguntas') then
   execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
   execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  else execute format('drop trigger area_sync_note_update on public.%I',t.tbl);end if;
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
 end loop;
end $$;

-- What changes a row of dir_place_details. An edit writes the place, its hours and its sources in one transaction: one note is enough.
create function public.area_sync_note_place() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare ids uuid[];
begin
 if not public.area_sync_active('negocio') then return null;end if;
 if tg_level='ROW' then ids:=array[new.id];
 elsif tg_table_name='dir_places' then select array_agg(c.id) into ids from changed c;
 -- The source of every other field is written together with the place itself.
 elsif tg_table_name='dir_field_provenance' then select array_agg(distinct c.place_id) into ids from changed c where c.field='media';
 else select array_agg(distinct c.place_id) into ids from changed c;end if;
 if ids is null or(cardinality(ids)=1 and current_setting('area_sync.place',true)=ids[1]::text) then return null;end if;
 insert into public.area_sync_log(area,tbl,k) select 'negocio','dir_place_details',jsonb_build_array(x)::text from unnest(ids) x;
 if cardinality(ids)=1 then perform set_config('area_sync.place',ids[1]::text,true);end if;
 return null;
end $$;
create trigger area_sync_place_insert after insert on public.dir_places referencing new table as changed for each statement execute function public.area_sync_note_place();
create trigger area_sync_place_delete after delete on public.dir_places referencing old table as changed for each statement execute function public.area_sync_note_place();
create trigger area_sync_place_update after update on public.dir_places for each row
 when((old.name_normalized,old.country_code,old.admin_area_3,old.address_line,old.location_precision,old.phone,old.website,old.email,old.attributes,old.revision,old.updated_at)
  is distinct from(new.name_normalized,new.country_code,new.admin_area_3,new.address_line,new.location_precision,new.phone,new.website,new.email,new.attributes,new.revision,new.updated_at))
 execute function public.area_sync_note_place();
create trigger area_sync_place_insert after insert on public.dir_place_hours referencing new table as changed for each statement execute function public.area_sync_note_place();
create trigger area_sync_place_update after update on public.dir_place_hours referencing new table as changed for each statement execute function public.area_sync_note_place();
create trigger area_sync_place_delete after delete on public.dir_place_hours referencing old table as changed for each statement execute function public.area_sync_note_place();
create trigger area_sync_place_insert after insert on public.dir_field_provenance referencing new table as changed for each statement execute function public.area_sync_note_place();

-- Which of these areas have something to copy, or were not being noted (area_sync_changes then answers `gap`). The others are up to date.
create function public.area_sync_pending(p_areas text[]) returns jsonb language plpgsql set search_path=public,pg_temp as $$
begin
 if p_areas is null or cardinality(p_areas)>30 then raise exception 'Invalid sync request' using errcode='22023';end if;
 update public.area_sync_state set read_at=clock_timestamp() where area=any(p_areas) and read_at<clock_timestamp()-interval '10 minutes' and read_at>clock_timestamp()-interval '2 days';
 return(select coalesce(jsonb_agg(a),'[]') from unnest(p_areas) a where not public.area_sync_active(a) or exists(select 1 from public.area_sync_log l where l.area=a));
end $$;

revoke all on function public.area_sync_note_place(),public.area_sync_pending(text[]) from public,anon,authenticated;
grant execute on function public.area_sync_pending(text[]) to service_role;
notify pgrst,'reload schema';
commit;
