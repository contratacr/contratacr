-- 807 (2026-12-24): each phone says the language its app is in, so the push arrives in that language.
--
-- user_push_tokens.locale ('es', 'en' or null = unknown, sent in Spanish). register_user_push_token (migration 167) gets
-- p_locale at the end with a default, so the previous application keeps calling it with its five arguments.
-- Order: any. Without it the application registers as before and every push goes out in Spanish. Idempotent.
-- Undo: docs/infra/rollback/807_push_token_locale.sql
begin;
set local lock_timeout = '5s';

alter table public.user_push_tokens add column if not exists locale text;
alter table public.user_push_tokens drop constraint if exists user_push_tokens_locale_check;
alter table public.user_push_tokens add constraint user_push_tokens_locale_check check (locale in ('es', 'en'));

-- A call with five arguments must find one function, not two.
drop function if exists public.register_user_push_token(text, text, text, text, text);
create or replace function public.register_user_push_token(
  p_token text,
  p_platform text default 'android',
  p_device_id text default null,
  p_app_version text default null,
  p_transport text default 'fcm',
  p_locale text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_token_id uuid;
  v_token text := btrim(coalesce(p_token, ''));
  v_platform text := lower(btrim(coalesce(p_platform, '')));
  v_transport text := lower(btrim(coalesce(p_transport, '')));
  v_locale text := case when p_locale in ('es', 'en') then p_locale end;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if length(v_token) < 10 or length(v_token) > 4096 then
    raise exception 'invalid_push_token' using errcode = '22023';
  end if;
  if v_platform not in ('android', 'ios', 'web') then
    raise exception 'invalid_push_platform' using errcode = '22023';
  end if;
  if v_transport <> 'fcm' then
    raise exception 'invalid_push_transport' using errcode = '22023';
  end if;
  if p_device_id is not null and length(p_device_id) > 255 then
    raise exception 'invalid_device_id' using errcode = '22023';
  end if;
  if p_app_version is not null and length(p_app_version) > 64 then
    raise exception 'invalid_app_version' using errcode = '22023';
  end if;

  -- Registration volume is low. One transaction-scoped lock makes ownership
  -- transfer plus the per-user cap atomic without cross-user lock cycles.
  perform pg_advisory_xact_lock(hashtextextended('contratacr:push-token-registration', 0));

  update public.user_push_tokens
  set is_active = false,
      updated_at = now()
  where transport = v_transport
    and token = v_token
    and is_active = true
    and (user_id <> v_user_id or platform <> v_platform);

  insert into public.user_push_tokens (
    user_id, token, platform, transport, device_id, app_version, locale, is_active,
    last_seen_at, updated_at
  ) values (
    v_user_id,
    v_token,
    v_platform,
    v_transport,
    nullif(btrim(p_device_id), ''),
    nullif(btrim(p_app_version), ''),
    v_locale,
    true,
    now(),
    now()
  )
  on conflict (user_id, platform, token) do update
  set transport = excluded.transport,
      device_id = excluded.device_id,
      app_version = excluded.app_version,
      locale = coalesce(excluded.locale, public.user_push_tokens.locale),
      is_active = true,
      last_seen_at = now(),
      updated_at = now()
  returning id into v_token_id;

  -- Bound fan-out and stale-token retention per account. The just-registered
  -- token always wins, followed by the most recently observed installations.
  with ranked_user_tokens as (
    select id,
           row_number() over (
             order by (id = v_token_id) desc, last_seen_at desc nulls last,
                      updated_at desc nulls last, created_at desc nulls last, id desc
           ) as token_rank
    from public.user_push_tokens
    where user_id = v_user_id
      and is_active = true
  )
  update public.user_push_tokens as token
  set is_active = false,
      updated_at = now()
  from ranked_user_tokens as ranked
  where token.id = ranked.id
    and ranked.token_rank > 10;

  return v_token_id;
end;
$$;
revoke all on function public.register_user_push_token(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_user_push_token(text, text, text, text, text, text) to authenticated, service_role;

commit;
notify pgrst, 'reload schema';
