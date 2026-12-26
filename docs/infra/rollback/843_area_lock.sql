-- Undo 843 (docs/infra/escrituras-d1.md, section 11): one lock for every area again. Before the undo of 837, 836, 809 or 808. It needs no deployment.
-- The five functions are those of 808, 809, 836 and 837. The column and the two helpers stay: a call that is on its way still uses them, and nothing
-- else does. 843 can be applied again at any time. To remove them later, in another transaction:
--   drop function public.area_sync_lock(text[]);drop function public.area_sync_read(text,text[]);alter table public.area_sync_state drop column lock_no;
begin;
set local lock_timeout='5s';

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

create or replace function public.area_sync_changes(p_area text,p_done bigint[] default '{}',p_limit integer default 100) returns jsonb language plpgsql set search_path=public,pg_temp as $$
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

create or replace function public.area_sync_list(p_table text,p_after text default null,p_limit integer default 500) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' as $$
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

create or replace function public.area_apply(p_tables text[],p_writes jsonb,p_until timestamptz) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' set lock_timeout='3s' as $$
declare w jsonb;t text;k text;ok boolean;keys text[];done jsonb:='{}';results jsonb:='[]';tables jsonb:='[]';
begin
 if p_writes is null or jsonb_typeof(p_writes)<>'array' or jsonb_array_length(p_writes)>50 or p_until is null or coalesce(cardinality(p_tables),0)=0 then raise exception 'Invalid write request' using errcode='22023';end if;
 foreach t in array p_tables loop
  if not exists(select 1 from public.area_sync_tables a where a.tbl=t) or to_regprocedure(format('public.%I(jsonb,jsonb)','apply_'||t)) is null then raise exception 'Invalid write request' using errcode='22023';end if;
 end loop;
 -- The same lock as the reads of the copy: their answers are of before or of after all of this.
 perform pg_advisory_xact_lock(8080001);
 -- While it is held every area waits: a row that someone else keeps busy is left for the next try.
 perform set_config('lock_timeout','500ms',true);
 for w in select value from jsonb_array_elements(p_writes) loop
  if clock_timestamp()>p_until then raise exception 'Write request too late' using errcode='57014';end if;
  t:=w->>'t';ok:=true;
  if t is null or t<>all(p_tables) then raise exception 'Invalid write request' using errcode='22023';end if;
  begin
   execute format('select public.%I($1,$2)','apply_'||t) into k using w->'key',nullif(w->'row','null'::jsonb);
   done:=jsonb_set(done,array[t],coalesce(done->t,'[]')||to_jsonb(k));
  exception when integrity_constraint_violation then ok:=false;
  end;
  results:=results||jsonb_build_array(jsonb_build_object('k',w->>'k','ok',ok));
 end loop;
 -- D1 takes these rows from this answer: the notes that the triggers just made would only bring them again. They are deleted
 -- before the rows are read: a change noted by someone else until now is already in them.
 foreach t in array p_tables loop
  keys:=array(select jsonb_array_elements_text(done->t));
  -- The area is written in the statement so that its index is used: the log is long while a large import is being copied.
  execute format('delete from public.area_sync_log where area=%L and tbl=%L and k=any($1)',(select a.area from public.area_sync_tables a where a.tbl=t),t) using keys;
  tables:=tables||jsonb_build_array(public.area_sync_rows(t,keys)||jsonb_build_object('t',t));
 end loop;
 return jsonb_build_object('results',results,'tables',tables);
end $$;

create or replace function public.favorites_apply(p_writes jsonb,p_until timestamptz) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' set lock_timeout='3s' as $$
declare w jsonb;own uuid;what text;item uuid;r jsonb;here uuid;ok boolean;claims text:=current_setting('request.jwt.claims',true);
 items text[]:='{}';pros text[]:='{}';results jsonb:='[]';
begin
 if p_writes is null or jsonb_typeof(p_writes)<>'array' or jsonb_array_length(p_writes)>50 or p_until is null then raise exception 'Invalid write request' using errcode='22023';end if;
 -- The same lock as the reads of the copy: their answers are of before or of after all of this.
 perform pg_advisory_xact_lock(8080001);
 for w in select value from jsonb_array_elements(p_writes) loop
  if clock_timestamp()>p_until then raise exception 'Write request too late' using errcode='57014';end if;
  r:=nullif(w->'row','null'::jsonb);ok:=true;here:=null;own:=(w->'key'->>0)::uuid;
  -- The audit of professionals (101) keeps saying who did it.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',own,'role','authenticated')::text,true);
  begin
   if w->>'t'='saved_item_rows' then
    what:=w->'key'->>1;item:=(w->'key'->>2)::uuid;
    if r is null then delete from public.saved_items s where s.user_id=own and s.item_type=what and s.item_id=item returning s.id into here;
    else
     insert into public.saved_items as s(id,user_id,item_type,item_id,snapshot,created_at) values((r->>'id')::uuid,own,what,item,r->'snapshot',(r->>'created_at')::timestamptz)
      on conflict(user_id,item_type,item_id) do update set snapshot=excluded.snapshot,created_at=excluded.created_at where(s.snapshot,s.created_at) is distinct from(excluded.snapshot,excluded.created_at);
     select s.id into here from public.saved_items s where s.user_id=own and s.item_type=what and s.item_id=item;
    end if;
    if here is not null then items:=items||jsonb_build_array(here)::text;end if;
   elsif w->>'t'='saved_professional_rows' then
    item:=(w->'key'->>1)::uuid;
    if r is null then delete from public.saved_professionals s where s.client_id=own and s.professional_id=item returning s.id into here;
    else
     insert into public.saved_professionals as s(id,client_id,professional_id,snapshot,created_at) values((r->>'id')::uuid,own,item,nullif(r->'snapshot','null'::jsonb),(r->>'created_at')::timestamptz)
      on conflict(client_id,professional_id) do update set snapshot=excluded.snapshot,created_at=excluded.created_at where(s.snapshot,s.created_at) is distinct from(excluded.snapshot,excluded.created_at);
     select s.id into here from public.saved_professionals s where s.client_id=own and s.professional_id=item;
    end if;
    if here is not null then pros:=pros||jsonb_build_array(here)::text;end if;
   else raise exception 'Invalid write request' using errcode='22023';
   end if;
  exception when integrity_constraint_violation then ok:=false;
  end;
  results:=results||jsonb_build_array(jsonb_build_object('k',w->>'k','ok',ok));
 end loop;
 perform set_config('request.jwt.claims',coalesce(claims,''),true);
 -- D1 takes these rows from this answer: the note that the triggers just made would only bring them again. The notes are
 -- deleted before the rows are read: a change noted by someone else until now is already in them.
 delete from public.area_sync_log where area='favoritos' and((tbl='saved_item_rows' and k=any(items)) or (tbl='saved_professional_rows' and k=any(pros)));
 return jsonb_build_object('results',results,'tables',jsonb_build_array(
  public.area_sync_rows('saved_item_rows',items)||'{"t":"saved_item_rows"}',public.area_sync_rows('saved_professional_rows',pros)||'{"t":"saved_professional_rows"}'));
end $$;

notify pgrst,'reload schema';
commit;
