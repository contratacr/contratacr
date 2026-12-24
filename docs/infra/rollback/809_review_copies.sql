-- Undo 809 (docs/infra/resenas-d1.md). First set REVIEWS_D1_READ and REVIEWS_D1_SYNC to 0 and deploy. It goes before the undo of 808.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 for t in select tbl from public.area_sync_tables where area='resenas' loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_note_%s on public.%I',f,t);end loop;
 end loop;
end $$;
drop function if exists public.area_sync_note_row();
delete from public.area_sync_log where area='resenas';
delete from public.area_sync_state where area='resenas';
delete from public.area_sync_tables where area='resenas';
alter table public.area_sync_tables drop column cols;
-- The two functions as 808 left them.
drop function public.area_sync_sql(text);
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
create or replace function public.area_sync_rows(p_table text,p_keys text[]) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' as $$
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
revoke all on function public.area_sync_sql(text),public.area_sync_rows(text,text[]) from public,anon,authenticated;
grant execute on function public.area_sync_sql(text),public.area_sync_rows(text,text[]) to service_role;
notify pgrst,'reload schema';
commit;
