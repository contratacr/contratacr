-- Undo 0060 of D1: without this row Supabase says who may upload to each conversation. Nothing waits for it.
delete from message_object_state where k='upload';
