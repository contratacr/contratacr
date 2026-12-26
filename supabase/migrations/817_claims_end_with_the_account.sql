-- 817 (2026-12-24): the claims, the permissions and what a person wrote in the directory end with their account (docs/infra/reclamos-d1.md, section 7).
--  * Claims of a business or a brand: the open ones are withdrawn; all of them lose the e-mail, the note, the evidence and the codes. The check of a
--    phone and the list of uploaded documents are deleted; the files themselves, before, by the cleanup of files that every deletion already does.
--  * Permissions: revoked. A business or a brand without anyone left is unclaimed again and keeps its page and its data. With another active person
--    it stays claimed; a manager is not made an owner.
--  * Reviews, questions and answers: as the reviews of a professional, they leave with the account. Here no row is deleted, so they are hidden,
--    without name nor text, and stop counting in the rating. What was answered as the business stays, with the name of the business.
--  * The receipts of that account, which repeat what was typed, lose it too.
-- Only when an account is deleted from now on: those deleted before are not touched. The history of the directory stays immutable; the only change
-- allowed is this one, and only when the account is really gone. After 815.
-- Undo: docs/infra/rollback/817_claims_end_with_the_account.sql (before that of 815)
begin;
set local lock_timeout='5s';

-- ---------------------------------------------------------------- rules that a closed claim without its person could not meet
do $$declare c record;n integer:=0;begin
 if not exists(select 1 from pg_constraint where conrelid='public.dir_place_claims'::regclass and conname='dir_place_claims_email_check') then
  for c in select conname from pg_constraint where conrelid='public.dir_place_claims'::regclass and contype='c' and pg_get_constraintdef(oid) like '%contact_email IS NOT NULL%' loop
   execute format('alter table public.dir_place_claims drop constraint %I',c.conname);n:=n+1;end loop;
  if n<>1 then raise exception 'The e-mail rule of dir_place_claims is not the expected one';end if;
  alter table public.dir_place_claims add constraint dir_place_claims_email_check check(case when method='email_domain' then contact_email is not null or status not in('open','code_sent') else contact_email is null end);
 end if;
 if not exists(select 1 from pg_constraint where conrelid='public.dir_brand_claims'::regclass and conname='dir_brand_claims_state_check') then
  n:=0;
  for c in select conname from pg_constraint where conrelid='public.dir_brand_claims'::regclass and contype='c'
    and(pg_get_constraintdef(oid) like '%documents%' or pg_get_constraintdef(oid) like '%''approved''%' or pg_get_constraintdef(oid) like '%status%reviewed_at IS NULL%') loop
   execute format('alter table public.dir_brand_claims drop constraint %I',c.conname);n:=n+1;end loop;
  if n<>3 then raise exception 'The rules of dir_brand_claims are not the expected ones';end if;
  alter table public.dir_brand_claims add constraint dir_brand_claims_state_check check(status in('open','approved','rejected','withdrawn') and (status in('open','withdrawn'))=(reviewed_at is null)),
   add constraint dir_brand_claims_documents_check check(jsonb_typeof(documents)='array' and jsonb_array_length(documents) between case when status='open' then 1 else 0 end and 5);
 end if;
end $$;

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

