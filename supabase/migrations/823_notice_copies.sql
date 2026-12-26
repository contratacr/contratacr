-- 823 (2026-12-24): the notices of each person also reach the copy in Cloudflare D1 (docs/infra/avisos-d1.md). The same
-- design as 808: one short note per row changed, written by triggers in the same transaction, so what only SQL writes
-- (messages, applications, follows, Pro, the daily cleanup, the deletion of an account) counts too.
-- Nothing changes for who writes or reads notices, and nothing of the push is touched: its queue is still filled by its own
-- trigger. Needs 808. It waits here until it is applied; then it moves to supabase/migrations.
-- Undo: docs/infra/rollback/823_notice_copies.sql
begin;
set local lock_timeout='5s';

insert into public.area_sync_tables(tbl,area,keys) values('notifications','avisos','{id}');
insert into public.area_sync_state(area) values('avisos');

create trigger area_sync_note_insert after insert on public.notifications referencing new table as changed for each statement execute function public.area_sync_note('avisos','id');
create trigger area_sync_note_update after update on public.notifications referencing old table as before new table as changed for each statement execute function public.area_sync_note('avisos','id');
create trigger area_sync_note_delete after delete on public.notifications referencing old table as changed for each statement execute function public.area_sync_note('avisos','id');
notify pgrst,'reload schema';
commit;
