-- Undo 906. At any time.
begin;
set local lock_timeout='5s';
drop trigger if exists moderation_dir_reviews on public.dir_reviews;
drop function if exists public.dir_review_author_free();
commit;
