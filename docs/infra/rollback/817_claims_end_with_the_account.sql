-- Undo 817, before the undo of 815. What was already erased does not come back, and the rules of dir_place_claims and dir_brand_claims stay as 817 left
-- them: the claims of deleted accounts need them.
begin;
set local lock_timeout='5s';
drop trigger if exists dir_claims_end_with_account on public.profiles;
drop function if exists public.dir_claims_end_with_account();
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
create or replace function public.dir_place_claims_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Claims are never deleted' using errcode='23514';end if;
 if new.id<>old.id or new.place_id<>old.place_id or new.claimant_id<>old.claimant_id or new.method<>old.method
  or new.is_dispute<>old.is_dispute or new.self_signup<>old.self_signup or new.created_at<>old.created_at
  or new.contact_email is distinct from old.contact_email or new.evidence is distinct from old.evidence then
  raise exception 'Claim identity is immutable' using errcode='23514';end if;
 if old.status not in('open','code_sent') then raise exception 'A closed claim is final' using errcode='23514';end if;
 if new.otp_attempts<old.otp_attempts or new.otp_sends<old.otp_sends then raise exception 'Claim counters never decrease' using errcode='23514';end if;
 new.updated_at:=clock_timestamp();
 return new;
end $$;
create or replace function public.dir_claim_finish(p_claim uuid,p_status text,p_actor uuid,p_action uuid,p_reason text,p_reviewer uuid) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare c public.dir_place_claims;lvl text;
begin
 if p_status not in('approved','rejected','expired','withdrawn') then raise exception 'Invalid claim outcome' using errcode='22023';end if;
 select * into c from public.dir_place_claims where id=p_claim for update;
 if not found then raise exception 'Claim not found' using errcode='P0002';end if;
 if c.status not in('open','code_sent') then raise exception 'Claim already closed' using errcode='40001',hint='dir_claim_closed';end if;
 update public.dir_place_claims set status=p_status,otp_hash=null,otp_expires_at=null,decision_reason=coalesce(p_reason,decision_reason),
  reviewed_by=p_reviewer,reviewed_at=case when p_reviewer is null then null else clock_timestamp() end,resolved_at=clock_timestamp() where id=p_claim;
 if p_status='approved' then
  if c.is_dispute then
   update public.dir_place_managers set status='revoked',revoked_by=p_actor,revoked_at=clock_timestamp(),revoke_reason='dispute' where place_id=c.place_id and status='active';
  end if;
  insert into public.dir_place_managers(id,place_id,user_id,role,claim_id,granted_by) values(public.dir_derived_uuid(c.id,'owner'),c.place_id,c.claimant_id,'owner',c.id,p_actor);
  perform public.dir_claim_place_set(c.place_id,p_actor,public.dir_derived_uuid(p_action,'claim-place'),'claimed',public.dir_claim_method_level(c.method),c.id);
 else
  perform public.dir_claim_place_set(c.place_id,p_actor,public.dir_derived_uuid(p_action,'claim-place'),case when c.is_dispute then 'claimed' else 'unclaimed' end,null,c.id);
 end if;
 insert into public.dir_place_claim_events(claim_id,actor_id,event,from_status,to_status) values(c.id,p_actor,p_status,c.status,p_status);
 select verification_level into lvl from public.dir_places where id=c.place_id;
 return jsonb_build_object('claimId',c.id,'status',p_status,'verificationLevel',lvl);
end $$;
create or replace function public.dir_brands_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Brands are merged, never deleted' using errcode='23514';end if;
 if tg_table_name='dir_brands' then
  if new.id<>old.id or new.created_at<>old.created_at then raise exception 'Brand identity is immutable' using errcode='23514';end if;
  if old.status in('merged','hidden') then raise exception 'A merged or hidden brand is final' using errcode='23514';end if;
  new.updated_at:=clock_timestamp();
 elsif tg_table_name='dir_brand_claims' then
  if new.id<>old.id or new.brand_id<>old.brand_id or new.claimant_id<>old.claimant_id or new.documents<>old.documents or new.created_at<>old.created_at then
   raise exception 'Claim identity is immutable' using errcode='23514';end if;
  if old.status<>'open' then raise exception 'A decided claim is final' using errcode='23514';end if;
 end if;
 return new;
end $$;
create or replace function public.dir_reviews_protect() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare moderating boolean:=coalesce(current_setting('dir.review_moderation',true),'')='on';
 editing boolean:=coalesce(current_setting('dir.review_reply_edit',true),'')='on';
