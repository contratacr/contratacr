-- Undo of 937: what the round did is forgotten. Turn off first the rules of the round (936); without this table they do nothing.
begin;
drop table public.publication_round_log;
notify pgrst,'reload schema';
commit;
