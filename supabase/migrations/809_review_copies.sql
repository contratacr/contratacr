-- 809 (2026-12-24): the reviews of the directory in their own area of the private copy (docs/infra/resenas-d1.md). Needs 808.
--  1. area_sync_tables.cols: only these columns leave this database (null: all of them, as in 808). The device and the contact of a
--     guest review, who moderated it, and the contact data of a place are never sent.
--  2. The seven tables that the reads of a review need, also the permission ones (managers) and whether the place is public.
-- Nothing changes for the current readers. Service role only. Undo: docs/infra/rollback/809_review_copies.sql (before that of 808).
begin;
set local lock_timeout='5s';

alter table public.area_sync_tables add column cols text[];
insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('dir_reviews','resenas','{id}','{id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,moderation_reason,owner_reply,owner_reply_at,owner_reply_status,owner_reply_revision,revision,created_at,updated_at}'),
 ('dir_review_helpful_votes','resenas','{review_id,voter_id}','{review_id,voter_id,active}'),
 ('dir_review_reply_history','resenas','{id}','{id,review_id,revision,at}'),
 ('review_reactions','resenas','{review_kind,review_id,user_id,reaction}','{review_kind,review_id,user_id,reaction}'),
 ('dir_place_managers','resenas','{id}','{id,place_id,user_id,status}'),
 ('dir_places','resenas','{id}','{id,slug,name,vertical_id,status,verification_level,rating_avg,rating_count}'),
 ('dir_verticals','resenas','{id}','{id,active,requires_license}');
insert into public.area_sync_state(area) values('resenas');

-- As in 808, plus `r`: the row that is sent. Its fingerprint is of that same row, so other columns never count as a change.
drop function public.area_sync_sql(text);
create function public.area_sync_sql(p_table text,out cols text,out k text,out given text,out h text,out r text) language plpgsql stable set search_path=public,pg_temp as $$
declare t public.area_sync_tables;
begin
 select * into t from public.area_sync_tables a where a.tbl=p_table;
 if not found then raise exception 'Invalid sync request' using errcode='22023';end if;
 select string_agg(format('t.%I',x.c),',' order by n),'jsonb_build_array('||string_agg(format('t.%I',x.c),',' order by n)||')::text',
  string_agg(format('(%%1$s::jsonb->>%s)::%s',n-1,format_type(a.atttypid,a.atttypmod)),',' order by n)
  into cols,k,given from unnest(t.keys) with ordinality x(c,n) join pg_attribute a on a.attrelid=format('public.%I',p_table)::regclass and a.attname=x.c;
 r:='to_jsonb(t)';
 if t.cols is not null then
  select 'jsonb_build_object('||string_agg(format('%L,t.%I',x.c,x.c),',' order by n)||')' into r from unnest(t.cols) with ordinality x(c,n);
  h:='md5(('||r||')::text)';
 elsif cardinality(t.heavy)=0 then h:='md5(to_jsonb(t)::text)';
 else
  select 'md5(jsonb_build_array('||string_agg(case when a.attname=any(t.heavy) then format('pg_column_size(t.%I)',a.attname) else format('t.%I',a.attname) end,',' order by a.attnum)||')::text)'
   into h from pg_attribute a where a.attrelid=format('public.%I',p_table)::regclass and a.attnum>0 and not a.attisdropped;
 end if;
end $$;

create or replace function public.area_sync_rows(p_table text,p_keys text[]) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' as $$
declare s record;read_at bigint;res jsonb;
begin
 if p_keys is null or cardinality(p_keys)>200 then raise exception 'Invalid sync request' using errcode='22023';end if;
 select * into s from public.area_sync_sql(p_table);
 perform pg_advisory_xact_lock(8080001);
 read_at:=floor(extract(epoch from clock_timestamp())*1000000);
 execute format('select coalesce(jsonb_agg(jsonb_build_object(''k'',%s,''h'',%s,''r'',%s)),''[]'') from unnest($1) g(k) join public.%I t on (%s)=(%s)',s.k,s.h,s.r,p_table,s.cols,format(s.given,'g.k')) into res using p_keys;
 return jsonb_build_object('at',read_at,'rows',res,
  'gone',(select coalesce(jsonb_agg(x),'[]') from unnest(p_keys) x where x not in(select r->>'k' from jsonb_array_elements(res) r)));
end $$;

-- An update of these tables is noted per row, and only when a column that is sent changed: the importers update thousands of
-- places at a time without touching any of them, and that must cost nothing here.
create function public.area_sync_note_row() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.area_sync_active(tg_argv[0]) then return null;end if;
 insert into public.area_sync_log(area,tbl,k)
  select distinct tg_argv[0],tg_table_name,(select jsonb_agg(v.j->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text from(values(to_jsonb(old)),(to_jsonb(new))) v(j);
 return null;
end $$;

do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where area='resenas' loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
  execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
 end loop;
end $$;

revoke all on function public.area_sync_sql(text),public.area_sync_rows(text,text[]),public.area_sync_note_row() from public,anon,authenticated;
grant execute on function public.area_sync_sql(text),public.area_sync_rows(text,text[]) to service_role;
notify pgrst,'reload schema';
commit;
