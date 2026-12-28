-- 940 (2026-12-27): photos in the reviews of professionals, as those of businesses already have (289, 538). Needs 170, 208, 261 and 166.
--  * Up to five in a review: each one takes a place from 1 to 5, and two cannot take the same one. Nothing else has to count them.
--  * Only whoever wrote the review, with its account open and not restricted, adds photos to it. A review without an account has none.
--  * They wait (pending) until the team approves them. A rejected or withdrawn photo does not change the review.
--  * What is public is decided when it is asked for: a review that is hidden, held or gone takes its photos with it, also by their own address.
--  * The files live where those of the businesses do (photo_store: R2, or the private bucket dir-place-photos), under resenas/<photo>/.
-- Service role only, except the decision of the team, which is made with its own session, like moderate_content (261).
-- The code works the same before this file. Undo: docs/infra/rollback/940_review_photos.sql.
begin;
set local lock_timeout='5s';

create table if not exists public.review_photos(
 id uuid primary key,
 review_id uuid not null references public.reviews(id) on delete cascade,
 uploader_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'pending' check(status in('pending','approved','rejected','hidden','removed')),
 slot smallint check(slot between 1 and 5),
 sha256 text not null check(sha256~'^[a-f0-9]{64}$'),
 width integer not null check(width between 200 and 1600),
 height integer not null check(height between 200 and 1600),
 path_1600 text not null,path_800 text not null,path_320 text not null,
 photo_store text not null default 'supabase' check(photo_store in('supabase','r2')),
 moderated_by uuid,moderated_at timestamptz,moderation_reason text check(length(moderation_reason) between 5 and 1000),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 check((status in('pending','approved'))=(slot is not null)),
 check(path_1600~('^resenas/'||id::text||'/1600\.(webp|jpg)$') and path_800~('^resenas/'||id::text||'/800\.(webp|jpg)$') and path_320~('^resenas/'||id::text||'/320\.(webp|jpg)$'))
);
create unique index if not exists review_photos_slot on public.review_photos(review_id,slot) where slot is not null;
create unique index if not exists review_photos_same on public.review_photos(review_id,sha256) where slot is not null;
create index if not exists review_photos_review on public.review_photos(review_id);
create index if not exists review_photos_uploader on public.review_photos(uploader_id,created_at);
create index if not exists review_photos_pending on public.review_photos(created_at) where status='pending';
alter table public.review_photos enable row level security;
revoke all on public.review_photos from public,anon,authenticated;
grant select,insert,update,delete on public.review_photos to service_role;

