-- 987 (2026-12-30): what Supabase needs while an area of the site is saved in D1 and going back is possible (docs/infra/puerta-de-datos.md). Needs no other. Off: nothing calls it, and no trigger is touched.
--  * datos_cerrar: while D1 has an area, its tables here are closed: their triggers are turned off (the ones that were on come back when it opens) and nobody writes them but the mirror. Whoever forgot to go
--    through the door gets a 503, never a row that nobody will see.
--  * datos_espejo: leaves rows here as D1 has them, without triggers nor notices. Foreign keys do run, so what needs another row waits for it.
-- Only the owner of the tables is needed for that, who is the user of the migrations. session_replication_role is not used: on a session of the API it is "permission denied", because authenticator does not
-- load supautils there (seen with a real PostgREST).
-- Only the tables of `datos_tablas`, which only a migration changes. Service role only. Undo: docs/infra/rollback/987_data_door.sql.
begin;
set local lock_timeout='5s';

-- `compartida`: other areas write it too, so it is not closed: its triggers are off only during the step that writes there, and only some of its rows are mirrored. `apagados`: the triggers to turn on again.
create table public.datos_tablas(tabla text primary key,area text not null,compartida boolean not null default false,cerrada boolean not null default false,apagados text[] not null default '{}');
alter table public.datos_tablas enable row level security;
revoke all on public.datos_tablas from public,anon,authenticated,service_role;

create function public.datos_cerrada() returns trigger language plpgsql set search_path='' as $$
begin
 if coalesce(current_setting('datos.espejo',true),'')='1' then return case when tg_op='DELETE' then old else new end;end if;
 raise exception 'This is saved in another place now' using errcode='PT503',hint='datos_cerrada';
end $$;

-- The triggers of a table that are on, without its own nor the ones of the foreign keys.
create function public.datos_triggers(p_tabla text) returns text[] language sql stable set search_path='' as $$
 select coalesce(array_agg(g.tgname::text order by g.tgname),'{}') from pg_catalog.pg_trigger g where g.tgrelid=format('public.%I',p_tabla)::regclass and not g.tgisinternal and g.tgenabled<>'D' and g.tgname<>'datos_cerrada' $$;

