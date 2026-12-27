-- Undo 0057 of D1: Supabase is asked again each time. Nothing waits here.
delete from message_object_state where k='invite';
drop table review_invites;
