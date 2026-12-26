-- 824 (2026-12-24): direct messages and blocks also reach the copy in Cloudflare D1 (docs/infra/chat-d1.md). The same design as
-- 808: one short note per row changed, written by triggers in the same transaction, so what only SQL writes (the atomic send,
-- cards, the deletion of an account) counts too.
-- Nothing changes for who sends or reads: not the send functions, not the notices, not the push. Needs 808. It waits here until
-- it is applied; then it moves to supabase/migrations.
-- Undo: docs/infra/rollback/824_chat_copies.sql
begin;
set local lock_timeout='5s';

insert into public.area_sync_tables(tbl,area,keys) values
 ('direct_conversations','chat','{id}'),('direct_messages','chat','{id}'),('user_blocks','chat','{blocker_id,blocked_id}');
insert into public.area_sync_state(area) values('chat');

create trigger area_sync_note_insert after insert on public.direct_conversations referencing new table as changed for each statement execute function public.area_sync_note('chat','id');
create trigger area_sync_note_update after update on public.direct_conversations referencing old table as before new table as changed for each statement execute function public.area_sync_note('chat','id');
create trigger area_sync_note_delete after delete on public.direct_conversations referencing old table as changed for each statement execute function public.area_sync_note('chat','id');
create trigger area_sync_note_insert after insert on public.direct_messages referencing new table as changed for each statement execute function public.area_sync_note('chat','id');
create trigger area_sync_note_update after update on public.direct_messages referencing old table as before new table as changed for each statement execute function public.area_sync_note('chat','id');
create trigger area_sync_note_delete after delete on public.direct_messages referencing old table as changed for each statement execute function public.area_sync_note('chat','id');
create trigger area_sync_note_insert after insert on public.user_blocks referencing new table as changed for each statement execute function public.area_sync_note('chat','blocker_id','blocked_id');
create trigger area_sync_note_update after update on public.user_blocks referencing old table as before new table as changed for each statement execute function public.area_sync_note('chat','blocker_id','blocked_id');
create trigger area_sync_note_delete after delete on public.user_blocks referencing old table as changed for each statement execute function public.area_sync_note('chat','blocker_id','blocked_id');
notify pgrst,'reload schema';
commit;