-- ---------------------------------------------------------------- the only exception of each immutable table
create or replace function public.dir_place_claims_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare personal text[]:='{contact_email,note,evidence,otp_hash,otp_expires_at,updated_at}';
begin
 if tg_op='DELETE' then raise exception 'Claims are never deleted' using errcode='23514';end if;
 -- 817: a closed claim whose account was deleted.
 if old.status not in('open','code_sent') and new.evidence='{}' and num_nonnulls(new.contact_email,new.note,new.otp_hash,new.otp_expires_at)=0
  and (to_jsonb(new)-personal)=(to_jsonb(old)-personal) and not exists(select 1 from public.profiles p where p.id=old.claimant_id) then
  new.updated_at:=clock_timestamp();return new;end if;
 if new.id<>old.id or new.place_id<>old.place_id or new.claimant_id<>old.claimant_id or new.method<>old.method
  or new.is_dispute<>old.is_dispute or new.self_signup<>old.self_signup or new.created_at<>old.created_at
  or new.contact_email is distinct from old.contact_email or new.evidence is distinct from old.evidence then
  raise exception 'Claim identity is immutable' using errcode='23514';end if;
 if old.status not in('open','code_sent') then raise exception 'A closed claim is final' using errcode='23514';end if;
 if new.otp_attempts<old.otp_attempts or new.otp_sends<old.otp_sends then raise exception 'Claim counters never decrease' using errcode='23514';end if;
 new.updated_at:=clock_timestamp();
 return new;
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
  -- 817: a closed claim whose account was deleted.
  if old.status<>'open' and new.documents='[]' and new.note is null and (to_jsonb(new)-'documents'-'note')=(to_jsonb(old)-'documents'-'note')
   and not exists(select 1 from public.profiles p where p.id=old.claimant_id) then return new;end if;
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
 erased text[]:='{author_name_snapshot,comment,moderation_status,moderation_reason,updated_at}';
begin
 if tg_op='DELETE' then raise exception 'Reviews are hidden, never deleted' using errcode='23514';end if;
 if tg_op='INSERT' then
  if not moderating and (new.moderation_status<>'published' or new.moderation_reason is not null or new.moderated_by is not null or new.owner_reply is not null) then
   raise exception 'Review moderation fields are managed by administrators' using errcode='42501',hint='dir_review_moderation_only';end if;
  return new;
 end if;
 -- 817: the account that wrote it was deleted. Nobody publishes it again.
 if new.moderation_status='hidden' and new.author_name_snapshot='Cuenta eliminada' and new.comment='[Contenido eliminado por solicitud del usuario]'
  and (to_jsonb(new)-erased)=(to_jsonb(old)-erased) and old.author_id is not null and not exists(select 1 from public.profiles p where p.id=old.author_id) then
  new.updated_at:=clock_timestamp();return new;end if;
 if old.author_name_snapshot='Cuenta eliminada' and old.comment='[Contenido eliminado por solicitud del usuario]' and new.moderation_status<>'hidden' then
  raise exception 'The review of a deleted account is final' using errcode='23514';end if;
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
 erased text[]:='{author_name_snapshot,body,status,moderation_reason}';
begin
 if tg_op='DELETE' then raise exception 'Questions and answers are hidden, never deleted' using errcode='23514';end if;
 if tg_op='INSERT' then
  if new.status<>'published' or new.moderated_by is not null then raise exception 'Moderation fields are managed by staff' using errcode='42501';end if;
  return new;
 end if;
 -- 817: the account that wrote it was deleted. What a person said leaves; what a business answered stays, with the name of the business.
 if not exists(select 1 from public.profiles p where p.id=coalesce((to_jsonb(old)->>'member_id')::uuid,old.author_id)) then
  if new.status='hidden' and new.author_name_snapshot='Cuenta eliminada' and new.body='[Contenido eliminado por solicitud del usuario]' and (to_jsonb(new)-erased)=(to_jsonb(old)-erased) then return new;end if;
  if to_jsonb(old)->>'is_owner'='true' and (to_jsonb(new)-'author_name_snapshot')=(to_jsonb(old)-'author_name_snapshot')
   and exists(select 1 from public.dir_questions q join public.dir_places p on p.id=q.place_id where q.id=(to_jsonb(old)->>'question_id')::uuid and left(p.name,80)=new.author_name_snapshot) then return new;end if;
 end if;
 if old.author_name_snapshot='Cuenta eliminada' and old.body='[Contenido eliminado por solicitud del usuario]' and new.status<>'hidden' then raise exception 'What a deleted account wrote is final' using errcode='23514';end if;
 if (to_jsonb(new)-'status'-'moderation_reason'-'moderated_by'-'moderated_at') is distinct from (to_jsonb(old)-'status'-'moderation_reason'-'moderated_by'-'moderated_at') then
  raise exception 'Questions and answers are never edited' using errcode='23514';end if;
 if not moderating then raise exception 'Moderation fields are managed by staff' using errcode='42501';end if;
 return new;
