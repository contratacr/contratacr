-- Multivertical V5 (2026-11-28): requests on vehicle/property listings — "Me interesa", "Agendar prueba de manejo"
-- (vehicles) and "Agendar visita" (properties). Depends on 310_pro_19_directory_listings.sql (dir_listings).
-- * Only signed-in people ask (the route passes the session account and its e-mail): no anonymous form, so the in-memory
--   rate limiter of the Worker is not the only brake. A person cannot ask on their own listing.
-- * Only PUBLISHED listings that are public (not expired, moderation clear/approved) take requests; a reserved listing
--   shows its CTA disabled, so it refuses them too (P0002, same answer as an unknown code: no leak).
-- * Kinds: interest (both), test_drive (vehicles only), visit (properties only). Preferred date (today .. +60 days) and
--   slot (morning/afternoon/evening) only for test_drive/visit. Message without links (anti-scam, like reservations).
-- * Idempotent by requestId (same id + same listing/person → same answer). One open request (new/seen) per person,
--   listing and kind: a second one returns the open one (duplicate:true). Cap: 10 requests per person per day (54000).
-- * The seller lists the requests of their listings and marks them seen/closed. Nothing about payments, ever. No
--   e-mail/SMS is sent by this round (the seller sees them in the Pro inventory).
-- Tables: RLS on, service_role only, no DELETE grant. Functions security invoker, pinned search_path, service_role only.
begin;

create table if not exists public.dir_listing_requests(
 id uuid primary key,
 listing_id uuid not null references public.dir_listings(id),
 requester_id uuid not null,
 kind text not null check(kind in('interest','test_drive','visit')),
 name text not null check(length(btrim(name)) between 2 and 80),
 phone text check(phone~'^\+?[0-9][0-9 ()-]{6,22}$'),
 email text not null check(email~*'^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$' and length(email)<=254),
 message text check(length(message) between 1 and 1000 and message!~*'(https?://|www\.)'),
 preferred_date date,
 preferred_slot text check(preferred_slot in('morning','afternoon','evening')),
 status text not null default 'new' check(status in('new','seen','closed')),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 check(kind<>'interest' or (preferred_date is null and preferred_slot is null))
);
create index if not exists dir_listing_requests_listing on public.dir_listing_requests(listing_id,created_at desc);
create index if not exists dir_listing_requests_requester on public.dir_listing_requests(requester_id,created_at desc);

create or replace function public.dir_listing_request_json(r public.dir_listing_requests) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('requestId',r.id,'kind',r.kind,'status',r.status,'name',r.name,'phone',r.phone,'email',r.email,'message',r.message,
  'preferredDate',r.preferred_date,'preferredSlot',r.preferred_slot,'createdAt',r.created_at) $$;

