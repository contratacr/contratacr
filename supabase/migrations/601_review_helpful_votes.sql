-- Yelp parity Y12 + Y13 (2026-11-29): «Útil» votes on reviews and review sorting, for directory places (dir_reviews)
-- and professional profiles (public.reviews). Both pages render the same review components; only the data differs.
-- * One vote per signed-in person per review: one row per (review, voter) with an `active` flag. Unvoting switches the
--   flag off (the row stays), so voting again does not create a new row and the daily cap cannot be reset by cycling.
-- * Nobody votes on their own review; the managers of a place cannot vote on reviews of that place; a professional
--   cannot vote on reviews of their own profile. Only published reviews (and, for professionals, not held by
--   moderation: content_is_held) can be voted on and are counted.
-- * At most 60 new votes per person per rolling day across both tables (SQLSTATE 54000, hint review_vote_cap); the
--   route adds its own request rate limit.
-- * The votes NEVER feed search ranking or the order of places/professionals: only the review lists read them.
-- * dir_place_reviews_public keeps its contract; dir_place_reviews_sorted is a NEW function for the sorted list with
--   counts and the caller's own state. Voter ids are never returned.
-- Tables: RLS on, service_role only, no DELETE grant. Functions security invoker, pinned search_path, service_role only.
begin;

create table if not exists public.dir_review_helpful_votes(
 review_id uuid not null references public.dir_reviews(id),
 voter_id uuid not null references auth.users(id) on delete cascade,
 active boolean not null default true,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(review_id,voter_id)
);
create index if not exists dir_review_helpful_votes_voter on public.dir_review_helpful_votes(voter_id,created_at desc);
create index if not exists dir_review_helpful_votes_active on public.dir_review_helpful_votes(review_id) where active;

create table if not exists public.review_helpful_votes(
 review_id uuid not null references public.reviews(id) on delete cascade,
 voter_id uuid not null references auth.users(id) on delete cascade,
 active boolean not null default true,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(review_id,voter_id)
);
create index if not exists review_helpful_votes_voter on public.review_helpful_votes(voter_id,created_at desc);
create index if not exists review_helpful_votes_active on public.review_helpful_votes(review_id) where active;

-- ---------------------------------------------------------------- shared: per-person lock + daily cap
create or replace function public.review_helpful_vote_guard(p_actor uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('review-helpful-vote:'||p_actor::text,0));
 if (select count(*) from public.dir_review_helpful_votes where voter_id=p_actor and created_at>clock_timestamp()-interval '1 day')
  +(select count(*) from public.review_helpful_votes where voter_id=p_actor and created_at>clock_timestamp()-interval '1 day')>=60 then
  raise exception 'Too many votes' using errcode='54000',hint='review_vote_cap';end if;
end $$;

