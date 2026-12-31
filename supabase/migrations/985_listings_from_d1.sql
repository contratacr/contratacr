-- 985 (2026-12-30): the vehicles and properties of a seller, saved first in D1 (docs/infra/anuncios-primero-d1.md). Needs 310, 814, 819 and 842. Independent of 955 to 980.
--  1. One more area of the private copy, `inventario`: how each listing is, never what it says. NEVER a title, a description, a price, the exact place, a plate, a VIN, a plan, a folio or a contact. They are views:
--     listing_states: whose it is and in what state, also drafts. `complete`: what publishing asks of the listing itself.  listing_photo_states: which photos it has, with their digest.
--     listing_sellers: the limits of each seller and the modules of their edition, as of the last daily comparison: who may is asked again below.  listing_models: which model is of which make.
--  2. dir_first_apply_listing: one of the two calls of the seller, through the same function as always, which keeps its receipt: received twice, it is done once. Before, what the route asked: the account
--     is open, a business has the module of its edition, and whoever changes a photo still manages the place.
--  * What is not allowed comes back as an answer ({ok:false, code, hint}). Any other error (a lock, the database) is raised: it is tried again.
--  * `p_until`: a request that arrives after that does nothing.
-- AFTER the code that knows it is published, and BEFORE 0076 of D1. No table changes. Service role only. Undo: docs/infra/rollback/985_listings_from_d1.sql.
begin;
set local lock_timeout='5s';

create view public.listing_states with(security_invoker=true) as
 select l.id,l.public_code code,l.seller_profile_id seller_id,l.vertical,l.seller_kind,l.place_id,l.status,l.moderation_status,l.currency,
  (select p.operation from public.dir_listing_property p where p.listing_id=l.id) operation,l.revision,l.published_at,l.expires_at,
  length(coalesce(l.description,''))>=20 and l.admin_area_1 is not null and l.admin_area_2 is not null and l.price_crc_norm is not null complete
 from public.dir_listings l where exists(select 1 from public.profiles p where p.id=l.seller_profile_id);
create view public.listing_photo_states with(security_invoker=true) as
 select m.id,m.listing_id,m.sha256,m.sort from public.dir_listing_media m where m.status='active';
create view public.listing_sellers with(security_invoker=true) as
 select w.id,coalesce((select s.business_verified from public.dir_listing_sellers s where s.profile_id=w.id),false) verified,
  public.pro_has_module(w.id,'auto_inventory') autos,public.pro_has_module(w.id,'property_inventory') homes,
  public.dir_listing_limit('private_active_per_vertical') private_max,public.dir_listing_limit('business_unverified_published') business_max,public.dir_listing_limit('min_photos_publish') photos_min
 from(select s.profile_id id from public.dir_listing_sellers s
  union select m.user_id from public.dir_place_managers m join public.dir_places p on p.id=m.place_id where m.status='active' and p.vertical_id in('vehicle_dealer','real_estate')) w
 where exists(select 1 from public.profiles p where p.id=w.id);
create view public.listing_models with(security_invoker=true) as
 select o.id,o.make_id from public.ref_vehicle_models o join public.ref_vehicle_makes k on k.id=o.make_id and k.active where o.active;
revoke all on public.listing_states,public.listing_photo_states,public.listing_sellers,public.listing_models from public,anon,authenticated,service_role;
grant select on public.listing_states,public.listing_photo_states,public.listing_sellers,public.listing_models to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('listing_states','inventario','{id}'),('listing_photo_states','inventario','{id}'),('listing_sellers','inventario','{id}'),('listing_models','inventario','{id}');
insert into public.area_sync_state(area) values('inventario');

