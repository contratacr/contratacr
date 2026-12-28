\set ON_ERROR_STOP on

select set_config('app.local_seed_guard', :'local_seed_guard', false);

do $$
begin
  if current_setting('app.local_seed_guard') <> 'contratacr-local-only' then
    raise exception 'Refusing to grant regression privileges without the local-only guard';
  end if;
  if exists (select 1 from auth.users) then
    raise exception 'Refusing to grant local regression privileges to a database with existing Auth users';
  end if;
end $$;

-- Hosted Supabase projects bootstrap these privileges outside application
-- migrations. A database rebuilt only from migrations does not, so reproduce
-- the standard API-role contract locally without changing production grants.
-- RLS remains the authorization boundary for anon/authenticated; without the
-- table grants PostgREST returns empty/error states before policies can run.
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to anon, authenticated, service_role;
grant all privileges on all sequences in schema public to anon, authenticated, service_role;
-- PostgreSQL grants EXECUTE on newly-created functions to PUBLIC by default,
-- and the migrations explicitly revoke sensitive RPCs such as padron_lookup.
-- Do not blanket regrant functions to browser roles after those revocations.
grant execute on all functions in schema public to service_role;

-- The hosted Supabase bootstrap grants table privileges before application
-- migrations run, so later security migrations can narrow them. This local
-- reconstruction grants after the migrations and must therefore replay those
-- deliberate restrictions instead of undoing them.
revoke select on table public.profiles from anon, authenticated;
grant select (id, full_name, avatar_url, role, is_disabled, created_at, updated_at)
  on table public.profiles to anon, authenticated;

do $$
declare
  public_professional_columns text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into public_professional_columns
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'professionals'
     and column_name not in ('banned_reason', 'verification_reason', 'id_document_note');

  execute 'revoke select on table public.professionals from anon';
  execute format(
    'grant select (%s) on table public.professionals to anon',
    public_professional_columns
  );
end $$;

revoke all on table
  public.account_deletion_requests,
  public.user_media_assets,
  public.user_push_tokens,
  public.notification_push_outbox,
  public.notification_push_deliveries
from public, anon, authenticated;

-- The production padrón moved to Cloudflare D1 in migration 173. Older local
-- rebuilds may still contain these relations, so preserve their restrictive
-- grants when present without making the current schema depend on them.
do $$
begin
  if to_regclass('public.padron') is not null then
    execute 'revoke all on table public.padron from public, anon, authenticated';
  end if;
  if to_regclass('public.padron_staging') is not null then
    execute 'revoke all on table public.padron_staging from public, anon, authenticated';
  end if;
end $$;

-- Migration 259 keeps request ownership behind the authenticated server API.
-- Replay its revocation after the blanket bootstrap grants, just as we do for
-- private profile fields above. Service-role fixtures retain their access.
do $$
begin
  if to_regclass('public.service_suggestion_requests') is not null then
    execute 'revoke all on table public.service_suggestion_requests from public, anon, authenticated';
  end if;
end $$;

-- Pro tables that migrations lock behind RLS with no policy at all (access only
-- through the service role or SECURITY DEFINER RPCs) keep that contract after the
-- blanket grant above: browser roles get a permission-denied error (42501), not an
-- empty result. Tables with at least one policy keep the blanket grants (RLS rules).
do $$ declare t record; begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and c.relname like 'pro\_%'
       and not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname)
  loop
    execute format('revoke all on table public.%I from public, anon, authenticated', t.relname);
  end loop;
end $$;

-- Pro tables that expose only some operations to browser roles (for example a
-- SELECT policy and no write policy: migrations grant select only) keep exactly
-- that contract after the blanket grant: a privilege with no matching policy for
-- the role is revoked, so a forged write gets 42501 instead of a silent no-op.
do $$ declare t record; r text; op text; begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and c.relname like 'pro\_%'
       and exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname)
  loop
    foreach r in array array['anon','authenticated'] loop
      execute format('revoke truncate, references, trigger on table public.%I from %I', t.relname, r);
      foreach op in array array['SELECT','INSERT','UPDATE','DELETE'] loop
        if not exists (
          select 1 from pg_policies p
           where p.schemaname='public' and p.tablename=t.relname
             and p.cmd in (op,'ALL') and (r::name = any(p.roles) or 'public'::name = any(p.roles))
        ) then
          execute format('revoke %s on table public.%I from %I', op, t.relname, r);
        end if;
      end loop;
    end loop;
  end loop;