-- ---------------------------------------------------------------- places
-- Vote (p_helpful=true) or unvote (false) a published review of the place p_slug. Idempotent: repeating the same
-- call changes nothing. Returns {reviewId, helpful (count), votedByMe}.
create or replace function public.dir_review_helpful_vote(p_actor uuid,p_slug text,p_review_id uuid,p_helpful boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.dir_reviews;v public.dir_review_helpful_votes;n integer;
begin
 if p_actor is null then raise exception 'Sign in to vote' using errcode='42501',hint='review_vote_login';end if;
 if p_review_id is null or p_helpful is null then raise exception 'Invalid vote' using errcode='22023';end if;
 select r0.* into r from public.dir_reviews r0 join public.dir_places p on p.id=r0.place_id
  where r0.id=p_review_id and p.slug=p_slug and r0.moderation_status='published' and public.dir_place_public(p_slug) is not null;
 if not found then raise exception 'Not found' using errcode='P0002';end if;
 if r.author_id=p_actor then raise exception 'Own review' using errcode='42501',hint='review_vote_own';end if;
 if exists(select 1 from public.dir_place_managers where place_id=r.place_id and user_id=p_actor and status='active') then
  raise exception 'Own place' using errcode='42501',hint='review_vote_self';end if;
 select * into v from public.dir_review_helpful_votes where review_id=r.id and voter_id=p_actor;
 if p_helpful and not found then
  perform public.review_helpful_vote_guard(p_actor);
  insert into public.dir_review_helpful_votes(review_id,voter_id) values(r.id,p_actor) on conflict(review_id,voter_id) do update set active=true,updated_at=clock_timestamp();
 elsif found and v.active<>p_helpful then
  update public.dir_review_helpful_votes set active=p_helpful,updated_at=clock_timestamp() where review_id=r.id and voter_id=p_actor;
 end if;
 select count(*) into n from public.dir_review_helpful_votes where review_id=r.id and active;
 return jsonb_build_object('reviewId',r.id,'helpful',n,'votedByMe',p_helpful);
end $$;

-- Published reviews of a place, sorted: p_sort recientes (same order as dir_place_reviews_public) | mejor | peor |
-- utiles (ties: newest first). Page of 20; cursor {offset}. Each item = dir_place_reviews_public's item + helpful,
-- votedByMe, mine. canVote = signed in and not a manager of the place.
create or replace function public.dir_place_reviews_sorted(p_slug text,p_sort text default 'recientes',p_after jsonb default null,p_actor uuid default null) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare pub jsonb:=public.dir_place_public(p_slug);pid uuid;off integer:=0;items jsonb;manager boolean:=false;
begin
 if pub is null then return null;end if;
 if p_sort is null or p_sort not in('recientes','mejor','peor','utiles') then raise exception 'Invalid sort' using errcode='22023';end if;
 if p_after is not null then
  if jsonb_typeof(p_after)<>'object' or jsonb_typeof(p_after->'offset')<>'number' then raise exception 'Invalid cursor' using errcode='22023';end if;
  begin off:=(p_after->>'offset')::integer;exception when others then raise exception 'Invalid cursor' using errcode='22023';end;
  if off<0 or off>10000 then raise exception 'Invalid cursor' using errcode='22023';end if;
 end if;
 select id into pid from public.dir_places where slug=p_slug;
 if p_actor is not null then manager:=exists(select 1 from public.dir_place_managers where place_id=pid and user_id=p_actor and status='active');end if;
 select coalesce(jsonb_agg(x.j order by x.ord),'[]') into items from(
  select row_number() over(order by
    case p_sort when 'mejor' then -r.rating when 'peor' then r.rating when 'utiles' then -coalesce(h.n,0)::numeric else 0 end,
    r.created_at desc,r.id desc) ord,
   jsonb_build_object('id',r.id,'name',r.author_name_snapshot,'rating',r.rating,'comment',r.comment,'guest',r.author_id is null,
   'createdAt',r.created_at,'edited',r.revision>1,
   'ownerReply',case when r.owner_reply_status='published' then jsonb_build_object('text',r.owner_reply,'at',r.owner_reply_at,
     'edited',coalesce(r.owner_reply_revision,1)>1,
     'editedAt',case when coalesce(r.owner_reply_revision,1)>1 then (select hh.at from public.dir_review_reply_history hh where hh.review_id=r.id and hh.revision=r.owner_reply_revision) end) end,
   'helpful',coalesce(h.n,0),
   'votedByMe',p_actor is not null and exists(select 1 from public.dir_review_helpful_votes m where m.review_id=r.id and m.voter_id=p_actor and m.active),
   'mine',p_actor is not null and r.author_id is not distinct from p_actor) j
  from public.dir_reviews r
  left join (select review_id,count(*)::integer n from public.dir_review_helpful_votes where active group by review_id) h on h.review_id=r.id
  where r.place_id=pid and r.moderation_status='published'
  order by ord offset off limit 21) x;
 return jsonb_build_object('summary',pub->'rating','sort',p_sort,'canVote',p_actor is not null and not manager,
  'items',case when jsonb_array_length(items)>20 then items-20 else items end,
  'nextCursor',case when jsonb_array_length(items)>20 then jsonb_build_object('offset',off+20) end);
end $$;

-- ---------------------------------------------------------------- professionals
-- Vote / unvote a published (not held) review of a professional. Same contract as dir_review_helpful_vote.
create or replace function public.review_helpful_vote(p_actor uuid,p_review_id uuid,p_helpful boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.reviews;owner uuid;v public.review_helpful_votes;n integer;
begin
 if p_actor is null then raise exception 'Sign in to vote' using errcode='42501',hint='review_vote_login';end if;
 if p_review_id is null or p_helpful is null then raise exception 'Invalid vote' using errcode='22023';end if;
 select * into r from public.reviews where id=p_review_id and moderation_status='published' and not public.content_is_held('review',id);
 if not found then raise exception 'Not found' using errcode='P0002';end if;
 select profile_id into owner from public.professionals where id=r.professional_id;
 if r.client_id=p_actor then raise exception 'Own review' using errcode='42501',hint='review_vote_own';end if;
 if owner=p_actor then raise exception 'Own profile' using errcode='42501',hint='review_vote_self';end if;
 select * into v from public.review_helpful_votes where review_id=r.id and voter_id=p_actor;
 if p_helpful and not found then
  perform public.review_helpful_vote_guard(p_actor);
  insert into public.review_helpful_votes(review_id,voter_id) values(r.id,p_actor) on conflict(review_id,voter_id) do update set active=true,updated_at=clock_timestamp();
 elsif found and v.active<>p_helpful then
  update public.review_helpful_votes set active=p_helpful,updated_at=clock_timestamp() where review_id=r.id and voter_id=p_actor;
 end if;
 select count(*) into n from public.review_helpful_votes where review_id=r.id and active;
 return jsonb_build_object('reviewId',r.id,'helpful',n,'votedByMe',p_helpful);
end $$;

-- The profile's review list is read (cached, anonymous) by the app itself; this returns only the vote state for that
-- professional's visible reviews: {counts:{reviewId:n}, voted:[reviewId], own:[reviewId], self, canVote}. The app sorts.
create or replace function public.review_helpful_state(p_professional_id uuid,p_actor uuid default null) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare owner uuid;self boolean;
begin
 select profile_id into owner from public.professionals where id=p_professional_id;
 if not found then return null;end if;
 self:=p_actor is not null and owner=p_actor;
 return jsonb_build_object(
  'counts',coalesce((select jsonb_object_agg(r.id,c.n) from public.reviews r
    join (select review_id,count(*)::integer n from public.review_helpful_votes where active group by review_id) c on c.review_id=r.id
    where r.professional_id=p_professional_id and r.moderation_status='published' and not public.content_is_held('review',r.id)),'{}'),
  'voted',case when p_actor is null then '[]'::jsonb else coalesce((select jsonb_agg(v.review_id) from public.review_helpful_votes v join public.reviews r on r.id=v.review_id
    where v.voter_id=p_actor and v.active and r.professional_id=p_professional_id and r.moderation_status='published'),'[]') end,
  'own',case when p_actor is null then '[]'::jsonb else coalesce((select jsonb_agg(r.id) from public.reviews r
    where r.professional_id=p_professional_id and r.client_id=p_actor),'[]') end,
  'self',self,'canVote',p_actor is not null and not self);
end $$;

-- ---------------------------------------------------------------- privileges
alter table public.dir_review_helpful_votes enable row level security;
alter table public.review_helpful_votes enable row level security;
revoke all on public.dir_review_helpful_votes from public,anon,authenticated,service_role;
revoke all on public.review_helpful_votes from public,anon,authenticated,service_role;
grant select,insert,update on public.dir_review_helpful_votes to service_role;
grant select,insert,update on public.review_helpful_votes to service_role;
do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
  and p.proname in('review_helpful_vote_guard','dir_review_helpful_vote','dir_place_reviews_sorted','review_helpful_vote','review_helpful_state') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
