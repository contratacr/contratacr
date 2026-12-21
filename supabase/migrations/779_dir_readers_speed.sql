-- 779 (directory, 2026-12-21, speed of the public directory readers on a cold Nano database). Test first; production
-- needs Isaac's OK and goes AFTER 777 and 778 (it redefines dir_search on top of 778: apply 777, 778 and 779 together).
-- Same signatures, same grants, same results (compared row by row on a local stack with ~26k synthetic places: every
-- section, text, filters, open now/24 h, radius, every sort, page 2 cursors, facets and chip data identical).
--
-- Production (Free/Nano) showed searches above the app's 5 s bound right after a deploy, and those timeouts opened the
-- per-isolate breaker for every other read. The time went into per-row work over the whole section, not missing indexes:
-- 1. dir_search_candidates: the hours of each place were read three times per row (dir_search_is_24h, an exists for
--    «has hours», dir_search_open_at; the last one twice, once per use of «isopen»). Now ONE lateral aggregate over the
--    place's hours gives the three (same rules inlined; checked against the old functions on 312k place × time pairs of a
--    week with overnight, split and 24 h hours: 0 differences).
-- 2. dir_search_candidates: dir_search_text_score ran for every row also without a query (it returns 0 then): skipped
--    when the normalized query is empty.
-- 3. dir_search_candidates: clock_timestamp() inside the query (active offers filter) made Postgres materialize the
--    whole section in a CTE (~18 MB temp file for «lugares»). Today's date in Costa Rica is now read once per call.
-- 4. dir_search: the 777 data score looked candidates up by slug through a second read of the candidate CTE, so the
--    candidate set was stored twice (temp files for «lugares»). It is now a lateral lookup per candidate row (slug is
--    unique). work_mem 16MB kept (597).
-- 5. dir_section_filter_stats: dir_filter_slug ran twice for every place of the section, also without brand/chain
--    (most places); those rows now skip it (dir_filter_slug of no text is null).
-- Local stack, 26,450 places (25,178 published), warm / after a restart with caches dropped:
--   dir_search('lugares', best_rated)       1,444 ms → 658 ms; cold 1,909 → 759 ms; temp files 72 → 27 MB per call
--   dir_search('restaurantes', relevance)     390 ms → 200 ms; cold 430 → 214 ms; shared buffer hits -43 %
--   dir_facets('restaurantes')                315 ms → 133 ms;  dir_facets('lugares') 1,229 → 519 ms
--   dir_section_filter_stats                  103 → 38 ms (restaurantes), 349 → 102 ms (lugares)
-- Indexes: none added (0 MB). As 597 measured, every per-row lookup already has one (dir_place_hours PK, dir_place_media
-- (place_id,sort), dir_place_order_links PK, dir_places slug and (vertical_id,status,...)); the plans above use them.
-- Only behaviour difference: «today» for the active-offers filter is read once per call instead of per row, so a call
-- running across midnight in Costa Rica uses the date at its start.
begin;

