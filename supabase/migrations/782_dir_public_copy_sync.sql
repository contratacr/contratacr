-- 782 (directory, 2026-12-22): what the copy of the public directory in Cloudflare D1 needs from this database
-- (docs/infra/directorio-d1.md). Nothing here is read by a visitor and nothing changes for the current readers.
--  1. dir_sync_log: one short row per change of a place or of anything its public card shows (hours, photos, contact link,
--     owner, offers, reservations, menu). Written by triggers, so every path counts: panel, owner, importers, plain SQL.
--     Only written while somebody reads it (dir_sync_state): without a reader for two days the triggers write nothing.
--  2. dir_sync_changes / dir_sync_slugs / dir_sync_places: small reads for the copy. dir_sync_places returns ONLY what
--     dir_search already shows (no email, licence number, website address, notes or people; published places only).
-- Service role only. Undo: drop the triggers, functions and two tables named dir_sync_*.
begin;

create table public.dir_sync_state(
 one boolean primary key default true check(one),
 read_at timestamptz);
insert into public.dir_sync_state(one) values(true);
create table public.dir_sync_log(
 id bigint generated always as identity primary key,
 slug text not null,
 gone boolean not null default false);
alter table public.dir_sync_state enable row level security;
alter table public.dir_sync_log enable row level security;
revoke all on public.dir_sync_state,public.dir_sync_log from public,anon,authenticated;
grant select,insert,update,delete on public.dir_sync_state,public.dir_sync_log to service_role;

create or replace function public.dir_sync_active() returns boolean language sql stable set search_path=public,pg_temp as $$
 select exists(select 1 from public.dir_sync_state where read_at>clock_timestamp()-interval '2 days') $$;

-- Append only (no unique key): two transactions never wait for each other here.
create or replace function public.dir_sync_note_place() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.dir_sync_active() then return null;end if;
 if tg_op='INSERT' then
  insert into public.dir_sync_log(slug,gone) select n.slug,false from new_rows n where n.status='published';
 elsif tg_op='DELETE' then
  insert into public.dir_sync_log(slug,gone) select o.slug,true from old_rows o where o.status='published';
 else
  insert into public.dir_sync_log(slug,gone)
   select n.slug,n.status<>'published' from new_rows n join old_rows o on o.id=n.id where n.status='published' or o.status='published'
   union all select o.slug,true from new_rows n join old_rows o on o.id=n.id where o.slug<>n.slug and o.status='published';
 end if;
 return null;
end $$;
create or replace function public.dir_sync_note_child() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.dir_sync_active() then return null;end if;
 if tg_op='DELETE' then
  insert into public.dir_sync_log(slug) select p.slug from public.dir_places p where p.status='published' and p.id in(select o.place_id from old_rows o);
 else
  insert into public.dir_sync_log(slug) select p.slug from public.dir_places p where p.status='published' and p.id in(select n.place_id from new_rows n);
 end if;
 return null;
end $$;
create or replace function public.dir_sync_note_vertical() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.dir_sync_active() then
  insert into public.dir_sync_log(slug) select p.slug from public.dir_places p where p.status='published' and p.vertical_id=new.id;
 end if;
 return null;
end $$;
revoke all on function public.dir_sync_active(),public.dir_sync_note_place(),public.dir_sync_note_child(),public.dir_sync_note_vertical() from public,anon,authenticated;

create trigger dir_sync_ins after insert on public.dir_places referencing new table as new_rows for each statement execute function public.dir_sync_note_place();
create trigger dir_sync_upd after update on public.dir_places referencing old table as old_rows new table as new_rows for each statement execute function public.dir_sync_note_place();
create trigger dir_sync_del after delete on public.dir_places referencing old table as old_rows for each statement execute function public.dir_sync_note_place();
do $$ declare t text;begin
 foreach t in array array['dir_place_hours','dir_place_media','dir_place_order_links','dir_place_managers','dir_place_offers','dir_reservation_settings',
  'dir_moderation_log','pro_menu_items','pro_menu_sections','pro_menu_settings'] loop
  execute format('create trigger dir_sync_ins after insert on public.%I referencing new table as new_rows for each statement execute function public.dir_sync_note_child()',t);
  -- The moderation log is immutable: insert only.
  if t<>'dir_moderation_log' then
   execute format('create trigger dir_sync_upd after update on public.%I referencing old table as old_rows new table as new_rows for each statement execute function public.dir_sync_note_child()',t);
   execute format('create trigger dir_sync_del after delete on public.%I referencing old table as old_rows for each statement execute function public.dir_sync_note_child()',t);
  end if;
 end loop;
end $$;
create trigger dir_sync_upd after update on public.dir_verticals for each row when(old.* is distinct from new.*) execute function public.dir_sync_note_vertical();

-- Next changes, the removals first; p_done = the ids already copied (deleted here). `gap`: the log was not being written
-- until now (first call, or nobody read it for two days): the copy must be compared from the start.
create or replace function public.dir_sync_changes(p_done bigint[] default '{}',p_limit integer default 1000) returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare gap boolean;res jsonb;
begin
 if cardinality(p_done)>5000 or p_limit not between 1 and 2000 then raise exception 'Invalid sync request' using errcode='22023';end if;
 if cardinality(p_done)>0 then delete from public.dir_sync_log where id=any(p_done);end if;
 gap:=not public.dir_sync_active();
 update public.dir_sync_state set read_at=clock_timestamp() where read_at is null or read_at<clock_timestamp()-interval '10 minutes';
 select coalesce(jsonb_agg(jsonb_build_array(x.id,x.slug,x.gone)),'[]') into res from(select l.id,l.slug,l.gone from public.dir_sync_log l order by l.gone desc,l.id limit p_limit) x;
 return jsonb_build_object('gap',gap,'rows',res);
