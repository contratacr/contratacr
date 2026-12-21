-- 777 (directory, 2026-12-21, owner: «los resultados no deben salir en orden alfabético»). Test first; production needs
-- Isaac's OK. Redefines ONLY dir_search (same signature, grants kept by create or replace); dir_search_candidates,
-- dir_facets and the filter stats are untouched.
--
-- Problem: the section pages open on «Mejor calificados» (best_rated) and production has no reviews yet, so every key of
-- that order tied and the last tie break (the slug, collate "C") decided: «0 Estrés», «2 Chingones», «205 Urban Grill»...
-- led every list. «Recomendado» (relevance) had the same A-Z tail inside each completeness tie.
--
-- New order (mirrored by compareDirectoryItems in src/lib/directory/ranking.ts, parity: scripts/pro/verify-directory-search-db.mjs):
--  relevance:  text match, chosen place, distance bands (with a point), then verified / owner-managed / team-added first,
--              then data score (photo 4 + phone or WhatsApp 3 + hours 2 + website 1), then reviewed (rating weighted by
--              the number of reviews), completeness, freshness.
--  best_rated: unchanged first keys (reviewed first, rating, reviews, verified, managed band), then data score and
--              completeness instead of the alphabet.
--  distance / price / newest: unchanged first keys, data score where it can tie.
--  Every sort: a name that does not start with a letter (digits or symbols) goes after the lettered names of its tie;
--  the slug stays only as the final deterministic tie break. New signal dataScore. Never a commercial signal.
begin;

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
 -- 777: data the visitor can use (photo 4, phone or WhatsApp 3, opening hours 2, website 1) and whether the name starts
 -- with a letter. Places only (a listing scores 0 and keeps its completeness order). Looked up for the candidate rows.
 info as(
  select 'p:'||p.slug key,
   4*exists(select 1 from public.dir_place_media m where m.place_id=p.id and m.status='active')::int
   +3*(p.phone is not null or exists(select 1 from public.dir_place_order_links o where o.place_id=p.id and o.channel in('whatsapp','phone')))::int
   +(p.website is not null)::int data_score
  from public.dir_places p where p.slug in(select substr(c.key,3) from c where c.kind='place')),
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
  from c left join flags f on f.key=c.key and c.kind='place' left join info i on i.key=c.key and c.kind='place'),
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
  where cs is null or (s.sk,s.key collate "C")>(cs,ck collate "C")
  order by s.sk,s.key collate "C" limit lim+1),
 numbered as(select page.*,row_number() over(order by page.sk,page.key collate "C") rn from page)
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

commit;
