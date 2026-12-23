-- 783 (directory, 2026-12-22): the second half of the copy of the public directory in Cloudflare D1
-- (docs/infra/directorio-d1.md): what a result card and the public page of a place show besides 782.
--  1. dir_sync_pages: ONLY public data, the same a visitor without an account already gets. Never an email, a licence number,
--     internal notes, moderation data, a person or an internal id of a place. What depends on people (reviews, photos that carry
--     a person's name), changes by itself (prices, reservations, brand branches) or is long (the menu) is only a yes or no: the
--     page then reads that block from here as before.
--  2. The tables those blocks come from note their changes in dir_sync_log like the ones of 782.
-- Service role only; nothing changes for the current readers. Undo: drop the function and the triggers named dir_sync_* of these tables.
begin;

do $$ declare t text;begin
 foreach t in array array['dir_reviews','dir_events','dir_place_about','dir_place_attribute_answers','dir_place_brands','price_observations','dir_field_provenance'] loop
  execute format('create trigger dir_sync_ins after insert on public.%I referencing new table as new_rows for each statement execute function public.dir_sync_note_child()',t);
  -- The history of sources is immutable: insert only.
  if t<>'dir_field_provenance' then
   execute format('create trigger dir_sync_upd after update on public.%I referencing old table as old_rows new table as new_rows for each statement execute function public.dir_sync_note_child()',t);
   execute format('create trigger dir_sync_del after delete on public.%I referencing old table as old_rows for each statement execute function public.dir_sync_note_child()',t);
  end if;
 end loop;
end $$;
create or replace function public.dir_sync_note_brand() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.dir_sync_active() then
  insert into public.dir_sync_log(slug) select p.slug from public.dir_place_brands b join public.dir_places p on p.id=b.place_id where b.brand_id=new.id and p.status='published';
 end if;
 return null;
end $$;
revoke all on function public.dir_sync_note_brand() from public,anon,authenticated;
create trigger dir_sync_upd after update on public.dir_brands for each row when(old.status is distinct from new.status) execute function public.dir_sync_note_brand();

-- Up to 100 places. A slug that is missing in the answer is not public (any more).
create or replace function public.dir_sync_pages(p_slugs text[]) returns jsonb
language plpgsql stable set search_path=public,pg_temp as $$
declare res jsonb;
begin
 if p_slugs is null or cardinality(p_slugs)>100 then raise exception 'Invalid sync request' using errcode='22023';end if;
 select jsonb_agg(jsonb_build_object('slug',p.slug,
  -- the site map
  'listed',p.verification_level not in('imported','unverified') or p.claim_status='claimed' or p.phone is not null or p.website is not null,
  'owned',p.verification_level not in('imported','unverified') or p.claim_status='claimed',
  -- the result card (src/lib/directory/card-extras.ts)
  'card',jsonb_strip_nulls(jsonb_build_object(
   'photos',(select jsonb_agg(x.url order by x.menu,x.sort,x.created_at desc) from(select m.url,coalesce(m.category='menu',false) menu,m.sort,m.created_at from public.dir_place_media m
     where m.place_id=p.id and m.kind='photo' and m.status='active' and m.origin<>'seed' order by 2,m.sort,m.created_at desc limit 12) x),
   'logo',(select m.url from public.dir_place_media m where m.place_id=p.id and m.kind='logo' and m.status='active' order by m.sort,m.created_at desc limit 1),
   'snippet',(select r.comment from public.dir_reviews r where r.place_id=p.id and r.moderation_status='published' order by r.created_at desc limit 1),
   'reservation',(select true from public.dir_reservation_settings s where s.place_id=p.id and s.enabled),
   'whatsapp',(select o.value from public.dir_place_order_links o where o.place_id=p.id and o.channel='whatsapp' limit 1),
   'website',case when p.vertical_id in('lodging','education') and p.website~*'^https?://' then p.website end)),
  -- the page (src/app/[locale]/negocios/[slug]/page.tsx); the hours of both come from `place`
  'page',jsonb_build_object('place',v.place#-'{attributes,licenseNumber}',
   'unclaimed',p.claim_status='unclaimed','claimed',p.claim_status='claimed',
   'messages',public.dir_place_messaging_ok(p.id),
   'hoursSource',public.dir_place_hours_source(p.slug),
   'about',public.dir_place_about_public(p.slug),
   'order',case when exists(select 1 from public.dir_place_order_links o where o.place_id=p.id) then public.dir_order_link_public(p.slug) end,
   'attributes',public.dir_place_attribute_state(p.slug,null),
   -- with their dates: the reader shows the ones of its moment, in this order
   'offers',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'terms',o.terms,'startsOn',o.starts_on,'endsOn',o.ends_on,'onCheckin',o.on_checkin) order by o.ends_on,o.created_at),'[]')
     from public.dir_place_offers o where o.place_id=p.id and o.status='active' and o.ends_on>=public.dir_cr_today()),
   'events',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'startsAt',e.starts_at,'endsAt',e.ends_at,'priceText',e.price_text,'description',e.description) order by e.starts_at,e.id),'[]')
     from public.dir_events e where e.place_id=p.id and e.status='published' and e.moderation_status='published' and coalesce(e.ends_at,e.starts_at)>=clock_timestamp()),
   'photoMeta',(select jsonb_object_agg(m.url,jsonb_build_object('category',m.category,'owner',m.origin='owner','by',null)) from public.dir_place_media m
     where m.place_id=p.id and m.kind='photo' and m.status='active' and m.origin<>'seed'),
   -- yes or no: when yes, the page reads that block from the database
   'live',jsonb_build_object(
    'photoMeta',exists(select 1 from public.dir_place_media m where m.place_id=p.id and m.kind='photo' and m.status='active' and m.origin='user'),
    'reviews',exists(select 1 from public.dir_reviews r where r.place_id=p.id and r.moderation_status='published'),
    'prices',p.vertical_id='fuel' or exists(select 1 from public.price_observations o where o.place_id=p.id and o.moderation_status='published'),
    'reservation',exists(select 1 from public.dir_reservation_settings s where s.place_id=p.id and s.enabled),
    'brand',exists(select 1 from public.dir_place_brands pb join public.dir_brands b on b.id=pb.brand_id where pb.place_id=p.id and b.status='active'),
    'menu',exists(select 1 from public.pro_menu_settings s where s.place_id=p.id) and exists(select 1 from public.pro_menu_items i where i.place_id=p.id and i.status='published'))))) into res
 from public.dir_places p cross join lateral(select public.dir_place_public(p.slug) place offset 0) v
 where p.slug=any(p_slugs) and p.status='published' and v.place is not null;
 return jsonb_build_object('places',coalesce(res,'[]'));
end $$;
revoke all on function public.dir_sync_pages(text[]) from public,anon,authenticated;
grant execute on function public.dir_sync_pages(text[]) to service_role;

commit;
