-- 670 (directory, 2026-12-07, owner: "una sola lista" / "los negocios que ya existían deberían pasarse a la nueva
-- versión"). NOT APPLIED ANYWHERE: written for review. Applying it changes nothing visible by itself except the default
-- order of dir_search (part 2); moving data is a separate, explicit run of scripts/directory/migrate-legacy-businesses.mjs.
--
-- 1. dir_place_legacy_links: one row per provider of the old model (public.professionals) whose category is a business
--    (LEGACY_BUSINESS_CATEGORIES in src/lib/directory/service-business-sections.ts) and the place that is now its
--    business profile. status: suggested (an existing place matched, staff confirms), confirmed (the place IS the
--    provider: search shows only the place, /profesionales/<legacy_slug> answers 301 to /negocios/<slug>),
--    rejected (staff said it is not the same business), rolled_back (undone, see part 4). legacy_snapshot keeps the
--    whole provider row as it was (service area, hours, prices, social links...) so nothing is lost and a rollback has
--    the source. Service role only.
-- 2. dir_search: default order of the owner (2026-12-07). Relevance: text match, chosen place (district/canton/province),
--    distance bands around a searched point (<=2, <=5, <=10, <=25 km, farther), then
--      band 0 places WITH reviews (rating weighted by the number of reviews: the 3-review 4.0 prior),
--      band 1 places an owner manages (active owner) or the team added by hand (dir_admin_place_create),
--      band 2 the rest;
--    then completeness and freshness. «Mejor calificados» (best_rated) puts reviewed places first, then the same bands.
--    «Distancia» keeps distance first. Mirrors compareDirectoryItems in src/lib/directory/ranking.ts (parity test:
--    scripts/pro/verify-directory-search-db.mjs). New signals ownerManaged / teamAdded and reasons owner_managed /
--    team_added. Never a commercial signal (ranking neutrality: who manages the profile is free). Repeats
--    work_mem=16MB (597).
-- 3. dir_legacy_business_candidates(map): READ ONLY plan of the migration (the script's dry run): per provider, what
--    would happen and why.
-- 4. dir_legacy_business_migrate(actor,input) / dir_legacy_business_rollback(actor,input): one provider per call, one
--    transaction each, idempotent (derived ids; a second call returns the first result).
--    Migrate keeps: the owner account (approved claim, method document_review reviewed by the staff actor, owner
--    manager; the Pro panel lists the place through dir_place_managers, pro-place-route.ts managedPlaces), reviews and
--    rating (copied into dir_reviews with their author and date; the aggregate trigger recomputes the rating), photos
--    (portfolio, https only, as owner photos), contact data (phone, WhatsApp, e-mail), address/coordinates, province and
--    canton, opening hours (work_hours, ISO weekdays → 0 = Sunday), the old public URL (legacy_slug → permanent
--    redirect) and the full original row (legacy_snapshot: service area, bio, prices, avatar... are kept there, not
--    shown on the place). The provider row is never deleted; only oculto_del_buscador is set, so the old profile leaves
--    every search, map, «similares» and sitemap (the place stands for it); rollback restores the previous value.
--    Rollback: hides the copied reviews and photos, revokes the owner, hides a place the migration created, puts back
--    the verification level of an existing place, marks the link rolled_back (no more redirect; the provider shows in
--    search again). Approved claims stay (they are immutable audit rows) and the moderation log records both steps.
begin;

-- ---------------------------------------------------------------- 1. links
create table if not exists public.dir_place_legacy_links(
 professional_id uuid primary key references public.professionals(id) on delete cascade,
 place_id uuid not null references public.dir_places(id),
 category_id text not null check(length(category_id) between 2 and 60),
 match_method text not null check(match_method in('created','phone','email','name_canton','staff')),
 status text not null check(status in('suggested','confirmed','rejected','rolled_back')),
 legacy_slug text not null check(length(legacy_slug) between 1 and 200),
 owner_granted boolean not null default false,
 copied jsonb not null default '{}'::jsonb check(jsonb_typeof(copied)='object'),
 legacy_snapshot jsonb not null check(jsonb_typeof(legacy_snapshot)='object'),
 created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 decided_by uuid,decided_at timestamptz,
 check((decided_by is null)=(decided_at is null))
);
create unique index if not exists dir_place_legacy_links_slug on public.dir_place_legacy_links(legacy_slug) where status='confirmed';
create index if not exists dir_place_legacy_links_place on public.dir_place_legacy_links(place_id);
alter table public.dir_place_legacy_links enable row level security;
revoke all on public.dir_place_legacy_links from public,anon,authenticated;
grant select,insert,update on public.dir_place_legacy_links to service_role;

-- ---------------------------------------------------------------- 2. dir_search (default order 2026-12-07)
create or replace function public.dir_search(p_vertical text,p_q text default null,p_filters jsonb default '{}'::jsonb,
 p_lat double precision default null,p_lng double precision default null,p_radius_km double precision default null,
 p_sort text default 'relevance',p_cursor jsonb default null,p_limit integer default 20) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp set work_mem='16MB' as $$
declare srt text:=coalesce(p_sort,'relevance');lim integer:=coalesce(p_limit,20);cs numeric[];ck text;res jsonb;n integer;nxt jsonb;
begin
 if srt not in('relevance','best_rated','distance','price_asc','price_desc','newest') then raise exception 'Unknown sort' using errcode='22023',hint='dir_search_sort';end if;
 if lim not between 1 and 50 then raise exception 'Invalid page size' using errcode='22023',hint='dir_search_input';end if;
 if srt='distance' and p_lat is null then raise exception 'Distance needs a location' using errcode='22023',hint='dir_search_location';end if;
 -- Price sorts: listings, restaurants (menu median) and pharmacies/supermarkets WITH a product. Never fuel stations.
 if srt in('price_asc','price_desc') and p_vertical not in('vehiculos','inmuebles') and (public.dir_search_price_mode(p_vertical) is null
  or (public.dir_search_price_mode(p_vertical)='product' and nullif(btrim(coalesce(p_filters->>'product','')),'') is null)) then
  raise exception 'This section has no price order' using errcode='22023',hint='dir_search_sort';end if;
 if p_cursor is not null and jsonb_typeof(p_cursor)<>'null' then
  begin
   if jsonb_typeof(p_cursor)<>'object' or p_cursor->>'sort' is distinct from srt or jsonb_typeof(p_cursor->'s')<>'array'
    or jsonb_typeof(p_cursor->'k')<>'string' or length(p_cursor->>'k')>90 then raise exception 'bad';end if;
   select array_agg(e::text::numeric order by o) into cs from jsonb_array_elements(p_cursor->'s') with ordinality a(e,o);
   ck:=p_cursor->>'k';
  exception when others then raise exception 'Invalid cursor' using errcode='22023',hint='dir_search_cursor';end;
 end if;
 with c as(select * from public.dir_search_candidates(p_vertical,p_q,p_filters,p_lat,p_lng,p_radius_km)),
 -- Owner-managed (active owner) and team-added (created by hand from /admin/directorio) places: small sets, looked up
 -- once by slug instead of per candidate row.
 flags as(
  select 'p:'||p.slug key,bool_or(x.o) owner_managed,bool_or(x.t) team_added
  from(select m.place_id id,true o,false t from public.dir_place_managers m where m.role='owner' and m.status='active'
   union all select l.place_id,false,true from public.dir_moderation_log l where l.kind='place' and l.decision='create' and l.place_id is not null) x
  join public.dir_places p on p.id=x.id group by p.slug),
 k as(
  select c.*,round((least(5,greatest(0,coalesce(c.rating_avg,0)))*c.rating_count+12)/(c.rating_count+3.0),10) cred,
   (c.verified)::int ver,floor(extract(epoch from c.created_at)*1000) ms,
   coalesce(f.owner_managed,false) owner_managed,coalesce(f.team_added,false) team_added,
   case when c.rating_count>0 then 0 when coalesce(f.owner_managed,false) or coalesce(f.team_added,false) then 1 else 2 end band,
   case when c.distance_km is null then 9 when c.distance_km<=2 then 0 when c.distance_km<=5 then 1 when c.distance_km<=10 then 2
    when c.distance_km<=25 then 3 else 4 end near_band
  from c left join flags f on f.key=c.key and c.kind='place'),
 s as(
  select k.*,case srt
   when 'relevance' then array[-k.text_score,-k.loc_rank,k.near_band,k.band,-k.cred,-k.rating_count,-k.ver,-k.completeness,-k.fresh]
   when 'best_rated' then array[least(k.band,1),-k.cred,-k.rating_count,-k.ver,k.band]
   when 'distance' then array[(k.distance_km is null)::int,coalesce(k.distance_km,0),k.band,-k.cred,-k.rating_count,-k.ver]
   when 'price_asc' then array[(k.price is null)::int,coalesce(k.price,0),-k.cred,-k.rating_count,-k.ver]
   when 'price_desc' then array[(k.price is null)::int,-coalesce(k.price,0),-k.cred,-k.rating_count,-k.ver]
   else array[-coalesce(k.ms,0)] end::numeric[] sk
  from k),
 page as(
  select s.* from s
  where cs is null or (s.sk,s.key collate "C")>(cs,ck collate "C")
  order by s.sk,s.key collate "C" limit lim+1),
 numbered as(select page.*,row_number() over(order by page.sk,page.key collate "C") rn from page)
 select coalesce(jsonb_agg(
   numbered.card||jsonb_build_object('distanceKm',numbered.distance_km,
    'signals',jsonb_build_object('textScore',numbered.text_score,'localityRank',numbered.loc_rank,'ratingAvg',numbered.rating_avg,
     'reviewCount',numbered.rating_count,'verificationStatus',case when numbered.verified then 'verified' end,'completeness',numbered.completeness,
     'freshness',numbered.fresh,'createdAt',numbered.created_at,'updatedAt',numbered.updated_at,'priceCrcNorm',numbered.price,
     'ownerManaged',numbered.owner_managed,'teamAdded',numbered.team_added),
    'ranking_reason',to_jsonb(array_remove(array[
      case when numbered.text_score>=3 then 'text_exact' when numbered.text_score>=2 then 'text_prefix' when numbered.text_score>=1.5 then 'text_word'
       when numbered.text_score>=1 then 'text_partial' when numbered.text_score>0 then 'text_keyword' end,
      case numbered.loc_rank when 3 then 'locality_district' when 2 then 'locality_canton' when 1 then 'locality_province' end,
      case when numbered.rating_count>=3 then 'rating_credible' end,
      case when numbered.verified then 'verified' end,
      case when numbered.owner_managed then 'owner_managed' end,
      case when numbered.team_added then 'team_added' end,
      case when numbered.completeness>=0.8 then 'profile_complete' end,
      case when numbered.fresh>=2 then 'fresh_listing' end,
      case when srt='distance' and numbered.distance_km is not null then 'distance' end,
      case when srt='price_asc' then case when numbered.price is null then 'price_missing' else 'price_asc' end
       when srt='price_desc' then case when numbered.price is null then 'price_missing' else 'price_desc' end end,
      case when srt='newest' then 'newest' end,
      case when srt='best_rated' then 'sort_rating' end],null)),
    '_cursor',jsonb_build_object('sort',srt,'s',to_jsonb(numbered.sk),'k',numbered.key))
   order by numbered.rn) filter(where numbered.rn<=lim),'[]'::jsonb),count(*)
 into res,n from numbered;
 -- Empty ranking_reason means only the id tie break decided (mirrors reasons() in ranking.ts).
 select coalesce(jsonb_agg(case when jsonb_array_length(e->'ranking_reason')=0 then jsonb_set(e,'{ranking_reason}','["id_tiebreak"]') else e end order by o),'[]')
  into res from jsonb_array_elements(res) with ordinality a(e,o);
 nxt:=case when n>lim then res->(jsonb_array_length(res)-1)->'_cursor' end;
 select coalesce(jsonb_agg(e-'_cursor' order by o),'[]') into res from jsonb_array_elements(res) with ordinality a(e,o);
 return jsonb_build_object('vertical',p_vertical,'sort',srt,'items',res,'nextCursor',nxt,
  'priceProduct',case when public.dir_search_price_mode(p_vertical)='product' and jsonb_typeof(p_filters->'product')='string'
   then public.dir_search_price_product(p_vertical,btrim(p_filters->>'product')) end);
end $$;

-- ---------------------------------------------------------------- 3. plan (read only)
-- p_map: {"<category id>": {"vertical": "<dir_verticals.id>", "kind": "<kind>"|null}, ...} — the script sends
-- LEGACY_BUSINESS_CATEGORIES, so the categories live in one place (TypeScript).
create or replace function public.dir_legacy_phone_key(p_value text) returns text
language sql immutable parallel safe security invoker set search_path=public,pg_temp as $$
 select case when length(regexp_replace(coalesce(p_value,''),'\D','','g'))>=8 then right(regexp_replace(p_value,'\D','','g'),8) end $$;

create or replace function public.dir_legacy_business_candidates(p_map jsonb)
returns table(professional_id uuid,category_id text,vertical text,kind text,name text,verdict text,place_id uuid,detail jsonb)
language plpgsql stable security invoker set search_path=public,pg_temp as $$
#variable_conflict use_column
begin
 if jsonb_typeof(p_map)<>'object' then raise exception 'Invalid map' using errcode='22023';end if;
 return query
 with m as(select e.key cat,e.value->>'vertical' vert,nullif(e.value->>'kind','') knd from jsonb_each(p_map) e),
 pros as(
  select pr.id,pr.slug,pr.profile_id,m.cat,m.vert,m.knd,
   btrim(coalesce(nullif(btrim(pr.business_name),''),pf.full_name,'')) nm,
   pv.name prov,ct.name cant,pr.contact_email mail,pr.account_type acct,jsonb_array_length(coalesce(pr.work_hours->'weekly','[]'::jsonb)) hrs,
   public.dir_legacy_phone_key(pr.call_phone) k1,public.dir_legacy_phone_key(pr.whatsapp) k2,
   coalesce(pr.is_banned,false) or coalesce(pr.oculto_del_buscador,false) or coalesce(pr.verification_status,'')='rejected' hidden
  from public.professionals pr join m on m.cat=pr.category_id
  left join public.profiles pf on pf.id=pr.profile_id
  left join public.provincias pv on pv.id=pr.provincia_id left join public.cantones ct on ct.id=pr.canton_id),
 matches as(
  select pros.id pro_id,p.id pid,p.claim_status,
   exists(select 1 from public.dir_place_managers dm where dm.place_id=p.id and dm.role='owner' and dm.status='active' and dm.user_id<>pros.profile_id) other_owner,
   case when public.dir_legacy_phone_key(p.phone) in(pros.k1,pros.k2) then 'phone' when p.email is not null and p.email=lower(pros.mail) then 'email' else 'name_canton' end how
  from pros join public.dir_places p on p.vertical_id=pros.vert and p.status='published'
   and (public.dir_legacy_phone_key(p.phone) in(pros.k1,pros.k2)
    or (p.email is not null and p.email=lower(pros.mail))
    or (p.name_normalized=public.dir_normalize(pros.nm) and lower(coalesce(p.admin_area_2,''))=lower(coalesce(pros.cant,'-'))))),
 agg as(select mt.pro_id,count(*) n,(array_agg(mt.pid order by mt.how='phone' desc,mt.how='email' desc,mt.pid))[1] pid,
   bool_or(mt.other_owner) other_owner,(array_agg(mt.how order by mt.how='phone' desc,mt.how='email' desc,mt.pid))[1] how
  from matches mt group by mt.pro_id),
 rv as(select r.professional_id pro_id,count(*) total,
   count(*) filter(where r.moderation_status is distinct from 'hidden' and (length(r.comment) not between 1 and 300 or r.comment~*'(https?://|www\.|@[a-z0-9_.-]+)')) blocked
  from public.reviews r where r.professional_id in(select pros.id from pros) group by r.professional_id)
 select pros.id,pros.cat,pros.vert,pros.knd,pros.nm,
  case when l.professional_id is not null then 'already_'||l.status
   when pros.hidden then 'skipped_hidden'
   when length(pros.nm) not between 2 and 160 then 'conflict_name'
   when a.n>1 then 'conflict_multiple'
   when a.n=1 and a.other_owner then 'conflict_claimed'
   when a.n=1 then 'match_'||a.how
   else 'create' end,
  coalesce(l.place_id,a.pid),
  jsonb_build_object('slug',pros.slug,'province',pros.prov,'canton',pros.cant,'matches',coalesce(a.n,0),
   'reviews',coalesce(rv.total,0),'reviewsBlocked',coalesce(rv.blocked,0),
   'photos',(select count(*) from public.professionals x,unnest(coalesce(x.portfolio_urls,'{}')) u where x.id=pros.id and u~'^https://[^\s"<>]{8,}$'),
   'accountType',pros.acct,'hourBlocks',pros.hrs)
 from pros left join public.dir_place_legacy_links l on l.professional_id=pros.id
 left join agg a on a.pro_id=pros.id left join rv on rv.pro_id=pros.id
 order by pros.cat,pros.nm;
end $$;

-- ---------------------------------------------------------------- 4. migrate / rollback (one provider per call)
-- Input: {professionalId, categoryId, vertical, kind?, placeId? (merge into this existing place: a staff-confirmed
-- match), matchMethod? (phone|email|name_canton|staff, how that match was found), grantOwner? (default true: the provider's own account becomes the owner; false = the place stays unclaimed and
-- can be claimed through the normal claim flow)}.
create or replace function public.dir_legacy_business_migrate(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pro public.professionals;pf public.profiles;link public.dir_place_legacy_links;pid uuid;created boolean:=false;r jsonb;
 nm text;prov text;cant text;phone text;wa text;mail text;addr text;pslug text;base text;attrs jsonb:='{}';pl jsonb;
 cid uuid;mid uuid;grant_owner boolean:=coalesce((p_input->>'grantOwner')::boolean,true);owner_granted boolean:=false;
 v public.dir_verticals;place public.dir_places;reviews uuid[]:='{}';media uuid[]:='{}';prev_level text;result jsonb;method text;rnd text;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) k where k not in('professionalId','categoryId','vertical','kind','placeId','grantOwner','matchMethod'))
  or coalesce(p_input->>'matchMethod','staff') not in('phone','email','name_canton','staff') then
  raise exception 'Invalid input' using errcode='22023';end if;
 select * into pro from public.professionals where id=public.dir_try_uuid(p_input->>'professionalId') for update;
 if not found then raise exception 'Provider not found' using errcode='P0002';end if;
 if pro.category_id is distinct from p_input->>'categoryId' then raise exception 'Category changed' using errcode='40001';end if;
 if pro.profile_id=p_actor then raise exception 'The actor cannot migrate their own profile' using errcode='42501';end if;
 select * into link from public.dir_place_legacy_links where professional_id=pro.id;
 if found and link.status='confirmed' then
  return jsonb_build_object('professionalId',pro.id,'placeId',link.place_id,'status','confirmed','already',true);end if;
 -- Round of this migration: a provider migrated again after a rollback gets new claim/owner/action ids.
 rnd:=coalesce(link.decided_at::text,'first');
 select * into v from public.dir_verticals where id=p_input->>'vertical' and active;
 if not found then raise exception 'Unknown vertical' using errcode='22023';end if;
 select * into pf from public.profiles where id=pro.profile_id;
 select name into prov from public.provincias where id=pro.provincia_id;
 select name into cant from public.cantones where id=pro.canton_id;
 nm:=btrim(coalesce(nullif(btrim(pro.business_name),''),pf.full_name,''));
 if length(nm) not between 2 and 160 then raise exception 'Invalid name' using errcode='22023',hint='dir_legacy_name';end if;
 -- Contact data: numbers as +506XXXXXXXX when they are 8 digits; anything the place checks would reject is left out
 -- (it stays in legacy_snapshot).
 phone:=case when length(regexp_replace(coalesce(nullif(pro.call_phone,''),pro.whatsapp,''),'\D','','g'))=8 then '+506'||regexp_replace(coalesce(nullif(pro.call_phone,''),pro.whatsapp),'\D','','g')
  when coalesce(nullif(pro.call_phone,''),pro.whatsapp,'')~'^\+?[0-9][0-9 ()-]{6,22}$' then coalesce(nullif(pro.call_phone,''),pro.whatsapp) end;
 wa:=case when length(regexp_replace(coalesce(pro.whatsapp,''),'\D','','g'))=8 then '+506'||regexp_replace(pro.whatsapp,'\D','','g')
  when coalesce(pro.whatsapp,'')~'^\+?[0-9][0-9 ()-]{6,22}$' then pro.whatsapp end;
 mail:=case when lower(coalesce(pro.contact_email,''))~'^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$' and length(pro.contact_email)<=254 then lower(pro.contact_email) end;
 addr:=nullif(btrim(coalesce(nullif(btrim(pro.address),''),pro.formatted_address,'')),'');
 if addr is not null and length(addr)>300 then addr:=null;end if;
 pid:=public.dir_try_uuid(p_input->>'placeId');
 if pid is null then
  -- New business profile, created as the provider (source 'owner'), published.
  pid:=public.dir_derived_uuid(pro.id,'legacy-place');
  base:=btrim(left(replace(public.dir_normalize(nm),' ','-'),60),'-');
  if length(base)<2 then base:='negocio';end if;
  pslug:=base||'-'||substr(replace(pid::text,'-',''),1,6);
  if nullif(p_input->>'kind','') is not null and 'kind'=any(v.attribute_keys) then attrs:=attrs||jsonb_build_object('kind',p_input->>'kind');end if;
  if wa is not null and 'whatsapp'=any(v.attribute_keys) then attrs:=attrs||jsonb_build_object('whatsapp',wa);end if;
  pl:=jsonb_strip_nulls(jsonb_build_object('vertical',v.id,'name',nm,'slug',pslug,'attributes',attrs,
   'adminArea1',prov,'adminArea2',cant,'locality',cant,'addressLine',addr,'phone',phone,'email',mail));
  if pro.lat between 5.0 and 11.5 and pro.lng between -87.5 and -82.5 then
   pl:=pl||jsonb_build_object('lat',round(pro.lat::numeric,6),'lng',round(pro.lng::numeric,6),'locationPrecision','exact');end if;
  if not exists(select 1 from public.dir_places where id=pid) then
   r:=public.dir_place_mutate(p_actor,jsonb_build_object('action','create','actionId',public.dir_derived_uuid(pro.id,'legacy-create'),'placeId',pid,'revision',0,
    'source',jsonb_build_object('id','owner','ref','professional:'||pro.id::text),'place',pl));
   r:=public.dir_place_mutate(p_actor,jsonb_build_object('action','status','actionId',public.dir_derived_uuid(pro.id,'legacy-publish'),'placeId',pid,
    'revision',(r->>'revision')::integer,'source',jsonb_build_object('id','owner','ref','professional:'||pro.id::text),'status','published'));
  elsif exists(select 1 from public.dir_places p where p.id=pid and p.status='hidden') then
   -- Migrated again after a rollback: the place it created comes back.
   perform public.dir_place_mutate(p_actor,jsonb_build_object('action','status','actionId',public.dir_derived_uuid(pro.id,'legacy-publish:'||rnd),'placeId',pid,
    'revision',(select p.revision from public.dir_places p where p.id=pid),'source',jsonb_build_object('id','contratacr'),'status','published'));
  end if;
  -- Opening hours of the old profile (630 work_hours: ISO weekday 1 = Monday … 7 = Sunday) → place hours (0 = Sunday).
  -- Hours the place rules reject are skipped (they stay in legacy_snapshot); the migration goes on.
  if jsonb_array_length(coalesce(pro.work_hours->'weekly','[]'::jsonb)) between 1 and 28
   and not exists(select 1 from public.dir_place_hours h where h.place_id=pid) then
   begin
    perform public.dir_place_mutate(p_actor,jsonb_build_object('action','hours','actionId',public.dir_derived_uuid(pro.id,'legacy-hours:'||rnd),'placeId',pid,
     'revision',(select p.revision from public.dir_places p where p.id=pid),'source',jsonb_build_object('id','owner','ref','professional:'||pro.id::text),
     'hours',(select jsonb_agg(jsonb_build_object('weekday',((b->>'weekday')::int)%7,'opens',b->>'start','closes',b->>'end')) from jsonb_array_elements(pro.work_hours->'weekly') b)));
   exception when others then null;
   end;
  end if;
  created:=true;method:='created';
 else
  method:=coalesce(p_input->>'matchMethod',link.match_method,'staff');
 end if;
 select * into place from public.dir_places where id=pid for update;
 if not found then raise exception 'Place not found' using errcode='P0002';end if;
 if place.vertical_id<>v.id then raise exception 'The place is in another section' using errcode='22023',hint='dir_legacy_vertical';end if;
 prev_level:=place.verification_level;
 -- Owner: the provider's own account, unless another owner already manages the place (then: link only, staff decides).
 if grant_owner and not exists(select 1 from public.dir_place_managers m where m.place_id=pid and m.role='owner' and m.status='active') then
  cid:=public.dir_derived_uuid(pro.id,'legacy-claim:'||rnd);
  insert into public.dir_place_claims(id,place_id,claimant_id,method,status,evidence,note,reviewed_by,reviewed_at,expires_at,resolved_at,decision_reason)
  values(cid,pid,pro.profile_id,'document_review','approved','{}'::jsonb,'Perfil del modelo anterior (professional '||pro.id::text||')',p_actor,clock_timestamp(),clock_timestamp(),clock_timestamp(),
   'Migración de un negocio del modelo anterior: la misma cuenta ya administraba ese perfil.')
  on conflict(id) do nothing;
  insert into public.dir_place_claim_events(claim_id,actor_id,event,from_status,to_status)
  select cid,p_actor,'approved',null,'approved' where not exists(select 1 from public.dir_place_claim_events e where e.claim_id=cid);
  mid:=public.dir_derived_uuid(cid,'owner');
  insert into public.dir_place_managers(id,place_id,user_id,role,claim_id,granted_by) values(mid,pid,pro.profile_id,'owner',cid,p_actor) on conflict(id) do nothing;
  perform public.dir_claim_place_set(pid,p_actor,public.dir_derived_uuid(pro.id,'legacy-claim-place:'||rnd),'claimed','claimed',cid);
  owner_granted:=true;
 elsif exists(select 1 from public.dir_place_managers m where m.place_id=pid and m.role='owner' and m.status='active' and m.user_id=pro.profile_id) then
  owner_granted:=true;
 end if;
 -- Migrated again after a rollback: what the rollback hid comes back (same ids).
 if link.status='rolled_back' then
  perform set_config('dir.review_moderation','on',true);
  update public.dir_reviews set moderation_status='published',moderation_reason=null,moderated_by=null,moderated_at=null
   where id in(select (jsonb_array_elements_text(link.copied->'reviews'))::uuid) and moderation_status='hidden' and place_id=pid;
  perform set_config('dir.review_moderation','off',true);
  update public.dir_place_media set status='active',moderated_by=null,moderated_at=null,moderation_reason=null,revision=revision+1,updated_at=clock_timestamp()
   where id in(select (jsonb_array_elements_text(link.copied->'media'))::uuid) and status='hidden' and place_id=pid;
  select coalesce(array_agg(x::uuid),'{}') into reviews from jsonb_array_elements_text(link.copied->'reviews') x where link.place_id=pid;
  select coalesce(array_agg(x::uuid),'{}') into media from jsonb_array_elements_text(link.copied->'media') x where link.place_id=pid;
 end if;
 -- Reviews: same author, rating, text and date. Only the ones the place rules accept (1-300 characters, no links);
 -- the others are counted by the plan (reviewsBlocked) and stay on the old profile.
 with src as(
  select r.*,public.dir_derived_uuid(r.id,'legacy-review') nid,
   btrim(coalesce(nullif(btrim(r.client_name_snapshot),''),(select full_name from public.profiles where id=r.client_id),'Cliente')) author
  from public.reviews r where r.professional_id=pro.id and r.moderation_status is distinct from 'hidden'
   and length(r.comment) between 1 and 300 and r.comment!~*'(https?://|www\.|@[a-z0-9_.-]+)'
   and not exists(select 1 from public.dir_reviews d where d.place_id=pid and d.author_id=r.client_id)),
 ins as(
  insert into public.dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,created_at,updated_at)
  select nid,pid,client_id,case when length(author) between 2 and 80 then author else 'Cliente' end,rating,comment,created_at,coalesce(edited_at,created_at)
  from src on conflict do nothing returning id)
 select reviews||coalesce(array_agg(id),'{}') into reviews from ins;
 -- Photos of the old profile (portfolio), https only, as the owner's photos, in their order (at most 12).
 with src as(
  select u,o from public.professionals x,unnest(coalesce(x.portfolio_urls,'{}')) with ordinality t(u,o)
  where x.id=pro.id and u~'^https://[^\s"<>]{8,}$' and length(u)<=1000 order by o limit 12),
 ins as(
  insert into public.dir_place_media(id,place_id,kind,url,source_id,sort,status)
  select public.dir_derived_uuid(pro.id,'legacy-photo:'||md5(u)),pid,'photo',u,'owner',(o-1)::smallint,'active' from src
  on conflict(id) do nothing returning id)
 select media||coalesce(array_agg(id),'{}') into media from ins;
 -- The place is now the profile: the old one leaves search, map, «similares» and sitemap (rollback restores the flag).
 update public.professionals set oculto_del_buscador=true where id=pro.id and not coalesce(oculto_del_buscador,false);
 insert into public.dir_place_legacy_links(professional_id,place_id,category_id,match_method,status,legacy_slug,owner_granted,copied,legacy_snapshot,created_by,decided_by,decided_at)
 values(pro.id,pid,pro.category_id,method,'confirmed',pro.slug,owner_granted,
  jsonb_build_object('createdPlace',created,'claimId',cid,'managerId',mid,'reviews',to_jsonb(reviews),'media',to_jsonb(media),'previousLevel',prev_level),
  to_jsonb(pro),p_actor,p_actor,clock_timestamp())
 on conflict(professional_id) do update set place_id=excluded.place_id,match_method=excluded.match_method,status='confirmed',legacy_slug=excluded.legacy_slug,
  owner_granted=excluded.owner_granted,copied=excluded.copied,legacy_snapshot=excluded.legacy_snapshot,decided_by=p_actor,decided_at=clock_timestamp();
 select p.slug into pslug from public.dir_places p where p.id=pid;
 result:=jsonb_build_object('professionalId',pro.id,'placeId',pid,'slug',pslug,'status','confirmed','createdPlace',created,'ownerGranted',owner_granted,
  'reviews',cardinality(reviews),'photos',cardinality(media));
 insert into public.dir_moderation_log(actor_id,action_id,kind,target_id,place_id,decision,reason,before,after)
 values(p_actor,public.dir_derived_uuid(pro.id,'legacy-migrate-log:'||rnd),'place',pid,pid,'legacy_migrate',null,null,jsonb_build_object('input',p_input,'result',result))
 on conflict do nothing;
 return result;
