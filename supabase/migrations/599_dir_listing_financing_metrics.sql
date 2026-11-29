-- Multivertical V7 (2026-11-29): declared financing per dealer page gets its provider (own financing or a bank, with
-- the bank's name), and vehicle/property listings get server-side metrics for their seller: page views (once per
-- device, listing and Costa Rica day, never the seller, never bot traffic: the route refuses crawlers before calling
-- this), requests by type (already in dir_listing_requests, 590) and saves by signed-in people (dir_listing_saves).
-- Only aggregate counters are stored for views: no person, device or IP next to a count; the de-duplication key is an
-- HMAC of the device cookie made by the route (DIR_VISITOR_PEPPER) and is purged after 3 days. A save stores only the
-- account and the listing (the person's own list), and the seller sees only the count. Metrics never change any order.
-- Depends on 310 (listings, financing) and 590 (requests). RLS on, service_role only.
begin;

alter table public.dir_listing_financing add column if not exists provider_kind text not null default 'own' check(provider_kind in('own','bank'));
alter table public.dir_listing_financing add column if not exists provider_name text check(provider_name is null or length(btrim(provider_name)) between 2 and 80);

create or replace function public.dir_listing_financing_set(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;pid uuid;rev integer;f jsonb:=p_input->'financing';receipt public.dir_listing_actions;cur public.dir_listing_financing;pl public.dir_places;
 rate numeric;term integer;down numeric;result jsonb;pkind text:='own';pname text;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or jsonb_typeof(p_input->'revision')<>'number' or not (p_input ? 'financing') or jsonb_typeof(f) not in('object','null')
  or exists(select 1 from jsonb_object_keys(p_input) k where k not in('actionId','placeId','revision','financing')) then
  raise exception 'Invalid financing' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');pid:=public.dir_try_uuid(p_input->>'placeId');
 begin rev:=(p_input->>'revision')::integer;exception when others then raise exception 'Invalid financing' using errcode='22023';end;
 if aid is null or pid is null or rev<0 then raise exception 'Invalid financing' using errcode='22023';end if;
 if jsonb_typeof(f)='object' then
  if exists(select 1 from jsonb_object_keys(f) k where k not in('annualRatePct','maxTermMonths','minDownPaymentPct','providerKind','providerName'))
   or jsonb_typeof(f->'annualRatePct')<>'number' or jsonb_typeof(f->'maxTermMonths')<>'number' or jsonb_typeof(f->'minDownPaymentPct')<>'number' then
   raise exception 'Invalid financing' using errcode='22023';end if;
  rate:=(f->>'annualRatePct')::numeric;term:=null;down:=(f->>'minDownPaymentPct')::numeric;
  if (f->>'maxTermMonths')::numeric=trunc((f->>'maxTermMonths')::numeric) then term:=(f->>'maxTermMonths')::numeric::integer;end if;
  pkind:=coalesce(f->>'providerKind','own');pname:=nullif(btrim(coalesce(f->>'providerName','')),'');
  if pkind not in('own','bank') or (pkind='bank') is distinct from (pname is not null) or length(pname)>80 or length(pname)<2 then
   raise exception 'Invalid financing provider' using errcode='22023',hint='dir_listing_financing_provider';end if;
  if rate<0 or rate>60 or rate<>round(rate,2) or term is null or term not between 1 and 120 or down<0 or down>90 or down<>round(down,2) then
   raise exception 'Financing values out of range' using errcode='22023',hint='dir_listing_financing_range';end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-financing:'||pid::text,0));
 select * into receipt from public.dir_listing_actions where actor_id=p_actor and action_id=aid;
 if found then if receipt.input is distinct from p_input then raise exception 'Action id reused' using errcode='22023';end if;return receipt.result;end if;
 select * into pl from public.dir_places where id=pid;
 if not found or pl.status='removed' or pl.vertical_id<>'vehicle_dealer' or public.dir_place_manager_role(p_actor,pid) is null then
  raise exception 'Place not found' using errcode='P0002';end if;
 select * into cur from public.dir_listing_financing where place_id=pid for update;
 if coalesce(cur.revision,0)<>rev then raise exception 'Financing changed' using errcode='40001';end if;
 if f is null or jsonb_typeof(f)='null' then
  if not found or cur.status='withdrawn' then raise exception 'Nothing to withdraw' using errcode='22023';end if;
  update public.dir_listing_financing set status='withdrawn',revision=revision+1,updated_at=clock_timestamp() where place_id=pid returning * into cur;
 elsif not found then
  insert into public.dir_listing_financing(place_id,annual_rate_pct,max_term_months,min_down_payment_pct,declared_by,provider_kind,provider_name) values(pid,rate,term,down,p_actor,pkind,pname) returning * into cur;
 else
  update public.dir_listing_financing set annual_rate_pct=rate,max_term_months=term,min_down_payment_pct=down,provider_kind=pkind,provider_name=pname,status='active',declared_by=p_actor,
   declared_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp() where place_id=pid returning * into cur;
 end if;
 result:=jsonb_build_object('placeId',pid,'revision',cur.revision,'status',cur.status,'annualRatePct',cur.annual_rate_pct,'maxTermMonths',cur.max_term_months,
  'minDownPaymentPct',cur.min_down_payment_pct,'providerKind',cur.provider_kind,'providerName',cur.provider_name,'declaredAt',cur.declared_at,'declaredBySeller',true);
 insert into public.dir_listing_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

create or replace function public.dir_listing_public_financing(p_id uuid) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('annualRatePct',f.annual_rate_pct,'maxTermMonths',f.max_term_months,'minDownPaymentPct',f.min_down_payment_pct,
  'providerKind',f.provider_kind,'providerName',f.provider_name,
  'declaredAt',f.declared_at,'declaredBySeller',true,'labelEs','Declarada por el vendedor; ContrataCR no la comprueba.','labelEn','Declared by the seller; not checked by ContrataCR.')
 from public.dir_listings l join public.dir_listing_vehicle v on v.listing_id=l.id and v.seller_financing
 join public.dir_places p on p.id=l.place_id and p.status='published'
 join public.dir_listing_financing f on f.place_id=l.place_id and f.status='active'
  and f.declared_at>clock_timestamp()-make_interval(days=>public.dir_listing_limit('financing_max_age_days'))
 where l.id=p_id and l.vertical='vehiculos' $$;

create table if not exists public.dir_listing_activity_daily(
 listing_id uuid not null references public.dir_listings(id),
 day date not null,
 metric text not null check(metric in('view')),
 count integer not null default 0 check(count>=0),
 primary key(listing_id,day,metric)
);
create table if not exists public.dir_listing_activity_seen(
 listing_id uuid not null references public.dir_listings(id),
 day date not null,
 metric text not null,
 visitor_hash text not null check(visitor_hash ~ '^[0-9a-f]{64}$'),
 primary key(listing_id,day,metric,visitor_hash)
);
create index if not exists dir_listing_activity_seen_day on public.dir_listing_activity_seen(day);
create table if not exists public.dir_listing_saves(
 listing_id uuid not null references public.dir_listings(id),
 profile_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(listing_id,profile_id)
);
create index if not exists dir_listing_saves_profile on public.dir_listing_saves(profile_id,created_at desc);

-- One view per device, listing and day; never the seller; only public listings.
create or replace function public.dir_listing_activity_record(p_code text,p_metric text,p_visitor text,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare l public.dir_listings;d date:=(clock_timestamp() at time zone 'America/Costa_Rica')::date;n integer;
begin
 if p_metric is null or p_metric not in('view') or p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' then raise exception 'Invalid activity' using errcode='22023';end if;
 select * into l from public.dir_listings where public_code=lower(btrim(coalesce(p_code,'')));
 if not found or l.status not in('published','reserved') or l.moderation_status not in('clear','approved') or (l.expires_at is not null and l.expires_at<=clock_timestamp())
  or l.seller_profile_id=p_actor then return jsonb_build_object('counted',false);end if;
 insert into public.dir_listing_activity_seen(listing_id,day,metric,visitor_hash) values(l.id,d,p_metric,p_visitor) on conflict do nothing;
 get diagnostics n=row_count;
 if n=0 then return jsonb_build_object('counted',false);end if;
 insert into public.dir_listing_activity_daily(listing_id,day,metric,count) values(l.id,d,p_metric,1)
  on conflict(listing_id,day,metric) do update set count=public.dir_listing_activity_daily.count+1;
 if random()<0.005 then delete from public.dir_listing_activity_seen where day<d-3;end if;
 return jsonb_build_object('counted',true);
end $$;

-- Save / unsave a listing for a signed-in person. Saving needs a public listing (not one's own); unsaving always works.
create or replace function public.dir_listing_save_set(p_actor uuid,p_code text,p_saved boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare l public.dir_listings;
begin
 if p_actor is null then raise exception 'Sign in first' using errcode='42501';end if;
 if p_saved is null then raise exception 'Invalid save' using errcode='22023';end if;
 select * into l from public.dir_listings where public_code=lower(btrim(coalesce(p_code,'')));
 if not found then raise exception 'Listing not available' using errcode='P0002';end if;
 if not p_saved then delete from public.dir_listing_saves where listing_id=l.id and profile_id=p_actor;return jsonb_build_object('saved',false);end if;
 if l.status not in('published','reserved') or l.moderation_status not in('clear','approved') or (l.expires_at is not null and l.expires_at<=clock_timestamp()) then
  raise exception 'Listing not available' using errcode='P0002';end if;
 if l.seller_profile_id=p_actor then raise exception 'Own listing' using errcode='22023',hint='dir_listing_save_own';end if;
 if (select count(*) from public.dir_listing_saves where profile_id=p_actor)>=500 then raise exception 'Too many saved' using errcode='54000';end if;
 insert into public.dir_listing_saves(listing_id,profile_id) values(l.id,p_actor) on conflict do nothing;
 return jsonb_build_object('saved',true);
end $$;

-- The person's saved listings that are still public (codes and titles only; the page reads details per code).
create or replace function public.dir_listing_saved_mine(p_actor uuid,p_code text) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('saved',exists(select 1 from public.dir_listing_saves s join public.dir_listings l on l.id=s.listing_id
   where s.profile_id=p_actor and l.public_code=lower(btrim(coalesce(p_code,''))))) $$;

-- Seller metrics of their own listings of one vertical for the last p_days (7, 30 or 90): views in the period, requests
-- by type in the period, saves now. Aggregates only.
create or replace function public.dir_listing_owner_metrics(p_actor uuid,p_vertical text,p_days integer) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare d date:=(clock_timestamp() at time zone 'America/Costa_Rica')::date;f date;
begin
 if p_actor is null or p_vertical not in('vehiculos','inmuebles') or p_days is null or p_days not in(7,30,90) then raise exception 'Invalid metrics query' using errcode='22023';end if;
 f:=d-(p_days-1);
 return jsonb_build_object('days',p_days,'from',f,'to',d,'items',coalesce((select jsonb_agg(jsonb_build_object('listingId',l.id,'code',l.public_code,
   'views',coalesce((select sum(a.count) from public.dir_listing_activity_daily a where a.listing_id=l.id and a.metric='view' and a.day between f and d),0),
   'requests',jsonb_build_object(
     'interest',(select count(*) from public.dir_listing_requests r where r.listing_id=l.id and r.kind='interest' and (r.created_at at time zone 'America/Costa_Rica')::date between f and d),
     'test_drive',(select count(*) from public.dir_listing_requests r where r.listing_id=l.id and r.kind='test_drive' and (r.created_at at time zone 'America/Costa_Rica')::date between f and d),
     'visit',(select count(*) from public.dir_listing_requests r where r.listing_id=l.id and r.kind='visit' and (r.created_at at time zone 'America/Costa_Rica')::date between f and d)),
   'saves',(select count(*) from public.dir_listing_saves s where s.listing_id=l.id)) order by l.updated_at desc)
  from public.dir_listings l where l.seller_profile_id=p_actor and l.vertical=p_vertical),'[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- privileges
do $$declare n text;begin foreach n in array array['dir_listing_activity_daily','dir_listing_activity_seen','dir_listing_saves'] loop
 execute format('alter table public.%I enable row level security',n);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',n);
end loop;end $$;
grant select,insert,update,delete on public.dir_listing_activity_daily to service_role;
grant select,insert,delete on public.dir_listing_activity_seen to service_role;
grant select,insert,delete on public.dir_listing_saves to service_role;
do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
   and p.proname in('dir_listing_financing_set','dir_listing_public_financing','dir_listing_activity_record','dir_listing_save_set','dir_listing_saved_mine','dir_listing_owner_metrics') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
