-- Undo 844 (docs/infra/envio-una-vez.md, section 7). The application may stay as it is: without the functions it writes as before. No case is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.support_reply_once(text,uuid,text,uuid,uuid,text,text,text,jsonb,boolean,jsonb);
drop function if exists public.support_open_pro_once(uuid,uuid,text,jsonb);
drop function if exists public.support_open_once(uuid,text,uuid,text,jsonb,text);
drop function if exists public.support_sends_clean();
drop table if exists public.support_sends;
notify pgrst,'reload schema';
commit;
