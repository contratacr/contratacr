-- Undo of 938: every request goes back to a phone that is private until its client chooses. Turn off first the rule `whatsapp_backup` (936).
begin;
drop table public.request_whatsapp_backup;
notify pgrst,'reload schema';
commit;
