-- Undo 0073 of D1: each start of the application records its phone in Supabase, as always. Nothing waits for it.
drop table if exists phone_seen;
drop table if exists phone_seen_state;
