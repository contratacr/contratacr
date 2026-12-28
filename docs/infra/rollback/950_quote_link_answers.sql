-- Undo 950. At any time and in any order with the code: without it a quote is only read by its link, as before.
-- The quotes that were answered stay answered. What is lost: which version was accepted, by whom, and that the business wrote it down itself.
-- The links of the quotes of "Mi negocio" stop opening; those quotes are shared again. To keep the answers, copy them first:
--  select * from public.quote_answers;
begin;
set local lock_timeout='5s';
drop trigger if exists quote_accepted_guard on public.quotes;
drop function if exists public.quote_accepted_guard();
drop function if exists public.pro_estimate_business_answer(uuid,uuid,text,text);
drop function if exists public.pro_estimate_link_answer(text,text,text,text);
drop function if exists public.pro_estimate_answer_apply(uuid,text,uuid,timestamptz);
drop function if exists public.pro_estimate_link_read(text);
drop function if exists public.pro_estimate_link_publish(uuid,uuid,integer,text,text);
drop function if exists public.quote_business_answer(uuid,uuid,text,text);
drop function if exists public.quote_link_answer(text,text,timestamptz,text);
drop function if exists public.quote_is_loose(public.quotes);
drop function if exists public.quote_answer_snapshot(public.quotes);
drop function if exists public.quote_answer_name(text);
drop function if exists public.quote_today();
drop table if exists public.quote_answers;
drop table if exists public.pro_estimate_links;
notify pgrst,'reload schema';
commit;