-- Only a change of a column that the copy carries is noted. The modules and the limits are of the daily comparison.
do $$ declare t record;changed text;begin
 for t in select * from(values
   ('dir_listings','listing_states','id','{seller_profile_id,place_id,status,moderation_status,currency,description,admin_area_1,admin_area_2,price_crc_norm,revision,published_at,expires_at}'::text[]),
   ('dir_listing_media','listing_photo_states','id','{status,sort,listing_id}'),
   ('dir_listing_sellers','listing_sellers','profile_id','{business_verified}'),
   ('dir_place_managers','listing_sellers','user_id','{status,user_id}'),
   ('ref_vehicle_models','listing_models','id','{make_id,active}')) x(src,tbl,k,watched) loop
  select string_agg(format('old.%1$I is distinct from new.%1$I',c),' or ') into changed from unnest(t.watched) c;
  execute format('create trigger area_sync_inventory_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note_view(%L,%L)',t.src,t.tbl,t.k);
  execute format('create trigger area_sync_inventory_update after update on public.%I for each row when (%s) execute function public.area_sync_note_view(%L,%L)',t.src,changed,t.tbl,t.k);
  execute format('create trigger area_sync_inventory_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note_view(%L,%L)',t.src,t.tbl,t.k);
 end loop;
end $$;

create function public.dir_first_apply_listing(p_call text,p_actor uuid,p_input jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r jsonb;said text;hint text;code text;l public.dir_listings;kind text;vert text;
begin
 if p_until is null or clock_timestamp()>p_until then raise exception 'Too late' using errcode='57014';end if;
 begin
  if p_actor is null or jsonb_typeof(p_input) is distinct from 'object' or coalesce(p_call,'') not in('dir_listing_mutate','dir_listing_media_mutate') then raise exception 'Invalid call' using errcode='22023';end if;
  -- It waits for a deletion that is going on, and a deletion waits for this.
  perform 1 from public.profiles where id=p_actor and not coalesce(is_disabled,false) for share;
  if not found then raise exception 'Account unavailable' using errcode='42501',hint='dir_account_disabled';end if;
  -- One that has its receipt was already allowed.
  if not exists(select 1 from public.dir_listing_actions a where a.actor_id=p_actor and a.action_id=public.dir_try_uuid(p_input->>'actionId')) then
   if p_call='dir_listing_mutate' and p_input->>'action'='create' then
    vert:=p_input#>>'{listing,vertical}';kind:=case when p_input#>>'{listing,sellerKind}'='private' and p_input#>>'{listing,placeId}' is null then 'private' else 'business' end;
   else
    select * into l from public.dir_listings where id=public.dir_try_uuid(p_input->>'listingId') and seller_profile_id=p_actor;
    if not found then raise exception 'Listing not found' using errcode='P0002';end if;
    vert:=l.vertical;kind:=l.seller_kind;
   end if;
   if p_call='dir_listing_media_mutate' then
    if l.place_id is not null and public.dir_place_manager_role(p_actor,l.place_id) is null then raise exception 'You do not manage this place' using errcode='42501',hint='dir_listing_place_not_managed';end if;
   elsif kind<>'private' and not public.pro_has_module(p_actor,case vert when 'vehiculos' then 'auto_inventory' else 'property_inventory' end) then
    raise exception 'Module unavailable' using errcode='42501',hint='dir_listing_module';
   end if;
  end if;
  r:=case p_call when 'dir_listing_mutate' then public.dir_listing_mutate(p_actor,p_input) else public.dir_listing_media_mutate(p_actor,p_input) end;
 exception when others then
  get stacked diagnostics said=message_text,hint=pg_exception_hint,code=returned_sqlstate;
  if not(code in('P0002','22023','22P02','23505','23514','54000','PT409') or (code='42501' and coalesce(hint like 'dir\_%',false))) then raise;end if;
  return jsonb_build_object('ok',false,'code',code,'hint',nullif(hint,''),'message',said);
 end;
 return jsonb_build_object('ok',true,'result',r);
end $$;
revoke all on function public.dir_first_apply_listing(text,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.dir_first_apply_listing(text,uuid,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
