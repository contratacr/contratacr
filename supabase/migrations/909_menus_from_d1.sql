-- 909 (2026-12-26): what D1 needs to save the menu of a business first and repeat it here (docs/infra/menu-primero-d1.md, escrituras-d1.md). Needs 280, 812, 813 and 904.
--  1. The copy of the menus also carries the revision of the settings, of each section and of each dish, how many times the menu changed, and where a dish came from. The copy of
--     `ficha` is compared whole again.
--  2. apply_pro_menu_settings, apply_pro_menu_sections and apply_pro_menu_items, for area_apply: each row as its manager left it. Whether that person may is asked again here, to the
--     same function as always (pro_menu_authorize, 280). The higher revision stays: what arrives late or twice changes nothing. Nothing that was archived comes back, nothing is
--     deleted, and nothing goes to another place. Each change leaves its line in pro_menu_history; several quick ones on the same dish may arrive as one.
-- AFTER the code that knows it is published: the earlier one stops copying `ficha` when it sees columns that it does not know, and the pages ask this database meanwhile. And after 0047 of D1.
-- Nothing calls the new functions while PLACE_D1_WRITE is off. No table changes. Service role only. Undo: docs/infra/rollback/909_menus_from_d1.sql.
begin;
set local lock_timeout='5s';

update public.area_sync_tables set cols=cols||'{revision,menu_version}'::text[] where tbl='pro_menu_settings';
update public.area_sync_tables set cols=cols||'{revision}'::text[] where tbl='pro_menu_sections';
update public.area_sync_tables set cols=cols||'{revision,origin}'::text[] where tbl='pro_menu_items';
update public.area_sync_state set read_at=null where area='ficha';
-- The one that looks at the columns, as in 812 and 813.
do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where tbl in('pro_menu_settings','pro_menu_sections','pro_menu_items') loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  execute format('drop trigger area_sync_note_update on public.%I',t.tbl);
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
 end loop;
end $$;

-- Whether whoever made the change (`carried`) manages this menu now. One menu at a time, as in pro_menu_mutate.
create function public.pro_menu_change_allowed(p_place uuid,p_carried jsonb) returns boolean language plpgsql set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('pro-menu:'||p_place::text,0));
 perform public.pro_menu_authorize((p_carried->>'actor')::uuid,null,p_place,'menu.write');
 return exists(select 1 from public.profiles where id=(p_carried->>'actor')::uuid);
exception when insufficient_privilege or no_data_found or invalid_parameter_value then return false;
end $$;
create function public.pro_menu_change_noted(p_place uuid,p_carried jsonb,p_action text,p_entity text,p_id uuid,p_before jsonb,p_after jsonb) returns void language sql set search_path=public,pg_temp as $$
 insert into public.pro_menu_history(place_id,action_id,actor_id,member_id,action,entity,entity_id,before,after)
 values(p_place,(p_carried->>'id')::uuid,(p_carried->>'actor')::uuid,null,p_action,p_entity,p_id,p_before,p_after) $$;