CREATE OR REPLACE FUNCTION public.dir_search_candidates(p_vertical text, p_q text, p_filters jsonb, p_lat double precision, p_lng double precision, p_radius_km double precision)
 RETURNS TABLE(kind text, key text, card jsonb, text_score numeric, loc_rank integer, rating_avg numeric, rating_count integer, verified boolean, completeness numeric, fresh integer, created_at timestamp with time zone, updated_at timestamp with time zone, price numeric, distance_km numeric, f_vertical text, f_province text, f_canton text, f_type text, f_make text, f_make_name text, f_fuel text, f_transmission text, f_condition text, f_operation text, f_year integer, f_bedrooms integer, f_price numeric, f_open_now boolean, f_open24h boolean, f_status text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare f jsonb:=coalesce(p_filters,'{}'::jsonb);q text:=public.dir_normalize(p_q);tsq tsquery;pv text[];allowed text[];k text;
 dlat double precision;dlng double precision;r double precision:=p_radius_km;
 fv text[];prov text;cant text;dist text;open_now boolean;open24 boolean;pb numeric[];product text;item_slug text;kinds text[];
 types text[];makes text[];models text[];fuels text[];trans text[];conds text[];ops text[];
 ymin numeric;ymax numeric;pmin numeric;pmax numeric;kmax numeric;bmin numeric;m2min numeric;m2max numeric;pf text[];
 cuis text[];brands text[];want_soda boolean;want_atm boolean;want_public boolean;want_res boolean;
 rmin numeric;plv text[];want_offers boolean;
 -- 779: Costa Rica wall clock of this statement (dir_search_open_at(id,now()) computed it per row).
 cr_now timestamp:=now() at time zone 'America/Costa_Rica';
 -- 779: today in Costa Rica, read once (clock_timestamp() inside the query made Postgres materialize the whole section,
 -- spilling ~18 MB to a temp file for «lugares»).
 cr_today date:=(clock_timestamp() at time zone 'America/Costa_Rica')::date;
begin
 if jsonb_typeof(f)<>'object' or length(coalesce(p_q,''))>100 then raise exception 'Invalid search' using errcode='22023',hint='dir_search_input';end if;
 if p_vertical is null or (p_vertical not in('vehiculos','inmuebles') and public.dir_search_place_verticals(p_vertical) is null) then
  raise exception 'Unknown search vertical' using errcode='22023',hint='dir_search_vertical';end if;
 if (p_lat is null)<>(p_lng is null) or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
  raise exception 'Invalid search location' using errcode='22023',hint='dir_search_location';end if;
 if r is not null and (p_lat is null or r<0.1 or r>100) then raise exception 'Invalid search radius' using errcode='22023',hint='dir_search_location';end if;
 allowed:=case p_vertical
  when 'vehiculos' then array['type','make','model','yearMin','yearMax','priceMin','priceMax','kmMax','fuel','transmission','condition','province','canton']
  when 'inmuebles' then array['operation','type','priceMin','priceMax','bedroomsMin','m2Min','m2Max','province','canton','district']
  when 'restaurantes' then array['vertical','province','canton','district','openNow','open24h','priceMin','priceMax','cuisine','soda','reservations']
  when 'farmacias' then array['vertical','province','canton','district','openNow','open24h','product','priceMin','priceMax']
  when 'supermercados' then array['vertical','province','canton','district','openNow','open24h','product','priceMin','priceMax','brand']
  when 'gasolineras' then array['vertical','province','canton','district','openNow','open24h','brand']
  when 'cafes' then array['vertical','province','canton','district','openNow','open24h','kind','priceMin','priceMax']
  when 'pulperias' then array['vertical','province','canton','district','openNow','open24h','kind','product','priceMin','priceMax']
  when 'ferreterias' then array['vertical','province','canton','district','openNow','open24h','kind','product','priceMin','priceMax']
  when 'veterinarias' then array['vertical','province','canton','district','openNow','open24h','kind','product','priceMin','priceMax']
  when 'hospedaje' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'salud' then array['vertical','province','canton','district','openNow','open24h','kind','public']
  when 'talleres' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'belleza' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'gimnasios' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'tours' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'bancos' then array['vertical','province','canton','district','openNow','open24h','kind','brand','atm']
  when 'parqueos' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'lavacar' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'atracciones' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'tiendas' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'centros-comerciales' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'mercados-y-carnicerias' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'tramites' then array['vertical','province','canton','district','openNow','open24h','kind']
  when 'educacion' then array['vertical','province','canton','district','openNow','open24h','kind','public']
  when 'transporte' then array['vertical','province','canton','district','openNow','open24h','kind']
  else array['vertical','province','canton','district','openNow','open24h'] end;
 -- 599: minimum rating, price level and active offers, in every place section (never vehiculos/inmuebles).
 if p_vertical not in('vehiculos','inmuebles') then allowed:=allowed||array['ratingMin','priceLevel','offers'];end if;
 for k in select jsonb_object_keys(f) loop
  if not k=any(allowed) then raise exception 'Unknown search filter %',k using errcode='22023',hint='dir_search_filter';end if;
 end loop;
 tsq:=public.dir_search_tsquery(p_q);
 prov:=nullif(public.dir_normalize((public.dir_search_list(f,'province'))[1]),'');
 cant:=nullif(public.dir_normalize((public.dir_search_list(f,'canton'))[1]),'');
 dist:=nullif(public.dir_normalize((public.dir_search_list(f,'district'))[1]),'');
 if r is not null then dlat:=(r+0.5)/111.32;dlng:=(r+0.5)/(111.32*greatest(cos(radians(p_lat)),0.01));end if;

 if p_vertical not in('vehiculos','inmuebles') then
  pv:=public.dir_search_place_verticals(p_vertical);fv:=public.dir_search_list(f,'vertical');
  if fv is not null then
   if exists(select 1 from unnest(fv) x where not x=any(pv)) then raise exception 'Invalid search filter vertical' using errcode='22023',hint='dir_search_filter';end if;
   pv:=fv;end if;
  open_now:=public.dir_search_bool(f,'openNow');open24:=public.dir_search_bool(f,'open24h');
  kinds:=public.dir_search_list(f,'kind');
  if kinds is not null and exists(select 1 from unnest(kinds) x where x!~'^[a-z_]{2,30}$') then raise exception 'Invalid search filter kind' using errcode='22023',hint='dir_search_filter';end if;
  -- 546: section filters from imported OSM data (cuisine, brand/chain, ATM, CCSS/MEP) and our own tools (reservations).
  cuis:=public.dir_search_list(f,'cuisine');brands:=public.dir_search_list(f,'brand');
  if exists(select 1 from unnest(coalesce(cuis,'{}')||coalesce(brands,'{}')) x where x!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(x)>40) then
   raise exception 'Invalid search filter value' using errcode='22023',hint='dir_search_filter';end if;
  want_soda:=public.dir_search_bool(f,'soda');want_atm:=public.dir_search_bool(f,'atm');
  want_public:=public.dir_search_bool(f,'public');want_res:=public.dir_search_bool(f,'reservations');
  -- 599: ratingMin one of 3, 3.5, 4, 4.5 (number); priceLevel a list of 1-4 (numbers); offers boolean.
  rmin:=public.dir_search_num(f,'ratingMin',0,5);
  if rmin is not null and rmin not in(3,3.5,4,4.5) then raise exception 'Invalid search filter ratingMin' using errcode='22023',hint='dir_search_filter';end if;
  if f ? 'priceLevel' then
   if jsonb_typeof(f->'priceLevel')<>'array' or jsonb_array_length(f->'priceLevel') not between 1 and 4
    or exists(select 1 from jsonb_array_elements(f->'priceLevel') e where jsonb_typeof(e)<>'number' or (e#>>'{}') not in('1','2','3','4')) then
    raise exception 'Invalid search filter priceLevel' using errcode='22023',hint='dir_search_filter';end if;
   select array_agg(distinct e#>>'{}') into plv from jsonb_array_elements(f->'priceLevel') e;
  end if;
  want_offers:=public.dir_search_bool(f,'offers');
  pb:=public.dir_search_price_bounds(p_vertical,f);
  product:=(public.dir_search_list(f,'product'))[1];
  if product is not null and length(product)<2 then raise exception 'Invalid search filter product' using errcode='22023',hint='dir_search_filter';end if;
  if product is not null then item_slug:=public.dir_search_price_product(p_vertical,product)->>'slug';end if;
  -- 544: cheap prefilter before the per-row scoring. Every way a place can match (text score, tsvector, keyword LIKE)
  -- needs each query word inside the name/locality/canton/address/brand/chain/cuisines (search_haystack) or inside a
  -- section name. So the words that are in no section name must all be in search_haystack (plain LIKE, no extension).
  select array_agg('%'||w||'%') into pf from unnest(string_to_array(q,' ')) w
   where w<>'' and not exists(select 1 from public.dir_verticals v
    where position(w in public.dir_normalize(v.name_es))>0 or position(w in public.dir_normalize(v.name_en))>0);
  return query
  with prices as(
   select x.place_id,x.price,x.info from public.dir_search_place_prices(
    case public.dir_search_price_mode(p_vertical) when 'menu' then p_vertical when 'product' then case when item_slug is not null then p_vertical end end,item_slug) x
  ),base as(
   select p.*,v.name_es v_name_es,v.name_en v_name_en,v.path_es v_path_es,v.path_en v_path_en,
    array_remove(array[v.name_es,v.name_en,p.locality,p.admin_area_2,p.attributes->>'brand',p.attributes->>'chain']
     ||coalesce((select array_agg(c) from jsonb_array_elements_text(case when jsonb_typeof(p.attributes->'cuisines')='array' then p.attributes->'cuisines' else '[]'::jsonb end) c),'{}'::text[]),null) kw,
    case when p_lat is null or p.lat is null then null else round(public.dir_haversine_km(p_lat,p_lng,p.lat::double precision,p.lng::double precision)::numeric,3) end dkm,
    pr.price pr_price,pr.info pr_info
   from public.dir_places p join public.dir_verticals v on v.id=p.vertical_id
   left join prices pr on pr.place_id=p.id
   where p.status='published' and v.active and p.vertical_id=any(pv)
    and (pf is null or p.search_haystack like all(pf))
    and (pb[1] is null or pr.price>=pb[1]*100) and (pb[2] is null or pr.price<=pb[2]*100)
    and (not v.requires_license or p.verification_level='license_verified')
    and (prov is null or public.dir_normalize(p.admin_area_1)=prov)
    and (cant is null or public.dir_normalize(p.admin_area_2)=cant)
    and (dist is null or public.dir_normalize(p.admin_area_3)=dist)
    and (kinds is null or p.attributes->>'kind'=any(kinds))
    and (cuis is null or (jsonb_typeof(p.attributes->'cuisines')='array' and p.attributes->'cuisines' ?| cuis))
    and (brands is null or public.dir_filter_slug(coalesce(p.attributes->>'brand',p.attributes->>'chain'))=any(brands))
    -- 690: «Sodas y comida típica» = a soda OR a Costa Rican (comida-tipica) kitchen.
    and (not coalesce(want_soda,false) or p.attributes @> '{"soda":true}' or p.attributes @> '{"cuisines":["comida-tipica"]}')
    and (not coalesce(want_atm,false) or p.attributes @> '{"atm":true}' or p.attributes->>'kind'='atm')
    and (not coalesce(want_public,false) or p.attributes @> '{"publicService":true}')
    and (not coalesce(want_res,false) or (p.claim_status='claimed' and public.dir_reservation_vertical_ok(p.vertical_id)
     and exists(select 1 from public.dir_reservation_settings rs where rs.place_id=p.id and rs.enabled)))
    -- 599: narrowing only (the order is unchanged). A minimum rating needs at least one review.
    and (rmin is null or (p.rating_count>=1 and p.rating_avg>=rmin))
    and (plv is null or p.attributes->>'priceLevel'=any(plv))
    and (not coalesce(want_offers,false) or exists(select 1 from public.dir_place_offers o where o.place_id=p.id and o.status='active'
     and cr_today between o.starts_on and o.ends_on))
    and (r is null or (p.lat between p_lat-dlat and p_lat+dlat and p.lng between p_lng-dlng and p_lng+dlng))
  ),matched as(
   -- 544: the text score once per row (it was evaluated in the filter and again in the select list).
   select b.*,t.ts from base b cross join lateral(select case when q='' then 0::numeric else public.dir_search_text_score(p_q,b.name,b.kw) end ts offset 0) t
   where (r is null or b.dkm<=r)
    and (q='' or t.ts>0 or b.search_tsv@@tsq
     or (b.name_normalized||' '||public.dir_normalize(array_to_string(b.kw,' '))) like '%'||q||'%')
  ),scored as(
   select m.*,x.is24,
    case when x.is24 then true when x.hh then x.op end isopen,
    round(((m.address_line is not null)::int+(m.phone is not null)::int+(m.website is not null)::int
     +x.hh::int
     +exists(select 1 from public.dir_place_media pm where pm.place_id=m.id and pm.status='active')::int
     +(m.location_precision in('exact','street'))::int)/6.0,4) compl
   -- 779: ONE probe of the place's hours gives what dir_search_is_24h, the «has hours» exists and dir_search_open_at
   -- computed with three (same rules, inlined).
   from matched m cross join lateral(select coalesce(m.attributes->>'open24h','')='true' or y.d24=7 is24,y.n>0 hh,y.op
    from(select count(*) n,count(distinct h.weekday) filter(where h.opens='00:00' and h.closes>='23:59') d24,
     coalesce(bool_or((h.weekday=extract(dow from cr_now)::int and ((h.opens<h.closes and cr_now::time>=h.opens and cr_now::time<h.closes)
       or (h.opens>h.closes and cr_now::time>=h.opens)))
      or (h.weekday=(extract(dow from cr_now)::int+6)%7 and h.opens>h.closes and cr_now::time<h.closes)),false) op
     from public.dir_place_hours h where h.place_id=m.id) y offset 0) x
  )
  select 'place'::text,'p:'||s.slug,
   jsonb_build_object('kind','place','key','p:'||s.slug,'slug',s.slug,'name',s.name,'status',s.status,
    'vertical',jsonb_build_object('id',s.vertical_id,'nameEs',s.v_name_es,'nameEn',s.v_name_en,'pathEs',s.v_path_es,'pathEn',s.v_path_en),
    -- Launch polish (2026-11-18): the card shows the public street address and phone when the place has them.
    'address',jsonb_build_object('adminArea1',s.admin_area_1,'adminArea2',s.admin_area_2,'adminArea3',s.admin_area_3,'locality',s.locality,'line',s.address_line),
    'phone',s.phone,
    'location',case when s.lat is null then null else jsonb_build_object('lat',s.lat,'lng',s.lng,'precision',s.location_precision) end,
    'rating',jsonb_build_object('average',s.rating_avg,'count',s.rating_count),
    'verificationLevel',s.verification_level,'openNow',s.isopen,'open24h',s.is24,
    'attributes',s.attributes-'licenseNumber','keywords',to_jsonb(s.kw),'price',s.pr_info),
   s.ts,
   case when dist is not null and public.dir_normalize(s.admin_area_3)=dist and (cant is null or public.dir_normalize(s.admin_area_2)=cant) then 3
    when cant is not null and public.dir_normalize(s.admin_area_2)=cant and (prov is null or public.dir_normalize(s.admin_area_1)=prov) then 2
    when prov is not null and public.dir_normalize(s.admin_area_1)=prov then 1 else 0 end,
   s.rating_avg,s.rating_count,s.verification_level in('verified','license_verified'),s.compl,0,s.created_at,s.updated_at,s.pr_price,s.dkm,
   s.vertical_id,s.admin_area_1,s.admin_area_2,s.attributes->>'kind',null::text,null::text,null::text,null::text,null::text,null::text,null::integer,null::integer,s.pr_price,
   coalesce(s.isopen,false),s.is24,s.status
  from scored s
  where (open_now is null or coalesce(s.isopen,false)=open_now) and (open24 is null or s.is24=open24);
  return;
 end if;

 -- listings
 types:=public.dir_search_list(f,'type');makes:=public.dir_search_list(f,'make');models:=public.dir_search_list(f,'model');
 fuels:=public.dir_search_list(f,'fuel');trans:=public.dir_search_list(f,'transmission');conds:=public.dir_search_list(f,'condition');
 ops:=public.dir_search_list(f,'operation');
 ymin:=public.dir_search_num(f,'yearMin',1900,2100);ymax:=public.dir_search_num(f,'yearMax',1900,2100);
 -- Prices in whole colones (compared with price_crc_norm, stored in céntimos).
 pmin:=public.dir_search_num(f,'priceMin',0,1e15);pmax:=public.dir_search_num(f,'priceMax',0,1e15);
 kmax:=public.dir_search_num(f,'kmMax',0,2000000);bmin:=public.dir_search_num(f,'bedroomsMin',0,50);
 m2min:=public.dir_search_num(f,'m2Min',0,1e11);m2max:=public.dir_search_num(f,'m2Max',0,1e11);
 return query
 with base as(
  select l.*,fz.lat flat,fz.lng flng,
   v.vehicle_type,v.version,v.year,v.condition,v.mileage_km,v.transmission,v.fuel,v.drivetrain,v.color,
   mk.slug make_slug,mk.name make_name,md.slug model_slug,md.name model_name,
   pr.operation,pr.property_type,pr.bedrooms,pr.bathrooms,pr.parking_spaces,pr.built_m2,pr.lot_m2,pr.year_built,pr.furnished,pr.pets_allowed,pr.amenities,
   case when pl.status in('published','closed_permanently') then pl.slug end place_slug,
   case when pl.status in('published','closed_permanently') then pl.name end place_name,
   (l.seller_kind='business' and coalesce(sl.business_verified,false)) seller_ok,
   array_remove(array[mk.name,md.name,v.version,l.locality,l.admin_area_2],null) kw
  from public.dir_listings l
  left join public.dir_listing_vehicle v on v.listing_id=l.id
  left join public.ref_vehicle_makes mk on mk.id=v.make_id
  left join public.ref_vehicle_models md on md.id=v.model_id
  left join public.dir_listing_property pr on pr.listing_id=l.id
  left join public.dir_places pl on pl.id=l.place_id
  left join public.dir_listing_sellers sl on sl.profile_id=l.seller_profile_id
  cross join lateral public.dir_listing_fuzz(l.id,l.lat,l.lng) fz
  where l.vertical=p_vertical and l.status in('published','reserved') and l.moderation_status in('clear','approved') and l.expires_at>now()
   and ((p_vertical='vehiculos' and v.listing_id is not null) or (p_vertical='inmuebles' and pr.listing_id is not null))
   and (prov is null or public.dir_normalize(l.admin_area_1)=prov)
   and (cant is null or public.dir_normalize(l.admin_area_2)=cant)
   and (dist is null or public.dir_normalize(l.admin_area_3)=dist)
   and (pmin is null or l.price_crc_norm>=pmin*100) and (pmax is null or l.price_crc_norm<=pmax*100)
   and (r is null or (l.lat between p_lat-dlat and p_lat+dlat and l.lng between p_lng-dlng and p_lng+dlng))
   and (types is null or coalesce(v.vehicle_type,pr.property_type)=any(types))
   and (makes is null or mk.slug=any(makes)) and (models is null or md.slug=any(models))
   and (ymin is null or v.year>=ymin) and (ymax is null or v.year<=ymax) and (kmax is null or v.mileage_km<=kmax)
   and (fuels is null or v.fuel=any(fuels)) and (trans is null or v.transmission=any(trans)) and (conds is null or v.condition=any(conds))
   and (ops is null or pr.operation=any(ops)) and (bmin is null or pr.bedrooms>=bmin)
   and (m2min is null or coalesce(pr.built_m2,pr.lot_m2)>=m2min) and (m2max is null or coalesce(pr.built_m2,pr.lot_m2)<=m2max)
 ),scored as(
  select b.*,public.dir_search_text_score(p_q,b.title,b.kw) ts,
   case when p_lat is null or b.flat is null then null else round(public.dir_haversine_km(p_lat,p_lng,b.flat::double precision,b.flng::double precision)::numeric,3) end dkm,
   round(case when b.vertical='vehiculos' then ((b.version is not null)::int+(b.mileage_km is not null)::int+(b.transmission is not null)::int
     +(b.fuel is not null)::int+(b.drivetrain is not null)::int+(b.color is not null)::int)/6.0
    else ((b.bedrooms is not null)::int+(b.bathrooms is not null)::int+(b.parking_spaces is not null)::int
     +(coalesce(b.built_m2,b.lot_m2) is not null)::int+(b.year_built is not null)::int+(cardinality(b.amenities)>0)::int)/6.0 end,4) compl,
   -- Freshness from the publication date only (editing never bumps a listing; ranking.ts freshnessBucket).
   case when now()-b.published_at<=interval '7 days' then 3 when now()-b.published_at<=interval '30 days' then 2
    when now()-b.published_at<=interval '90 days' then 1 else 0 end fr
  from base b
  where q='' or public.dir_search_text_score(p_q,b.title,b.kw)>0
   or to_tsvector('simple'::regconfig,public.dir_normalize(b.title||' '||array_to_string(b.kw,' ')))@@tsq
   or public.dir_normalize(b.title||' '||array_to_string(b.kw,' ')) like '%'||q||'%'
 )
 select 'listing'::text,'l:'||s.public_code,
  jsonb_build_object('kind','listing','key','l:'||s.public_code,'code',s.public_code,'vertical',s.vertical,'status',s.status,'title',s.title,
   'sellerKind',s.seller_kind,'sellerBusinessVerified',s.seller_ok,'placeSlug',s.place_slug,'placeName',s.place_name,
   'price',jsonb_build_object('minor',s.price_minor,'currency',s.currency,'crcNorm',s.price_crc_norm,'fxRateDate',s.fx_rate_date),
   'address',jsonb_build_object('adminArea1',s.admin_area_1,'adminArea2',s.admin_area_2,'adminArea3',s.admin_area_3,'locality',s.locality),
   'approxLocation',case when s.flat is null then null else jsonb_build_object('lat',s.flat,'lng',s.flng,'radiusM',500) end,
   'publishedAt',s.published_at,'keywords',to_jsonb(s.kw),
   'vehicle',case when s.vertical='vehiculos' then jsonb_build_object('makeSlug',s.make_slug,'makeName',s.make_name,'modelSlug',s.model_slug,'modelName',s.model_name,
     'type',s.vehicle_type,'version',s.version,'year',s.year,'condition',s.condition,'mileageKm',s.mileage_km,'transmission',s.transmission,'fuel',s.fuel,'drivetrain',s.drivetrain) end,
   'property',case when s.vertical='inmuebles' then jsonb_build_object('operation',s.operation,'type',s.property_type,'bedrooms',s.bedrooms,'bathrooms',s.bathrooms,
     'parkingSpaces',s.parking_spaces,'builtM2',s.built_m2,'lotM2',s.lot_m2,'furnished',s.furnished,'petsAllowed',s.pets_allowed) end),
  s.ts,
  case when dist is not null and public.dir_normalize(s.admin_area_3)=dist and (cant is null or public.dir_normalize(s.admin_area_2)=cant) then 3
   when cant is not null and public.dir_normalize(s.admin_area_2)=cant and (prov is null or public.dir_normalize(s.admin_area_1)=prov) then 2
   when prov is not null and public.dir_normalize(s.admin_area_1)=prov then 1 else 0 end,
  null::numeric,0,s.seller_ok,s.compl,s.fr,s.published_at,s.updated_at,s.price_crc_norm::numeric,s.dkm,
  s.vertical,s.admin_area_1,s.admin_area_2,coalesce(s.vehicle_type,s.property_type),s.make_slug,s.make_name,s.fuel,s.transmission,s.condition,
  s.operation,s.year::integer,s.bedrooms::integer,s.price_crc_norm::numeric,null::boolean,null::boolean,s.status
 from scored s
 where r is null or s.dkm<=r;
end $function$;

revoke all on function public.dir_search_candidates(text,text,jsonb,double precision,double precision,double precision) from public,anon,authenticated;
grant execute on function public.dir_search_candidates(text,text,jsonb,double precision,double precision,double precision) to service_role;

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
   coalesce(i.data_score,0)+case when c.kind='place' and ((c.card->>'openNow') is not null or c.card->>'open24h'='true') then 2 else 0 end data_score,
   (public.dir_normalize(coalesce(c.card->>'name',c.card->>'title')) !~ '^[a-z]')::int non_letter,
   (not(c.verified or coalesce(f.owner_managed,false) or coalesce(f.team_added,false)))::int untrusted,
   case when c.rating_count>0 then 0 when coalesce(f.owner_managed,false) or coalesce(f.team_added,false) then 1 else 2 end band,
   case when c.distance_km is null then 9 when c.distance_km<=2 then 0 when c.distance_km<=5 then 1 when c.distance_km<=10 then 2
    when c.distance_km<=25 then 3 else 4 end near_band
  from c left join flags f on f.key=c.key and c.kind='place'
  -- 777: data the visitor can use (photo 4, phone or WhatsApp 3, opening hours 2, website 1) and whether the name starts
  -- with a letter. Places only (a listing scores 0 and keeps its completeness order). 779: looked up per candidate row
  -- (slug is unique), so the candidate set is read once instead of being stored twice (it spilled to temp files).
  left join lateral(
   select 4*exists(select 1 from public.dir_place_media m where m.place_id=p.id and m.status='active')::int
    +3*(p.phone is not null or exists(select 1 from public.dir_place_order_links o where o.place_id=p.id and o.channel in('whatsapp','phone')))::int
    +(p.website is not null)::int data_score
   from public.dir_places p where c.kind='place' and p.slug=substr(c.key,3)) i on true),
 s as(
  select k.*,case srt
   when 'relevance' then array[-k.text_score,-k.loc_rank,k.near_band,k.untrusted,-k.data_score,least(k.band,1),-k.cred,-k.rating_count,-k.ver,-k.completeness,-k.fresh,k.non_letter]
   when 'best_rated' then array[least(k.band,1),-k.cred,-k.rating_count,-k.ver,k.band,-k.data_score,-k.completeness,k.non_letter]
   when 'distance' then array[(k.distance_km is null)::int,coalesce(k.distance_km,0),k.band,-k.cred,-k.rating_count,-k.ver,-k.data_score,k.non_letter]
   when 'price_asc' then array[(k.price is null)::int,coalesce(k.price,0),-k.cred,-k.rating_count,-k.ver,-k.data_score,k.non_letter]
   when 'price_desc' then array[(k.price is null)::int,-coalesce(k.price,0),-k.cred,-k.rating_count,-k.ver,-k.data_score,k.non_letter]
   else array[-coalesce(k.ms,0),k.non_letter] end::numeric[] sk
  from k),
 page as(
  select s.* from s
  where cs is null or (s.sk,right(s.key,6) collate "C",s.key collate "C")>(cs,right(ck,6) collate "C",ck collate "C")
  order by s.sk,right(s.key,6) collate "C",s.key collate "C" limit lim+1),
 numbered as(select page.*,row_number() over(order by page.sk,right(page.key,6) collate "C",page.key collate "C") rn from page)
 select coalesce(jsonb_agg(
   numbered.card||jsonb_build_object('distanceKm',numbered.distance_km,
    'signals',jsonb_build_object('textScore',numbered.text_score,'localityRank',numbered.loc_rank,'ratingAvg',numbered.rating_avg,
     'reviewCount',numbered.rating_count,'verificationStatus',case when numbered.verified then 'verified' end,'completeness',numbered.completeness,
     'freshness',numbered.fresh,'createdAt',numbered.created_at,'updatedAt',numbered.updated_at,'priceCrcNorm',numbered.price,
     'ownerManaged',numbered.owner_managed,'teamAdded',numbered.team_added,'dataScore',numbered.data_score),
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

create or replace function public.dir_section_filter_stats(p_vertical text) returns jsonb
language plpgsql stable set search_path=public,pg_temp as $$
declare pv text[]:=public.dir_search_place_verticals(p_vertical);out jsonb;
begin
 if pv is null then raise exception 'Unknown search vertical' using errcode='22023',hint='dir_search_vertical';end if;
 with p as materialized(
  select p.id,p.attributes a,p.claim_status,p.vertical_id from public.dir_places p join public.dir_verticals v on v.id=p.vertical_id
  where p.status='published' and v.active and p.vertical_id=any(pv) and (not v.requires_license or p.verification_level='license_verified'))
 select jsonb_build_object(
  'total',(select count(*) from p),
  'withHours',(select count(*) from p where exists(select 1 from public.dir_place_hours h where h.place_id=p.id)),
  'cuisines',(select coalesce(jsonb_agg(jsonb_build_object('value',z.v,'count',z.n) order by z.n desc,z.v),'[]') from
    (select c v,count(*) n from p cross join lateral jsonb_array_elements_text(case when jsonb_typeof(p.a->'cuisines')='array' then p.a->'cuisines' else '[]' end) c group by 1) z),
  'brands',(select coalesce(jsonb_agg(jsonb_build_object('value',z.v,'label',z.l,'count',z.n) order by z.n desc,z.v),'[]') from
    (select public.dir_filter_slug(coalesce(p.a->>'brand',p.a->>'chain')) v,mode() within group(order by coalesce(p.a->>'brand',p.a->>'chain')) l,count(*) n
     -- 779: dir_filter_slug of no text is null, so rows without a brand/chain (most of them) skip the two calls.
     from p where coalesce(p.a->>'brand',p.a->>'chain') is not null and public.dir_filter_slug(coalesce(p.a->>'brand',p.a->>'chain')) is not null group by 1) z),
  'soda',(select count(*) from p where p.a @> '{"soda":true}' or p.a @> '{"cuisines":["comida-tipica"]}'),
  'atm',(select count(*) from p where p.a @> '{"atm":true}' or p.a->>'kind'='atm'),
  'public',(select count(*) from p where p.a @> '{"publicService":true}'),
  -- 599: places with a price level (the «₡ / ₡₡ / ₡₡₡ / ₡₡₡₡» chip shows only where there are enough).
  'priceLevel',(select count(*) from p where p.a->>'priceLevel' in('1','2','3','4')),
  'reservations',(select count(*) from p where p.claim_status='claimed' and public.dir_reservation_vertical_ok(p.vertical_id)
    and exists(select 1 from public.dir_reservation_settings rs where rs.place_id=p.id and rs.enabled))) into out;
 return out;
end $$;
revoke all on function public.dir_section_filter_stats(text) from public,anon,authenticated;
grant execute on function public.dir_section_filter_stats(text) to service_role;

commit;
