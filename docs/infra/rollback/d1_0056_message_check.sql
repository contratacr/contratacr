-- Undo 0056 of D1: without this row everything is read in Supabase. Nothing waits for it.
delete from message_object_state where k='check';