end $$;

-- Input: {professionalId, reason}. Undoes one confirmed migration (see header).
create or replace function public.dir_legacy_business_rollback(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare link public.dir_place_legacy_links;place public.dir_places;reason text:=btrim(coalesce(p_input->>'reason',''));r jsonb;tag text;
begin
 if p_actor is null or length(reason) not between 3 and 500 then raise exception 'Invalid input' using errcode='22023';end if;
 select * into link from public.dir_place_legacy_links where professional_id=public.dir_try_uuid(p_input->>'professionalId') for update;
 if not found or link.status<>'confirmed' then raise exception 'Nothing to roll back' using errcode='P0002';end if;
 tag:='legacy-rollback:'||link.decided_at::text;
 perform set_config('dir.review_moderation','on',true);
 update public.dir_reviews set moderation_status='hidden',moderation_reason=reason,moderated_by=p_actor,moderated_at=clock_timestamp()
  where id in(select (jsonb_array_elements_text(link.copied->'reviews'))::uuid) and moderation_status='published';
 perform set_config('dir.review_moderation','off',true);
 update public.dir_place_media set status='hidden',moderated_by=p_actor,moderated_at=clock_timestamp(),moderation_reason=reason,revision=revision+1,updated_at=clock_timestamp()
  where id in(select (jsonb_array_elements_text(link.copied->'media'))::uuid) and status='active';
 if link.copied->>'managerId' is not null then
  update public.dir_place_managers set status='revoked',revoked_by=p_actor,revoked_at=clock_timestamp(),revoke_reason='staff'
   where id=(link.copied->>'managerId')::uuid and status='active';
  perform public.dir_claim_place_set(link.place_id,p_actor,public.dir_derived_uuid(link.place_id,tag||':claim'),'unclaimed',null,(link.copied->>'claimId')::uuid);
 end if;
 select * into place from public.dir_places where id=link.place_id;
 if (link.copied->>'createdPlace')::boolean and place.status='published' then
  r:=public.dir_place_mutate(p_actor,jsonb_build_object('action','status','actionId',public.dir_derived_uuid(link.place_id,tag||':hide'),'placeId',link.place_id,
   'revision',place.revision,'source',jsonb_build_object('id','contratacr'),'status','hidden'));
 elsif not (link.copied->>'createdPlace')::boolean and place.verification_level is distinct from link.copied->>'previousLevel' then
  r:=public.dir_place_mutate(p_actor,jsonb_build_object('action','verify','actionId',public.dir_derived_uuid(link.place_id,tag||':level'),'placeId',link.place_id,
   'revision',place.revision,'source',jsonb_build_object('id','contratacr'),'verificationLevel',link.copied->>'previousLevel'));
 end if;
 update public.professionals set oculto_del_buscador=coalesce((link.legacy_snapshot->>'oculto_del_buscador')::boolean,false) where id=link.professional_id;
 update public.dir_place_legacy_links set status='rolled_back',decided_by=p_actor,decided_at=clock_timestamp() where professional_id=link.professional_id;
 insert into public.dir_moderation_log(actor_id,action_id,kind,target_id,place_id,decision,reason,before,after)
 values(p_actor,public.dir_derived_uuid(link.place_id,tag),'place',link.place_id,link.place_id,'legacy_rollback',reason,to_jsonb(link),jsonb_build_object('status','rolled_back'));
 return jsonb_build_object('professionalId',link.professional_id,'placeId',link.place_id,'status','rolled_back');
end $$;

revoke all on function public.dir_legacy_phone_key(text) from public,anon,authenticated;
revoke all on function public.dir_legacy_business_candidates(jsonb) from public,anon,authenticated;
revoke all on function public.dir_legacy_business_migrate(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.dir_legacy_business_rollback(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dir_legacy_phone_key(text) to service_role;
grant execute on function public.dir_legacy_business_candidates(jsonb) to service_role;
grant execute on function public.dir_legacy_business_migrate(uuid,jsonb) to service_role;
grant execute on function public.dir_legacy_business_rollback(uuid,jsonb) to service_role;
commit;
