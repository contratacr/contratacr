-- Undo 0059 of D1: without this row Supabase says who may hear or open each file. Nothing waits for it.
delete from message_object_state where k='hear';
