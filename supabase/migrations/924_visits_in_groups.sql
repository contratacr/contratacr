-- 924 (2026-12-27): receives in groups the visits to businesses and listings (docs/infra/visitas-en-grupo.md). Needs 580 and 599; nothing of 821.
-- D1 receives each visit first (VISITS_D1_WRITE and `mode`, off by default) and the cron sends them here. A new function only: nothing that exists changes and nobody calls it
-- until it is on.
--  * The rules are those of dir_place_activity_record and dir_listing_activity_record: once per device, metric and Costa Rica day; only what is public; never the business's own.
--  * The day is the one of the visit, up to three days back: as far as the keys that avoid counting twice are kept.
--  * With p_write false it changes nothing: it says whether each one is there.
-- Service role only. Undo: docs/infra/rollback/924_visits_in_groups.sql
begin;
set local lock_timeout='5s';
do $$begin
 if to_regclass('public.dir_place_activity_seen') is null or to_regclass('public.dir_listing_activity_seen') is null then raise exception '580 and 599 go first';end if;
end $$;
create function public.visits_apply(p_visits jsonb,p_until timestamptz,p_write boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare e jsonb;out jsonb:='[]';d date:=(clock_timestamp() at time zone 'America/Costa_Rica')::date;item uuid;visited date;who uuid;hash text;what text;n integer;
begin
 if jsonb_typeof(p_visits) is distinct from 'array' or p_until is null or p_write is null then raise exception 'Invalid visits' using errcode='22023';end if;
 if jsonb_array_length(p_visits)>500 then raise exception 'Too many visits' using errcode='22023';end if;
 -- Whoever sent it no longer waits for it.
 if clock_timestamp()>p_until then raise exception 'Visits too late' using errcode='57014';end if;
 -- Always in the same order: two groups at once cannot wait for each other.
 for e in select value from jsonb_array_elements(p_visits) order by value->>'kind',value->>'item',value->>'metric',value->>'visitor' loop
  begin
   item:=null;visited:=(e->>'day')::date;who:=(e->>'actor')::uuid;hash:=e->>'visitor';what:=e->>'metric';
   if visited is null or visited>d or visited<d-3 or hash is null or hash !~ '^[0-9a-f]{64}$' then continue;end if;
   if e->>'kind'='lugar' and what in('view','call','whatsapp','website','directions','menu','order','reserve','message','quote') then
    select p.id into item from public.dir_places p where p.slug=e->>'item' and p.status='published'
     and not exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.user_id=who and m.status='active');
    if item is null then continue;end if;
    if p_write then
     insert into public.dir_place_activity_seen(place_id,day,metric,visitor_hash) values(item,visited,what,hash) on conflict do nothing;
     get diagnostics n=row_count;
     if n=1 then insert into public.dir_place_activity_daily as t(place_id,day,metric,count) values(item,visited,what,1) on conflict(place_id,day,metric) do update set count=t.count+1;end if;
    else select count(*) into n from public.dir_place_activity_seen s where s.place_id=item and s.day=visited and s.metric=what and s.visitor_hash=hash;end if;
   elsif e->>'kind'='anuncio' and what='view' then
    select l.id into item from public.dir_listings l where l.public_code=e->>'item' and l.status in('published','reserved') and l.moderation_status in('clear','approved')
     and (l.expires_at is null or l.expires_at>clock_timestamp()) and l.seller_profile_id is distinct from who;
    if item is null then continue;end if;
    if p_write then
     insert into public.dir_listing_activity_seen(listing_id,day,metric,visitor_hash) values(item,visited,what,hash) on conflict do nothing;
     get diagnostics n=row_count;
     if n=1 then insert into public.dir_listing_activity_daily as t(listing_id,day,metric,count) values(item,visited,what,1) on conflict(listing_id,day,metric) do update set count=t.count+1;end if;
    else select count(*) into n from public.dir_listing_activity_seen s where s.listing_id=item and s.day=visited and s.metric=what and s.visitor_hash=hash;end if;
   else continue;end if;
   out:=out||jsonb_build_object('k',e->>'k','id',item,'there',n=1);
  -- One that cannot be saved (its business is being erased) does not hold back the rest.
  exception when integrity_constraint_violation or data_exception then null;
  end;
 end loop;
 -- The keys last three days, as in 580 and 599.
 if p_write and random()<0.02 then
  delete from public.dir_place_activity_seen where day<d-3;delete from public.dir_listing_activity_seen where day<d-3;
 end if;
 return jsonb_build_object('received',jsonb_array_length(p_visits),'visits',out);
end $$;
revoke all on function public.visits_apply(jsonb,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.visits_apply(jsonb,timestamptz,boolean) to service_role;
notify pgrst,'reload schema';
commit;
