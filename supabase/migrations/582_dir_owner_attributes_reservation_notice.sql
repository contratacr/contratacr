-- 582 (directory, 2026-11-28, Yelp parity rows Y35/Y40): the owner sets the yes/no facts of a place («Comodidades y
-- más») and hears in the app about a new table reservation or waitlist entry.
-- * dir_verticals.attribute_keys gains the keys the community questions use (548, dir_attr_question_keys) so that the
--   place's own value can be stored; SINPE Móvil lives in paymentMethods (dir_attr_known), so that key is added too.
-- * dir_owner_place_attributes_read(actor, member, place): {revision, vertical, keys, values:{key:bool|null}}.
-- * dir_owner_place_attributes_write(actor, member, {actionId, placeId, revision, attributes:{key:true|false|null}}):
--   only the keys of the section; null removes the place's value (the community answer can show again). Goes through
--   dir_place_mutate with the 'owner' source: CAS by revision (40001), idempotent actionId, history and provenance.
--   The place's value always wins over the community answers (548 rule).
-- * notifications_type_check gains dir_reservation_received (in-app only, push suppressed by the route).
begin;

do $$declare v record;k text;
begin
 for v in select id,attribute_keys from public.dir_verticals loop
  foreach k in array public.dir_attr_question_keys(v.id) loop
   k:=case when k='sinpe' then 'paymentMethods' else k end;
   if not k=any(v.attribute_keys) then update public.dir_verticals set attribute_keys=attribute_keys||array[k] where id=v.id;v.attribute_keys:=v.attribute_keys||array[k];end if;
  end loop;
 end loop;
end $$;

create or replace function public.dir_owner_place_attributes_read(p_actor uuid,p_member uuid,p_place uuid) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;keys text[];
begin
 p:=public.dir_tool_authorize(p_actor,p_member,p_place,'read');
 keys:=public.dir_attr_question_keys(p.vertical_id);
 return jsonb_build_object('placeId',p.id,'revision',p.revision,'vertical',p.vertical_id,'keys',to_jsonb(keys),
  'values',coalesce((select jsonb_object_agg(k,case
    when k='sinpe' then case when jsonb_typeof(p.attributes->'paymentMethods')='array' then to_jsonb((p.attributes->'paymentMethods') ? 'sinpe') else 'null'::jsonb end
    when jsonb_typeof(p.attributes->k)='boolean' then p.attributes->k else 'null'::jsonb end) from unnest(keys) k),'{}'));
end $$;

create or replace function public.dir_owner_place_attributes_write(p_actor uuid,p_member uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;pid uuid;aid uuid;keys text[];a jsonb;e record;pm jsonb;r jsonb;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or jsonb_typeof(p_input->'revision')<>'number' or jsonb_typeof(p_input->'attributes')<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) x where x not in('actionId','placeId','revision','attributes')) then
  raise exception 'Invalid attributes' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');pid:=public.dir_try_uuid(p_input->>'placeId');
 if aid is null or pid is null or p_input->'attributes'='{}'::jsonb then raise exception 'Invalid attributes' using errcode='22023';end if;
 p:=public.dir_tool_authorize(p_actor,p_member,pid,'listing.publish');
 if p.status not in('published','draft','hidden') then raise exception 'Place cannot be edited' using errcode='42501',hint='dir_tool_not_manager';end if;
 keys:=public.dir_attr_question_keys(p.vertical_id);a:=coalesce(p.attributes,'{}');
 for e in select key,value from jsonb_each(p_input->'attributes') loop
  if not e.key=any(keys) or jsonb_typeof(e.value) not in('boolean','null') then raise exception 'Invalid attributes' using errcode='22023';end if;
  if e.key='sinpe' then
   pm:=coalesce(case when jsonb_typeof(a->'paymentMethods')='array' then a->'paymentMethods' end,'[]');
   pm:=coalesce((select jsonb_agg(x) from jsonb_array_elements(pm) x where x<>'"sinpe"'),'[]');
   if e.value='true'::jsonb then pm:=pm||'["sinpe"]'::jsonb;end if;
   -- null: no statement about SINPE (the key disappears when no other method is listed).
   if jsonb_typeof(e.value)='null' and jsonb_array_length(pm)=0 then a:=a-'paymentMethods';else a:=jsonb_set(a,'{paymentMethods}',pm);end if;
  elsif jsonb_typeof(e.value)='null' then a:=a-e.key;
  else a:=jsonb_set(a,array[e.key],e.value);end if;
 end loop;
 r:=public.dir_place_mutate(p_actor,jsonb_build_object('action','update','actionId',aid,'placeId',pid,'revision',p_input->'revision',
  'source',jsonb_build_object('id','owner'),'place',jsonb_build_object('attributes',a)));
 return jsonb_build_object('placeId',pid,'revision',r->'revision');
end $$;

do $$declare f text;begin
 for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in('dir_owner_place_attributes_read','dir_owner_place_attributes_write') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;

do $$declare def text;
begin
 select pg_get_constraintdef(oid) into def from pg_constraint where conname='notifications_type_check' and conrelid='public.notifications'::regclass;
 if def is null then raise exception 'notifications_type_check not found';end if;
 if position('dir_reservation_received' in def)>0 then return;end if;
 alter table public.notifications drop constraint notifications_type_check;
 execute 'alter table public.notifications add constraint notifications_type_check check ((('||regexp_replace(def,'^CHECK \((.*)\)$','\1')
  ||') OR (type = ANY (ARRAY[''dir_reservation_received''::text]))))';
end $$;
notify pgrst,'reload schema';
commit;
