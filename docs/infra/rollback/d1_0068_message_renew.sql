-- Undo 0068 of D1: without this row an open conversation is read again from Supabase every ten minutes. Nothing waits for it.
delete from message_object_state where k='renew';