end $$;

-- Pro tables whose policies are read-only (migrations grant authenticated SELECT only) must not keep the blanket
-- write privileges either: hosted, a write answers permission denied (42501); with the blanket grant an UPDATE or
-- DELETE silently matched zero rows under RLS and the denial contract could not be observed.
do $$ declare t record; begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and c.relname like 'pro\_%'
       and not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname and p.cmd in ('INSERT','UPDATE','DELETE','ALL'))
  loop
    execute format('revoke insert, update, delete, truncate on table public.%I from public, anon, authenticated', t.relname);
  end loop;
end $$;

-- Moderation/chat records never inherit blanket local bootstrap permissions.
do $$ declare t text; begin
  foreach t in array array['admin_chat_reviewers','admin_chat_access_log','moderation_actions','moderation_holds','moderation_restrictions','moderation_files','moderation_photo_holds','admin_staff_permissions','moderation_retention_state'] loop
    if to_regclass('public.'||t) is not null then
      execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
      execute format('grant select on public.%I to service_role',t);
    end if;
  end loop;
  if to_regclass('public.admin_chat_reviewers') is not null then grant insert,delete on public.admin_chat_reviewers to service_role; end if;
  if to_regclass('public.admin_staff_permissions') is not null then grant insert,update,delete on public.admin_staff_permissions to service_role; end if;
end $$;

-- Column permissions of migrations 780 and 781 (same lists): the blanket grant above would undo them.
revoke insert, update, delete, truncate, references, trigger on table public.professionals, public.profiles from anon, authenticated;
grant update (
  bio, business_name, public_business_name_only, account_type, category_id, professions, services, pricing, hourly_rate,
  years_experience, languages, certifications, cv_profile, affiliations, insurance_networks, social_links,
  portfolio_urls, portfolio_items, whatsapp, call_phone, allow_phone_call, contact_email, contact_preference,
  provincia_id, canton_id, address, formatted_address, lat, lng, service_radius_km, service_type, workplaces,
  coverage_areas, coverage_provincias, coverage_country, search_provincias, search_cantones, videoconsulta,
  is_available, availability, availability_public
) on table public.professionals to authenticated;
grant update (full_name, avatar_url, phone, cedula, confirmaciones_de_lectura) on table public.profiles to authenticated;
grant select (is_provider) on table public.profiles to anon, authenticated;
revoke all on table public.reviews, public.provincias, public.cantones, public.category_groups from anon, authenticated;
grant select (id, professional_id, client_id, rating, comment, created_at, edited_at, job_title, project_id,
  whatsapp_contact_id, moderation_status) on table public.reviews to anon, authenticated;
grant select on table public.provincias, public.cantones, public.category_groups to anon, authenticated;
do $$ declare v_columns text; begin
  select string_agg(quote_ident(column_name), ', ') into v_columns from information_schema.columns
   where table_schema = 'public' and table_name = 'professionals'
     and column_name not in ('whatsapp', 'call_phone', 'contact_email', 'banned_reason', 'verification_reason', 'id_document_note');
  revoke select on table public.professionals from anon, authenticated;
  execute format('grant select (%s) on table public.professionals to anon, authenticated', v_columns);
end $$;

-- Requests (175, 650, 941 and 942, same list): read by columns, and written only by the service.
revoke all on table public.projects from public, anon, authenticated;
grant select (id, client_id, category_id, title, description, provincia_id, canton_id, budget_min, budget_max, timeline, status, created_at,
  updated_at, work_done_at, completed_at, accepted_professional_id, client_identity_status, archived_by_client, for_someone_else,
  beneficiary_is_minor, contact_mode, target_professional_id, chosen_at) on table public.projects to authenticated;
