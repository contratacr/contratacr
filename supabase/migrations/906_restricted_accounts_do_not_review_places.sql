-- 906 (2026-12-26): an account with a restriction (261) cannot write or correct the review of a place, as with those of professionals. Until now dir_review_submit let it.
-- On the table, so that it holds for whoever writes: the site, and what D1 saved first (905, which takes this as a refusal by its hint). Hiding, replying, voting and the average
-- do not touch these columns and go on. A review without an account has no author, and is not looked at. Needs 261 and 274; with or without 905.
-- Undo: docs/infra/rollback/906_restricted_accounts_do_not_review_places.sql, at any time.
begin;
set local lock_timeout='5s';

create or replace function public.dir_review_author_free() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' then
  -- The same text, or the account that wrote it is being deleted (817), which nothing may stop.
  if (new.rating,new.comment) is not distinct from (old.rating,old.comment) or(new.moderation_status='hidden' and new.comment='[Contenido eliminado por solicitud del usuario]') then return new;end if;
 -- Written before, and brought with its date from the old profile of the business (670).
 elsif new.created_at<now()-interval '1 minute' then return new;end if;
 if exists(select 1 from public.moderation_restrictions s where s.user_id=new.author_id and s.expires_at>clock_timestamp()) then
  raise exception 'Restricted account' using errcode='42501',hint='dir_review_restricted';end if;
 return new;
end $$;
revoke all on function public.dir_review_author_free() from public,anon,authenticated;
drop trigger if exists moderation_dir_reviews on public.dir_reviews;
create trigger moderation_dir_reviews before insert or update of rating,comment on public.dir_reviews for each row execute function public.dir_review_author_free();
commit;
