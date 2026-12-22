-- Rollback of supabase/migrations/780_account_column_permissions.sql. Run by hand, only if a form stops saving.
-- Returns the table grants to the state of migration 779 (row policies still apply). Kept on purpose, because nothing
-- depends on the old behaviour: public.handle_new_user() and public.get_my_professional().
-- To undo one table only, run its block alone inside begin/commit.
begin;
set local lock_timeout = '5s';

-- 1. Professional profiles
grant insert, update, delete on table public.professionals to anon, authenticated;

-- 2. Accounts
drop trigger if exists aa_profiles_owner_write_rules on public.profiles;
drop function if exists public.profiles_owner_write_rules();
grant insert, update, delete on table public.profiles to anon, authenticated;

-- 3. Reviews
grant select, insert, update, delete on table public.reviews to anon, authenticated;

-- 4. Catalogue tables
grant select, insert, update, delete on table public.provincias, public.cantones, public.category_groups to anon, authenticated;
drop policy if exists "Provinces are readable by everyone" on public.provincias;
drop policy if exists "Cantons are readable by everyone" on public.cantones;
drop policy if exists "Category groups are readable by everyone" on public.category_groups;
alter table public.provincias disable row level security;
alter table public.cantones disable row level security;
alter table public.category_groups disable row level security;

notify pgrst, 'reload schema';
commit;
