-- 600 (directory, 2026-11-29, Yelp parity rows Y18/Y39): check-ins and owner offers of a place.
-- * dir_place_checkins: a signed-in person says "Estoy aquí" at a published place, at most once per place and Costa Rica
--   day. Optional browser geolocation: the route sends the coordinates only to this function, which keeps ONLY the
--   result (verified = within 200 m of the place's own location) — raw coordinates are never stored. The place's own
--   managers cannot check in at it. The client then adds the place to "He estado" (existing saved lists).
-- * dir_place_offers: owner/managers of a claimed place publish offers (title 3-80, terms 1-500, no links, dates,
--   optional on_checkin = "al hacer check-in"). At most 5 active per place. Ending one is final. Public read: active
--   today (Costa Rica date). Offers never feed dir_search ordering; migration 599 only filters by them (ofertas=1).
-- RLS on, service_role only, functions security invoker with a pinned search_path. Idempotent.
begin;

create table if not exists public.dir_place_checkins(
 id uuid primary key default gen_random_uuid(),
 place_id uuid not null references public.dir_places(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 day date not null,
 verified boolean not null default false,
 created_at timestamptz not null default clock_timestamp(),
 unique(place_id,user_id,day)
);
create index if not exists dir_place_checkins_user on public.dir_place_checkins(user_id,created_at desc);
create table if not exists public.dir_place_offers(
 id uuid primary key,
 place_id uuid not null references public.dir_places(id) on delete cascade,
 title text not null check(length(title) between 3 and 80),
 terms text not null check(length(terms) between 1 and 500),
 starts_on date not null,
 ends_on date not null,
 on_checkin boolean not null default false,
 status text not null default 'active' check(status in('active','ended')),
 created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 ended_at timestamptz,
 check(ends_on>=starts_on and ends_on<=starts_on+366)
);
create index if not exists dir_place_offers_place on public.dir_place_offers(place_id,status,ends_on);
do $$declare t text;begin foreach t in array array['dir_place_checkins','dir_place_offers'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
end loop;end $$;

create or replace function public.dir_cr_today() returns date
language sql stable security invoker set search_path=public,pg_temp as $$ select (clock_timestamp() at time zone 'America/Costa_Rica')::date $$;

-- p_input {slug, lat?, lng?}: coordinates are used for the 200 m check and dropped.
create or replace function public.dir_place_checkin(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;lat double precision;lng double precision;ok boolean:=false;d date:=public.dir_cr_today();row public.dir_place_checkins;km double precision;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or exists(select 1 from jsonb_object_keys(p_input) k where k not in('slug','lat','lng'))
  or ((p_input ? 'lat')<>(p_input ? 'lng')) then raise exception 'Invalid check-in' using errcode='22023';end if;
 select * into p from public.dir_places where slug=p_input->>'slug' and status='published';
 if not found then raise exception 'Place not found' using errcode='P0002';end if;
 if exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.user_id=p_actor and m.status='active') then
  raise exception 'Own place' using errcode='42501',hint='dir_checkin_own_place';end if;
 if p_input ? 'lat' then
  if jsonb_typeof(p_input->'lat')<>'number' or jsonb_typeof(p_input->'lng')<>'number' then raise exception 'Invalid check-in' using errcode='22023';end if;
  lat:=(p_input->>'lat')::double precision;lng:=(p_input->>'lng')::double precision;
  if lat not between -90 and 90 or lng not between -180 and 180 then raise exception 'Invalid check-in' using errcode='22023';end if;
  if p.lat is not null and p.lng is not null then
   km:=6371*2*asin(sqrt(power(sin(radians(p.lat-lat)/2),2)+cos(radians(lat))*cos(radians(p.lat))*power(sin(radians(p.lng-lng)/2),2)));
   ok:=km<=0.2;
  end if;
 end if;
 if (select count(*) from public.dir_place_checkins where user_id=p_actor and day=d)>=30 then raise exception 'Daily limit' using errcode='42501',hint='dir_checkin_limit';end if;
 insert into public.dir_place_checkins(place_id,user_id,day,verified) values(p.id,p_actor,d,ok)
  on conflict(place_id,user_id,day) do update set verified=public.dir_place_checkins.verified or excluded.verified returning * into row;
 return jsonb_build_object('checkedIn',true,'verified',row.verified,'at',row.created_at,'day',row.day,
  'offers',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'terms',o.terms,'endsOn',o.ends_on) order by o.ends_on)
   from public.dir_place_offers o where o.place_id=p.id and o.status='active' and o.on_checkin and d between o.starts_on and o.ends_on),'[]'));
end $$;