create function public.apply_pro_menu_settings(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare place uuid:=(p_key->>0)::uuid;d jsonb:=p_row->'carried';s public.pro_menu_settings;n public.pro_menu_settings;had boolean;before jsonb;
begin
 if p_row is null then return jsonb_build_array(place)::text;end if;
 if not public.pro_menu_change_allowed(place,d) then
  if exists(select 1 from public.pro_menu_settings where place_id=place) then return jsonb_build_array(place)::text;end if;
  raise exception 'Refused' using errcode='23514';
 end if;
 select * into s from public.pro_menu_settings where place_id=place for update;had:=found;
 n:=jsonb_populate_record(s,p_row-'carried'-'updated_at');n.place_id:=place;n.updated_at:=clock_timestamp();
 if not had then
  n.created_at:=clock_timestamp();insert into public.pro_menu_settings select n.*;
 elsif n.menu_version>s.menu_version or n.revision>s.revision then
  before:=public.pro_menu_settings_json(s);
  -- How it charges only changes with its own revision.
  if n.revision<=s.revision then n.revision:=s.revision;n.prices_include_iva:=s.prices_include_iva;n.prices_include_service:=s.prices_include_service;n.service_charge:=s.service_charge;n.iva_bps:=s.iva_bps;n.service_bps:=s.service_bps;end if;
  update public.pro_menu_settings set prices_include_iva=n.prices_include_iva,prices_include_service=n.prices_include_service,service_charge=n.service_charge,iva_bps=n.iva_bps,service_bps=n.service_bps,
   revision=n.revision,menu_version=greatest(n.menu_version,s.menu_version),updated_at=n.updated_at where place_id=place;
 else return jsonb_build_array(place)::text;end if;
 if d->>'action'='settings' then perform public.pro_menu_change_noted(place,d,'settings','settings',null,before,public.pro_menu_settings_json(n));end if;
 return jsonb_build_array(place)::text;
end $$;

create function public.apply_pro_menu_sections(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare item uuid:=(p_key->>0)::uuid;place uuid:=(p_row->>'place_id')::uuid;d jsonb:=p_row->'carried';c public.pro_menu_sections;n public.pro_menu_sections;had boolean;allowed boolean;
begin
 if p_row is null then return jsonb_build_array(item)::text;end if;
 allowed:=public.pro_menu_change_allowed(place,d);
 select * into c from public.pro_menu_sections where id=item for update;had:=found;
 n:=jsonb_populate_record(c,p_row-'carried');n.id:=item;n.updated_at:=clock_timestamp();
 if had then
  if allowed and c.place_id=place and c.status='active' and n.revision>c.revision then
   begin
    update public.pro_menu_sections set name_es=n.name_es,name_en=n.name_en,description_es=n.description_es,description_en=n.description_en,sort=n.sort,status=n.status,revision=n.revision,updated_at=n.updated_at where id=item;
    perform public.pro_menu_change_noted(place,d,case when n.status='archived' then 'section_archive' when d->>'action'='sections_reorder' then 'sections_reorder' else 'section_update' end,'section',item,to_jsonb(c),to_jsonb(n));
   exception when integrity_constraint_violation then null;-- it stays as it was
   end;
  end if;
 else
  if not allowed or (n.status='active' and (select count(*) from public.pro_menu_sections where place_id=place and status='active')>=40) then raise exception 'Refused' using errcode='23514';end if;
  n.created_at:=least(n.created_at,clock_timestamp());insert into public.pro_menu_sections select n.*;
  perform public.pro_menu_change_noted(place,d,'section_create','section',item,null,to_jsonb(n));
 end if;
 return jsonb_build_array(item)::text;
end $$;

create function public.apply_pro_menu_items(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare item uuid:=(p_key->>0)::uuid;d jsonb:=p_row->'carried';c public.pro_menu_sections;i public.pro_menu_items;n public.pro_menu_items;had boolean;allowed boolean;
begin
 if p_row is null then return jsonb_build_array(item)::text;end if;
 select * into c from public.pro_menu_sections where id=(p_row->>'section_id')::uuid;
 if not found then raise exception 'The section has not arrived yet' using errcode='55000';end if;
 allowed:=public.pro_menu_change_allowed(c.place_id,d);
 select * into i from public.pro_menu_items where id=item for update;had:=found;
 n:=jsonb_populate_record(i,p_row-'carried'-'origin'-'dietary');n.id:=item;n.place_id:=c.place_id;n.updated_at:=clock_timestamp();
 n.dietary:=array(select jsonb_array_elements_text(case when jsonb_typeof(p_row->'dietary')='array' then p_row->'dietary' else '[]' end));
 if had then
  if allowed and i.place_id=c.place_id and i.status<>'archived' and n.revision>i.revision then
   begin
    update public.pro_menu_items set section_id=n.section_id,name_es=n.name_es,name_en=n.name_en,description_es=n.description_es,description_en=n.description_en,price_minor=n.price_minor,dietary=n.dietary,
     availability=n.availability,available_from=n.available_from,available_until=n.available_until,photo_url=n.photo_url,photo_alt_es=n.photo_alt_es,photo_alt_en=n.photo_alt_en,sort=n.sort,status=n.status,
     revision=n.revision,updated_at=n.updated_at where id=item;
    perform public.pro_menu_change_noted(c.place_id,d,case when n.status='archived' then 'item_archive' when d->>'action' in('items_reorder','items_publish') then d->>'action' else 'item_update' end,'item',item,to_jsonb(i),to_jsonb(n));
   exception when integrity_constraint_violation then null;-- it stays as it was
   end;
  end if;
 else
  if not allowed or (n.status<>'archived' and (select count(*) from public.pro_menu_items where place_id=c.place_id and status<>'archived')>=300) then raise exception 'Refused' using errcode='23514';end if;
  n.origin:='manual';n.created_at:=least(n.created_at,clock_timestamp());insert into public.pro_menu_items select n.*;
  perform public.pro_menu_change_noted(c.place_id,d,'item_create','item',item,null,to_jsonb(n));
 end if;
 return jsonb_build_array(item)::text;
end $$;

do $$ declare f text;begin
 foreach f in array array['pro_menu_change_allowed(uuid,jsonb)','pro_menu_change_noted(uuid,jsonb,text,text,uuid,jsonb,jsonb)','apply_pro_menu_settings(jsonb,jsonb)','apply_pro_menu_sections(jsonb,jsonb)','apply_pro_menu_items(jsonb,jsonb)'] loop
  execute format('revoke all on function public.%s from public,anon,authenticated;grant execute on function public.%s to service_role',f,f);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
