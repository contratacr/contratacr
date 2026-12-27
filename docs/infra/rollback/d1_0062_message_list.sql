-- Undo 0062 of D1: without this row the list and the unread number say only what Supabase has. Nothing waits for it.
delete from message_object_state where k='list';
