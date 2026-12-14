-- 770: lean directory writes (owner 2026-12-14: test keeps a ~300 place sample, prod stays on the Supabase Free plan).
-- dir_place_mutate gains p_input.lean=true, honored ONLY for the system importer actor (c0a7f0e5-…-000000000536, the
-- one scripts/directory/* use). A lean call:
--  * still checks revision (CAS) and writes dir_places / dir_place_hours and dir_field_provenance (functions read it:
--    dir_import_ref_place dedupe by source_ref, dir_place_public sources, dir_place_hours_source, dir_field_independent,
--    dir_listed_email_eligible, dir_import_field_is_ours),
--  * does NOT write the receipt (dir_place_actions) nor the before/after snapshots (dir_place_history); it returns them in
--    result.audit so the importer appends them to a gzip JSONL audit file (local archive + R2 dir-archive/).
-- Without lean (owners, staff, claims, every app route) nothing changes. Same body as 270 otherwise; grants are kept.
begin;
create or replace function public.dir_place_mutate(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare act text:=p_input->>'action';aid uuid;pid uuid;rev integer;receipt public.dir_place_actions;p public.dir_places;before jsonb;after jsonb;
 pl jsonb:=coalesce(p_input->'place','{}');src text:=coalesce(p_input#>>'{source,id}','contratacr');sref text:=nullif(btrim(coalesce(p_input#>>'{source,ref}','')),'');
 obs timestamptz;fields text[]:='{}';result jsonb;ds public.dir_data_sources;new_status text;lvl text;h jsonb;v public.dir_verticals;
 -- Lean (migration 770): only the system importer actor; skips the receipt and the history snapshots (the importer
 -- archives them as JSONL), keeps provenance (dedupe by source_ref, email/hours source and owner protection read it).
 lean boolean:=coalesce(p_input->>'lean','')='true' and p_actor='c0a7f0e5-0000-4000-8000-000000000536'::uuid;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or act is null or act not in('create','update','status','hours','verify') or jsonb_typeof(p_input->'revision')<>'number' or jsonb_typeof(pl)<>'object' then
  raise exception 'Invalid place action' using errcode='22023';end if;
 begin aid:=(p_input->>'actionId')::uuid;pid:=(p_input->>'placeId')::uuid;rev:=(p_input->>'revision')::integer;
  obs:=(p_input#>>'{source,observedAt}')::timestamptz;
 exception when others then raise exception 'Invalid place action' using errcode='22023';end;
 if aid is null or pid is null or rev<0 then raise exception 'Invalid place action' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-place:'||pid::text,0));
 select * into receipt from public.dir_place_actions where actor_id=p_actor and action_id=aid;
 if found then if receipt.input is distinct from p_input then raise exception 'Action id reused' using errcode='22023';end if;return receipt.result;end if;
 select * into ds from public.dir_data_sources where id=src and active;
 if not found then raise exception 'Unknown data source' using errcode='22023';end if;
 select * into p from public.dir_places where id=pid for update;
 if act='create' then
  if found or rev<>0 then raise exception 'Place changed' using errcode='40001';end if;
 else
  if not found then raise exception 'Place not found' using errcode='P0002';end if;
  if p.revision<>rev then raise exception 'Place changed' using errcode='40001';end if;
  before:=public.dir_place_snapshot(pid);
 end if;

 if act in('create','update') then
  if act='create' then
   select * into v from public.dir_verticals where id=pl->>'vertical' and active;
   if not found then raise exception 'Unknown vertical' using errcode='22023';end if;
   p.id:=pid;p.vertical_id:=v.id;p.slug:=pl->>'slug';p.country_code:=coalesce(pl->>'countryCode','CR');p.currency:=coalesce(pl->>'currency','CRC');
   p.attributes:='{}';p.status:='draft';p.revision:=0;
   lvl:=coalesce(p_input->>'verificationLevel','unverified');
   if lvl not in('unverified','imported') or (lvl='imported' and ds.kind not in('osm','official','partner')) then raise exception 'Invalid verification level' using errcode='22023';end if;
   p.verification_level:=lvl;fields:=array['name','vertical'];
  elsif pl ? 'vertical' and pl->>'vertical' is distinct from p.vertical_id then
   raise exception 'The vertical of a place cannot change' using errcode='22023';
  end if;
  if pl ? 'name' then p.name:=btrim(pl->>'name');if act='update' then fields:=fields||'name'::text;end if;end if;
  if pl ? 'slug' and act='update' then p.slug:=pl->>'slug';end if;
  if pl ?| array['addressLine','locality'] then p.address_line:=public.dir_text(pl,'addressLine',p.address_line);p.locality:=public.dir_text(pl,'locality',p.locality);fields:=fields||'address'::text;end if;
  if pl ?| array['adminArea1','adminArea2','adminArea3'] then p.admin_area_1:=public.dir_text(pl,'adminArea1',p.admin_area_1);p.admin_area_2:=public.dir_text(pl,'adminArea2',p.admin_area_2);p.admin_area_3:=public.dir_text(pl,'adminArea3',p.admin_area_3);fields:=fields||'admin_areas'::text;end if;
  if pl ?| array['lat','lng','locationPrecision'] then
   if (pl ? 'lat' and jsonb_typeof(pl->'lat') not in('number','null')) or (pl ? 'lng' and jsonb_typeof(pl->'lng') not in('number','null')) then raise exception 'Invalid coordinates' using errcode='22023';end if;
   if pl ? 'lat' then p.lat:=(pl->>'lat')::numeric;end if;if pl ? 'lng' then p.lng:=(pl->>'lng')::numeric;end if;
   p.location_precision:=coalesce(pl->>'locationPrecision',case when p.lat is null then 'unknown' else coalesce(nullif(p.location_precision,'unknown'),'exact') end);
   if p.location_precision not in('exact','street','locality','area','unknown') or (p.lat is null)<>(p.location_precision='unknown') then raise exception 'Invalid location precision' using errcode='22023';end if;
   if p.country_code='CR' and p.lat is not null and not(p.lat between 5.0 and 11.5 and p.lng between -87.5 and -82.5) then raise exception 'Coordinates outside the country' using errcode='22023';end if;
   fields:=fields||'location'::text;
  end if;
  if pl ? 'phone' then
   if not ds.allows_phone and jsonb_typeof(pl->'phone')='string' then raise exception 'This source does not allow phone numbers' using errcode='22023';end if;
   p.phone:=public.dir_text(pl,'phone',p.phone);fields:=fields||'phone'::text;end if;
  if pl ? 'website' then p.website:=public.dir_text(pl,'website',p.website);fields:=fields||'website'::text;end if;
  if pl ? 'email' then p.email:=lower(public.dir_text(pl,'email',p.email));fields:=fields||'email'::text;end if;
  if pl ? 'attributes' then
   if not public.dir_attributes_ok(p.vertical_id,pl->'attributes') then raise exception 'Invalid attributes for this vertical' using errcode='22023';end if;
   p.attributes:=pl->'attributes';fields:=fields||'attributes'::text;end if;
  if p.name is null then raise exception 'Name required' using errcode='22023';end if;
  if act='create' then
   insert into public.dir_places(id,slug,vertical_id,name,country_code,currency,admin_area_1,admin_area_2,admin_area_3,locality,address_line,lat,lng,location_precision,phone,website,email,attributes,status,verification_level)
   values(p.id,p.slug,p.vertical_id,p.name,p.country_code,p.currency,p.admin_area_1,p.admin_area_2,p.admin_area_3,p.locality,p.address_line,p.lat,p.lng,coalesce(p.location_precision,'unknown'),p.phone,p.website,p.email,p.attributes,'draft',p.verification_level) returning * into p;
  else
   if cardinality(fields)=0 and not(pl ? 'slug') then raise exception 'Nothing to change' using errcode='22023';end if;
   update public.dir_places set slug=p.slug,name=p.name,admin_area_1=p.admin_area_1,admin_area_2=p.admin_area_2,admin_area_3=p.admin_area_3,locality=p.locality,address_line=p.address_line,
    lat=p.lat,lng=p.lng,location_precision=p.location_precision,phone=p.phone,website=p.website,email=p.email,attributes=p.attributes,revision=revision+1,updated_at=clock_timestamp() where id=pid returning * into p;
  end if;
 elsif act='status' then
  new_status:=p_input->>'status';
  if new_status is null or new_status not in('draft','published','hidden','closed_permanently','removed') or new_status=p.status then raise exception 'Invalid status' using errcode='22023';end if;
  -- 'removed' (removal request or abuse) is terminal for publication: it may only be kept hidden afterwards.
  if p.status='removed' and new_status<>'hidden' then raise exception 'A removed place cannot be published again' using errcode='22023',hint='dir_place_removed';end if;
  update public.dir_places set status=new_status,revision=revision+1,updated_at=clock_timestamp() where id=pid returning * into p;fields:=array['status'];
 elsif act='hours' then
  if jsonb_typeof(p_input->'hours')<>'array' or jsonb_array_length(p_input->'hours')>28 then raise exception 'Invalid hours' using errcode='22023';end if;
  delete from public.dir_place_hours where place_id=pid;
  begin
   insert into public.dir_place_hours(place_id,weekday,seq,opens,closes)
   select pid,(x->>'weekday')::smallint,(row_number() over(partition by x->>'weekday' order by x->>'opens')-1)::smallint,(x->>'opens')::time,(x->>'closes')::time from jsonb_array_elements(p_input->'hours') x;
  exception when others then raise exception 'Invalid hours' using errcode='22023';end;
  update public.dir_places set revision=revision+1,updated_at=clock_timestamp() where id=pid returning * into p;fields:=array['hours'];
 else
  lvl:=p_input->>'verificationLevel';
  if lvl is null or lvl not in('unverified','imported','claimed','verified','license_verified') or lvl=p.verification_level or ds.kind<>'staff' then raise exception 'Invalid verification change' using errcode='22023';end if;
  update public.dir_places set verification_level=lvl,revision=revision+1,updated_at=clock_timestamp() where id=pid returning * into p;fields:=array['verification'];
 end if;

 insert into public.dir_field_provenance(place_id,field,source_id,source_ref,observed_at,action_id) select pid,f,src,sref,obs,aid from unnest(fields) f;
 after:=public.dir_place_snapshot(pid);
 result:=jsonb_build_object('action',act,'placeId',pid,'slug',p.slug,'revision',p.revision,'status',p.status,'verificationLevel',p.verification_level);
 if lean then return result||jsonb_build_object('lean',true,'audit',jsonb_build_object('before',before,'after',after));end if;
 insert into public.dir_place_history(place_id,action_id,actor_id,action,revision,before,after) values(pid,aid,p_actor,act,p.revision,before,after);
 insert into public.dir_place_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

notify pgrst,'reload schema';
commit;
