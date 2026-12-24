-- Rollback of supabase/migrations/807_push_token_locale.sql: the function of migration 167 and no language per phone.
-- Publish the previous application first, or keep the current one: it retries without the language.
begin;
set local lock_timeout = '5s';

drop function if exists public.register_user_push_token(text, text, text, text, text, text);
create or replace function public.register_user_push_token(
  p_token text,
  p_platform text default 'android',
  p_device_id text default null,
  p_app_version text default null,
  p_transport text default 'fcm'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_token_id uuid;
  v_token text := btrim(coalesce(p_token, ''));
  v_platform text := lower(btrim(coalesce(p_platform, '')));
  v_transport text := lower(btrim(coalesce(p_transport, '')));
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
    user_id, token, platform, transport, device_id, app_version, is_active,
    last_seen_at, updated_at
  ) values (
    v_user_id,
    v_token,
    v_platform,
    v_transport,
    nullif(btrim(p_device_id), ''),
    nullif(btrim(p_app_version), ''),
    true,
    now(),
    now()
  )
  on conflict (user_id, platform, token) do update
  set transport = excluded.transport,
      device_id = excluded.device_id,
      app_version = excluded.app_version,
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
revoke all on function public.register_user_push_token(text, text, text, text, text) from public, anon;
grant execute on function public.register_user_push_token(text, text, text, text, text) to authenticated, service_role;
alter table public.user_push_tokens drop column if exists locale;

commit;
notify pgrst, 'reload schema';
