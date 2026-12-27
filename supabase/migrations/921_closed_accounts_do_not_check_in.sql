-- 921 (2026-12-27): "Estoy aquí" follows the same rule as asking and answering in the page of a business: a disabled account does not do it (docs/infra/comunidad-primero-d1.md, section 3).
-- dir_place_checkin (603) with that check, and nothing else changes. Without a switch: it holds when it is applied. It costs no query more. Needs 603; with or without 920, which already does the same
-- for what D1 saved first. Undo, at any time: docs/infra/rollback/921_closed_accounts_do_not_check_in.sql.
begin;
set local lock_timeout='5s';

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
 -- The same as asking or answering (917).
 if exists(select 1 from public.profiles where id=p_actor and is_disabled) then raise exception 'Closed account' using errcode='42501',hint='dir_account_disabled';end if;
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
commit;
