-- The businesses themselves may move to D1 with `negocios`: the place, its hours, its history, who manages it, its claims and what happened to each one (docs/infra/puerta-de-datos.md). It moves nothing by itself. Needs 987, 997 and 998.
-- With the places closed here (the area is in D1), the reviews that the mirror brings no longer sum the stars of a place: D1 does. When the places open again, all of them are summed again from the reviews that are here.
-- Not to be taken to D1 until the whole of the area is there. Undo: docs/infra/rollback/999_data_business_places.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if not exists(select 1 from public.datos_tablas where area='negocios' and tabla='dir_claim_uploads') then raise exception 'Apply 998_data_claim_documents first';end if;
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is in D1: bring it back first';end if;
end $$;

insert into public.datos_tablas(tabla,area,siguen) values('dir_places','negocios','{area_sync_note,area_sync_note_row,area_sync_note_place,area_sync_note_view,area_sync_note_listing,dir_sync_note_place}'),
 ('dir_place_hours','negocios','{area_sync_note_place,dir_sync_note_child}'),('dir_place_history','negocios','{}'),('dir_place_managers','negocios','{area_sync_note,area_sync_note_row,dir_sync_note_child}'),
 ('dir_place_claims','negocios','{area_sync_note_view}'),('dir_place_claim_events','negocios','{}'),('dir_place_phone_checks','negocios','{}'),('dir_place_permits','negocios','{}');
-- The reports of a place. The ones of a listing are of the ads and stay here: the table is shared and is never closed.
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_reports','negocios',true,'d.listing_id is null','{area_sync_note,area_sync_note_row,area_sync_note_view}');
-- Its parts of the tables of the whole directory grow with everything that is written of a place (who says each datum, the receipts of dir_place_mutate), the changes of who manages it and the claims (a claim of a brand also carries `claimId`: it is not of this area).
update public.datos_tablas set parte='d.field in(''name'',''vertical'',''address'',''admin_areas'',''location'',''phone'',''website'',''email'',''attributes'',''hours'',''media'',''status'',''verification'')' where area='negocios' and tabla='dir_field_provenance';
update public.datos_tablas set parte='d.input->>''mediaId'' is not null or (d.input->>''userId'' is not null and d.input->>''placeId'' is not null) or (d.input->>''claimId'' is not null and d.input->>''brandSlug'' is null and (d.input->>''method'' is not null or d.result->>''sendsLeft'' is not null or d.result->>''verified'' is not null or d.result->>''verificationLevel'' is not null or d.result->>''placeStatus'' is not null)) or (d.input->>''placeId'' is not null and d.input->>''revision'' is not null and d.result->>''verificationLevel'' is not null) or d.result->>''expired'' is not null or (d.input->>''reportId'' is not null and d.result->>''reportId'' is not null) or (d.input->>''sourceId'' is not null and d.input->>''from'' is not null and d.result->>''moved'' is not null)' where area='negocios' and tabla='dir_place_actions';
update public.datos_tablas set parte='d.kind in(''photo'',''claim'',''place'',''permit'',''report'')' where area='negocios' and tabla='dir_moderation_log';

-- dir_reviews_aggregate (274) and, first, whether the places are closed. It runs as whoever writes the review, who does not read datos_tablas: the closing is seen by its trigger.
create or replace function public.dir_reviews_aggregate() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid:=coalesce(new.place_id,old.place_id);
begin
 if exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_places'::regclass and tgname='datos_cerrada') then return null;end if;
 update public.dir_places p set rating_count=s.n,rating_avg=case when s.n=0 then null else s.avg end
 from(select count(*)::integer n,round(avg(r.rating)::numeric,2) avg from public.dir_reviews r where r.place_id=pid and r.moderation_status='published') s
 where p.id=pid and (p.rating_count is distinct from s.n or p.rating_avg is distinct from case when s.n=0 then null else s.avg end);
 return null;
end $$;
-- Back from D1, or a trip that was called off: a review that arrived meanwhile did not sum.
create or replace function public.dir_places_stars_again() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 update public.dir_places p set rating_count=s.n,rating_avg=s.avg
 from(select r.place_id,count(*) filter(where r.moderation_status='published')::integer n,round(avg(r.rating) filter(where r.moderation_status='published')::numeric,2) avg from public.dir_reviews r group by r.place_id) s
 where p.id=s.place_id and (p.rating_count is distinct from s.n or p.rating_avg is distinct from s.avg);
 return null;
end $$;
revoke all on function public.dir_places_stars_again() from public,anon,authenticated,service_role;
drop trigger if exists dir_places_stars_again on public.datos_tablas;
create trigger dir_places_stars_again after update of cerrada on public.datos_tablas for each row when (old.cerrada and not new.cerrada and new.tabla='dir_places') execute function public.dir_places_stars_again();
-- Conversations with a business may move to D1 too, as the area `buzon` (added here while nobody has applied this file on a hosted base). It moves nothing by itself. The notice of a message that arrives
-- from D1 is given here, by the same function as always (806): one per conversation, with its push.
insert into public.datos_tablas(tabla,area,siguen) values('dir_place_threads','buzon','{area_sync_note_view,sync_dir_thread_notice}'),('dir_place_thread_messages','buzon','{dir_place_mirror_notice}') on conflict do nothing;
do $buzon$ begin
 if to_regclass('public.dir_place_thread_messages') is null then return;end if;
 execute $f$
