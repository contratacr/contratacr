-- Review reactions (2026-12-09, Yelp model): besides «Útil» (604, unchanged), a signed-in person can react to a published
-- review with «Gracias», «Me encanta» or «Uy». Both review kinds: directory places (dir_reviews, kind 'place') and
-- professional profiles (public.reviews, kind 'pro').
-- * One row per (kind, review, person, reaction). Toggling off deletes the row; a person may hold several reactions.
-- * Same rules as the «Útil» votes: only published reviews (professionals: not held by moderation), never one's own
--   review, never the managers of the place / the professional on their own profile. At most 120 new reactions per
--   person per rolling day (SQLSTATE 54000, hint review_reaction_cap); the route adds its own request rate limit.
-- * Reactions NEVER feed search ranking or list order. Reactor ids are never returned: counts plus the caller's own.
-- * RLS on. Signed-in people may only read their own rows; every write and the counts go through the functions below
--   (security definer, pinned search_path, service_role only), called by /api/review-reactions.
-- The app hides the reactions while this migration is not applied (the counts call fails and returns null).
begin;

create table if not exists public.review_reactions(
 review_kind text not null check(review_kind in('place','pro')),
 review_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 reaction text not null check(reaction in('gracias','me_encanta','uy')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(review_kind,review_id,user_id,reaction)
);
create index if not exists review_reactions_review on public.review_reactions(review_kind,review_id);
create index if not exists review_reactions_user on public.review_reactions(user_id,created_at desc);

alter table public.review_reactions enable row level security;
revoke all on public.review_reactions from public,anon,authenticated,service_role;
grant select on public.review_reactions to authenticated;
grant select,insert,delete on public.review_reactions to service_role;
drop policy if exists review_reactions_own_read on public.review_reactions;
create policy review_reactions_own_read on public.review_reactions for select to authenticated using(user_id=auth.uid());

-- ---------------------------------------------------------------- counts
-- Counts per review for up to 200 ids of one kind, plus the reactions of p_actor (null = anonymous). Only published
-- reviews are counted. Returns {"<reviewId>":{"gracias":n,"me_encanta":n,"uy":n,"mine":["gracias",...]}, ...}.
create or replace function public.review_reaction_counts(p_kind text,p_ids uuid[],p_actor uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare ids uuid[];
begin
 if p_kind is null or p_kind not in('place','pro') then raise exception 'Invalid kind' using errcode='22023';end if;
 if p_ids is null or coalesce(array_length(p_ids,1),0)=0 then return '{}'::jsonb;end if;
 if array_length(p_ids,1)>200 then raise exception 'Too many ids' using errcode='22023';end if;
 if p_kind='place' then
  select array_agg(r.id) into ids from public.dir_reviews r where r.id=any(p_ids) and r.moderation_status='published';
 else
  select array_agg(r.id) into ids from public.reviews r where r.id=any(p_ids) and r.moderation_status='published' and not public.content_is_held('review',r.id);
 end if;
 if ids is null then return '{}'::jsonb;end if;
 return coalesce((select jsonb_object_agg(x.id,jsonb_build_object(
   'gracias',(select count(*) from public.review_reactions a where a.review_kind=p_kind and a.review_id=x.id and a.reaction='gracias'),
   'me_encanta',(select count(*) from public.review_reactions a where a.review_kind=p_kind and a.review_id=x.id and a.reaction='me_encanta'),
   'uy',(select count(*) from public.review_reactions a where a.review_kind=p_kind and a.review_id=x.id and a.reaction='uy'),
   'mine',case when p_actor is null then '[]'::jsonb else coalesce((select jsonb_agg(a.reaction order by a.reaction) from public.review_reactions a
     where a.review_kind=p_kind and a.review_id=x.id and a.user_id=p_actor),'[]'::jsonb) end))
  from unnest(ids) as x(id)),'{}'::jsonb);
end $$;

-- ---------------------------------------------------------------- toggle
-- p_on=true adds the reaction, false removes it. Idempotent. Returns {reviewId, reaction, count, mine}.
create or replace function public.review_react(p_actor uuid,p_kind text,p_review_id uuid,p_reaction text,p_on boolean) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare author uuid;place uuid;owner uuid;n integer;mine boolean;
begin
 if p_actor is null then raise exception 'Sign in to react' using errcode='42501',hint='review_reaction_login';end if;
 if p_kind is null or p_kind not in('place','pro') or p_review_id is null or p_on is null
  or p_reaction is null or p_reaction not in('gracias','me_encanta','uy') then raise exception 'Invalid reaction' using errcode='22023';end if;
 if p_kind='place' then
  select r.author_id,r.place_id into author,place from public.dir_reviews r where r.id=p_review_id and r.moderation_status='published';
  if not found then raise exception 'Not found' using errcode='P0002';end if;
  if exists(select 1 from public.dir_place_managers where place_id=place and user_id=p_actor and status='active') then
   raise exception 'Own place' using errcode='42501',hint='review_reaction_self';end if;
 else
  select r.client_id,p.profile_id into author,owner from public.reviews r join public.professionals p on p.id=r.professional_id
   where r.id=p_review_id and r.moderation_status='published' and not public.content_is_held('review',r.id);
  if not found then raise exception 'Not found' using errcode='P0002';end if;
  if owner=p_actor then raise exception 'Own profile' using errcode='42501',hint='review_reaction_self';end if;
 end if;
 if author=p_actor then raise exception 'Own review' using errcode='42501',hint='review_reaction_own';end if;
 if p_on then
  perform pg_advisory_xact_lock(hashtextextended('review-reaction:'||p_actor::text,0));
  if not exists(select 1 from public.review_reactions where review_kind=p_kind and review_id=p_review_id and user_id=p_actor and reaction=p_reaction) then
   if (select count(*) from public.review_reactions where user_id=p_actor and created_at>clock_timestamp()-interval '1 day')>=120 then
    raise exception 'Too many reactions' using errcode='54000',hint='review_reaction_cap';end if;
   insert into public.review_reactions(review_kind,review_id,user_id,reaction) values(p_kind,p_review_id,p_actor,p_reaction) on conflict do nothing;
  end if;
 else
  delete from public.review_reactions where review_kind=p_kind and review_id=p_review_id and user_id=p_actor and reaction=p_reaction;
 end if;
 select count(*) into n from public.review_reactions where review_kind=p_kind and review_id=p_review_id and reaction=p_reaction;
 mine:=exists(select 1 from public.review_reactions where review_kind=p_kind and review_id=p_review_id and user_id=p_actor and reaction=p_reaction);
 return jsonb_build_object('reviewId',p_review_id,'reaction',p_reaction,'count',n,'mine',mine);
end $$;

-- ---------------------------------------------------------------- privileges
do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
  and p.proname in('review_reaction_counts','review_react') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
