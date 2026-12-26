-- 910 (2026-12-26): what D1 needs to save an offer of a business first and repeat it here (docs/infra/lo-del-dueno-primero-d1.md, escrituras-d1.md). Needs 282, 603, 813, 904 and 909.
--  place_change_allowed: whether whoever made the change manages the business now. The same function as always decides (dir_tool_authorize, 282).
--  apply_dir_place_offers, for area_apply: a new offer, or one that ended. The rules are those of dir_owner_offer_write (603): text, dates and five in force. What it says never changes
--   once it is here, and one that ended does not come back. Received twice, it is done once.
-- Nothing calls them while PLACE_D1_WRITE or `offers` of `ficha` in D1 are off. No table changes. Service role only. Undo: docs/infra/rollback/910_offers_from_d1.sql.
begin;
set local lock_timeout='5s';

create function public.place_change_allowed(p_place uuid,p_carried jsonb) returns boolean language plpgsql stable set search_path=public,pg_temp as $$
begin
 perform public.dir_tool_authorize((p_carried->>'actor')::uuid,null,p_place,'listing.publish');
 return exists(select 1 from public.profiles where id=(p_carried->>'actor')::uuid);
exception when insufficient_privilege or no_data_found or invalid_parameter_value then return false;
end $$;

create function public.apply_dir_place_offers(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare offer uuid:=(p_key->>0)::uuid;place uuid:=(p_row->>'place_id')::uuid;o public.dir_place_offers;made timestamptz;day date;s date;e date;allowed boolean;
begin
 if p_row is null then return jsonb_build_array(offer)::text;end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-offers:'||place::text,0));
 allowed:=public.place_change_allowed(place,p_row->'carried');
 select * into o from public.dir_place_offers where id=offer for update;
 if found then
  if allowed and o.place_id=place and o.status='active' and p_row->>'status'='ended' then update public.dir_place_offers set status='ended',ended_at=clock_timestamp() where id=offer;end if;
  return jsonb_build_array(offer)::text;
 end if;
 -- The dates are those of the day when it was written.
 made:=least((p_row->>'created_at')::timestamptz,clock_timestamp());day:=(made at time zone 'America/Costa_Rica')::date;s:=(p_row->>'starts_on')::date;e:=(p_row->>'ends_on')::date;
 if not allowed or coalesce(p_row->>'status','') not in('active','ended') or not public.dir_place_text_ok(p_row->>'title',80) or length(btrim(p_row->>'title'))<3 or not public.dir_place_text_ok(p_row->>'terms',500)
  or not coalesce(e>=s and e>=day and e<=s+366 and s<=day+180,false)
  or (p_row->>'status'='active' and (select count(*) from public.dir_place_offers where place_id=place and status='active' and ends_on>=public.dir_cr_today())>=5) then raise exception 'Refused' using errcode='23514';end if;
 insert into public.dir_place_offers(id,place_id,title,terms,starts_on,ends_on,on_checkin,status,created_by,created_at,ended_at)
  values(offer,place,btrim(p_row->>'title'),btrim(p_row->>'terms'),s,e,(p_row->>'on_checkin')::boolean,p_row->>'status',(p_row->'carried'->>'actor')::uuid,made,case when p_row->>'status'='ended' then clock_timestamp() end);
 return jsonb_build_array(offer)::text;
end $$;

do $$ declare f text;begin
 foreach f in array array['place_change_allowed(uuid,jsonb)','apply_dir_place_offers(jsonb,jsonb)'] loop
  execute format('revoke all on function public.%s from public,anon,authenticated;grant execute on function public.%s to service_role',f,f);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
