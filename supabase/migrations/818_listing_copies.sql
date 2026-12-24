-- 818 (2026-12-24): one more area of the private copy, `anuncios` (docs/infra/anuncios-d1.md). Needs 814; independent of 815, 816 and 817.
--  1. dir_listing_pages: what anyone sees of a vehicle or a property that is public now. It is made with the public readers of 310 and 599, so it
--     carries what they carry and nothing else. A listing that stops being public leaves the view, and with that the copy.
--  2. dir_listing_photo_files: where the files of the photos of those listings are.
-- Never sent: who sells, the exact place, plate, VIN, plan and folio numbers, drafts and what is under review, the requests of buyers, who saved
-- what, the views, the history and the receipts.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- Undo: docs/infra/rollback/818_listing_copies.sql (before that of 814).
begin;
set local lock_timeout='5s';

-- `financing_until`: the declaration of a dealer is only shown for some days (financing_max_age_days). Whoever reads the copy looks at the clock.
create view public.dir_listing_pages with(security_invoker=true) as
 select l.id,v.code,v.vertical,v.place_slug,v.make_slug,v.make_name,v.published_at,v.expires_at,
  case when x.financing is not null then(select f.declared_at+make_interval(days=>public.dir_listing_limit('financing_max_age_days')) from public.dir_listing_financing f where f.place_id=l.place_id) end financing_until,
  v.page||jsonb_build_object('vertical',v.vertical,'photos',public.dir_listing_public_photos(l.id),'financing',x.financing) page
 from(select a.code,'vehiculos'::text vertical,a.place_slug,a.make_slug,a.make_name,a.published_at,a.expires_at,to_jsonb(a) page from public.public_vehicle_listings a
  union all select b.code,'inmuebles',b.place_slug,null,null,b.published_at,b.expires_at,to_jsonb(b) from public.public_property_listings b) v
 join public.dir_listings l on l.public_code=v.code
 cross join lateral(select public.dir_listing_public_financing(l.id) financing) x;
create view public.dir_listing_photo_files with(security_invoker=true) as
 select m.id,m.listing_id,m.path_1600,m.path_800,m.path_320 from public.dir_listing_media m join public.dir_listings l on l.id=m.listing_id
 where m.status='active' and l.status in('published','reserved') and l.moderation_status in('clear','approved') and l.expires_at>now();

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('dir_listing_pages','anuncios','{id}','{id,code,vertical,place_slug,make_slug,make_name,published_at,expires_at,financing_until,page}'),
 ('dir_listing_photo_files','anuncios','{id}','{id,listing_id,path_1600,path_800,path_320}');
insert into public.area_sync_state(area) values('anuncios');

-- Which listings a change touches. `tg_argv[0]`: the column of dir_listings, or of its vehicle, that leads to them; tg_argv[1]: that of the changed row.
create function public.area_sync_note_listing() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb:=case tg_op when 'DELETE' then to_jsonb(old) else to_jsonb(new) end;ids uuid[];
begin
 if not public.area_sync_active('anuncios') then return null;end if;
 case tg_argv[0]
  when 'id' then ids:=array[(r->>tg_argv[1])::uuid];
  when 'seller' then select array_agg(id) into ids from public.dir_listings where seller_profile_id=(r->>tg_argv[1])::uuid;
  when 'place' then select array_agg(id) into ids from public.dir_listings where place_id=(r->>tg_argv[1])::uuid;
  when 'make' then select array_agg(listing_id) into ids from public.dir_listing_vehicle where make_id=(r->>tg_argv[1])::bigint;
  when 'model' then select array_agg(listing_id) into ids from public.dir_listing_vehicle where model_id=(r->>tg_argv[1])::bigint;
  when 'financed' then select array_agg(l.id) into ids from public.dir_listings l join public.dir_listing_financing f on f.place_id=l.place_id;
 end case;
 insert into public.area_sync_log(area,tbl,k) select 'anuncios','dir_listing_pages',jsonb_build_array(x)::text from unnest(ids) x;
 if tg_table_name='dir_listing_media' then insert into public.area_sync_log(area,tbl,k) values('anuncios','dir_listing_photo_files',jsonb_build_array(r->'id')::text);
 elsif tg_table_name='dir_listings' then
  insert into public.area_sync_log(area,tbl,k) select 'anuncios','dir_listing_photo_files',jsonb_build_array(m.id)::text from public.dir_listing_media m where m.listing_id=any(ids) and m.status='active';end if;
 return null;
end $$;
revoke all on function public.area_sync_note_listing() from public,anon,authenticated;

create trigger area_sync_listing after insert or update or delete on public.dir_listings for each row execute function public.area_sync_note_listing('id','id');
create trigger area_sync_listing after insert or update or delete on public.dir_listing_vehicle for each row execute function public.area_sync_note_listing('id','listing_id');
create trigger area_sync_listing after insert or update or delete on public.dir_listing_property for each row execute function public.area_sync_note_listing('id','listing_id');
create trigger area_sync_listing after insert or update or delete on public.dir_listing_media for each row execute function public.area_sync_note_listing('id','listing_id');
create trigger area_sync_listing after insert or update or delete on public.dir_listing_financing for each row execute function public.area_sync_note_listing('place','place_id');
create trigger area_sync_listing after update of value on public.dir_listing_limits for each row when(new.key='financing_max_age_days') execute function public.area_sync_note_listing('financed','key');
create trigger area_sync_listing after update of business_verified on public.dir_listing_sellers for each row when(old.business_verified is distinct from new.business_verified) execute function public.area_sync_note_listing('seller','profile_id');
create trigger area_sync_listing after update of name,slug,status on public.dir_places for each row when((old.name,old.slug,old.status) is distinct from (new.name,new.slug,new.status)) execute function public.area_sync_note_listing('place','id');
create trigger area_sync_listing after update of name,slug on public.ref_vehicle_makes for each row when((old.name,old.slug) is distinct from (new.name,new.slug)) execute function public.area_sync_note_listing('make','id');
create trigger area_sync_listing after update of name,slug on public.ref_vehicle_models for each row when((old.name,old.slug) is distinct from (new.name,new.slug)) execute function public.area_sync_note_listing('model','id');

revoke all on public.dir_listing_pages,public.dir_listing_photo_files from public,anon,authenticated,service_role;
grant select on public.dir_listing_pages,public.dir_listing_photo_files to service_role;
notify pgrst,'reload schema';
commit;
