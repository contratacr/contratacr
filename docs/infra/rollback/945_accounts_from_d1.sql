-- Undo 945. Only with the accounts led by Supabase (`leads` 0 in D1) and nothing waiting there in person_changes: while D1 leads, a new account could not be created without it.
begin;
set local lock_timeout='5s';
drop function if exists public.accounts_export();
drop function if exists public.accounts_apply(jsonb);
drop table if exists public.accounts_from_d1;
drop table if exists public.accounts_door;
notify pgrst,'reload schema';
commit;
