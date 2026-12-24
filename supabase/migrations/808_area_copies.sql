-- 808 (2026-12-24): what the copies of the catalogue, events, e-mail and audit in Cloudflare D1 need from this database
-- (docs/infra/areas-d1.md). Same design as 782 (directory) and 793 (professionals), once for every table of area_sync_tables.
--  1. area_sync_log: one short row per row changed, written by triggers in the same transaction, so every path counts (panel,
--     routes, SQL functions, cascades). An area without a reader for two days writes nothing.
--  2. area_sync_changes / area_sync_list / area_sync_rows: small reads for the copy, one area or table at a time.
-- Nothing changes for the current readers. Service role only: these answers carry private rows (e-mail, audit).
-- Kept here and not in supabase/migrations because the workflow applies every pending file there.
-- Undo: docs/infra/rollback/808_area_copies.sql
begin;
set local lock_timeout='5s';

-- `keys`: the primary key. `heavy`: columns too long to read in the daily comparison; only their size enters the fingerprint.
create table public.area_sync_tables(tbl text primary key,area text not null,keys text[] not null,heavy text[] not null default '{}');
insert into public.area_sync_tables(tbl,area,keys,heavy) values
 ('provincias','catalogo','{id}','{}'),('cantones','catalogo','{id}','{}'),('categories','catalogo','{id}','{}'),('category_groups','catalogo','{id}','{}'),
 ('category_suggestions','catalogo','{id}','{}'),('service_suggestion_requests','catalogo','{suggestion_id,profile_id}','{}'),('insurers','catalogo','{id}','{}'),
 ('client_errors','eventos','{id}','{}'),
 ('email_bajas','correo','{correo}','{}'),
 ('user_action_audit','auditoria','{id}','{before_data,after_data}');
create table public.area_sync_state(area text primary key,read_at timestamptz);
insert into public.area_sync_state(area) select distinct area from public.area_sync_tables;
create table public.area_sync_log(id bigint generated always as identity primary key,area text not null,tbl text not null,k text not null);
create index area_sync_log_area on public.area_sync_log(area,id);
alter table public.area_sync_tables enable row level security;
alter table public.area_sync_state enable row level security;
alter table public.area_sync_log enable row level security;
revoke all on public.area_sync_tables,public.area_sync_state,public.area_sync_log from public,anon,authenticated;
grant select on public.area_sync_tables to service_role;
grant select,insert,update,delete on public.area_sync_state,public.area_sync_log to service_role;

create function public.area_sync_active(p_area text) returns boolean language sql stable set search_path=public,pg_temp as $$
 select exists(select 1 from public.area_sync_state where area=p_area and read_at>clock_timestamp()-interval '2 days') $$;

