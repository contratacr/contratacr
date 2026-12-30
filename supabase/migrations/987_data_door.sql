-- 987 (2026-12-30): what Supabase needs while an area of the site is saved in D1 and going back is possible (docs/infra/puerta-de-datos.md). Needs no other. Off: nothing calls it, and no trigger is touched.
--  * datos_cerrar: while D1 has an area, its tables here are closed: their triggers are turned off (the ones that were on come back when it opens) and nobody writes them but the mirror. Whoever forgot to go
--    through the door gets a 503, never a row that nobody will see.
--  * datos_espejo: leaves rows here as D1 has them, without triggers nor notices. Foreign keys do run, so what needs another row waits for it.
-- Only the owner of the tables is needed for that, who is the user of the migrations. session_replication_role is not used: on a session of the API it is "permission denied", because authenticator does not
-- load supautils there (seen with a real PostgREST).
-- Only the tables of `datos_tablas`, which only a migration changes. Service role only. Undo: docs/infra/rollback/987_data_door.sql.
begin;
set local lock_timeout='5s';

-- One row for each area that writes a table. `compartida`: other areas write it here too, so it is not closed, and only its part is mirrored: `parte`, a condition of SQL over the row `d`.
-- `siguen`: functions of triggers that go on running with the mirror (the ones that tell the copies, or that keep a total of a table that is still here). `apagados`: the triggers to turn on again.
create table public.datos_tablas(tabla text not null,area text not null,compartida boolean not null default false,parte text,siguen text[] not null default '{}',cerrada boolean not null default false,apagados text[] not null default '{}',primary key(tabla,area),
 check((parte is not null)=compartida));
create unique index datos_tablas_de_una on public.datos_tablas(tabla) where not compartida;
-- The number of the last change of each row that arrived from D1. It never goes down: a delivery that comes late does not put back what there was before.
-- `clave`: the mark of the key, not the key: a deleted account leaves nothing here that names it.
create table public.datos_versiones(tabla text not null,clave text not null,v bigint not null,primary key(tabla,clave));
create index datos_versiones_mayor on public.datos_versiones(v desc);
-- The last pass of a trip that was listened to, by area: one that comes late neither opens nor closes.
create table public.datos_viajes(area text primary key,n bigint not null);
alter table public.datos_viajes enable row level security;revoke all on public.datos_viajes from public,anon,authenticated,service_role;
alter table public.datos_tablas enable row level security;alter table public.datos_versiones enable row level security;
revoke all on public.datos_tablas,public.datos_versiones from public,anon,authenticated,service_role;

create function public.datos_cerrada() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op<>'TRUNCATE' and coalesce(current_setting('datos.espejo',true),'')='1' then return case when tg_op='DELETE' then old else new end;end if;
 raise exception 'This is saved in another place now' using errcode='PT503',hint='datos_cerrada';
end $$;

-- The triggers of a table that are on and that the mirror has to turn off. `p_solo_nuevas`: only rows that are not there yet, so only the ones of an insert.
create function public.datos_triggers(p_tabla text,p_solo_nuevas boolean default false) returns text[] language sql stable set search_path='' as $$
 select coalesce(array_agg(g.tgname::text order by g.tgname),'{}') from pg_catalog.pg_trigger g join pg_catalog.pg_proc f on f.oid=g.tgfoid
 where g.tgrelid=format('public.%I',p_tabla)::regclass and not g.tgisinternal and g.tgenabled<>'D' and g.tgname not in('datos_cerrada','datos_cerrada_entera')
  and not exists(select 1 from public.datos_tablas y where y.tabla=p_tabla and f.proname=any(y.siguen)) and (not p_solo_nuevas or (g.tgtype::integer & 4)<>0) $$;

