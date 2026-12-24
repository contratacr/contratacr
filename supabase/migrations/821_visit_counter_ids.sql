-- 821: the two functions that count a visit also answer which place or listing it was and the Costa Rica day, so that the
-- same visit reaches its Durable Object (docs/infra/contadores-do.md). Same rules and same counts as 580 and 599: the answer
-- only gains "id" and "day", and only when the visit is one that counts (published, not the business's own). Turns nothing on.
-- Rollback: docs/infra/rollback/821_visit_counter_ids.sql.
begin;

create or replace function public.dir_place_activity_record(p_slug text,p_metric text,p_visitor text,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid;d date:=(clock_timestamp() at time zone 'America/Costa_Rica')::date;n integer;
begin
 if p_metric is null or p_metric not in('view','call','whatsapp','website','directions','menu','order','reserve','message','quote')
  or p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' then raise exception 'Invalid activity' using errcode='22023';end if;
 select id into pid from public.dir_places where slug=p_slug and status='published';
 if pid is null then return jsonb_build_object('counted',false);end if;
 if p_actor is not null and exists(select 1 from public.dir_place_managers m where m.place_id=pid and m.user_id=p_actor and m.status='active') then
  return jsonb_build_object('counted',false);end if;
 insert into public.dir_place_activity_seen(place_id,day,metric,visitor_hash) values(pid,d,p_metric,p_visitor) on conflict do nothing;
 get diagnostics n=row_count;
 if n=0 then return jsonb_build_object('counted',false,'id',pid,'day',d);end if;
 insert into public.dir_place_activity_daily(place_id,day,metric,count) values(pid,d,p_metric,1)
  on conflict(place_id,day,metric) do update set count=public.dir_place_activity_daily.count+1;
 -- Keep the de-duplication keys short-lived (about one purge per 200 counts).
 if random()<0.005 then delete from public.dir_place_activity_seen where day<d-3;end if;
 return jsonb_build_object('counted',true,'id',pid,'day',d);
end $$;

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
 if n=0 then return jsonb_build_object('counted',false,'id',l.id,'day',d);end if;
 insert into public.dir_listing_activity_daily(listing_id,day,metric,count) values(l.id,d,p_metric,1)
  on conflict(listing_id,day,metric) do update set count=public.dir_listing_activity_daily.count+1;
 if random()<0.005 then delete from public.dir_listing_activity_seen where day<d-3;end if;
 return jsonb_build_object('counted',true,'id',l.id,'day',d);
end $$;
notify pgrst,'reload schema';
commit;