-- Whether anybody may see the photos of this review now.
create or replace function public.review_photos_visible(p_review uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select exists(select 1 from public.reviews r join public.professionals p on p.id=r.professional_id
  where r.id=p_review and r.moderation_status='published' and not coalesce(p.is_banned,false) and not public.content_is_held('review',r.id)) $$;

create or replace function public.review_photo_free_slot(p_review uuid) returns smallint
language sql stable security invoker set search_path=public,pg_temp as $$
 select min(n)::smallint from generate_series(1,5) n where not exists(select 1 from public.review_photos x where x.review_id=p_review and x.slot=n) $$;

-- Input: {id, professionalId, sha256, width, height, path1600, path800, path320, store}. The review is the one that p_actor wrote about that professional.
create or replace function public.review_photo_add(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid:=(p_input->>'id')::uuid;pro uuid:=(p_input->>'professionalId')::uuid;rid uuid;ph public.review_photos;place smallint;
begin
 if p_actor is null or pid is null or pro is null then raise exception 'Invalid photo' using errcode='22023';end if;
 if not exists(select 1 from public.profiles a where a.id=p_actor and not coalesce(a.is_disabled,false)) or exists(select 1 from public.moderation_restrictions m where m.user_id=p_actor and m.expires_at>now())
  or exists(select 1 from public.professionals p where p.id=pro and p.profile_id=p_actor) then raise exception 'Not allowed' using errcode='42501';end if;
 -- One person at a time: the limit of the day is looked at below.
 perform pg_advisory_xact_lock(hashtextextended('review-photo:'||p_actor::text,0));
 select r.id into rid from public.reviews r where r.client_id=p_actor and r.professional_id=pro for update;
 if rid is null or not public.review_photos_visible(rid) then raise exception 'Review first' using errcode='P0002',hint='dir_photo_review_missing';end if;
 select * into ph from public.review_photos where id=pid;
 if found then
  if ph.uploader_id<>p_actor or ph.review_id<>rid then raise exception 'Photo id reused' using errcode='23505',hint='dir_photo_duplicate';end if;
  return jsonb_build_object('id',ph.id,'status',ph.status);
 end if;
 if exists(select 1 from public.review_photos x where x.review_id=rid and x.sha256=p_input->>'sha256' and x.slot is not null) then
  raise exception 'Same photo already in this review' using errcode='23505',hint='dir_photo_duplicate';end if;
 place:=public.review_photo_free_slot(rid);
 if place is null then raise exception 'Too many photos in this review' using errcode='54000',hint='dir_photo_review_cap';end if;
 if (select count(*) from public.review_photos x where x.uploader_id=p_actor and x.created_at>clock_timestamp()-interval '1 day')>=20 then
  raise exception 'Too many photos today' using errcode='54000',hint='dir_photo_cap';end if;
 insert into public.review_photos(id,review_id,uploader_id,slot,sha256,width,height,path_1600,path_800,path_320,photo_store)
  values(pid,rid,p_actor,place,p_input->>'sha256',(p_input->>'width')::int,(p_input->>'height')::int,p_input->>'path1600',p_input->>'path800',p_input->>'path320',coalesce(p_input->>'store','supabase'))
  returning * into ph;
 return jsonb_build_object('id',ph.id,'status',ph.status);
end $$;

-- Whoever uploaded it takes it away, for good. Returns where its files are, to delete them. Asked twice, the same.
create or replace function public.review_photo_remove(p_actor uuid,p_id uuid) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare ph public.review_photos;
begin
 select * into ph from public.review_photos where id=p_id for update;
 if not found then raise exception 'Photo not found' using errcode='P0002';end if;
 if p_actor is null or ph.uploader_id<>p_actor then raise exception 'Not your photo' using errcode='42501',hint='dir_photo_not_owner';end if;
 update public.review_photos set status='removed',slot=null,updated_at=clock_timestamp() where id=p_id and status<>'removed';
 return jsonb_build_object('store',ph.photo_store,'paths',jsonb_build_array(ph.path_1600,ph.path_800,ph.path_320),'professionalId',(select r.professional_id from public.reviews r where r.id=ph.review_id));
end $$;

-- What the page of a professional shows to anybody: {review: [photo, ...]}.
create or replace function public.review_photos_public(p_professional uuid) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(jsonb_object_agg(x.review_id,x.photos),'{}') from(
  select f.review_id,jsonb_agg(f.id order by f.slot) photos from public.reviews r join public.review_photos f on f.review_id=r.id and f.status='approved'
  where r.professional_id=p_professional and public.review_photos_visible(r.id) group by f.review_id) x $$;

-- The photos that this person has in its review of that professional.
create or replace function public.review_photos_own(p_actor uuid,p_professional uuid) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'status',f.status) order by f.slot),'[]') from public.reviews r join public.review_photos f on f.review_id=r.id
 where r.client_id=p_actor and r.professional_id=p_professional and f.uploader_id=p_actor and f.slot is not null $$;

-- Where a photo is, only for whoever may see it: anybody when it is approved and its review is public, and otherwise whoever uploaded it or the team.
create or replace function public.review_photo_object(p_id uuid,p_viewer uuid default null,p_staff boolean default false) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('path1600',f.path_1600,'path800',f.path_800,'path320',f.path_320,'store',f.photo_store,'public',v.ok)
 from public.review_photos f cross join lateral(select f.status='approved' and public.review_photos_visible(f.review_id) ok) v
 where f.id=p_id and f.status<>'removed' and(v.ok or coalesce(p_staff,false) or(f.uploader_id=p_viewer and f.slot is not null and public.review_photos_visible(f.review_id))) $$;

