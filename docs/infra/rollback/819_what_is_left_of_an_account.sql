-- Undo 819, before the undo of 817. What was already erased does not come back. dir_qa_flags.reporter_id stays optional: those reports have none.
-- If dir_account_leftovers has rows, run dir_account_erase_leftovers() first: that list goes away here.
begin;
set local lock_timeout='5s';
drop trigger if exists dir_rest_ends_with_account on public.profiles;
drop trigger if exists dir_listings_close_with_account on public.profiles;
drop trigger if exists zz_text_ends on public.dir_reports;
drop trigger if exists zz_text_ends on public.dir_review_flags;
drop trigger if exists zz_text_ends on public.dir_place_media_flags;
drop trigger if exists zz_text_ends on public.dir_qa_flags;
do $$declare t text;begin foreach t in array array['dir_place_history','dir_place_order_link_history','dir_moderation_log','dir_listing_history','dir_listing_actions'] loop
 execute format('drop trigger if exists %I on public.%I',t||'_immutable',t);
 execute format('create trigger %I before update or delete on public.%I for each row execute function public.dir_immutable()',t||'_immutable',t);
end loop;end $$;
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
create or replace function public.dir_receipt_without_person(p jsonb) returns jsonb
language sql immutable security invoker set search_path=public,pg_temp as $$
 select case when jsonb_typeof(p)='object' then p-'{email,note,evidence,documents,codeHash,destination,destinationMasked,authorName,comment,subject,body,visitorHash}'::text[] else p end $$;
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
 end if;
 raise exception 'Directory history, receipts and provenance are immutable' using errcode='23514';
end $$;
create or replace function public.dir_review_flags_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Review flags are never deleted' using errcode='23514';end if;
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
 if (to_jsonb(new)-'status'-'resolved_by'-'resolved_at') is distinct from (to_jsonb(old)-'status'-'resolved_by'-'resolved_at') then raise exception 'Flag identity is immutable' using errcode='23514';end if;
 if old.status<>'open' then raise exception 'A resolved flag is final' using errcode='23514';end if;
 return new;
end $$;
do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'dir\_account\_%' or p.proname in('dir_rest_ends_with_account','dir_listings_close_with_account',
   'dir_erasure_guard','dir_report_text_ends','dir_receipt_without_place','dir_snapshot_without_place','dir_listing_without_person','dir_place_is_erased','account_deletion_place_photos')) loop
  execute format('drop function %s',f);
 end loop;end $$;
drop table if exists public.dir_account_leftovers;
notify pgrst,'reload schema';
commit;
