-- 797 (prices, 2026-12-23): the menus and the product filter only need a yes or no and a small number, but the server read up to
-- 1000 rows of prices for each of them. The same checks, answered by the database.
-- Additive: the code keeps its earlier reads while these do not exist. Undo: drop the two functions.
begin;
-- A catalogued product priced today by two online stores?
create or replace function public.price_offers_comparable() returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select exists(select 1 from public.price_offers_current o where o.stale_after>now()
  and exists(select 1 from public.price_catalog c where c.item_id=o.item_id) group by o.item_id having count(*)>1) $$;
-- How many published places of a vertical have a current price in colones, counting no further than p_enough.
create or replace function public.price_places_count(p_vertical text,p_enough integer) returns integer
language sql stable security invoker set search_path=public,pg_temp as $$
 select count(*)::integer from (select distinct o.place_id from public.price_observations o join public.dir_places p on p.id=o.place_id
  where o.moderation_status='published' and o.currency='CRC' and p.vertical_id=p_vertical and p.status='published'
   and o.valid_from<=now() and o.stale_after>now() and (o.valid_to is null or o.valid_to>now())
  limit greatest(1,least(coalesce(p_enough,1),1000))) x $$;
revoke all on function public.price_offers_comparable(),public.price_places_count(text,integer) from public,anon,authenticated;
grant execute on function public.price_offers_comparable(),public.price_places_count(text,integer) to service_role;
commit;
notify pgrst,'reload schema';