-- The decision of the team, with its own session. approve: pending -> approved. reject: pending -> rejected. hide: approved -> hidden. restore: hidden or rejected -> approved.
create or replace function public.review_photo_moderate(p_id uuid,p_decision text,p_expected text,p_reason text default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare ph public.review_photos;why text:=nullif(btrim(coalesce(p_reason,'')),'');nxt text;place smallint;
begin
 if not public.admin_can_moderate() then raise insufficient_privilege;end if;
 if p_decision not in('approve','reject','hide','restore') or p_decision is null or(p_decision<>'approve' and coalesce(length(why),0) not between 5 and 1000) then raise invalid_parameter_value;end if;
 select * into ph from public.review_photos where id=p_id;
 if not found then raise no_data_found;end if;
 -- The review first, as when a photo is added.
 perform 1 from public.reviews r where r.id=ph.review_id for update;
 select * into ph from public.review_photos where id=p_id for update;
 if not found then raise no_data_found;end if;
 if ph.uploader_id=auth.uid() then raise exception 'Staff cannot moderate their own photo' using errcode='42501';end if;
 if ph.status is distinct from p_expected or not(case p_decision when 'approve' then ph.status='pending' when 'reject' then ph.status='pending' when 'hide' then ph.status='approved' else ph.status in('hidden','rejected') end) then
  raise exception 'The photo changed' using errcode='40001';end if;
 nxt:=case p_decision when 'reject' then 'rejected' when 'hide' then 'hidden' else 'approved' end;
 if nxt='approved' then
  place:=coalesce(ph.slot,public.review_photo_free_slot(ph.review_id));
  if place is null then raise exception 'Too many photos in this review' using errcode='54000',hint='dir_photo_review_cap';end if;
 end if;
 update public.review_photos set status=nxt,slot=place,moderated_by=auth.uid(),moderated_at=clock_timestamp(),moderation_reason=why,updated_at=clock_timestamp() where id=p_id;
 insert into public.moderation_actions(actor_id,target_type,target_id,action,reason,before_data,after_data)
  values(auth.uid(),'review',ph.review_id,'photo_'||p_decision,coalesce(why,'Foto aprobada'),jsonb_build_object('photo',p_id,'status',ph.status),jsonb_build_object('photo',p_id,'status',nxt));
 return jsonb_build_object('status',nxt,'professionalId',(select r.professional_id from public.reviews r where r.id=ph.review_id));
end $$;

-- The files to delete before an account: those it uploaded, and those of the reviews that go away with its professional profile.
create or replace function public.account_deletion_review_photos(p_request_id uuid) returns table(path text,store text)
language sql stable security invoker set search_path=public,pg_temp as $$
 select unnest(array[f.path_1600,f.path_800,f.path_320]),f.photo_store
 from public.account_deletion_requests q join public.review_photos f on f.uploader_id=q.user_id
  or f.review_id in(select r.id from public.reviews r join public.professionals p on p.id=r.professional_id where p.profile_id=q.user_id)
 where q.id=p_request_id and q.status<>'completed' $$;

revoke all on function public.review_photos_visible(uuid),public.review_photo_free_slot(uuid),public.review_photo_add(uuid,jsonb),public.review_photo_remove(uuid,uuid),public.review_photos_public(uuid),public.review_photos_own(uuid,uuid),
 public.review_photo_object(uuid,uuid,boolean),public.review_photo_moderate(uuid,text,text,text),public.account_deletion_review_photos(uuid) from public,anon,authenticated;
grant execute on function public.review_photos_visible(uuid),public.review_photo_free_slot(uuid),public.review_photo_add(uuid,jsonb),public.review_photo_remove(uuid,uuid),public.review_photos_public(uuid),public.review_photos_own(uuid,uuid),
 public.review_photo_object(uuid,uuid,boolean),public.account_deletion_review_photos(uuid) to service_role;
grant execute on function public.review_photo_moderate(uuid,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
