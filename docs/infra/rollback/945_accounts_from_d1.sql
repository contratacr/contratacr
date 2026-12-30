-- Undo 945. Only with the accounts led by Supabase (`leads` 0 in D1) and nothing waiting there in person_changes: while D1 leads, a new account could not be created without it.
begin;
set local lock_timeout='5s';
-- With its six triggers: the tables of auth are not of this role, and it cannot take them away one by one.
drop function if exists public.accounts_only_from_d1() cascade;
drop function if exists public.accounts_guard(boolean);
drop function if exists public.accounts_guarded();
drop function if exists public.accounts_export();
drop function if exists public.accounts_apply(jsonb);
drop function if exists public.accounts_has_data(uuid);
drop table if exists public.accounts_from_d1;
drop table if exists public.accounts_door;
notify pgrst,'reload schema';
commit;