create or replace function public.dir_place_mirror_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare th public.dir_place_threads;
begin
 -- Only what arrives from D1: a message written here already had its notice from its function (840).
 if coalesce(current_setting('datos.espejo',true),'')<>'1' then return null;end if;
 select * into th from public.dir_place_threads where id=new.thread_id;
 -- Whoever has already read it gets no notice: the conversation may arrive after they opened it.
 if (case new.sender when 'customer' then th.business_read_at else th.customer_read_at end)>=new.created_at then return null;end if;
 perform public.dir_place_thread_notify(th.id,case new.sender when 'customer' then 'business' else 'customer' end,
  case when th.kind='quote' and new.sender='customer' and not exists(select 1 from public.dir_place_thread_messages m where m.thread_id=th.id and m.id<>new.id and m.created_at<=new.created_at) then 'dir_quote_received' else 'dir_message_received' end);
 return null;
end $$
 $f$;
 execute 'revoke all on function public.dir_place_mirror_notice() from public,anon,authenticated';
 execute 'drop trigger if exists zz_dir_place_mirror_notice on public.dir_place_thread_messages';
 execute 'create trigger zz_dir_place_mirror_notice after insert on public.dir_place_thread_messages for each row execute function public.dir_place_mirror_notice()';
end $buzon$;

-- Listings of vehicles and properties may move to D1 too, as the area `anuncios` (added here while nobody has applied this file on a hosted base). It moves nothing by itself.
insert into public.datos_tablas(tabla,area,siguen) values('dir_listings','anuncios','{area_sync_note,area_sync_note_row,area_sync_note_view,area_sync_note_listing}'),
 ('dir_listing_vehicle','anuncios','{area_sync_note_listing}'),('dir_listing_property','anuncios','{area_sync_note_listing}'),('dir_listing_media','anuncios','{area_sync_note_view,area_sync_note_listing}'),
 ('dir_listing_history','anuncios','{}'),('dir_listing_actions','anuncios','{}'),('dir_listing_flags','anuncios','{}'),('dir_listing_requests','anuncios','{}'),
 ('dir_listing_saves','anuncios','{area_sync_note,area_sync_note_row}'),('dir_listing_sellers','anuncios','{area_sync_note_view,area_sync_note_listing}'),('dir_listing_limits','anuncios','{area_sync_note_listing}'),
 ('dir_listing_financing','anuncios','{area_sync_note_listing}'),('dir_listing_activity_daily','anuncios','{}'),('dir_listing_activity_seen','anuncios','{}') on conflict do nothing;
-- The other part of the reports: the ones of a listing. The one of `negocios` is above.
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_reports','anuncios',true,'d.listing_id is not null','{area_sync_note,area_sync_note_row,area_sync_note_view}') on conflict do nothing;
-- An account that asks to be deleted takes its listings off at once: with the area in D1 the site calls this through the door.
-- With the listings in D1, what Supabase writes of them by itself leaves them alone. A view of a listing that was waiting here is not counted.
do $anuncios$ begin
 if to_regclass('public.dir_listings') is null then return;end if;
 execute $f$
CREATE OR REPLACE FUNCTION public.dir_account_close_listings(p_user uuid, p_all boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare l record;before jsonb;
begin
 -- With the area in D1 the engine does it (src/lib/datos/anuncios).
 if exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_listings'::regclass and tgname='datos_cerrada') then return;end if;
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
 if exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_listings'::regclass and tgname='datos_cerrada') then return;end if;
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
  where not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_listings'::regclass and tgname='datos_cerrada') and (r.requester_id=p_user or r.listing_id in(select l.id from public.dir_listings l where l.seller_profile_id=p_user)) $function$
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
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_listings'::regclass and tgname='datos_cerrada') then delete from public.dir_listing_saves where profile_id=old.id;end if;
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
   elsif e->>'kind'='anuncio' and what='view' and not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_listings'::regclass and tgname='datos_cerrada') then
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
 execute 'grant execute on function public.dir_account_close_listings(uuid,boolean) to service_role';
end $anuncios$;
notify pgrst,'reload schema';
-- 819, plus the first block: see its comment.
create or replace function public.dir_account_erase_drafts(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;d uuid;was jsonb;aid uuid;
begin
 -- With the places in D1 the engine already erased the drafts (negocios/borrador.ts), and here their names say so. What is of them in tables that stay here goes now.
 -- No row of a closed table is touched: nothing is written where there is nothing.
 for d in select distinct c.place_id from public.dir_place_claims c join public.dir_places x on x.id=c.place_id
   where (c.claimant_id=p_user or exists(select 1 from public.dir_place_managers m where m.place_id=c.place_id and m.user_id=p_user)) and x.status='removed' and x.name='Cuenta eliminada' order by 1 loop
  if exists(select 1 from public.dir_place_about where place_id=d) then delete from public.dir_place_about where place_id=d;end if;
  if exists(select 1 from public.dir_place_order_links where place_id=d and channel is not null) then
   update public.dir_place_order_links set channel=null,value=null,revision=revision+1,updated_at=clock_timestamp() where place_id=d and channel is not null;end if;
  if exists(select 1 from public.dir_place_order_link_history where place_id=d and channel is not null) then
   update public.dir_place_order_link_history set channel=null,value=null where place_id=d and channel is not null;end if;
 end loop;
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
