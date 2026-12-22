-- Column permissions for accounts, professional profiles, reviews and the public catalogue tables.
--
-- Rule: the browser roles (anon, authenticated) write only the columns a person edits in their own forms, and read
-- only the columns a public page shows. Account state (role, verification, moderation, ratings, counters, origin) is
-- written by the server (service_role) and by the existing SECURITY DEFINER functions, which run as their owner and
-- are not affected by these grants.
--
-- No application change is needed. A column added later starts without browser write access: grant it in its own
-- migration when a form needs it.
-- Rollback: docs/infra/rollback/780_account_column_permissions.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Professional profiles: the owner edits the content of the profile. Rows are created by the registration API.
revoke insert, update, delete, truncate, references, trigger on table public.professionals from public, anon, authenticated;
grant update (
  bio, business_name, public_business_name_only, account_type, category_id, professions, services, pricing, hourly_rate,
  years_experience, languages, certifications, cv_profile, affiliations, insurance_networks, social_links,
  portfolio_urls, portfolio_items, whatsapp, call_phone, allow_phone_call, contact_email, contact_preference,
  provincia_id, canton_id, address, formatted_address, lat, lng, service_radius_km, service_type, workplaces,
  coverage_areas, coverage_provincias, coverage_country, search_provincias, search_cantones, videoconsulta,
  is_available, availability, availability_public
) on table public.professionals to authenticated;

-- 2. Accounts: the person edits name, photo, phone and preferences, and enters the identity number once (trigger
--    below). Rows are created by handle_new_user() and by the registration API.
revoke insert, update, delete, truncate, references, trigger on table public.profiles from public, anon, authenticated;
grant update (full_name, avatar_url, phone, cedula, confirmaciones_de_lectura) on table public.profiles to authenticated;

-- SECURITY INVOKER on purpose: current_user is the browser role only for a direct write. Inside a SECURITY DEFINER
-- function it is the function owner, so account deletion, moderation and the sync triggers keep working.
create or replace function public.profiles_owner_write_rules()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- New rows use the two public account types. An upsert over an existing row also passes through here as INSERT;
    -- that case is decided by the UPDATE.
    if current_user = 'service_role' and new.role not in ('client', 'professional')
      and not exists (select 1 from public.profiles p where p.id = new.id) then
      new.role := 'client';
    end if;
    return new;
  end if;
  if current_user <> 'authenticated' then return new; end if;

  -- The identity number is entered once; a correction goes through the verification API.
  if new.cedula is distinct from old.cedula and (
    nullif(btrim(coalesce(old.cedula, '')), '') is not null or old.client_identity_status = 'verified'
  ) then
    raise exception 'This account field is managed by the server.' using errcode = '42501';
  end if;
  -- The official name of a verified account stays (the forms already show it locked).
  if old.client_identity_status = 'verified' then new.full_name := old.full_name; end if;
  return new;
end;
$$;
revoke all on function public.profiles_owner_write_rules() from public, anon, authenticated;

drop trigger if exists aa_profiles_owner_write_rules on public.profiles;
create trigger aa_profiles_owner_write_rules
  before insert or update on public.profiles
  for each row execute function public.profiles_owner_write_rules();

-- The profile created together with the account uses the same two public account types.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    insert into public.profiles (id, email, full_name, cedula, role, onboarding_completed)
    values (
      new.id,
      coalesce(new.email, ''),
      coalesce(
        nullif(new.raw_user_meta_data->>'full_name', ''),
        nullif(new.raw_user_meta_data->>'name', ''),
        split_part(coalesce(new.email, 'user@unknown.com'), '@', 1)
      ),
      nullif(new.raw_user_meta_data->>'cedula', ''),
      case when new.raw_user_meta_data->>'role' = 'professional' then 'professional' else 'client' end,
      -- Email/password accounts set 'role' explicitly; OAuth accounts have no role and go through /onboarding.
      (new.raw_user_meta_data->>'role' is not null)
    )
    on conflict (id) do nothing;
  exception when others then
    raise warning 'handle_new_user: could not create profile for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

-- 3. Reviews: public pages read the published content; the author sends a rating and a comment.
revoke all on table public.reviews from public, anon, authenticated;
grant select (id, professional_id, client_id, rating, comment, created_at, edited_at, job_title, project_id,
  whatsapp_contact_id, moderation_status) on table public.reviews to anon, authenticated;
grant insert (professional_id, client_id, rating, comment, job_title, whatsapp_contact_id, client_name_snapshot,
  client_email_snapshot, created_source_host, created_app_environment, created_supabase_project_ref)
  on table public.reviews to authenticated;
grant update (rating, comment, edited_at) on table public.reviews to authenticated;

-- 4. Catalogue tables: everyone reads, the server writes.
alter table public.provincias enable row level security;
alter table public.cantones enable row level security;
alter table public.category_groups enable row level security;
drop policy if exists "Provinces are readable by everyone" on public.provincias;
create policy "Provinces are readable by everyone" on public.provincias for select to anon, authenticated using (true);
drop policy if exists "Cantons are readable by everyone" on public.cantones;
create policy "Cantons are readable by everyone" on public.cantones for select to anon, authenticated using (true);
drop policy if exists "Category groups are readable by everyone" on public.category_groups;
create policy "Category groups are readable by everyone" on public.category_groups for select to anon, authenticated using (true);
revoke all on table public.provincias, public.cantones, public.category_groups from public, anon, authenticated;
grant select on table public.provincias, public.cantones, public.category_groups to anon, authenticated;

-- 5. The owner reads their own professional row through a function, like get_my_profile (047). The table grants stay as
--    they are in this migration; the panel moves to this function first.
create or replace function public.get_my_professional()
returns setof public.professionals
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.professionals p
  where p.profile_id = (select auth.uid()) and (select public.session_mfa_satisfied());
$$;
revoke all on function public.get_my_professional() from public, anon, authenticated;
grant execute on function public.get_my_professional() to authenticated;

-- 6. The migration ends only if the effective permissions are the ones above.
do $$
begin
  if has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE')
    or has_column_privilege('authenticated', 'public.professionals', 'verification_status', 'UPDATE')
    or has_column_privilege('anon', 'public.reviews', 'client_email_snapshot', 'SELECT')
    or has_table_privilege('anon', 'public.provincias', 'UPDATE')
    or has_table_privilege('anon', 'public.cantones', 'UPDATE')
    or has_table_privilege('anon', 'public.category_groups', 'UPDATE')
    or not has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE')
    or not has_column_privilege('authenticated', 'public.professionals', 'bio', 'UPDATE')
    or not has_column_privilege('anon', 'public.reviews', 'comment', 'SELECT')
    or not has_table_privilege('service_role', 'public.profiles', 'UPDATE') then
    raise exception 'Unexpected effective permissions; nothing was changed.';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
