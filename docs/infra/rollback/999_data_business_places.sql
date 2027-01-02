-- Undoes 999. Only with `negocios` in Supabase: never with it in D1.
begin;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='negocios' and tabla in('dir_places','dir_place_hours','dir_place_history','dir_place_managers','dir_place_claims','dir_place_claim_events','dir_place_phone_checks','dir_place_permits','dir_reports');
update public.datos_tablas set parte='d.kind=''photo''' where area='negocios' and tabla='dir_moderation_log';
update public.datos_tablas set parte='d.field=''media''' where area='negocios' and tabla='dir_field_provenance';
update public.datos_tablas set parte='d.input->>''mediaId'' is not null' where area='negocios' and tabla='dir_place_actions';
do $$ begin
 if exists(select 1 from public.datos_tablas where area='buzon' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
 if to_regclass('public.dir_place_thread_messages') is not null then drop trigger if exists zz_dir_place_mirror_notice on public.dir_place_thread_messages;end if;
end $$;
delete from public.datos_tablas where area='buzon';
drop function if exists public.dir_place_mirror_notice();
drop trigger if exists dir_places_stars_again on public.datos_tablas;
drop function if exists public.dir_places_stars_again();
-- As 274 left it.
create or replace function public.dir_reviews_aggregate() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid:=coalesce(new.place_id,old.place_id);
begin
 update public.dir_places p set rating_count=s.n,rating_avg=case when s.n=0 then null else s.avg end
 from(select count(*)::integer n,round(avg(r.rating)::numeric,2) avg from public.dir_reviews r where r.place_id=pid and r.moderation_status='published') s
 where p.id=pid and (p.rating_count is distinct from s.n or p.rating_avg is distinct from case when s.n=0 then null else s.avg end);
 return null;
end $$;
-- The part of the listings (anuncios).
do $$ begin
 if exists(select 1 from public.datos_tablas where area='anuncios' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='anuncios';
do $anuncios$ begin
 if to_regclass('public.dir_listings') is null then return;end if;
 execute 'revoke execute on function public.dir_account_close_listings(uuid,boolean) from service_role';
 execute $f$
CREATE OR REPLACE FUNCTION public.dir_account_close_listings(p_user uuid, p_all boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare l record;before jsonb;
begin
 for l in select id,status from public.dir_listings where seller_profile_id=p_user and (status in('published','reserved') or p_all and status not in('archived','sold','rented')) order by id for update loop
  before:=public.dir_listing_snapshot(l.id);
  update public.dir_listings set status='archived',status_changed_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp() where id=l.id;
  insert into public.dir_listing_history(listing_id,action_id,actor_id,action,revision,before,after)
   select l.id,gen_random_uuid(),p_user,'status',x.revision,before,public.dir_listing_snapshot(l.id) from public.dir_listings x where x.id=l.id;
 end loop;
end $function$
$f$;
 execute $f$
CREATE OR REPLACE FUNCTION public.dir_account_erase_listings(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 perform public.dir_account_close_listings(p_user,true);
 update public.dir_listings set agent_profile_id=null where agent_profile_id=p_user;
 update public.dir_listings set title='Cuenta eliminada',description=null,lat=null,lng=null,locality=null,admin_area_3=null,agent_profile_id=null where seller_profile_id=p_user;
 update public.dir_listing_vehicle v set plate_private=null,vin_private=null from public.dir_listings l where l.id=v.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_property v set cadastral_plan_private=null,folio_real_private=null from public.dir_listings l where l.id=v.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_media m set status='removed',sort=null,removed_by=coalesce(m.removed_by,p_user),removed_at=coalesce(m.removed_at,clock_timestamp()),alt_es=null,alt_en=null
  from public.dir_listings l where l.id=m.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_history h set before=public.dir_listing_without_person(h.before),after=public.dir_listing_without_person(h.after) from public.dir_listings l where l.id=h.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_actions set input=public.dir_listing_without_person(input),result=public.dir_listing_without_person(result) where actor_id=p_user;
end $function$
$f$;
 execute $f$
CREATE OR REPLACE FUNCTION public.dir_account_erase_buyer_requests(p_user uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
 update public.dir_listing_requests r set name='Cuenta eliminada',phone=null,email='eliminada@anonimo.invalid',message=null,status='closed',updated_at=clock_timestamp()
  where r.requester_id=p_user or r.listing_id in(select l.id from public.dir_listings l where l.seller_profile_id=p_user) $function$
$f$;
 execute $f$
CREATE OR REPLACE FUNCTION public.saved_end_with_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 update public.dir_saved_lists set status='deleted',share_token=null,name='-',revision=revision+1 where owner_id=old.id and status='active';
 delete from public.dir_listing_saves where profile_id=old.id;
 return null;
end $function$
$f$;
 execute $f$
CREATE OR REPLACE FUNCTION public.visits_apply(p_visits jsonb, p_until timestamp with time zone, p_write boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare e jsonb;out jsonb:='[]';d date:=(clock_timestamp() at time zone 'America/Costa_Rica')::date;item uuid;visited date;who uuid;hash text;what text;n integer;
begin
 if jsonb_typeof(p_visits) is distinct from 'array' or p_until is null or p_write is null then raise exception 'Invalid visits' using errcode='22023';end if;
 if jsonb_array_length(p_visits)>500 then raise exception 'Too many visits' using errcode='22023';end if;
 -- Whoever sent it no longer waits for it.
 if clock_timestamp()>p_until then raise exception 'Visits too late' using errcode='57014';end if;
 -- Always in the same order: two groups at once cannot wait for each other.
 for e in select value from jsonb_array_elements(p_visits) order by value->>'kind',value->>'item',value->>'metric',value->>'visitor' loop
  begin
   item:=null;visited:=(e->>'day')::date;who:=(e->>'actor')::uuid;hash:=e->>'visitor';what:=e->>'metric';
   if visited is null or visited>d or visited<d-3 or hash is null or hash !~ '^[0-9a-f]{64}$' then continue;end if;
   if e->>'kind'='lugar' and what in('view','call','whatsapp','website','directions','menu','order','reserve','message','quote') then
    select p.id into item from public.dir_places p where p.slug=e->>'item' and p.status='published'
     and not exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.user_id=who and m.status='active');
    if item is null then continue;end if;
    if p_write then
     insert into public.dir_place_activity_seen(place_id,day,metric,visitor_hash) values(item,visited,what,hash) on conflict do nothing;
     get diagnostics n=row_count;
     if n=1 then insert into public.dir_place_activity_daily as t(place_id,day,metric,count) values(item,visited,what,1) on conflict(place_id,day,metric) do update set count=t.count+1;end if;
    else select count(*) into n from public.dir_place_activity_seen s where s.place_id=item and s.day=visited and s.metric=what and s.visitor_hash=hash;end if;
   elsif e->>'kind'='anuncio' and what='view' then
    select l.id into item from public.dir_listings l where l.public_code=e->>'item' and l.status in('published','reserved') and l.moderation_status in('clear','approved')
     and (l.expires_at is null or l.expires_at>clock_timestamp()) and l.seller_profile_id is distinct from who;
    if item is null then continue;end if;
    if p_write then
     insert into public.dir_listing_activity_seen(listing_id,day,metric,visitor_hash) values(item,visited,what,hash) on conflict do nothing;
     get diagnostics n=row_count;
     if n=1 then insert into public.dir_listing_activity_daily as t(listing_id,day,metric,count) values(item,visited,what,1) on conflict(listing_id,day,metric) do update set count=t.count+1;end if;
    else select count(*) into n from public.dir_listing_activity_seen s where s.listing_id=item and s.day=visited and s.metric=what and s.visitor_hash=hash;end if;
   else continue;end if;
   out:=out||jsonb_build_object('k',e->>'k','id',item,'there',n=1);
  -- One that cannot be saved (its business is being erased) does not hold back the rest.
  exception when integrity_constraint_violation or data_exception then null;
  end;
 end loop;
 -- The keys last three days, as in 580 and 599.
 if p_write and random()<0.02 then
  delete from public.dir_place_activity_seen where day<d-3;delete from public.dir_listing_activity_seen where day<d-3;
 end if;
 return jsonb_build_object('received',jsonb_array_length(p_visits),'visits',out);
end $function$

$f$;
end $anuncios$;
notify pgrst,'reload schema';
-- As 819 left it.
create or replace function public.dir_account_erase_drafts(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;d uuid;was jsonb;aid uuid;
begin
 for d in select distinct c.place_id from public.dir_place_claims c join public.dir_places x on x.id=c.place_id
   where (c.claimant_id=p_user or exists(select 1 from public.dir_place_managers m where m.place_id=c.place_id and m.user_id=p_user) and not exists(select 1 from public.profiles u where u.id=c.claimant_id)) and (c.method='owner_created' or c.self_signup) and x.status in('draft','hidden','removed') and x.name<>'Cuenta eliminada' order by 1 loop
  perform pg_advisory_xact_lock(hashtextextended('dir-place:'||d::text,0));
  select * into p from public.dir_places where id=d for update;
  continue when p.status='published' or exists(select 1 from public.dir_place_history h where h.place_id=d and (h.after->>'status' in('published','closed_permanently') or h.before->>'status' in('published','closed_permanently')))
   or exists(select 1 from public.dir_place_managers m where m.place_id=d and m.status='active' and m.user_id<>p_user)
   or exists(select 1 from public.dir_place_claims c where c.place_id=d and c.claimant_id<>p_user and c.status in('open','code_sent'));
  was:=public.dir_place_snapshot(d);aid:=gen_random_uuid();
  delete from public.dir_place_hours where place_id=d;
  delete from public.dir_place_about where place_id=d;
  update public.dir_places set status='removed',name='Cuenta eliminada',slug='eliminado-'||replace(aid::text,'-',''),admin_area_3=null,locality=null,address_line=null,lat=null,lng=null,location_precision='unknown',
   phone=null,website=null,email=null,attributes='{}',revision=revision+1,updated_at=clock_timestamp() where id=d returning * into p;
  if was->>'status'<>'removed' then
   insert into public.dir_field_provenance(place_id,field,source_id,source_ref,action_id) values(d,'status','contratacr','account-deleted',aid);end if;
  insert into public.dir_place_history(place_id,action_id,actor_id,action,revision,before,after) values(d,aid,p_user,'status',p.revision,was,public.dir_place_snapshot(d));
  update public.dir_place_order_links set channel=null,value=null,revision=revision+1,updated_at=clock_timestamp() where place_id=d and channel is not null;
  update public.dir_place_order_link_history set channel=null,value=null where place_id=d and channel is not null;
  -- The receipts of whoever changed it, by its history; those of the person, by the business they name.
  update public.dir_place_actions a set input=public.dir_receipt_without_place(a.input),result=public.dir_receipt_without_place(a.result)
   from(select actor_id,action_id from public.dir_place_history where place_id=d union select actor_id,action_id from public.dir_place_actions where actor_id=p_user and input->>'placeId'=d::text) k
   where a.actor_id=k.actor_id and a.action_id=k.action_id and a.input->>'placeId'=d::text;
  update public.dir_place_history set before=public.dir_snapshot_without_place(before),after=public.dir_snapshot_without_place(after) where place_id=d;
 end loop;
end $$;
commit;
