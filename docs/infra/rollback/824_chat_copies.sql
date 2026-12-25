-- Undo 824 (docs/infra/chat-d1.md), before the undo of 808. First CHAT_D1_SYNC and CHAT_D1_READ off and deployed.
-- No message is touched. The copy in D1 keeps what it had: it is private, so empty it (delete from direct_messages,
-- direct_conversations and user_blocks in contratacr-datos).
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_note_insert on public.direct_conversations;drop trigger if exists area_sync_note_update on public.direct_conversations;drop trigger if exists area_sync_note_delete on public.direct_conversations;
drop trigger if exists area_sync_note_insert on public.direct_messages;drop trigger if exists area_sync_note_update on public.direct_messages;drop trigger if exists area_sync_note_delete on public.direct_messages;
drop trigger if exists area_sync_note_insert on public.user_blocks;drop trigger if exists area_sync_note_update on public.user_blocks;drop trigger if exists area_sync_note_delete on public.user_blocks;
delete from public.area_sync_log where area='chat';
delete from public.area_sync_tables where area='chat';
delete from public.area_sync_state where area='chat';
notify pgrst,'reload schema';
commit;
