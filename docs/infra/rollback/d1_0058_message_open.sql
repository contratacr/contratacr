-- Undo 0058 of D1: without this row every conversation with something new is read in Supabase. Nothing waits for it.
delete from message_object_state where k='open';
