-- Undo 963: with MAIL_D1_WRITE=0 and no row of `mail` in sealed_writes. What it registered stays in the queue.
begin;
drop function if exists public.mail_first_apply(text,uuid,jsonb,timestamptz);
notify pgrst,'reload schema';
commit;