-- Once per statement, not per row: a cleanup of thousands of rows is one insert. The arguments are the area and the key.
create function public.area_sync_note() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.area_sync_active(tg_argv[0]) then return null;end if;
 if tg_op='UPDATE' then
  -- Both versions of a row that really changed; the same key twice is one note.
  insert into public.area_sync_log(area,tbl,k)
   select distinct tg_argv[0],tg_table_name,(select jsonb_agg(j->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text
   from((select to_jsonb(a) j from changed a except all select to_jsonb(b) from before b) union all (select to_jsonb(b) from before b except all select to_jsonb(a) from changed a)) d;
 else
  insert into public.area_sync_log(area,tbl,k)
   select tg_argv[0],tg_table_name,(select jsonb_agg(to_jsonb(a)->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text from changed a;
 end if;
 return null;
end $$;

do $$ declare t record;args text;begin
 for t in select * from public.area_sync_tables loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_update after update on public.%I referencing old table as before new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
 end loop;
end $$;

-- The pieces of the reads of a table. Names come only from area_sync_tables and the system catalogue, never from the caller.
create function public.area_sync_sql(p_table text,out cols text,out k text,out given text,out h text) language plpgsql stable set search_path=public,pg_temp as $$
declare t public.area_sync_tables;
begin
 select * into t from public.area_sync_tables where tbl=p_table;
 if not found then raise exception 'Invalid sync request' using errcode='22023';end if;
 select string_agg(format('t.%I',c),',' order by n),'jsonb_build_array('||string_agg(format('t.%I',c),',' order by n)||')::text',
  string_agg(format('(%%1$s::jsonb->>%s)::%s',n-1,format_type(a.atttypid,a.atttypmod)),',' order by n)
  into cols,k,given from unnest(t.keys) with ordinality x(c,n) join pg_attribute a on a.attrelid=format('public.%I',p_table)::regclass and a.attname=x.c;
 if cardinality(t.heavy)=0 then h:='md5(to_jsonb(t)::text)';
 else
  select 'md5(jsonb_build_array('||string_agg(case when a.attname=any(t.heavy) then format('pg_column_size(t.%I)',a.attname) else format('t.%I',a.attname) end,',' order by a.attnum)||')::text)'
   into h from pg_attribute a where a.attrelid=format('public.%I',p_table)::regclass and a.attnum>0 and not a.attisdropped;
 end if;
end $$;

-- `at`: when this was read, in microseconds of this database. Calls are answered one after another, so a later `at` always
-- means newer data: the copy never lets an older answer bring back a row that a newer one removed.
create function public.area_sync_rows(p_table text,p_keys text[]) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' as $$
declare s record;read_at bigint;res jsonb;
begin
 if p_keys is null or cardinality(p_keys)>200 then raise exception 'Invalid sync request' using errcode='22023';end if;
 select * into s from public.area_sync_sql(p_table);
 perform pg_advisory_xact_lock(8080001);
 read_at:=floor(extract(epoch from clock_timestamp())*1000000);
 execute format('select coalesce(jsonb_agg(jsonb_build_object(''k'',%s,''h'',%s,''r'',to_jsonb(t))),''[]'') from unnest($1) g(k) join public.%I t on (%s)=(%s)',s.k,s.h,p_table,s.cols,format(s.given,'g.k')) into res using p_keys;
 return jsonb_build_object('at',read_at,'rows',res,
  'gone',(select coalesce(jsonb_agg(x),'[]') from unnest(p_keys) x where x not in(select r->>'k' from jsonb_array_elements(res) r)));
end $$;

-- Next changes of an area, up to p_limit rows. `ids`: the notes this answer covers; they are deleted when the next call brings
-- them in p_done. `gap`: changes were not being noted: compare everything.
create function public.area_sync_changes(p_area text,p_done bigint[] default '{}',p_limit integer default 100) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare gap boolean;part text[];x record;ids bigint[]:='{}';found bigint[];tables jsonb:='[]';
begin
 if p_done is null or cardinality(p_done)>5000 or p_limit not between 1 and 200 or not exists(select 1 from public.area_sync_state where area=p_area) then raise exception 'Invalid sync request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(8080001);
 if cardinality(p_done)>0 then delete from public.area_sync_log where area=p_area and id=any(p_done);end if;
 gap:=not public.area_sync_active(p_area);
 update public.area_sync_state set read_at=clock_timestamp() where area=p_area and(read_at is null or read_at<clock_timestamp()-interval '10 minutes');
 -- The notes are chosen before the data is read: what changes in between is noted again.
 for x in select l.tbl,array_agg(distinct l.k) ks,array_agg(l.id) n from(select * from public.area_sync_log where area=p_area order by id limit p_limit) l group by l.tbl loop
  ids:=ids||x.n;
  tables:=tables||jsonb_build_array(public.area_sync_rows(x.tbl,x.ks)||jsonb_build_object('t',x.tbl));
 end loop;
 return jsonb_build_object('ids',to_jsonb(ids),'tables',tables,'gap',gap,'more',exists(select 1 from public.area_sync_log where area=p_area and id<>all(ids)));
end $$;

-- A table in small pages, by primary key: key and fingerprint of what the copy should have.
create function public.area_sync_list(p_table text,p_after text default null,p_limit integer default 500) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' as $$
declare s record;read_at bigint;res jsonb;
begin
 if p_limit not between 1 and 1000 then raise exception 'Invalid sync request' using errcode='22023';end if;
 select * into s from public.area_sync_sql(p_table);
 perform pg_advisory_xact_lock(8080001);
 read_at:=floor(extract(epoch from clock_timestamp())*1000000);
 execute format('select coalesce(jsonb_agg(jsonb_build_array(p.k,p.h) order by p.n),''[]'') from(select %1$s k,%2$s h,row_number() over(order by %3$s) n from public.%4$I t %5$s order by %3$s limit $2) p',
  s.k,s.h,s.cols,p_table,case when p_after is null then '' else format('where (%s)>(%s)',s.cols,format(s.given,'$1')) end) into res using p_after,p_limit;
 return jsonb_build_object('at',read_at,'rows',res,'next',case when jsonb_array_length(res)=p_limit then res->-1->>0 end);
end $$;

do $$ declare f text;begin
 foreach f in array array['area_sync_active(text)','area_sync_note()','area_sync_sql(text)','area_sync_rows(text,text[])','area_sync_changes(text,bigint[],integer)','area_sync_list(text,text,integer)'] loop
  execute 'revoke all on function public.'||f||' from public,anon,authenticated';
  if f!~'note' then execute 'grant execute on function public.'||f||' to service_role';end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