begin
 if tg_op='DELETE' then raise exception 'Reviews are hidden, never deleted' using errcode='23514';end if;
 if tg_op='INSERT' then
  if not moderating and (new.moderation_status<>'published' or new.moderation_reason is not null or new.moderated_by is not null or new.owner_reply is not null) then
   raise exception 'Review moderation fields are managed by administrators' using errcode='42501',hint='dir_review_moderation_only';end if;
  return new;
 end if;
 if new.id<>old.id or new.place_id<>old.place_id or new.author_id is distinct from old.author_id or new.guest_contact_id is distinct from old.guest_contact_id
  or new.guest_visitor_hash is distinct from old.guest_visitor_hash or new.created_at<>old.created_at then
  raise exception 'Review identity is immutable' using errcode='23514';end if;
 if old.owner_reply is null and new.owner_reply is not null then new.owner_reply_revision:=coalesce(new.owner_reply_revision,1);end if;
 if old.owner_reply is not null then
  if editing then
   if new.owner_reply is null or new.owner_reply_by is distinct from old.owner_reply_by or new.owner_reply_at is distinct from old.owner_reply_at
    or new.owner_reply_revision is distinct from coalesce(old.owner_reply_revision,1)+1 then
    raise exception 'Invalid reply edit' using errcode='23514',hint='dir_review_reply_final';end if;
  elsif new.owner_reply is distinct from old.owner_reply or new.owner_reply_by is distinct from old.owner_reply_by or new.owner_reply_at is distinct from old.owner_reply_at
   or coalesce(new.owner_reply_revision,1) is distinct from coalesce(old.owner_reply_revision,1) then
   raise exception 'The owner reply changes only through its edit function' using errcode='23514',hint='dir_review_reply_final';
  end if;
 end if;
 if not moderating and (new.moderation_status is distinct from old.moderation_status or new.moderation_reason is distinct from old.moderation_reason
  or new.moderated_at is distinct from old.moderated_at or new.moderated_by is distinct from old.moderated_by
  or (old.owner_reply_status is not null and new.owner_reply_status is distinct from old.owner_reply_status)) then
  raise exception 'Review moderation fields are managed by administrators' using errcode='42501',hint='dir_review_moderation_only';end if;
 new.updated_at:=clock_timestamp();
 return new;
end $$;
create or replace function public.dir_qa_protect() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare moderating boolean:=coalesce(current_setting('dir.qa_moderation',true),'')='on';
begin
 if tg_op='DELETE' then raise exception 'Questions and answers are hidden, never deleted' using errcode='23514';end if;
 if tg_op='INSERT' then
  if new.status<>'published' or new.moderated_by is not null then raise exception 'Moderation fields are managed by staff' using errcode='42501';end if;
  return new;
 end if;
 if (to_jsonb(new)-'status'-'moderation_reason'-'moderated_by'-'moderated_at') is distinct from (to_jsonb(old)-'status'-'moderation_reason'-'moderated_by'-'moderated_at') then
  raise exception 'Questions and answers are never edited' using errcode='23514';end if;
 if not moderating then raise exception 'Moderation fields are managed by staff' using errcode='42501';end if;
 return new;
end $$;
create or replace function public.dir_place_actions_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' then
  if (new.actor_id,new.action_id,new.created_at)=(old.actor_id,old.action_id,old.created_at)
   and new.input=public.dir_reservation_receipt_without_person(old.input) and new.result=public.dir_reservation_receipt_without_person(old.result)
   and exists(select 1 from public.dir_reservations r where r.name='Cuenta eliminada' and r.customer_id is not null and r.reference=old.result->>'reference' or r.name='Cuenta eliminada' and r.customer_id is not null and r.id=public.dir_try_uuid(old.input->>'reservationId')) then
   return new;end if;
 end if;
 raise exception 'Directory history, receipts and provenance are immutable' using errcode='23514';
end $$;
drop trigger if exists dir_claim_uploads_immutable on public.dir_claim_uploads;
create trigger dir_claim_uploads_immutable before update or delete on public.dir_claim_uploads for each row execute function public.dir_immutable();
drop function if exists public.dir_claim_uploads_guard();
drop function if exists public.dir_receipt_without_person(jsonb);
drop function if exists public.dir_place_without_manager(uuid,uuid,uuid);
notify pgrst,'reload schema';
commit;