end $$;

-- The public places in small pages by primary key: slug and time of the last edit, to compare with the copy.
create or replace function public.dir_sync_slugs(p_after uuid default null,p_limit integer default 1000) returns jsonb
language sql stable set search_path=public,pg_temp as $$
 with x as(select p.id,p.slug,floor(extract(epoch from p.updated_at)*1000)::bigint ms
  from public.dir_places p join public.dir_verticals v on v.id=p.vertical_id
  where (p_after is null or p.id>p_after) and p.status='published' and v.active and (not v.requires_license or p.verification_level='license_verified')
  order by p.id limit least(greatest(coalesce(p_limit,1000),1),2000))
 select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_array(x.slug,x.ms)) from x),'[]'),
  'next',case when (select count(*) from x)=least(greatest(coalesce(p_limit,1000),1),2000) then (select x.id from x order by x.id desc limit 1) end) $$;

-- The public data of up to 200 places. A slug that is missing in the answer is not public (any more).
create or replace function public.dir_sync_places(p_slugs text[]) returns jsonb
language plpgsql stable set search_path=public,pg_temp as $$
declare res jsonb;ids uuid[];menus boolean;
begin
 if p_slugs is null or cardinality(p_slugs)>200 then raise exception 'Invalid sync request' using errcode='22023';end if;
 select array_agg(p.id) into ids from public.dir_places p where p.slug=any(p_slugs) and p.status='published';
 -- The menu price of a section is one read of all its menus: only when one of these places has a menu.
 menus:=exists(select 1 from public.pro_menu_items i where i.place_id=any(ids));
 with prices as(
  select x.place_id,x.price,x.info from public.dir_search_place_prices(case when menus then 'restaurantes' end,null) x
  union all select x.place_id,x.price,x.info from public.dir_search_place_prices(case when menus then 'cafes' end,null) x)
 select jsonb_agg(jsonb_build_object('slug',p.slug,'name',p.name,
   'vertical',jsonb_build_object('id',v.id,'nameEs',v.name_es,'nameEn',v.name_en,'pathEs',v.path_es,'pathEn',v.path_en),
   'address',jsonb_build_object('adminArea1',p.admin_area_1,'adminArea2',p.admin_area_2,'adminArea3',p.admin_area_3,'locality',p.locality,'line',p.address_line),
   'phone',p.phone,'lat',p.lat,'lng',p.lng,'precision',p.location_precision,'ratingAvg',p.rating_avg,'ratingCount',p.rating_count,
   'level',p.verification_level,'attributes',p.attributes-'licenseNumber','createdAt',p.created_at,'updatedAt',p.updated_at,
   'hasWebsite',p.website is not null,
   'hasPhoto',exists(select 1 from public.dir_place_media m where m.place_id=p.id and m.status='active'),
   'hasContactLink',exists(select 1 from public.dir_place_order_links o where o.place_id=p.id and o.channel in('whatsapp','phone')),
   'ownerManaged',exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.role='owner' and m.status='active'),
   'teamAdded',p.id in(select l.place_id from public.dir_moderation_log l where l.kind='place' and l.decision='create' and l.place_id is not null),
   'reservations',p.claim_status='claimed' and public.dir_reservation_vertical_ok(p.vertical_id)
     and exists(select 1 from public.dir_reservation_settings rs where rs.place_id=p.id and rs.enabled),
   'offers',(select coalesce(jsonb_agg(distinct jsonb_build_array(o.starts_on,o.ends_on)),'[]') from public.dir_place_offers o where o.place_id=p.id and o.status='active'),
   'hours',(select coalesce(jsonb_agg(jsonb_build_array(h.weekday,extract(epoch from h.opens)::integer,extract(epoch from h.closes)::integer) order by h.weekday,h.seq),'[]')
     from public.dir_place_hours h where h.place_id=p.id),
   'menuPrice',pr.price,'menuInfo',pr.info)) into res
 from public.dir_places p join public.dir_verticals v on v.id=p.vertical_id left join prices pr on pr.place_id=p.id
 where p.id=any(ids) and v.active and (not v.requires_license or p.verification_level='license_verified');
 return jsonb_build_object('places',coalesce(res,'[]'),
  -- Section names decide which words of a search are only the name of a section (dir_search_candidates 544).
  'sectionNames',(select jsonb_agg(public.dir_normalize(x)) from public.dir_verticals v cross join lateral unnest(array[v.name_es,v.name_en]) x));
end $$;
revoke all on function public.dir_sync_changes(bigint[],integer),public.dir_sync_slugs(uuid,integer),public.dir_sync_places(text[]) from public,anon,authenticated;
grant execute on function public.dir_sync_changes(bigint[],integer),public.dir_sync_slugs(uuid,integer),public.dir_sync_places(text[]) to service_role;

commit;
