-- ============================================================
-- 630 — Horario de atención en la búsqueda («Atiende hoy» / «Atiende ahora»)
-- ------------------------------------------------------------
-- Owner (Isaac, 2026-11-29): people ask for «un abogado que trabaje hoy»; professionals set their working hours and
-- search, the public profile and the assistant can answer who works today or now.
--
-- ONE source of truth: pro_appointment_schedules (294) — weekly blocks (ISO weekday 1-7, HH:MM in quarters) and
-- closed_dates — the same rows the Pro appointment calendar books from. The panel editor (/api/horario-de-atencion)
-- writes there for any professional; the Pro editor writes there too.
--
-- This migration only adds a DERIVED, read-only copy on professionals.work_hours, kept by a trigger, so the public
-- search reads one small indexed list (partial index on rows that have hours) instead of the Pro table per request.
-- Nobody writes work_hours directly: a guard trigger keeps the old value unless the sync trigger is the writer.
-- Idempotent. Works without the Pro tables (then the column stays NULL and nothing is shown).
-- ============================================================

alter table public.professionals add column if not exists work_hours jsonb;
comment on column public.professionals.work_hours is
  'Derived copy of pro_appointment_schedules {weekly, closedDates} (migration 630). Read-only for clients; NULL = no published hours.';

create index if not exists professionals_work_hours_idx
  on public.professionals (id) where work_hours is not null;

-- Public information, like the rest of the public profile columns (048/200 grant anon by column).
grant select (work_hours) on public.professionals to anon, authenticated;

-- ── Guard: only the sync trigger changes work_hours ─────────
create or replace function public.professionals_work_hours_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(current_setting('contratacr.work_hours_sync', true), '') <> 'yes' then
    if tg_op = 'INSERT' then
      new.work_hours := null;
    else
      new.work_hours := old.work_hours;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists professionals_work_hours_guard on public.professionals;
create trigger professionals_work_hours_guard
  before insert or update of work_hours on public.professionals
  for each row execute function public.professionals_work_hours_guard();

-- ── Sync from the canonical schedule ────────────────────────
create or replace function public.work_hours_from_schedule(p_weekly jsonb, p_closed jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select case
    when jsonb_typeof(p_weekly) = 'array' and jsonb_array_length(p_weekly) > 0
      then jsonb_build_object('weekly', p_weekly, 'closedDates', coalesce(case when jsonb_typeof(p_closed) = 'array' then p_closed end, '[]'::jsonb))
    else null
  end;
$$;

create or replace function public.sync_professional_work_hours() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_value jsonb;
begin
  if tg_op = 'DELETE' then
    v_owner := old.owner_id;
    v_value := null;
  else
    v_owner := new.owner_id;
    v_value := public.work_hours_from_schedule(new.weekly, new.closed_dates);
  end if;
  perform set_config('contratacr.work_hours_sync', 'yes', true);
  begin
    update public.professionals set work_hours = v_value
     where profile_id = v_owner and work_hours is distinct from v_value;
  exception when insufficient_privilege then
    -- moderation_professionals (261) refuses updates of restricted/held profiles. They are not public anyway; the
    -- schedule save (panel or Pro) must not fail because of the derived copy.
    null;
  end;
  perform set_config('contratacr.work_hours_sync', '', true);
  return null;
end $$;

revoke all on function public.sync_professional_work_hours() from public, anon, authenticated;
revoke all on function public.professionals_work_hours_guard() from public, anon, authenticated;

do $$
begin
  if to_regclass('public.pro_appointment_schedules') is not null then
    execute 'drop trigger if exists sync_professional_work_hours on public.pro_appointment_schedules';
    execute 'create trigger sync_professional_work_hours
      after insert or update of weekly, closed_dates or delete on public.pro_appointment_schedules
      for each row execute function public.sync_professional_work_hours()';
  end if;
end $$;

-- Backfill the schedules that already exist, one professional at a time: a restricted or held profile
-- (moderation_professionals raises 42501) is skipped instead of aborting the migration.
do $$
declare r record;
begin
  if to_regclass('public.pro_appointment_schedules') is null then return; end if;
  for r in execute 'select owner_id, weekly, closed_dates from public.pro_appointment_schedules' loop
    perform set_config('contratacr.work_hours_sync', 'yes', true);
    begin
      update public.professionals set work_hours = public.work_hours_from_schedule(r.weekly, r.closed_dates)
       where profile_id = r.owner_id and work_hours is distinct from public.work_hours_from_schedule(r.weekly, r.closed_dates);
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  perform set_config('contratacr.work_hours_sync', '', true);
end $$;

notify pgrst, 'reload schema';