create or replace function public.dir_listing_request_create(p_actor uuid,p_code text,p_input jsonb) returns jsonb
language plpgsql volatile security invoker set search_path=public,pg_temp as $$
declare l public.dir_listings;r public.dir_listing_requests;rid uuid;k text;d date;slot text;msg text;ph text;
begin
 if p_actor is null then raise exception 'Sign in first' using errcode='42501',hint='dir_listing_request_signin';end if;
 if p_input is null or jsonb_typeof(p_input)<>'object' or exists(select 1 from jsonb_object_keys(p_input) x
   where x not in('requestId','kind','name','phone','email','message','preferredDate','preferredSlot')) then
  raise exception 'Invalid request' using errcode='22023';end if;
 begin rid:=(p_input->>'requestId')::uuid;exception when others then raise exception 'Invalid request' using errcode='22023';end;
 if rid is null then raise exception 'Invalid request' using errcode='22023';end if;
 select * into l from public.dir_listings where public_code=lower(btrim(coalesce(p_code,'')));
 if not found or l.status<>'published' or l.moderation_status not in('clear','approved') or (l.expires_at is not null and l.expires_at<=clock_timestamp()) then
  raise exception 'Listing not available' using errcode='P0002';end if;
 -- Idempotent replay by id.
 select * into r from public.dir_listing_requests where id=rid;
 if found then
  if r.listing_id<>l.id or r.requester_id<>p_actor then raise exception 'Invalid request' using errcode='22023';end if;
  return public.dir_listing_request_json(r)||jsonb_build_object('duplicate',false);
 end if;
 if l.seller_profile_id=p_actor then raise exception 'Own listing' using errcode='22023',hint='dir_listing_request_own';end if;
 k:=p_input->>'kind';
 if k is null or not (k='interest' or (k='test_drive' and l.vertical='vehiculos') or (k='visit' and l.vertical='inmuebles')) then
  raise exception 'Invalid kind' using errcode='22023',hint='dir_listing_request_kind';end if;
 if k<>'interest' then
  begin d:=nullif(p_input->>'preferredDate','')::date;exception when others then raise exception 'Invalid date' using errcode='22023',hint='dir_listing_request_date';end;
  if d is not null and (d<(clock_timestamp() at time zone 'America/Costa_Rica')::date or d>(clock_timestamp() at time zone 'America/Costa_Rica')::date+60) then
   raise exception 'Invalid date' using errcode='22023',hint='dir_listing_request_date';end if;
  slot:=nullif(p_input->>'preferredSlot','');
 elsif nullif(p_input->>'preferredDate','') is not null or nullif(p_input->>'preferredSlot','') is not null then
  raise exception 'Invalid request' using errcode='22023';
 end if;
 -- One open request per person, listing and kind.
 select * into r from public.dir_listing_requests where listing_id=l.id and requester_id=p_actor and kind=k and status in('new','seen') order by created_at desc limit 1;
 if found then return public.dir_listing_request_json(r)||jsonb_build_object('duplicate',true);end if;
 perform pg_advisory_xact_lock(hashtextextended('dir_listing_request:'||p_actor::text,0));
 if (select count(*) from public.dir_listing_requests where requester_id=p_actor and created_at>clock_timestamp()-interval '1 day')>=10 then
  raise exception 'Too many requests' using errcode='54000',hint='dir_listing_request_cap';end if;
 msg:=nullif(btrim(coalesce(p_input->>'message','')),'');ph:=nullif(btrim(coalesce(p_input->>'phone','')),'');
 insert into public.dir_listing_requests(id,listing_id,requester_id,kind,name,phone,email,message,preferred_date,preferred_slot)
  values(rid,l.id,p_actor,k,btrim(coalesce(p_input->>'name','')),ph,lower(btrim(coalesce(p_input->>'email',''))),msg,d,slot)
  returning * into r;
 return public.dir_listing_request_json(r)||jsonb_build_object('duplicate',false);
end $$;

-- Requests of the actor's own listings (seller only; co-managers of a place do not see buyer contact data).
create or replace function public.dir_listing_request_owner_list(p_actor uuid,p_vertical text) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('items',coalesce(jsonb_agg(x.j order by x.created_at desc),'[]'::jsonb),
  'open',coalesce(sum(case when x.status='new' then 1 else 0 end),0))
 from (select public.dir_listing_request_json(r)||jsonb_build_object('listing',jsonb_build_object('id',l.id,'code',l.public_code,'title',l.title,'status',l.status)) j,
   r.created_at,r.status
  from public.dir_listing_requests r join public.dir_listings l on l.id=r.listing_id
  where l.seller_profile_id=p_actor and l.vertical=p_vertical order by r.created_at desc limit 200) x $$;

create or replace function public.dir_listing_request_set_status(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql volatile security invoker set search_path=public,pg_temp as $$
declare r public.dir_listing_requests;rid uuid;st text:=p_input->>'status';
begin
 begin rid:=(p_input->>'requestId')::uuid;exception when others then raise exception 'Invalid request' using errcode='22023';end;
 if rid is null or st not in('seen','closed') then raise exception 'Invalid request' using errcode='22023';end if;
 select r0.* into r from public.dir_listing_requests r0 join public.dir_listings l on l.id=r0.listing_id where r0.id=rid and l.seller_profile_id=p_actor for update of r0;
 if not found then raise exception 'Not found' using errcode='P0002';end if;
 if r.status=st or (r.status='closed' and st='seen') then return public.dir_listing_request_json(r);end if;
 update public.dir_listing_requests set status=st,updated_at=clock_timestamp() where id=rid returning * into r;
 return public.dir_listing_request_json(r);
end $$;

-- ---------------------------------------------------------------- privileges
alter table public.dir_listing_requests enable row level security;
revoke all on public.dir_listing_requests from public,anon,authenticated,service_role;
grant select,insert,update on public.dir_listing_requests to service_role;
do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'dir\_listing\_request%' loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
