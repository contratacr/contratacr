-- 912 (2026-12-26): what D1 needs to save the description of a business first and repeat it here (docs/infra/lo-del-dueno-primero-d1.md, escrituras-d1.md). Needs 282, 581, 812, 904 and 910.
--  1. The copy of the descriptions also carries the revision. The copy of `ficha` is compared whole again.
--  2. apply_dir_place_about, for area_apply: the text as whoever manages the business left it; empty, it is taken away, as in dir_owner_place_about_write (581). Who and what is asked again here.
--     The revision begins again after one is taken away, so it does not say which is later: area_apply does, which refuses what arrives late, and the queue, which sends one at a time.
-- AFTER the code that knows it is published, and after 0050 of D1: the earlier code stops copying `ficha` when it sees columns that it does not know, and the pages ask this database meanwhile.
-- Nothing calls the new function while PLACE_D1_WRITE or `about` of `ficha` in D1 are off. No table changes. Service role only. Undo: docs/infra/rollback/912_descriptions_from_d1.sql.
begin;
set local lock_timeout='5s';

update public.area_sync_tables set cols=cols||'{revision}'::text[] where tbl='dir_place_about';
update public.area_sync_state set read_at=null where area='ficha';
do $$ declare t record;args text;changed text;begin
 select * into strict t from public.area_sync_tables where tbl='dir_place_about';
 select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
 select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
 drop trigger area_sync_note_update on public.dir_place_about;
 execute format('create trigger area_sync_note_update after update on public.dir_place_about for each row when (%s) execute function public.area_sync_note_row(%s)',changed,args);
end $$;

create function public.apply_dir_place_about(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare place uuid:=(p_key->>0)::uuid;d jsonb:=p_row->'carried';txt text:=btrim(p_row->>'about');rev integer:=(p_row->>'revision')::integer;a public.dir_place_about;had boolean;
begin
 if p_row is null then return jsonb_build_array(place)::text;end if;
 select * into a from public.dir_place_about where place_id=place for update;had:=found;
 if not public.place_change_allowed(place,d) or txt is null or (txt<>'' and (not public.dir_place_text_ok(txt,1500) or rev is null or rev<1)) then
  if had then return jsonb_build_array(place)::text;end if;-- it stays as it was
  raise exception 'Refused' using errcode='23514';
 end if;
 if txt='' then delete from public.dir_place_about where place_id=place;
 elsif not had or (a.about,a.revision) is distinct from (txt,rev) then
  insert into public.dir_place_about(place_id,about,revision,updated_by) values(place,txt,rev,(d->>'actor')::uuid)
   on conflict(place_id) do update set about=excluded.about,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 end if;
 return jsonb_build_array(place)::text;
end $$;
revoke all on function public.apply_dir_place_about(jsonb,jsonb) from public,anon,authenticated;grant execute on function public.apply_dir_place_about(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