end $$;

-- What a receipt keeps without its person: what was asked and answered, not what was typed nor where a code was sent.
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

create or replace function public.dir_claim_uploads_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' and not exists(select 1 from public.profiles p where p.id=old.uploader_id) then return old;end if;
 raise exception 'Directory history, receipts and provenance are immutable' using errcode='23514';
end $$;
drop trigger if exists dir_claim_uploads_immutable on public.dir_claim_uploads;
create trigger dir_claim_uploads_immutable before update or delete on public.dir_claim_uploads for each row execute function public.dir_claim_uploads_guard();

-- ---------------------------------------------------------------- a business without anyone
-- Unclaimed again. "Managed by the business" (level claimed) only came from the claim: it goes back to what it was. A verification stays.
create or replace function public.dir_place_without_manager(p_place uuid,p_actor uuid,p_action uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;before jsonb;lvl text;
begin
 select * into p from public.dir_places where id=p_place for update;
 before:=public.dir_place_snapshot(p_place)||jsonb_build_object('claimStatus',p.claim_status);lvl:=p.verification_level;
 if lvl='claimed' then
  select h.before->>'verificationLevel' into lvl from public.dir_place_history h where h.place_id=p_place and h.after->>'verificationLevel'='claimed' and h.before->>'verificationLevel' in('unverified','imported') order by h.id desc limit 1;
  lvl:=coalesce(lvl,'unverified');
  insert into public.dir_field_provenance(place_id,field,source_id,source_ref,action_id) values(p_place,'verification','contratacr','account-deleted',p_action);
 end if;
 update public.dir_places set claim_status='unclaimed',verification_level=lvl,revision=revision+1,updated_at=clock_timestamp() where id=p_place returning * into p;
 insert into public.dir_place_history(place_id,action_id,actor_id,action,revision,before,after)
 values(p_place,p_action,p_actor,'verify',p.revision,before,public.dir_place_snapshot(p_place)||jsonb_build_object('claimStatus',p.claim_status));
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
 elsif c.is_dispute and not exists(select 1 from public.dir_place_managers m where m.place_id=c.place_id and m.status='active') then
  -- 817: whoever managed it deleted their account while the dispute was open.
  perform public.dir_place_without_manager(c.place_id,p_actor,public.dir_derived_uuid(p_action,'claim-place'));
 else
  perform public.dir_claim_place_set(c.place_id,p_actor,public.dir_derived_uuid(p_action,'claim-place'),case when c.is_dispute then 'claimed' else 'unclaimed' end,null,c.id);
 end if;
 insert into public.dir_place_claim_events(claim_id,actor_id,event,from_status,to_status) values(c.id,p_actor,p_status,c.status,p_status);
 select verification_level into lvl from public.dir_places where id=c.place_id;
 return jsonb_build_object('claimId',c.id,'status',p_status,'verificationLevel',lvl);
end $$;

-- ---------------------------------------------------------------- the account ends
create or replace function public.dir_claims_end_with_account() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare c record;gone constant text:='[Contenido eliminado por solicitud del usuario]';nobody constant text:='Cuenta eliminada';
begin
 for c in select id,place_id from public.dir_place_claims where claimant_id=old.id and status in('open','code_sent') order by place_id loop
  perform pg_advisory_xact_lock(hashtextextended('dir-place:'||c.place_id::text,0));
  if exists(select 1 from public.dir_place_claims where id=c.id and status in('open','code_sent')) then
   perform public.dir_claim_finish(c.id,'withdrawn',old.id,gen_random_uuid(),null,null);end if;
 end loop;
 update public.dir_place_claims set contact_email=null,note=null,evidence='{}',otp_hash=null,otp_expires_at=null
  where claimant_id=old.id and (num_nonnulls(contact_email,note,otp_hash)>0 or evidence<>'{}');
 delete from public.dir_place_phone_checks where user_id=old.id;
 delete from public.dir_claim_uploads where uploader_id=old.id;
 for c in select id,place_id from public.dir_place_managers where user_id=old.id and status='active' order by place_id loop
  perform pg_advisory_xact_lock(hashtextextended('dir-place:'||c.place_id::text,0));
  update public.dir_place_managers set status='revoked',revoked_by=old.id,revoked_at=clock_timestamp(),revoke_reason='left' where id=c.id and status='active';
  -- While a dispute is open the team decides it first (dir_claim_finish).
  if exists(select 1 from public.dir_places where id=c.place_id and claim_status='claimed') and not exists(select 1 from public.dir_place_managers where place_id=c.place_id and status='active') then
   perform public.dir_place_without_manager(c.place_id,old.id,gen_random_uuid());end if;
 end loop;

 for c in select id,brand_id from public.dir_brand_claims where claimant_id=old.id and status='open' order by brand_id loop
  perform 1 from public.dir_brands where id=c.brand_id for update;
  update public.dir_brand_claims set status='withdrawn' where id=c.id and status='open';
  if found then
   update public.dir_brands set claim_status='unclaimed',revision=revision+1 where id=c.brand_id and status='active' and claim_status='claim_pending';
   insert into public.dir_brand_history(brand_id,action,actor_id,action_id,after) values(c.brand_id,'claim',old.id,gen_random_uuid(),jsonb_build_object('claimId',c.id,'status','withdrawn'));end if;
 end loop;
 update public.dir_brand_claims set documents='[]',note=null where claimant_id=old.id and (documents<>'[]' or note is not null);
 for c in select id,brand_id,claim_id from public.dir_brand_managers where user_id=old.id and status='active' order by brand_id loop
  perform 1 from public.dir_brands where id=c.brand_id for update;
  update public.dir_brand_managers set status='revoked' where id=c.id;
  if not exists(select 1 from public.dir_brand_managers where brand_id=c.brand_id and status='active') then
   update public.dir_brands set claim_status='unclaimed',revision=revision+1 where id=c.brand_id and status='active' and claim_status='claimed';end if;
  insert into public.dir_brand_history(brand_id,action,actor_id,action_id,after) values(c.brand_id,'claim',old.id,gen_random_uuid(),jsonb_build_object('claimId',c.claim_id,'status','revoked'));
 end loop;

 update public.dir_reviews set moderation_reason=case moderation_status when 'hidden' then moderation_reason else nobody end,moderation_status='hidden',author_name_snapshot=nobody,comment=gone where author_id=old.id;
 update public.dir_questions set moderation_reason=case status when 'hidden' then moderation_reason else nobody end,status='hidden',author_name_snapshot=nobody,body=gone where author_id=old.id;
 update public.dir_answers set moderation_reason=case status when 'hidden' then moderation_reason else nobody end,status='hidden',author_name_snapshot=nobody,body=gone
  where author_id=old.id and member_id is null and not is_owner;
 -- An answer of the business is only touched if it was saved with the name of the person.
 update public.dir_answers a set author_name_snapshot=left(p.name,80) from public.dir_questions q join public.dir_places p on p.id=q.place_id
  where q.id=a.question_id and a.is_owner and coalesce(a.member_id,a.author_id)=old.id and a.author_name_snapshot=left(btrim(old.full_name),80) and a.author_name_snapshot<>left(p.name,80);
 update public.dir_place_actions set input=public.dir_receipt_without_person(input),result=public.dir_receipt_without_person(result)
  where actor_id=old.id and (input<>public.dir_receipt_without_person(input) or result<>public.dir_receipt_without_person(result));
 return null;
end $$;
revoke all on function public.dir_claims_end_with_account(),public.dir_claim_uploads_guard(),public.dir_receipt_without_person(jsonb),public.dir_place_without_manager(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.dir_place_without_manager(uuid,uuid,uuid) to service_role;
drop trigger if exists dir_claims_end_with_account on public.profiles;
create trigger dir_claims_end_with_account after delete on public.profiles for each row execute function public.dir_claims_end_with_account();
notify pgrst,'reload schema';
commit;
