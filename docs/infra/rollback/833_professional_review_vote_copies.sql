-- Undo 833 (docs/infra/votos-d1.md), before the undo of 814. First REVIEW_VOTES_D1_READ and REVIEW_VOTES_D1_SYNC off and deployed. No review or vote is touched.
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_review_state on public.professionals;
drop trigger if exists area_sync_review_state on public.moderation_holds;
drop function if exists public.area_sync_note_review_state();
drop trigger if exists area_sync_review_state_insert on public.reviews;
drop trigger if exists area_sync_review_state_update on public.reviews;
drop trigger if exists area_sync_review_state_delete on public.reviews;
drop trigger if exists area_sync_review_vote_insert on public.review_helpful_votes;
drop trigger if exists area_sync_review_vote_update on public.review_helpful_votes;
drop trigger if exists area_sync_review_vote_delete on public.review_helpful_votes;
delete from public.area_sync_log where area='votos';
delete from public.area_sync_tables where area='votos';
delete from public.area_sync_state where area='votos';
drop view if exists public.pro_review_votes;
drop view if exists public.pro_review_states;
notify pgrst,'reload schema';
commit;