-- `p_filas`: [{"a":area,"t":table,"k":{key},"r":row or null,"v":number of the change}], each one whole and as it is now. Answers which ones it could not take, by their place. One older than what
-- there is counts as taken: it is not needed any more.
-- `p_numero`: the last number that D1 has given. If there is a later one here, D1 was restored to an earlier moment: nothing is taken and it answers {"mayor":number}.
create function public.datos_espejo(p_filas jsonb,p_numero bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare x record;cols text;sets text;keys text;cond text;pend integer[];bad jsonb;t text;g text;d record;suelta jsonb:='{}';before integer:=null;hay boolean;suyo boolean;top bigint;viejas jsonb;
begin
 if jsonb_typeof(p_filas)<>'array' or jsonb_array_length(p_filas)>500 then raise exception 'Invalid mirror' using errcode='22023';end if;
 if p_numero is not null then select max(o.v) into top from public.datos_versiones o;if top>p_numero then return jsonb_build_object('mayor',top);end if;end if;
 perform set_config('lock_timeout','3s',true);
 for d in select distinct e->>'t' t,e->>'a' a,y.* from jsonb_array_elements(p_filas) e left join public.datos_tablas y on y.tabla=e->>'t' and y.area=e->>'a' order by 1,2 loop
  t:=d.t;
  if d.tabla is null then raise exception 'Not a table of the mirror' using errcode='42501';end if;
  if d.compartida then
   if suelta ? t then continue;end if;
   -- Turning a trigger off stops everybody who writes there until this ends. A row that is new needs none turned off in most tables.
   hay:=false;
   for x in select e from jsonb_array_elements(p_filas) e where e->>'t'=t loop
    exit when hay;if x.e->'r'='null'::jsonb then hay:=true;exit;end if;
    select string_agg(format('d.%1$I is not distinct from w.%1$I',k),' and ') into cond from jsonb_object_keys(x.e->'k') k;
    execute format('select exists(select 1 from public.%1$I d,jsonb_populate_record(null::public.%1$I,$1) w where %2$s)',t,cond) into hay using x.e->'k';
   end loop;
   suelta:=suelta||jsonb_build_object(t,public.datos_triggers(t,not hay));
   for g in select jsonb_array_elements_text(suelta->t) loop execute format('alter table public.%I disable trigger %I',t,g);end loop;
  elsif not d.cerrada then raise exception '% is open: it is written here',t using errcode='55000';
  elsif public.datos_triggers(t)<>'{}' then raise exception '% has a new trigger: close its area again',t using errcode='55000';end if;
 end loop;
 perform set_config('datos.espejo','1',true);
 -- Again while some of the ones that failed get in: a row may need another one of the same delivery, or a value that must be unique passes from one to another.
 loop
  bad:='[]';viejas:=coalesce(viejas,'[]');
  for x in select e.v,e.n::integer n from jsonb_array_elements(p_filas) with ordinality e(v,n) where pend is null or e.n::integer=any(pend) order by e.n loop
   begin
    t:=x.v->>'t';
    if (x.v->>'v')::bigint is null then raise exception 'No number' using errcode='22023';end if;
    -- Also the turn of this row: another delivery of the same one waits here.
    insert into public.datos_versiones as o(tabla,clave,v) values(t,encode(sha256(convert_to((x.v->'k')::text,'UTF8')),'hex'),(x.v->>'v')::bigint) on conflict(tabla,clave) do update set v=excluded.v where o.v<excluded.v;
    if not found then
     -- The same one twice is taken. An older one says which there is: D1 knows whether its numbers went back.
     select o.v into top from public.datos_versiones o where o.tabla=t and o.clave=encode(sha256(convert_to((x.v->'k')::text,'UTF8')),'hex');
     if top>(x.v->>'v')::bigint then viejas:=viejas||jsonb_build_object('n',x.n-1,'code','DATO5','v',top);end if;continue;
    end if;
    select string_agg(format('d.%1$I is not distinct from w.%1$I',k),' and ') into cond from jsonb_object_keys(x.v->'k') k;
    if cond is null then raise exception 'No key' using errcode='22023';end if;
    select y.parte into g from public.datos_tablas y where y.tabla=t and y.area=x.v->>'a';
    if g is not null then
     -- A row of another part with the same key is not touched: somebody has to look at it.
     execute format('select coalesce(bool_and((%3$s) is true),true) from public.%1$I d,jsonb_populate_record(null::public.%1$I,$1) w where %2$s',t,cond,g) into suyo using x.v->'k';
     if not suyo then raise exception 'That row is of another area' using errcode='DATO3';end if;
     if x.v->'r'<>'null'::jsonb then execute format('select (%2$s) from jsonb_populate_record(null::public.%1$I,$1) d',t,g) into suyo using x.v->'r';if suyo is not true then raise exception 'Not a row of this area' using errcode='DATO6';end if;end if;
    end if;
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
 return bad||coalesce(viejas,'[]');
end $$;

-- `p_viaje`: the number of the pass that asks. Without it, somebody by hand.
create function public.datos_cerrar(p_area text,p_cerrada boolean,p_viaje bigint default null) returns integer language plpgsql security definer set search_path='' as $$
declare d record;c text;g text;s text;n integer:=0;top bigint;
begin
 if p_cerrada is null then raise exception 'Invalid' using errcode='22023';end if;
 perform set_config('lock_timeout','5s',true);
 if p_viaje is not null then
  insert into public.datos_viajes as o(area,n) values(p_area,p_viaje) on conflict(area) do update set n=excluded.n where o.n<=excluded.n;
  if not found then raise exception 'A later pass was already here' using errcode='DATO4';end if;
 end if;
 for d in select * from public.datos_tablas y where y.area=p_area and not y.compartida order by y.tabla for update loop
  n:=n+1;
  if p_cerrada then
   -- Closed twice: also what was added in between.
   update public.datos_tablas y set cerrada=true,apagados=(select coalesce(array_agg(distinct z order by z),'{}') from unnest(y.apagados||public.datos_triggers(d.tabla)) z) where y.tabla=d.tabla and y.area=d.area;
   for g in select unnest(public.datos_triggers(d.tabla)) loop execute format('alter table public.%I disable trigger %I',d.tabla,g);end loop;
   if not d.cerrada then execute format('create trigger datos_cerrada before insert or update or delete on public.%I for each row execute function public.datos_cerrada()',d.tabla);
    execute format('create trigger datos_cerrada_entera before truncate on public.%I for each statement execute function public.datos_cerrada()',d.tabla);end if;
  elsif d.cerrada then
   execute format('drop trigger datos_cerrada on public.%I',d.tabla);execute format('drop trigger if exists datos_cerrada_entera on public.%I',d.tabla);
   for g in select z from unnest(d.apagados) z where exists(select 1 from pg_catalog.pg_trigger y where y.tgrelid=format('public.%I',d.tabla)::regclass and y.tgname=z) loop execute format('alter table public.%I enable trigger %I',d.tabla,g);end loop;
   update public.datos_tablas y set cerrada=false,apagados='{}' where y.tabla=d.tabla and y.area=d.area;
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
-- Which of these areas are not closed as they should be.
create function public.datos_abiertas(p_areas jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(distinct y.area),'[]') from public.datos_tablas y where p_areas ? y.area and not y.compartida and (not y.cerrada or public.datos_triggers(y.tabla)<>'{}'
  or (select count(*) from pg_catalog.pg_trigger g where g.tgrelid=format('public.%I',y.tabla)::regclass and g.tgname in('datos_cerrada','datos_cerrada_entera') and g.tgenabled<>'D')<>2) $$;
-- Who may touch the tables of the areas, as they are here: before the engine is deployed it is compared with what the migrations leave (scripts/cloudflare/data-engine.mjs). Nothing of what they hold.
create function public.datos_permisos() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(t.tabla,jsonb_build_object('areas',t.areas,'rls',c.relrowsecurity,
  'permisos',(select jsonb_object_agg(r.rol,(select jsonb_object_agg(q.que,case when q.que='DELETE' then to_jsonb(pg_catalog.has_table_privilege(r.rol,c.oid,'DELETE'))
    else (select coalesce(jsonb_agg(a.attname order by a.attname),'[]') from pg_catalog.pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped and pg_catalog.has_column_privilege(r.rol,c.oid,a.attnum,q.que)) end)
    from (values('SELECT'),('INSERT'),('UPDATE'),('DELETE')) q(que))) from (values('anon'),('authenticated'),('service_role')) r(rol)),
  'politicas',(select coalesce(jsonb_agg(jsonb_build_object('nombre',p.policyname,'permite',p.permissive,'para',p.cmd,'roles',p.roles::text,'usa',p.qual,'revisa',p.with_check) order by p.policyname),'[]') from pg_catalog.pg_policies p where p.schemaname='public' and p.tablename=t.tabla))),'{}')
 from (select y.tabla,jsonb_agg(y.area order by y.area) areas from public.datos_tablas y group by y.tabla) t join pg_catalog.pg_class c on c.oid=format('public.%I',t.tabla)::regclass $$;
revoke all on function public.datos_permisos(),public.datos_abiertas(jsonb),public.datos_espejo(jsonb,bigint),public.datos_cerrada(),public.datos_triggers(text,boolean),public.datos_cerrar(text,boolean,bigint) from public,anon,authenticated;
revoke all on function public.datos_triggers(text,boolean) from service_role;
grant execute on function public.datos_permisos(),public.datos_abiertas(jsonb),public.datos_espejo(jsonb,bigint),public.datos_cerrar(text,boolean,bigint) to service_role;

-- The first area: the saved lists. The receipts of its actions are in a table that the whole directory writes.
insert into public.datos_tablas(tabla,area) values('dir_saved_lists','listas'),('dir_saved_list_items','listas'),('dir_saved_list_changes','listas');
-- What tells the copies goes on, so that a delivery with new rows turns nothing off there: turning off stops whoever writes any receipt of the directory until it ends.
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_place_actions','listas',true,'d.input->>''listId'' is not null','{area_sync_note_view}');
notify pgrst,'reload schema';
commit;
