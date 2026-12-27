-- Undoes 925. Before: `quotes` and `cases` of `estados` in 0 in D1, `select count(*) from pending_writes where area='estados'` in 0, and 0070 of D1 undone (d1_0070_states_first.sql): with the area
-- still in D1, its copy would fail every minute. Nothing that was saved is lost.
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_state_maker on public.professionals;
drop trigger if exists area_sync_state_insert on public.quotes;drop trigger if exists area_sync_state_update on public.quotes;drop trigger if exists area_sync_state_delete on public.quotes;
drop trigger if exists area_sync_state_insert on public.support_tickets;drop trigger if exists area_sync_state_update on public.support_tickets;drop trigger if exists area_sync_state_delete on public.support_tickets;
drop trigger if exists area_sync_state_insert on public.pro_request_quotes;drop trigger if exists area_sync_state_delete on public.pro_request_quotes;
drop trigger if exists area_sync_state_insert on public.pro_quote_choices;drop trigger if exists area_sync_state_delete on public.pro_quote_choices;
drop function if exists public.area_sync_note_maker();
drop function if exists public.apply_quote_states(jsonb,jsonb);drop function if exists public.apply_case_states(jsonb,jsonb);
delete from public.area_sync_log where area='estados';
delete from public.area_sync_state where area='estados';
delete from public.area_sync_tables where area='estados';
drop view if exists public.quote_states;drop view if exists public.case_states;
notify pgrst,'reload schema';
commit;
