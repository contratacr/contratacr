-- 771: lean batch imports (owner 2026-12-14, docs/infra/directory-lean.md; follows 770). The batch import RPCs gain
-- p_input.lean=true, honored ONLY for the system importer actor (c0a7f0e5-…-000000000536, the one scripts/directory/*
-- use). A lean call:
--  * dir_import_stage / dir_import_extras_stage: no receipt in dir_place_actions (the batch row in dir_import_batches /
--    dir_import_extra_batches, unique per source+file+part, is what the scripts use to skip work already done);
--  * dir_import_commit / dir_import_extras_commit: every inner dir_place_mutate call is lean (770: place + provenance,
--    no receipt, no history), no commit receipt, and the batch's dir_import_rows / dir_import_extra_rows are DELETED
--    and returned (the batch row stays, with its status). result.audit = {calls:[{input,result,before,after}], rows:[…]};
--  * dir_import_reclassify: no receipt and no dir_place_history row; the before/after snapshots go to result.audit.calls.
-- The importer writes result.audit to a gzip JSONL file (local archive + R2 dir-archive/audit/). Without lean (or with
-- another actor) nothing changes. Bodies are those of 271/278 otherwise; grants are kept, plus DELETE on the two
-- import row tables for service_role (the lean commit runs as the caller).
begin;
create or replace function public.dir_import_stage(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;bid uuid;receipt public.dir_place_actions;ds public.dir_data_sources;r jsonb;n integer;st text;why text;dplace uuid;drow integer;
 nm text;nn text;v_lat numeric;v_lng numeric;ph text;ref text;prior public.dir_places;result jsonb;prec text;attrs jsonb;
 lean boolean:=coalesce(p_input->>'lean','')='true' and p_actor='c0a7f0e5-0000-4000-8000-000000000536'::uuid;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or jsonb_typeof(p_input->'rows')<>'array' or jsonb_array_length(p_input->'rows') not between 1 and 5000 then
  raise exception 'Invalid import batch' using errcode='22023';end if;
 begin aid:=(p_input->>'actionId')::uuid;bid:=(p_input->>'batchId')::uuid;exception when others then raise exception 'Invalid import batch' using errcode='22023';end;
 if aid is null or bid is null then raise exception 'Invalid import batch' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-import',0));
 select * into receipt from public.dir_place_actions where actor_id=p_actor and action_id=aid;
 if found then if receipt.input is distinct from p_input then raise exception 'Action id reused' using errcode='22023';end if;return receipt.result;end if;
 select * into ds from public.dir_data_sources where id=p_input->>'sourceId' and active and kind in('osm','official','partner');
 if not found then raise exception 'Unknown import source' using errcode='22023';end if;
 insert into public.dir_import_batches(id,source_id,file_name,file_sha256,part,row_count,created_by,action_id)
 values(bid,ds.id,p_input->>'fileName',p_input->>'fileSha256',coalesce((p_input->>'part')::integer,1),jsonb_array_length(p_input->'rows'),p_actor,aid);
 for r,n in select x,o::integer from jsonb_array_elements(p_input->'rows') with ordinality t(x,o) loop
  st:='staged';why:=null;dplace:=null;drow:=null;v_lat:=null;v_lng:=null;
  if jsonb_typeof(r)<>'object' then raise exception 'Invalid import row %',n using errcode='22023';end if;
  ref:=r->>'ref';nm:=btrim(coalesce(r->>'name',''));nn:=public.dir_normalize(nm);
  if ref is null or ref!~'^[A-Za-z0-9:/._-]{1,120}$' then raise exception 'Invalid source reference in row %',n using errcode='22023';end if;
  prec:=coalesce(r->>'locationPrecision','exact');
  if prec not in('exact','street','locality','area') then raise exception 'Invalid location precision in row %',n using errcode='22023';end if;
  ph:=case when ds.allows_phone and btrim(coalesce(r->>'phone',''))~'^\+?[0-9][0-9 ()-]{6,22}$' then btrim(r->>'phone') end;
  attrs:=case when jsonb_typeof(r->'attributes')='object' and r->'attributes'<>'{}'::jsonb and octet_length((r->'attributes')::text)<=2048
   and public.dir_attributes_ok(r->>'vertical',r->'attributes') then r->'attributes' end;
  if length(nm) not between 2 and 160 or nn='' then st:='rejected';why:='invalid_name';
  elsif not exists(select 1 from public.dir_verticals v where v.id=r->>'vertical' and v.active) then st:='rejected';why:='unknown_vertical';
  elsif jsonb_typeof(r->'lat')<>'number' or jsonb_typeof(r->'lng')<>'number' or abs((r->>'lat')::numeric)>90 or abs((r->>'lng')::numeric)>180 then st:='rejected';why:='invalid_location';
  else
   v_lat:=round((r->>'lat')::numeric,6);v_lng:=round((r->>'lng')::numeric,6);
   if not(v_lat between 5.0 and 11.5 and v_lng between -87.5 and -82.5) then st:='rejected';why:='outside_country';end if;
  end if;
  if st='staged' then
   prior:=public.dir_import_ref_place(ds.id,ref);
   if prior.id is not null and prior.status='removed' then st:='rejected';why:='removed_by_request';
   elsif prior.id is not null then st:='duplicate';why:='already_imported';dplace:=prior.id;
   elsif exists(select 1 from public.dir_import_rows x where x.batch_id=bid and x.source_ref=ref) then st:='duplicate';why:='same_ref_in_batch';
    drow:=(select min(x.row_no) from public.dir_import_rows x where x.batch_id=bid and x.source_ref=ref);
   else
    prior:=public.dir_import_near_place(nn,v_lat,v_lng);
    if prior.id is not null and prior.status='removed' then st:='rejected';why:='removed_by_request';
    elsif prior.id is not null then st:='duplicate';why:='near_same_name';dplace:=prior.id;
    else
     drow:=(select x.row_no from public.dir_import_rows x where x.batch_id=bid and x.status='staged' and x.name_normalized=nn
      and public.dir_haversine_km(x.lat,x.lng,v_lat,v_lng)<0.075 order by x.row_no limit 1);
     if drow is not null then st:='duplicate';why:='near_same_name';end if;
    end if;
   end if;
  end if;
  insert into public.dir_import_rows(batch_id,row_no,source_ref,vertical_id,name,admin_area_1,admin_area_2,admin_area_3,locality,address_line,lat,lng,location_precision,phone,attributes,status,reason,duplicate_of_place,duplicate_of_row,decided_at)
  values(bid,n,ref,left(r->>'vertical',40),left(nullif(nm,''),300),left(nullif(btrim(r->>'adminArea1'),''),80),left(nullif(btrim(r->>'adminArea2'),''),80),left(nullif(btrim(r->>'adminArea3'),''),80),
   left(nullif(btrim(r->>'locality'),''),80),left(nullif(btrim(r->>'addressLine'),''),300),v_lat,v_lng,prec,ph,attrs,st,why,dplace,drow,case when st<>'staged' then clock_timestamp() end);
 end loop;
 result:=public.dir_import_summary(bid);
 if lean then return result||jsonb_build_object('lean',true);end if;
 insert into public.dir_place_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

create or replace function public.dir_import_commit(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;bid uuid;receipt public.dir_place_actions;b public.dir_import_batches;x public.dir_import_rows;prior public.dir_places;dplace uuid;pid uuid;
 v_slug text;k integer;mut jsonb;pub boolean;result jsonb;inp jsonb;calls jsonb[]:='{}';drows jsonb;
 lean boolean:=coalesce(p_input->>'lean','')='true' and p_actor='c0a7f0e5-0000-4000-8000-000000000536'::uuid;
begin
 begin aid:=(p_input->>'actionId')::uuid;bid:=(p_input->>'batchId')::uuid;pub:=coalesce((p_input->>'publish')::boolean,false);exception when others then raise exception 'Invalid commit' using errcode='22023';end;
 if p_actor is null or aid is null or bid is null then raise exception 'Invalid commit' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-import',0));
 select * into receipt from public.dir_place_actions where actor_id=p_actor and action_id=aid;
 if found then if receipt.input is distinct from p_input then raise exception 'Action id reused' using errcode='22023';end if;return receipt.result;end if;
 select * into b from public.dir_import_batches where id=bid for update;
 if not found then raise exception 'Batch not found' using errcode='P0002';end if;
 if b.status<>'staged' then raise exception 'Batch already decided' using errcode='40001';end if;
 for x in select * from public.dir_import_rows where batch_id=bid and status='staged' order by row_no for update loop
  prior:=public.dir_import_ref_place(b.source_id,x.source_ref);
  if prior.id is not null then
   update public.dir_import_rows set status=case when prior.status='removed' then 'rejected' else 'duplicate' end,reason=case when prior.status='removed' then 'removed_by_request' else 'already_imported' end,
    duplicate_of_place=case when prior.status='removed' then null else prior.id end,decided_at=clock_timestamp() where batch_id=bid and row_no=x.row_no;
   continue;
  end if;
  prior:=public.dir_import_near_place(x.name_normalized,x.lat,x.lng);
  if prior.id is not null then
   update public.dir_import_rows set status=case when prior.status='removed' then 'rejected' else 'duplicate' end,reason=case when prior.status='removed' then 'removed_by_request' else 'near_same_name' end,
    duplicate_of_place=case when prior.status='removed' then null else prior.id end,decided_at=clock_timestamp() where batch_id=bid and row_no=x.row_no;continue;
  end if;
  pid:=public.dir_derived_uuid(bid,'row:'||x.row_no);k:=0;v_slug:=public.dir_import_slug(x.name,b.source_id,x.source_ref,0);
  while exists(select 1 from public.dir_places where dir_places.slug=v_slug) and k<6 loop k:=k+1;v_slug:=public.dir_import_slug(x.name,b.source_id,x.source_ref,k);end loop;
  inp:=jsonb_strip_nulls(jsonb_build_object('action','create','actionId',public.dir_derived_uuid(bid,'create:'||x.row_no),'placeId',pid,'revision',0,
   'verificationLevel','imported','source',jsonb_build_object('id',b.source_id,'ref',x.source_ref,'observedAt',b.created_at),
   'place',jsonb_build_object('slug',v_slug,'vertical',x.vertical_id,'name',x.name,'adminArea1',x.admin_area_1,'adminArea2',x.admin_area_2,'adminArea3',x.admin_area_3,
     'locality',x.locality,'addressLine',x.address_line,'lat',x.lat,'lng',x.lng,'locationPrecision',x.location_precision,'phone',x.phone,'attributes',x.attributes)))||case when lean then '{"lean":true}'::jsonb else '{}'::jsonb end;
  mut:=public.dir_place_mutate(p_actor,inp);
  if lean then calls:=array_append(calls,jsonb_build_object('input',inp,'result',mut-'audit','before',mut#>'{audit,before}','after',mut#>'{audit,after}'));end if;
  if pub then
   inp:=jsonb_build_object('action','status','status','published','placeId',pid,'revision',(mut->>'revision')::integer,
    'actionId',public.dir_derived_uuid(bid,'publish:'||x.row_no),'source',jsonb_build_object('id',b.source_id,'ref',x.source_ref))||case when lean then '{"lean":true}'::jsonb else '{}'::jsonb end;
   mut:=public.dir_place_mutate(p_actor,inp);
   if lean then calls:=array_append(calls,jsonb_build_object('input',inp,'result',mut-'audit','before',mut#>'{audit,before}','after',mut#>'{audit,after}'));end if;
  end if;
  update public.dir_import_rows set status='accepted',reason=null,place_id=pid,decided_at=clock_timestamp() where batch_id=bid and row_no=x.row_no;
 end loop;
 update public.dir_import_batches set status='committed',committed_by=p_actor,committed_at=clock_timestamp() where id=bid;
 result:=public.dir_import_summary(bid);
 if lean then
  with d as(delete from public.dir_import_rows r where r.batch_id=bid returning r.*) select coalesce(jsonb_agg(to_jsonb(d) order by d.row_no),'[]') into drows from d;
  return result||jsonb_build_object('lean',true,'audit',jsonb_build_object('calls',to_jsonb(calls),'rows',drows));
 end if;
 insert into public.dir_place_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

create or replace function public.dir_import_extras_stage(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;bid uuid;receipt public.dir_place_actions;ds public.dir_data_sources;r jsonb;n integer;ref text;
 hraw text;h jsonb;wraw text;w text;hst text;wst text;result jsonb;eraw text;e text;est text;eat timestamptz;
 lean boolean:=coalesce(p_input->>'lean','')='true' and p_actor='c0a7f0e5-0000-4000-8000-000000000536'::uuid;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or jsonb_typeof(p_input->'rows')<>'array' or jsonb_array_length(p_input->'rows') not between 1 and 5000 then
  raise exception 'Invalid import batch' using errcode='22023';end if;
 begin aid:=(p_input->>'actionId')::uuid;bid:=(p_input->>'batchId')::uuid;exception when others then raise exception 'Invalid import batch' using errcode='22023';end;
 if aid is null or bid is null then raise exception 'Invalid import batch' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-import',0));
 select * into receipt from public.dir_place_actions where actor_id=p_actor and action_id=aid;
 if found then if receipt.input is distinct from p_input then raise exception 'Action id reused' using errcode='22023';end if;return receipt.result;end if;
 select * into ds from public.dir_data_sources where id=p_input->>'sourceId' and active and kind='osm';
 if not found then raise exception 'Unknown import source' using errcode='22023';end if;
 insert into public.dir_import_extra_batches(id,source_id,file_name,file_sha256,part,row_count,created_by,action_id)
 values(bid,ds.id,p_input->>'fileName',p_input->>'fileSha256',coalesce((p_input->>'part')::integer,1),jsonb_array_length(p_input->'rows'),p_actor,aid);
 for r,n in select x,o::integer from jsonb_array_elements(p_input->'rows') with ordinality t(x,o) loop
  if jsonb_typeof(r)<>'object' then raise exception 'Invalid import row %',n using errcode='22023';end if;
  ref:=r->>'ref';
  if ref is null or ref!~'^[A-Za-z0-9:/._-]{1,120}$' then raise exception 'Invalid source reference in row %',n using errcode='22023';end if;
  if exists(select 1 from public.dir_import_extra_rows x where x.batch_id=bid and x.source_ref=ref) then raise exception 'Repeated source reference in row %',n using errcode='22023';end if;
  hraw:=left(nullif(btrim(coalesce(r->>'hoursRaw','')),''),255);wraw:=left(nullif(btrim(coalesce(r->>'websiteRaw','')),''),500);
  -- Parsed slots / URL are kept only with their raw value and only when they pass the database checks again.
  h:=case when hraw is not null and public.dir_import_hours_ok(r->'hours') then r->'hours' end;
  w:=case when wraw is not null and jsonb_typeof(r->'website')='string' and r->>'website'~'^https?://[^\s"<>]{3,}$' and length(r->>'website')<=500 then r->>'website' end;
  eraw:=left(nullif(btrim(coalesce(r->>'emailRaw','')),''),254);
  e:=case when eraw is not null and jsonb_typeof(r->'email')='string' and r->>'email'~'^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$' and length(r->>'email')<=254 then r->>'email' end;
  begin eat:=case when jsonb_typeof(r->'emailEditedAt')='string' then (r->>'emailEditedAt')::timestamptz end;
  exception when others then raise exception 'Invalid emailEditedAt in row %',n using errcode='22023';end;
  hst:=case when hraw is null then 'none' when h is null then 'unparseable' else 'staged' end;
  wst:=case when wraw is null then 'none' when w is null then 'rejected' else 'staged' end;
  est:=case when eraw is null then 'none' when e is null then 'rejected' else 'staged' end;
  if hraw is null and wraw is null and eraw is null then raise exception 'Empty import row %',n using errcode='22023';end if;
  insert into public.dir_import_extra_rows(batch_id,row_no,source_ref,hours_raw,hours,website_raw,website,email_raw,email,email_edited_at,hours_status,website_status,email_status,decided_at)
  values(bid,n,ref,hraw,h,wraw,w,eraw,e,case when e is not null then eat end,hst,wst,est,case when hst<>'staged' and wst<>'staged' and est<>'staged' then clock_timestamp() end);
 end loop;
 result:=public.dir_import_extras_summary(bid);
 if lean then return result||jsonb_build_object('lean',true);end if;
 insert into public.dir_place_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

create or replace function public.dir_import_extras_commit(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;bid uuid;receipt public.dir_place_actions;b public.dir_import_extra_batches;x public.dir_import_extra_rows;prior public.dir_places;
 p public.dir_places;blocked text;hst text;wst text;est text;cur jsonb;mut jsonb;rev integer;src jsonb;result jsonb;inp jsonb;calls jsonb[]:='{}';drows jsonb;
 lean boolean:=coalesce(p_input->>'lean','')='true' and p_actor='c0a7f0e5-0000-4000-8000-000000000536'::uuid;
begin
 begin aid:=(p_input->>'actionId')::uuid;bid:=(p_input->>'batchId')::uuid;exception when others then raise exception 'Invalid commit' using errcode='22023';end;
 if p_actor is null or aid is null or bid is null then raise exception 'Invalid commit' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-import',0));
 select * into receipt from public.dir_place_actions where actor_id=p_actor and action_id=aid;
 if found then if receipt.input is distinct from p_input then raise exception 'Action id reused' using errcode='22023';end if;return receipt.result;end if;
 select * into b from public.dir_import_extra_batches where id=bid for update;
 if not found then raise exception 'Batch not found' using errcode='P0002';end if;
 if b.status<>'staged' then raise exception 'Batch already decided' using errcode='40001';end if;
 for x in select * from public.dir_import_extra_rows where batch_id=bid and (hours_status='staged' or website_status='staged' or email_status='staged') order by row_no for update loop
  hst:=x.hours_status;wst:=x.website_status;est:=x.email_status;blocked:=null;
  prior:=public.dir_import_ref_place(b.source_id,x.source_ref);
  if prior.id is null then blocked:='no_place';
  else
   select * into p from public.dir_places where id=prior.id for update;
   if p.status='removed' then blocked:='removed';
   elsif p.claim_status<>'unclaimed' or exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.status='active') then blocked:='claimed';
   end if;
  end if;
  if blocked is not null then
   hst:=case when hst='staged' then blocked else hst end;wst:=case when wst='staged' then blocked else wst end;est:=case when est='staged' then blocked else est end;
  else
   rev:=p.revision;src:=jsonb_build_object('id',b.source_id,'ref',x.source_ref,'observedAt',b.created_at);
   if hst='staged' then
    cur:=coalesce((select jsonb_agg(jsonb_build_object('weekday',h.weekday,'opens',to_char(h.opens,'HH24:MI'),'closes',to_char(h.closes,'HH24:MI'))) from public.dir_place_hours h where h.place_id=p.id),'[]');
    if not public.dir_import_field_is_ours(p.id,'hours',b.source_id,jsonb_array_length(cur)>0) then hst:='owner_data';
    elsif public.dir_import_hours_key(cur)=public.dir_import_hours_key(x.hours) then hst:='unchanged';
    else
     inp:=jsonb_build_object('action','hours','actionId',public.dir_derived_uuid(bid,'hours:'||x.row_no),'placeId',p.id,'revision',rev,'hours',x.hours,'source',src)||case when lean then '{"lean":true}'::jsonb else '{}'::jsonb end;
     mut:=public.dir_place_mutate(p_actor,inp);
     if lean then calls:=array_append(calls,jsonb_build_object('input',inp,'result',mut-'audit','before',mut#>'{audit,before}','after',mut#>'{audit,after}'));end if;
     rev:=(mut->>'revision')::integer;hst:='applied';
    end if;
   end if;
   if wst='staged' then
    if not public.dir_import_field_is_ours(p.id,'website',b.source_id,p.website is not null) then wst:='owner_data';
    elsif p.website is not distinct from x.website then wst:='unchanged';
    else
     inp:=jsonb_build_object('action','update','actionId',public.dir_derived_uuid(bid,'website:'||x.row_no),'placeId',p.id,'revision',rev,
      'place',jsonb_build_object('website',x.website),'source',src)||case when lean then '{"lean":true}'::jsonb else '{}'::jsonb end;
     mut:=public.dir_place_mutate(p_actor,inp);
     if lean then calls:=array_append(calls,jsonb_build_object('input',inp,'result',mut-'audit','before',mut#>'{audit,before}','after',mut#>'{audit,after}'));end if;
     rev:=(mut->>'revision')::integer;wst:='applied';
    end if;
   end if;
   if est='staged' then
    if not public.dir_import_field_is_ours(p.id,'email',b.source_id,p.email is not null) then est:='owner_data';
    elsif p.email is not distinct from x.email then est:='unchanged';
    else
     -- observed_at = upstream edit date of the element when known (never the batch date): see dir_listed_email_eligible.
     inp:=jsonb_build_object('action','update','actionId',public.dir_derived_uuid(bid,'email:'||x.row_no),'placeId',p.id,'revision',rev,
      'place',jsonb_build_object('email',x.email),'source',jsonb_strip_nulls(jsonb_build_object('id',b.source_id,'ref',x.source_ref,'observedAt',x.email_edited_at)))||case when lean then '{"lean":true}'::jsonb else '{}'::jsonb end;
     mut:=public.dir_place_mutate(p_actor,inp);
     if lean then calls:=array_append(calls,jsonb_build_object('input',inp,'result',mut-'audit','before',mut#>'{audit,before}','after',mut#>'{audit,after}'));end if;
     est:='applied';
    end if;
   end if;
  end if;
  update public.dir_import_extra_rows set hours_status=hst,website_status=wst,email_status=est,place_id=prior.id,decided_at=clock_timestamp() where batch_id=bid and row_no=x.row_no;
 end loop;
 update public.dir_import_extra_batches set status='committed',committed_by=p_actor,committed_at=clock_timestamp() where id=bid;
 result:=public.dir_import_extras_summary(bid);
 if lean then
  with d as(delete from public.dir_import_extra_rows r where r.batch_id=bid returning r.*) select coalesce(jsonb_agg(to_jsonb(d) order by d.row_no),'[]') into drows from d;
  return result||jsonb_build_object('lean',true,'audit',jsonb_build_object('calls',to_jsonb(calls),'rows',drows));
 end if;
 insert into public.dir_place_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

create or replace function public.dir_import_reclassify(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;prior jsonb;ds public.dir_data_sources;vf public.dir_verticals;vt public.dir_verticals;r jsonb;p public.dir_places;n integer;
 before jsonb;attrs jsonb;given jsonb;moved integer:=0;skipped jsonb:='{}';why text;result jsonb;calls jsonb[]:='{}';
 lean boolean:=coalesce(p_input->>'lean','')='true' and p_actor='c0a7f0e5-0000-4000-8000-000000000536'::uuid;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or jsonb_typeof(p_input->'rows')<>'array' or jsonb_array_length(p_input->'rows') not between 1 and 5000
  or exists(select 1 from jsonb_object_keys(p_input) k where k not in('actionId','sourceId','from','to','rows','lean')) then
  raise exception 'Invalid reclassification' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');
 if aid is null then raise exception 'Invalid reclassification' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-import',0));
 prior:=public.dir_action_receipt(p_actor,aid,p_input);if prior is not null then return prior;end if;
 select * into ds from public.dir_data_sources where id=p_input->>'sourceId' and active and kind in('osm','official','partner');
 if not found then raise exception 'Unknown import source' using errcode='22023';end if;
 select * into vf from public.dir_verticals where id=p_input->>'from';
 select * into vt from public.dir_verticals where id=p_input->>'to' and active;
 if vf.id is null or vt.id is null or vf.id=vt.id then raise exception 'Invalid vertical' using errcode='22023';end if;
 for r,n in select x,o::integer from jsonb_array_elements(p_input->'rows') with ordinality t(x,o) loop
  if jsonb_typeof(r)<>'object' or coalesce(r->>'ref','')!~'^[A-Za-z0-9:/._-]{1,120}$' then raise exception 'Invalid reclassification row %',n using errcode='22023';end if;
  given:=case when jsonb_typeof(r->'attributes')='object' then r->'attributes' else '{}'::jsonb end;
  if not public.dir_attributes_ok(vt.id,given) then raise exception 'Invalid attributes in row %',n using errcode='22023';end if;
  p:=public.dir_import_ref_place(ds.id,r->>'ref');why:=null;
  if p.id is null then why:='not_found';
  elsif p.status='removed' then why:='removed';
  elsif p.vertical_id=vt.id then why:='already_moved';
  elsif p.vertical_id<>vf.id then why:='other_vertical';
  elsif p.claim_status<>'unclaimed' or exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.status='active') then why:='claimed_kept';
  end if;
  if why is not null then skipped:=jsonb_set(skipped,array[why],to_jsonb(coalesce((skipped->>why)::integer,0)+1));continue;end if;
  perform pg_advisory_xact_lock(hashtextextended('dir-place:'||p.id::text,0));
  before:=public.dir_place_snapshot(p.id);
  select coalesce(jsonb_object_agg(k,val),'{}') into attrs from jsonb_each(p.attributes) e(k,val) where k=any(vt.attribute_keys);
  attrs:=attrs||given;
  update public.dir_places set vertical_id=vt.id,attributes=attrs,revision=revision+1,updated_at=clock_timestamp() where id=p.id returning * into p;
  insert into public.dir_field_provenance(place_id,field,source_id,source_ref,action_id) values(p.id,'vertical',ds.id,r->>'ref',aid);
  if given<>'{}'::jsonb then insert into public.dir_field_provenance(place_id,field,source_id,source_ref,action_id) values(p.id,'attributes',ds.id,r->>'ref',aid);end if;
  if lean then calls:=array_append(calls,jsonb_build_object('placeId',p.id,'ref',r->>'ref','revision',p.revision,'before',before,'after',public.dir_place_snapshot(p.id)));
  else insert into public.dir_place_history(place_id,action_id,actor_id,action,revision,before,after) values(p.id,aid,p_actor,'update',p.revision,before,public.dir_place_snapshot(p.id));
  end if;
  moved:=moved+1;
 end loop;
 result:=jsonb_build_object('from',vf.id,'to',vt.id,'moved',moved,'skipped',skipped);
 if lean then return result||jsonb_build_object('lean',true,'audit',jsonb_build_object('calls',to_jsonb(calls)));end if;
 insert into public.dir_place_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

grant delete on public.dir_import_rows,public.dir_import_extra_rows to service_role;
do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
   and p.proname in('dir_import_stage','dir_import_commit','dir_import_extras_stage','dir_import_extras_commit','dir_import_reclassify') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