create or replace function public.dir_place_checkin_state(p_slug text,p_actor uuid) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('today',(select jsonb_build_object('at',c.created_at,'verified',c.verified) from public.dir_place_checkins c
   where c.place_id=p.id and c.user_id=p_actor and c.day=public.dir_cr_today()),
  'count',(select count(*) from public.dir_place_checkins c where c.place_id=p.id and c.user_id=p_actor))
 from public.dir_places p where p.slug=p_slug $$;

create or replace function public.dir_place_offers_public(p_slug text) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'terms',o.terms,'startsOn',o.starts_on,'endsOn',o.ends_on,'onCheckin',o.on_checkin) order by o.ends_on,o.created_at),'[]')
 from public.dir_places p join public.dir_place_offers o on o.place_id=p.id
 where p.slug=p_slug and p.status='published' and o.status='active' and public.dir_cr_today() between o.starts_on and o.ends_on $$;

create or replace function public.dir_owner_offers_read(p_actor uuid,p_member uuid,p_place uuid) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;
begin
 p:=public.dir_tool_authorize(p_actor,p_member,p_place,'read');
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'terms',o.terms,'startsOn',o.starts_on,'endsOn',o.ends_on,'onCheckin',o.on_checkin,
   'status',case when o.status='ended' then 'ended' when o.ends_on<public.dir_cr_today() then 'expired' when o.starts_on>public.dir_cr_today() then 'scheduled' else 'active' end) order by o.created_at desc)
  from public.dir_place_offers o where o.place_id=p.id),'[]');
end $$;

-- p_input {op:'create', offerId, placeId, title, terms, startsOn, endsOn, onCheckin} | {op:'end', offerId, placeId}
create or replace function public.dir_owner_offer_write(p_actor uuid,p_member uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;oid uuid;pid uuid;o public.dir_place_offers;s date;e date;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' then raise exception 'Invalid offer' using errcode='22023';end if;
 oid:=public.dir_try_uuid(p_input->>'offerId');pid:=public.dir_try_uuid(p_input->>'placeId');
 if oid is null or pid is null or p_input->>'op' not in('create','end') then raise exception 'Invalid offer' using errcode='22023';end if;
 p:=public.dir_tool_authorize(p_actor,p_member,pid,'listing.publish');
 if p_input->>'op'='end' then
  update public.dir_place_offers set status='ended',ended_at=clock_timestamp() where id=oid and place_id=pid and status='active' returning * into o;
  if not found then
   if exists(select 1 from public.dir_place_offers where id=oid and place_id=pid) then return jsonb_build_object('offerId',oid,'status','ended','replayed',true);end if;
   raise exception 'Offer not found' using errcode='P0002';end if;
  return jsonb_build_object('offerId',oid,'status','ended','replayed',false);
 end if;
 if exists(select 1 from jsonb_object_keys(p_input) k where k not in('op','offerId','placeId','title','terms','startsOn','endsOn','onCheckin'))
  or jsonb_typeof(p_input->'title')<>'string' or jsonb_typeof(p_input->'terms')<>'string' or jsonb_typeof(p_input->'onCheckin')<>'boolean'
  or coalesce(p_input->>'startsOn','')!~'^\d{4}-\d{2}-\d{2}$' or coalesce(p_input->>'endsOn','')!~'^\d{4}-\d{2}-\d{2}$'
  or not public.dir_place_text_ok(p_input->>'title',80) or length(btrim(p_input->>'title'))<3 or not public.dir_place_text_ok(p_input->>'terms',500) then
  raise exception 'Invalid offer' using errcode='22023';end if;
 s:=(p_input->>'startsOn')::date;e:=(p_input->>'endsOn')::date;
 if e<s or e<public.dir_cr_today() or e>s+366 or s>public.dir_cr_today()+180 then raise exception 'Invalid offer dates' using errcode='22023',hint='dir_offer_dates';end if;
 select * into o from public.dir_place_offers where id=oid;
 if found then
  if o.place_id<>pid then raise exception 'Invalid offer' using errcode='22023';end if;
  return jsonb_build_object('offerId',oid,'status',o.status,'replayed',true);
 end if;
 if (select count(*) from public.dir_place_offers where place_id=pid and status='active' and ends_on>=public.dir_cr_today())>=5 then
  raise exception 'Too many offers' using errcode='42501',hint='dir_offer_cap';end if;
 insert into public.dir_place_offers(id,place_id,title,terms,starts_on,ends_on,on_checkin,created_by)
  values(oid,pid,btrim(p_input->>'title'),btrim(p_input->>'terms'),s,e,(p_input->>'onCheckin')::boolean,coalesce(p_member,p_actor));
 return jsonb_build_object('offerId',oid,'status','active','replayed',false);
end $$;

do $$declare f text;begin
 for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in('dir_cr_today','dir_place_checkin','dir_place_checkin_state','dir_place_offers_public','dir_owner_offers_read','dir_owner_offer_write') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
