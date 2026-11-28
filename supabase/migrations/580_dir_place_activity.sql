-- 580 (directory, 2026-11-28, Yelp parity rows Y30/Y40): page activity of a place for its owner («Mi negocio ›
-- Estadísticas») and the in-app notice types of the owner tools.
-- * dir_place_activity_daily: one counter per place, Costa Rica day and metric (view, call, whatsapp, website,
--   directions, menu, order, reserve, message, quote). Only aggregates: no person, device or IP is stored with a count.
-- * dir_place_activity_seen: the de-duplication key (place, day, metric, HMAC of the device cookie made by the route
--   with DIR_VISITOR_PEPPER). One count per device, place, metric and day; rows older than 3 days are purged.
-- * dir_place_activity_record(slug, metric, visitor, actor): counts once; never for the place's own managers, never for
--   places that are not published. Answers {counted:bool}.
-- * dir_owner_place_stats(actor, member, place, days 7|30|90): owner/managers only (dir_tool_authorize 'read'):
--   totals of the period, totals of the previous period of the same length, the daily rows and the reviews received.
-- Nothing here feeds dir_search or the ranking (activity never changes the order). RLS on, service_role only.
-- * notifications_type_check gains dir_review_received, dir_review_replied, dir_message_received, dir_quote_received
--   (extended in place like 545). These notices are in-app only: the routes write data.push_suppressed=true.
begin;

create table if not exists public.dir_place_activity_daily(
 place_id uuid not null references public.dir_places(id) on delete cascade,
 day date not null,
 metric text not null check(metric in('view','call','whatsapp','website','directions','menu','order','reserve','message','quote')),
 count integer not null default 0 check(count>=0),
 primary key(place_id,day,metric)
);
create table if not exists public.dir_place_activity_seen(
 place_id uuid not null references public.dir_places(id) on delete cascade,
 day date not null,
 metric text not null,
 visitor_hash text not null check(visitor_hash ~ '^[0-9a-f]{64}$'),
 primary key(place_id,day,metric,visitor_hash)
);
create index if not exists dir_place_activity_seen_day on public.dir_place_activity_seen(day);
alter table public.dir_place_activity_daily enable row level security;
alter table public.dir_place_activity_seen enable row level security;
revoke all on public.dir_place_activity_daily from public,anon,authenticated;
revoke all on public.dir_place_activity_seen from public,anon,authenticated;
grant select,insert,update,delete on public.dir_place_activity_daily to service_role;
grant select,insert,delete on public.dir_place_activity_seen to service_role;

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
 if n=0 then return jsonb_build_object('counted',false);end if;
 insert into public.dir_place_activity_daily(place_id,day,metric,count) values(pid,d,p_metric,1)
  on conflict(place_id,day,metric) do update set count=public.dir_place_activity_daily.count+1;
 -- Keep the de-duplication keys short-lived (about one purge per 200 counts).
 if random()<0.005 then delete from public.dir_place_activity_seen where day<d-3;end if;
 return jsonb_build_object('counted',true);
end $$;

create or replace function public.dir_owner_place_stats(p_actor uuid,p_member uuid,p_place uuid,p_days integer) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;d date:=(clock_timestamp() at time zone 'America/Costa_Rica')::date;f date;pf date;
 metrics text[]:=array['view','call','whatsapp','website','directions','menu','order','reserve','message','quote'];
begin
 if p_days is null or p_days not in(7,30,90) then raise exception 'Invalid period' using errcode='22023';end if;
 p:=public.dir_tool_authorize(p_actor,p_member,p_place,'read');
 f:=d-(p_days-1);pf:=f-p_days;
 return jsonb_build_object('placeId',p.id,'slug',p.slug,'name',p.name,'days',p_days,'from',f,'to',d,
  'totals',(select jsonb_object_agg(m,coalesce((select sum(a.count) from public.dir_place_activity_daily a where a.place_id=p.id and a.metric=m and a.day between f and d),0)) from unnest(metrics) m),
  'previous',(select jsonb_object_agg(m,coalesce((select sum(a.count) from public.dir_place_activity_daily a where a.place_id=p.id and a.metric=m and a.day between pf and f-1),0)) from unnest(metrics) m),
  'daily',coalesce((select jsonb_agg(jsonb_build_object('day',x.day,'metrics',x.m) order by x.day desc) from (
    select a.day,jsonb_object_agg(a.metric,a.count) m from public.dir_place_activity_daily a where a.place_id=p.id and a.day between f and d group by a.day) x),'[]'),
  'reviews',(select jsonb_build_object('inPeriod',count(*) filter(where (r.created_at at time zone 'America/Costa_Rica')::date between f and d),
    'total',count(*),'average',round(avg(r.rating),1),
    'unanswered',count(*) filter(where r.owner_reply is null))
   from public.dir_reviews r where r.place_id=p.id and r.moderation_status='published'));
end $$;

do $$declare f text;begin
 for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in('dir_place_activity_record','dir_owner_place_stats') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;

do $$declare def text;
begin
 select pg_get_constraintdef(oid) into def from pg_constraint where conname='notifications_type_check' and conrelid='public.notifications'::regclass;
 if def is null then raise exception 'notifications_type_check not found';end if;
 if position('dir_message_received' in def)>0 then return;end if;
 alter table public.notifications drop constraint notifications_type_check;
 execute 'alter table public.notifications add constraint notifications_type_check check ((('||regexp_replace(def,'^CHECK \((.*)\)$','\1')
  ||') OR (type = ANY (ARRAY[''dir_review_received''::text, ''dir_review_replied''::text, ''dir_message_received''::text, ''dir_quote_received''::text]))))';
end $$;
notify pgrst,'reload schema';
commit;