-- `p_filas`: [{"t":table,"k":{key},"r":row or null}], each one whole and as it is now. Answers which ones it could not take, by their place.
create function public.datos_espejo(p_filas jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare x record;cols text;sets text;keys text;cond text;pend integer[];bad jsonb;t text;g text;d record;suelta jsonb:='{}';before integer:=null;
begin
 if jsonb_typeof(p_filas)<>'array' or jsonb_array_length(p_filas)>500 then raise exception 'Invalid mirror' using errcode='22023';end if;
 perform set_config('lock_timeout','3s',true);
 for t in select distinct e->>'t' from jsonb_array_elements(p_filas) e order by 1 loop
  select * into d from public.datos_tablas y where y.tabla=t;
  if not found then raise exception 'Not a table of the mirror' using errcode='42501';end if;
  if d.compartida then
   suelta:=suelta||jsonb_build_object(t,public.datos_triggers(t));
   for g in select jsonb_array_elements_text(suelta->t) loop execute format('alter table public.%I disable trigger %I',t,g);end loop;
  elsif not d.cerrada then raise exception '% is open: it is written here',t using errcode='55000';
  elsif public.datos_triggers(t)<>'{}' then raise exception '% has a new trigger: close its area again',t using errcode='55000';end if;
 end loop;
 perform set_config('datos.espejo','1',true);
 -- Again while some of the ones that failed get in: a row may need another one of the same delivery, or a value that must be unique passes from one to another.
 loop
  bad:='[]';
  for x in select e.v,e.n::integer n from jsonb_array_elements(p_filas) with ordinality e(v,n) where pend is null or e.n::integer=any(pend) order by e.n loop
   begin
    t:=x.v->>'t';
    select string_agg(format('d.%1$I is not distinct from w.%1$I',k),' and ') into cond from jsonb_object_keys(x.v->'k') k;
    if cond is null then raise exception 'No key' using errcode='22023';end if;
    if x.v->'r'='null'::jsonb then
     execute format('delete from public.%1$I d using jsonb_populate_record(null::public.%1$I,$1) w where %2$s',t,cond) using x.v->'k';
    else
     select string_agg(quote_ident(a.attname),','),string_agg(format('%1$I=excluded.%1$I',a.attname),',') filter(where not (x.v->'k') ? a.attname) into cols,sets
      from pg_catalog.pg_attribute a where a.attrelid=format('public.%I',t)::regclass and a.attnum>0 and not a.attisdropped and a.attgenerated='' and (x.v->'r') ? a.attname;
     select string_agg(quote_ident(k),',') into keys from jsonb_object_keys(x.v->'k') k;
     execute format('insert into public.%1$I(%2$s) overriding system value select %2$s from jsonb_populate_record(null::public.%1$I,$1) on conflict(%3$s) do %4$s',t,cols,keys,coalesce('update set '||sets,'nothing')) using x.v->'r';
    end if;
   exception when others then
    bad:=bad||jsonb_build_object('n',x.n-1,'code',sqlstate);
   end;
  end loop;
  exit when bad='[]' or jsonb_array_length(bad)=before;
  before:=jsonb_array_length(bad);select array_agg((b->>'n')::integer+1) into pend from jsonb_array_elements(bad) b;
 end loop;
 perform set_config('datos.espejo','',true);
 for t in select jsonb_object_keys(suelta) loop for g in select jsonb_array_elements_text(suelta->t) loop execute format('alter table public.%I enable trigger %I',t,g);end loop;end loop;
 return bad;
end $$;

create function public.datos_cerrar(p_area text,p_cerrada boolean) returns integer language plpgsql security definer set search_path='' as $$
declare d record;c text;g text;s text;n integer:=0;top bigint;
begin
 if p_cerrada is null then raise exception 'Invalid' using errcode='22023';end if;
 perform set_config('lock_timeout','5s',true);
 for d in select * from public.datos_tablas y where y.area=p_area and not y.compartida order by y.tabla for update loop
  n:=n+1;
  if p_cerrada then
   -- Closed twice: also what was added in between.
   update public.datos_tablas y set cerrada=true,apagados=(select coalesce(array_agg(distinct z order by z),'{}') from unnest(y.apagados||public.datos_triggers(d.tabla)) z) where y.tabla=d.tabla;
   for g in select unnest(public.datos_triggers(d.tabla)) loop execute format('alter table public.%I disable trigger %I',d.tabla,g);end loop;
   if not d.cerrada then execute format('create trigger datos_cerrada before insert or update or delete on public.%I for each row execute function public.datos_cerrada()',d.tabla);end if;
  elsif d.cerrada then
   execute format('drop trigger datos_cerrada on public.%I',d.tabla);
   for g in select z from unnest(d.apagados) z where exists(select 1 from pg_catalog.pg_trigger y where y.tgrelid=format('public.%I',d.tabla)::regclass and y.tgname=z) loop execute format('alter table public.%I enable trigger %I',d.tabla,g);end loop;
   update public.datos_tablas y set cerrada=false,apagados='{}' where y.tabla=d.tabla;
   -- The numbers that D1 gave are not given again.
   for c in select a.attname from pg_catalog.pg_attribute a where a.attrelid=format('public.%I',d.tabla)::regclass and a.attnum>0 and not a.attisdropped and pg_get_serial_sequence(format('public.%I',d.tabla),a.attname) is not null loop
    s:=pg_get_serial_sequence(format('public.%I',d.tabla),c);execute format('select max(%I) from public.%I',c,d.tabla) into top;
    if top is not null then perform setval(s::regclass,greatest(top,(select coalesce(q.last_value,0) from pg_catalog.pg_sequences q where format('%I.%I',q.schemaname,q.sequencename)::regclass=s::regclass)));end if;
   end loop;
  end if;
 end loop;
 if n=0 then raise exception 'No such area' using errcode='22023';end if;
 return n;
end $$;
revoke all on function public.datos_espejo(jsonb),public.datos_cerrada(),public.datos_triggers(text),public.datos_cerrar(text,boolean) from public,anon,authenticated;
revoke all on function public.datos_triggers(text) from service_role;
grant execute on function public.datos_espejo(jsonb),public.datos_cerrar(text,boolean) to service_role;

-- The first area: the saved lists. The receipts of its actions are in a table that the whole directory writes.
insert into public.datos_tablas(tabla,area,compartida) values('dir_saved_lists','listas',false),('dir_saved_list_items','listas',false),('dir_saved_list_changes','listas',false),('dir_place_actions','listas',true);
notify pgrst,'reload schema';
commit;
