-- 819 (2026-12-24): what was still left of a person when their account is deleted (docs/infra/cuenta-eliminada.md).
--  * Vehicles and properties: closed when the deletion is asked, and erased with the account: title, description, exact place, plate, VIN, plan and
--    folio, also in their history and receipts, and their photos. A listing has one seller and nobody else can manage it, so it is not handed over.
--  * Requests of buyers, sent and received: without name, phone, e-mail nor text, and closed.
--  * Reports of reviews, questions and photos: as 815. The text of an open one stays until someone resolves it, without the account.
--  * Photos: those added to a business as a visitor are removed; those of the business stay.
--  * A business that was never published and has nobody else: removed, without its data.
--  * The files, before the account, by the cleanup that every deletion already does.
-- What the team wrote stays. No row is deleted. Accounts deleted before are not touched. After 817 (and 815).
-- Nothing here may stop a deletion: each part runs on its own, and one that fails is written in dir_account_leftovers, without any personal data,
-- and tried again by dir_account_erase_leftovers(), which the site calls after each deletion.
-- Undo: docs/infra/rollback/819_what_is_left_of_an_account.sql (before that of 817)
begin;
set local lock_timeout='5s';

-- ---------------------------------------------------------------- the files: the list that the deletion already follows
create or replace function public.account_deletion_storage_objects(p_request_id uuid)
returns table (bucket_id text, object_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
  target_professional_ids uuid[] := array[]::uuid[];
  target_conversation_ids uuid[] := array[]::uuid[];
  target_job_ids uuid[] := array[]::uuid[];
  target_application_ids uuid[] := array[]::uuid[];
  target_relation_ids uuid[] := array[]::uuid[];
  target_storage_paths text[] := array[]::text[];
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  select r.user_id into target_user_id
  from public.account_deletion_requests r
  where r.id = p_request_id and r.status <> 'completed';

  if target_user_id is null then return; end if;

  select coalesce(array_agg(p.id), array[]::uuid[])
    into target_professional_ids
  from public.professionals p
  where p.profile_id = target_user_id;

  select coalesce(array_agg(c.id), array[]::uuid[])
    into target_conversation_ids
  from public.direct_conversations c
  where c.client_id = target_user_id
     or c.professional_profile_id = target_user_id
     or c.professional_id = any(target_professional_ids);

  select coalesce(array_agg(j.id), array[]::uuid[])
    into target_job_ids
  from public.job_posts j
  where j.employer_id = any(target_professional_ids);

  select coalesce(array_agg(a.id), array[]::uuid[])
    into target_application_ids
  from public.job_applications a
  where a.applicant_id = target_user_id
     or a.job_id = any(target_job_ids);

  target_relation_ids := target_conversation_ids || target_job_ids || target_application_ids;

  select coalesce(array_agg(distinct paths.path), array[]::text[])
    into target_storage_paths
  from (
    select nullif(a.resume_url, '') as path
    from public.job_applications a
    where a.id = any(target_application_ids)
    union
    select nullif(attachment.value->>'path', '') as path
    from public.direct_messages m
    cross join lateral jsonb_array_elements(
      case
        when jsonb_typeof(m.attachment_urls) = 'array' then m.attachment_urls
        else '[]'::jsonb
      end
    ) as attachment(value)
    where m.conversation_id = any(target_conversation_ids)
    union
    -- 817: the documents this person uploaded for a claim. Their path carries the claim, not the account.
    select u.path
    from public.dir_claim_uploads u
    where u.uploader_id = target_user_id
    union
    -- 819: the photos of their vehicles and properties, and those they added to a business as a visitor. The path carries the photo, not the account.
    select unnest(array[m.path_1600, m.path_800, m.path_320])
    from public.dir_listing_media m
    join public.dir_listings l on l.id = m.listing_id
    where l.seller_profile_id = target_user_id
    union
    select unnest(array[m.path_1600, m.path_800, m.path_320])
    from public.dir_place_media m
    where m.uploader_id = target_user_id and m.origin = 'user'
  ) as paths
  where paths.path is not null;

  return query
  select o.bucket_id::text, o.name::text
  from storage.objects o
  where o.owner_id = target_user_id::text
     or o.name ~ ('(^|/)' || target_user_id::text || '(/|$)')
     or o.name = any(target_storage_paths)
     or exists (
       select 1
       from unnest(target_relation_ids) as relations(relation_id)
       where o.name ~ ('(^|/)' || relation_id::text || '(/|$)')
     );
end;
$$;
revoke all on function public.account_deletion_storage_objects(uuid) from public, anon, authenticated;
grant execute on function public.account_deletion_storage_objects(uuid) to service_role;
-- The photos of a visitor that are in R2, which storage.objects does not list.
create or replace function public.account_deletion_place_photos(p_request_id uuid) returns table(path text)
language sql stable security invoker set search_path=public,pg_temp as $$
 select unnest(array[m.path_1600,m.path_800,m.path_320]) from public.account_deletion_requests r join public.dir_place_media m on m.uploader_id=r.user_id
 where r.id=p_request_id and r.status<>'completed' and m.origin='user' and m.photo_store='r2' $$;

-- ---------------------------------------------------------------- what each immutable row keeps
create or replace function public.dir_receipt_without_person(p jsonb) returns jsonb
language sql immutable security invoker set search_path=public,pg_temp as $$
 select case when jsonb_typeof(p)='object' then x||case when jsonb_typeof(x->'photo')='object' then jsonb_build_object('photo',(x->'photo')-'caption') else '{}' end else p end
 from(select case when jsonb_typeof(p)='object' then p-'{email,note,evidence,documents,codeHash,destination,destinationMasked,authorName,comment,subject,body,visitorHash,caption}'::text[] else p end x) j $$;
create or replace function public.dir_receipt_without_place(p jsonb) returns jsonb
language sql immutable security invoker set search_path=public,pg_temp as $$ select case when jsonb_typeof(p)='object' then p-'{place,hours,slug}'::text[] else p end $$;
create or replace function public.dir_snapshot_without_place(p jsonb) returns jsonb
language sql immutable security invoker set search_path=public,pg_temp as $$
 select case when jsonb_typeof(p)='object' then p-'{slug,name,adminArea3,locality,addressLine,lat,lng,phone,website,email,attributes,hours}'::text[] else p end $$;
-- A listing as it was typed (receipts) or as it was (history).
create or replace function public.dir_listing_without_person(p jsonb) returns jsonb
language sql immutable security invoker set search_path=public,pg_temp as $$
 select case when jsonb_typeof(p)='object' then coalesce((select jsonb_object_agg(k,case when jsonb_typeof(v)='object' and k in('listing','vehicle','property','media') then v-t.gone else v end)
  from jsonb_each(p) e(k,v) where not k=any(t.gone)),'{}') else p end
 from(select '{title,description,lat,lng,locality,admin_area_3,adminArea3,plate_private,platePrivate,vin_private,vinPrivate,cadastral_plan_private,cadastralPlanPrivate,folio_real_private,folioRealPrivate,altEs,altEn}'::text[] gone) t $$;
create or replace function public.dir_place_is_erased(p_place uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$ select exists(select 1 from public.dir_places where id=p_place and status='removed' and name='Cuenta eliminada') $$;

-- The only change those tables accept.
create or replace function public.dir_erasure_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare o jsonb:=to_jsonb(old);n jsonb;
begin
 if tg_op='UPDATE' then
  n:=to_jsonb(new);
  if(case tg_table_name
   when 'dir_place_history' then n=o||jsonb_build_object('before',public.dir_snapshot_without_place(o->'before'),'after',public.dir_snapshot_without_place(o->'after')) and public.dir_place_is_erased((o->>'place_id')::uuid)
   when 'dir_place_order_link_history' then n=o||'{"channel":null,"value":null}' and public.dir_place_is_erased((o->>'place_id')::uuid)
   when 'dir_moderation_log' then o->>'kind'='photo' and n=o||jsonb_build_object('after',(o->'after')-'caption')
    and exists(select 1 from public.dir_place_media m where m.id=(o->>'target_id')::uuid and m.origin='user' and not exists(select 1 from public.profiles p where p.id=m.uploader_id))
   when 'dir_listing_history' then n=o||jsonb_build_object('before',public.dir_listing_without_person(o->'before'),'after',public.dir_listing_without_person(o->'after'))
    and exists(select 1 from public.dir_listings l where l.id=(o->>'listing_id')::uuid and not exists(select 1 from public.profiles p where p.id=l.seller_profile_id))
   when 'dir_listing_actions' then n=o||jsonb_build_object('input',public.dir_listing_without_person(o->'input'),'result',public.dir_listing_without_person(o->'result'))
    and not exists(select 1 from public.profiles p where p.id=(o->>'actor_id')::uuid)
   else false end) then return new;end if;
 end if;
 raise exception 'Directory history, receipts and provenance are immutable' using errcode='23514';
end $$;
do $$declare t text;begin foreach t in array array['dir_place_history','dir_place_order_link_history','dir_moderation_log','dir_listing_history','dir_listing_actions'] loop
 execute format('drop trigger if exists %I on public.%I',t||'_immutable',t);
 execute format('create trigger %I before update or delete on public.%I for each row execute function public.dir_erasure_guard()',t||'_immutable',t);
end loop;end $$;
create or replace function public.dir_place_actions_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' then
  if (new.actor_id,new.action_id,new.created_at)=(old.actor_id,old.action_id,old.created_at)
   and new.input=public.dir_reservation_receipt_without_person(old.input) and new.result=public.dir_reservation_receipt_without_person(old.result)
   and exists(select 1 from public.dir_reservations r where r.name='Cuenta eliminada' and r.customer_id is not null and r.reference=old.result->>'reference' or r.name='Cuenta eliminada' and r.customer_id is not null and r.id=public.dir_try_uuid(old.input->>'reservationId')) then
   return new;end if;
  -- 817: the receipts of an account that was deleted.
  if (new.actor_id,new.action_id,new.created_at)=(old.actor_id,old.action_id,old.created_at) and new.input=public.dir_receipt_without_person(old.input) and new.result=public.dir_receipt_without_person(old.result)
   and not exists(select 1 from public.profiles p where p.id=old.actor_id) then return new;end if;
  -- 819: of a business that was never published, erased with its account; and the decision of the team about a photo, without its caption.
  if (new.actor_id,new.action_id,new.created_at)=(old.actor_id,old.action_id,old.created_at) and new.input=public.dir_receipt_without_place(old.input) and new.result=public.dir_receipt_without_place(old.result)
   and public.dir_place_is_erased(public.dir_try_uuid(old.input->>'placeId')) then return new;end if;
  if (new.actor_id,new.action_id,new.created_at,new.input)=(old.actor_id,old.action_id,old.created_at,old.input) and new.result=old.result-'caption'
   and exists(select 1 from public.dir_moderation_log g join public.dir_place_media m on m.id=g.target_id where g.kind='photo' and g.actor_id=old.actor_id and g.action_id=old.action_id
    and m.origin='user' and not exists(select 1 from public.profiles p where p.id=m.uploader_id)) then return new;end if;
 end if;
 raise exception 'Directory history, receipts and provenance are immutable' using errcode='23514';
end $$;
create or replace function public.dir_review_flags_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Review flags are never deleted' using errcode='23514';end if;
 -- 819: whoever sent it deleted their account.
 if old.reporter_id is not null and new.reporter_id is null and new.visitor_hash is not null and new.input_hash=repeat('0',64) and new.message is not distinct from (case old.status when 'open' then old.message end)
  and (to_jsonb(new)-'{reporter_id,visitor_hash,input_hash,message}'::text[])=(to_jsonb(old)-'{reporter_id,visitor_hash,input_hash,message}'::text[]) and not exists(select 1 from public.profiles p where p.id=old.reporter_id) then return new;end if;
 if new.id<>old.id or new.review_id<>old.review_id or new.reporter_id is distinct from old.reporter_id or new.visitor_hash is distinct from old.visitor_hash
  or new.reason<>old.reason or new.message is distinct from old.message or new.input_hash<>old.input_hash or new.created_at<>old.created_at then
  raise exception 'Flag identity is immutable' using errcode='23514';end if;
 if old.status<>'open' then raise exception 'A resolved flag is final' using errcode='23514';end if;
 return new;
end $$;
create or replace function public.dir_qa_flags_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Flags are never deleted' using errcode='23514';end if;
 -- 819: whoever sent it deleted their account.
 if old.reporter_id is not null and new.reporter_id is null and new.message is not distinct from (case old.status when 'open' then old.message end)
  and (to_jsonb(new)-'{reporter_id,message}'::text[])=(to_jsonb(old)-'{reporter_id,message}'::text[]) and not exists(select 1 from public.profiles p where p.id=old.reporter_id) then return new;end if;
 if (to_jsonb(new)-'status'-'resolved_by'-'resolved_at') is distinct from (to_jsonb(old)-'status'-'resolved_by'-'resolved_at') then raise exception 'Flag identity is immutable' using errcode='23514';end if;
 if old.status<>'open' then raise exception 'A resolved flag is final' using errcode='23514';end if;
 return new;
end $$;
-- A report of a question had to have an account.
alter table public.dir_qa_flags alter column reporter_id drop not null;

-- The text of a report without its person goes when the team resolves it, also those of 815.
create or replace function public.dir_report_text_ends() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 new.message:=case when tg_table_name='dir_reports' then '[Contenido eliminado por solicitud del usuario]' end;return new;
end $$;
-- Named so that they run after the rules of each table.
drop trigger if exists zz_text_ends on public.dir_reports;
create trigger zz_text_ends before update on public.dir_reports for each row when(old.status='open' and new.status<>'open' and old.reporter_id is null and old.input_hash=repeat('0',64)) execute function public.dir_report_text_ends();
drop trigger if exists zz_text_ends on public.dir_review_flags;
create trigger zz_text_ends before update on public.dir_review_flags for each row when(old.status='open' and new.status<>'open' and old.input_hash=repeat('0',64)) execute function public.dir_report_text_ends();
drop trigger if exists zz_text_ends on public.dir_place_media_flags;
create trigger zz_text_ends before update on public.dir_place_media_flags for each row when(old.status='open' and new.status<>'open' and old.input_hash=repeat('0',64)) execute function public.dir_report_text_ends();
drop trigger if exists zz_text_ends on public.dir_qa_flags;
create trigger zz_text_ends before update on public.dir_qa_flags for each row when(old.status='open' and new.status<>'open' and old.reporter_id is null) execute function public.dir_report_text_ends();

-- ---------------------------------------------------------------- each part
-- Not public any more; with the account still there it is an archived listing, as when the seller archives it.
create or replace function public.dir_account_close_listings(p_user uuid,p_all boolean) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare l record;before jsonb;
begin
 for l in select id,status from public.dir_listings where seller_profile_id=p_user and (status in('published','reserved') or p_all and status not in('archived','sold','rented')) order by id for update loop
  before:=public.dir_listing_snapshot(l.id);
  update public.dir_listings set status='archived',status_changed_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp() where id=l.id;
  insert into public.dir_listing_history(listing_id,action_id,actor_id,action,revision,before,after)
   select l.id,gen_random_uuid(),p_user,'status',x.revision,before,public.dir_listing_snapshot(l.id) from public.dir_listings x where x.id=l.id;
 end loop;
end $$;
create or replace function public.dir_account_erase_listings(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 perform public.dir_account_close_listings(p_user,true);
 update public.dir_listings set agent_profile_id=null where agent_profile_id=p_user;
 update public.dir_listings set title='Cuenta eliminada',description=null,lat=null,lng=null,locality=null,admin_area_3=null,agent_profile_id=null where seller_profile_id=p_user;
 update public.dir_listing_vehicle v set plate_private=null,vin_private=null from public.dir_listings l where l.id=v.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_property v set cadastral_plan_private=null,folio_real_private=null from public.dir_listings l where l.id=v.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_media m set status='removed',sort=null,removed_by=coalesce(m.removed_by,p_user),removed_at=coalesce(m.removed_at,clock_timestamp()),alt_es=null,alt_en=null
  from public.dir_listings l where l.id=m.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_history h set before=public.dir_listing_without_person(h.before),after=public.dir_listing_without_person(h.after) from public.dir_listings l where l.id=h.listing_id and l.seller_profile_id=p_user;
 update public.dir_listing_actions set input=public.dir_listing_without_person(input),result=public.dir_listing_without_person(result) where actor_id=p_user;
end $$;
create or replace function public.dir_account_erase_buyer_requests(p_user uuid) returns void
language sql security invoker set search_path=public,pg_temp as $$
 update public.dir_listing_requests r set name='Cuenta eliminada',phone=null,email='eliminada@anonimo.invalid',message=null,status='closed',updated_at=clock_timestamp()
  where r.requester_id=p_user or r.listing_id in(select l.id from public.dir_listings l where l.seller_profile_id=p_user) $$;
-- A report has an account or a device: here, a device that nobody has.
create or replace function public.dir_account_erase_flags(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 update public.dir_review_flags set reporter_id=null,visitor_hash=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),input_hash=repeat('0',64),message=case status when 'open' then message end where reporter_id=p_user;
 update public.dir_place_media_flags set reporter_id=null,visitor_hash=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),input_hash=repeat('0',64),message=case status when 'open' then message end where reporter_id=p_user;
 update public.dir_qa_flags set reporter_id=null,message=case status when 'open' then message end where reporter_id=p_user;
end $$;
create or replace function public.dir_account_erase_photos(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 update public.dir_place_media set status='removed',caption=null,alt_es=null,alt_en=null,revision=revision+1,updated_at=clock_timestamp()
  where uploader_id=p_user and origin='user' and (status<>'removed' or num_nonnulls(caption,alt_es,alt_en)>0);
 update public.dir_place_actions a set result=a.result-'caption' from public.dir_moderation_log g join public.dir_place_media m on m.id=g.target_id
  where g.kind='photo' and m.uploader_id=p_user and m.origin='user' and a.actor_id=g.actor_id and a.action_id=g.action_id and a.result ? 'caption';
 update public.dir_moderation_log g set after=g.after-'caption' from public.dir_place_media m where g.kind='photo' and m.id=g.target_id and m.uploader_id=p_user and m.origin='user' and g.after ? 'caption';
end $$;
-- What the person created, or was the last one to manage, that was never published and nobody else manages nor claims.
create or replace function public.dir_account_erase_drafts(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;d uuid;was jsonb;aid uuid;
begin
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

-- ---------------------------------------------------------------- the account ends
create table if not exists public.dir_account_leftovers(
 profile_id uuid not null,part text not null,code text not null,at timestamptz not null default clock_timestamp(),primary key(profile_id,part)
);
alter table public.dir_account_leftovers enable row level security;
revoke all on public.dir_account_leftovers from public,anon,authenticated,service_role;
grant select on public.dir_account_leftovers to service_role;

-- How many parts are left to try again. A part that fails undoes only itself.
create or replace function public.dir_account_erase(p_user uuid) returns integer
language plpgsql security invoker set search_path=public,pg_temp as $$
declare piece text;n integer:=0;
begin
 if exists(select 1 from public.profiles where id=p_user) then raise exception 'The account still exists' using errcode='23514';end if;
 foreach piece in array array['listings','buyer_requests','flags','photos','drafts'] loop
  begin
   execute format('select public.%I($1)','dir_account_erase_'||piece) using p_user;
   delete from public.dir_account_leftovers l where l.profile_id=p_user and l.part=piece;
  exception when others then
   n:=n+1;raise warning 'dir_account_erase %: %',piece,sqlstate;
   insert into public.dir_account_leftovers values(p_user,piece,sqlstate) on conflict on constraint dir_account_leftovers_pkey do update set code=excluded.code,at=clock_timestamp();
  end;
 end loop;
 return n;
end $$;
create or replace function public.dir_account_erase_leftovers() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid;n integer:=0;
begin
 for u in select distinct l.profile_id from public.dir_account_leftovers l where not exists(select 1 from public.profiles p where p.id=l.profile_id) limit 20 loop n:=n+public.dir_account_erase(u);end loop;
 return n;
end $$;
create or replace function public.dir_rest_ends_with_account() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$begin perform public.dir_account_erase(old.id);return null;end $$;
-- Its name comes after those of 815 and 817, so it runs after them: the permissions are already revoked.
drop trigger if exists dir_rest_ends_with_account on public.profiles;
create trigger dir_rest_ends_with_account after delete on public.profiles for each row execute function public.dir_rest_ends_with_account();
-- From the moment the deletion is asked, even if the files take longer.
create or replace function public.dir_listings_close_with_account() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 begin perform public.dir_account_close_listings(new.id,false);
 exception when others then raise warning 'dir_listings_close_with_account: %',sqlstate;end;
 return null;
end $$;
drop trigger if exists dir_listings_close_with_account on public.profiles;
create trigger dir_listings_close_with_account after update of is_disabled,disabled_reason on public.profiles for each row
 when(new.is_disabled and new.disabled_reason='account_deletion_pending' and old.disabled_reason is distinct from new.disabled_reason) execute function public.dir_listings_close_with_account();

do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'dir\_account\_%' or p.proname in('dir_rest_ends_with_account','dir_listings_close_with_account',
   'dir_erasure_guard','dir_report_text_ends','dir_receipt_without_person','dir_receipt_without_place','dir_snapshot_without_place','dir_listing_without_person','dir_place_is_erased','account_deletion_place_photos')) loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;end $$;
grant execute on function public.account_deletion_place_photos(uuid),public.dir_account_erase_leftovers(),public.dir_erasure_guard(),public.dir_report_text_ends(),
 public.dir_receipt_without_person(jsonb),public.dir_receipt_without_place(jsonb),public.dir_snapshot_without_place(jsonb),public.dir_listing_without_person(jsonb),public.dir_place_is_erased(uuid) to service_role;
notify pgrst,'reload schema';
commit;
