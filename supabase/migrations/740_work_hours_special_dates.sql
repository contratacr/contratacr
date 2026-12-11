-- ============================================================
-- 740 — Fechas especiales: otro horario en una fecha concreta
-- ------------------------------------------------------------
-- Owner (Isaac, 2026-12-11): «¿qué pasa si un día específico una persona quiere agregar que trabaja solo medio día,
-- pero un día futuro?». Until now: a weekly schedule plus whole days off (closed_dates).
--
-- pro_appointment_schedules.special_hours = [{"date":"YYYY-MM-DD","start":"HH:MM","end":"HH:MM"}], one per date.
-- On that date it REPLACES the weekly blocks (it may open a weekday that is normally closed). A date in closed_dates
-- stays closed whatever special_hours says. One-off Pro availability (pro_availability) is unchanged.
--
-- Applies to booking (pro_appointment_schedule_covers / _start, 294) and to the derived professionals.work_hours (630),
-- which gains "specialHours" only for who has them. The Pro editor RPC (pro_appointment_schedule_record) does not
-- mention the column, so saving there keeps the special dates. Idempotent. Does nothing without the Pro tables.
-- ============================================================

do $migration$
begin
  if to_regclass('public.pro_appointment_schedules') is null then return; end if;

  alter table public.pro_appointment_schedules
    add column if not exists special_hours jsonb not null default '[]'::jsonb;
  alter table public.pro_appointment_schedules drop constraint if exists pro_appointment_schedules_special_hours_check;
  alter table public.pro_appointment_schedules add constraint pro_appointment_schedules_special_hours_check
    check (case when jsonb_typeof(special_hours) = 'array' then jsonb_array_length(special_hours) <= 90 else false end);

  -- The blocks that count on one Costa Rica date: that date's special hours, otherwise the weekday's.
  execute $f$
    create or replace function public.pro_appointment_day_blocks(p_weekly jsonb, p_special jsonb, p_day date) returns jsonb
    language sql stable security invoker set search_path = public, pg_temp as $$
      select coalesce(
        (select jsonb_agg(e) from jsonb_array_elements(coalesce(p_special, '[]'::jsonb)) e
          where e->>'date' = to_char(p_day, 'YYYY-MM-DD')),
        (select jsonb_agg(b) from jsonb_array_elements(coalesce(p_weekly, '[]'::jsonb)) b
          where (b->>'weekday')::integer = extract(isodow from p_day)),
        '[]'::jsonb);
    $$
  $f$;
  revoke all on function public.pro_appointment_day_blocks(jsonb, jsonb, date) from public, anon, authenticated;
  grant execute on function public.pro_appointment_day_blocks(jsonb, jsonb, date) to service_role;

  execute $f$
    create or replace function public.pro_appointment_schedule_covers(p_owner uuid, p_start timestamptz, p_duration integer) returns boolean
    language sql stable security invoker set search_path = public, pg_temp as $$
      select not coalesce(s.closed_dates ? to_char(p_start at time zone 'America/Costa_Rica', 'YYYY-MM-DD'), false) and (
        exists(select 1 from pro_availability a where a.user_id = p_owner and pro_instant(a.start) <= p_start
          and pro_instant(a."end") >= p_start + make_interval(mins => p_duration))
        or exists(select 1 from jsonb_array_elements(pro_appointment_day_blocks(s.weekly, s.special_hours, (p_start at time zone 'America/Costa_Rica')::date)) b
          where (p_start at time zone 'America/Costa_Rica')::time >= (b->>'start')::time
            and ((p_start + make_interval(mins => p_duration)) at time zone 'America/Costa_Rica')::date = (p_start at time zone 'America/Costa_Rica')::date
            and ((p_start + make_interval(mins => p_duration)) at time zone 'America/Costa_Rica')::time <= (b->>'end')::time))
      from (select 1) anchor left join pro_appointment_schedules s on s.owner_id = p_owner;
    $$
  $f$;

  execute $f$
    create or replace function public.pro_appointment_schedule_start(p_owner uuid, p_start timestamptz) returns boolean
    language sql stable security invoker set search_path = public, pg_temp as $$
      select s.owner_id is null
        or exists(select 1 from pro_availability a where a.user_id = p_owner and pro_instant(a.start) <= p_start
          and pro_instant(a."end") > p_start and mod(extract(epoch from (p_start - pro_instant(a.start))) / 60, s.duration_minutes) = 0)
        or exists(select 1 from jsonb_array_elements(pro_appointment_day_blocks(s.weekly, s.special_hours, (p_start at time zone 'America/Costa_Rica')::date)) b
          where (p_start at time zone 'America/Costa_Rica')::time >= (b->>'start')::time
            and (p_start at time zone 'America/Costa_Rica')::time < (b->>'end')::time
            and mod(extract(epoch from ((p_start at time zone 'America/Costa_Rica')::time - (b->>'start')::time)) / 60, s.duration_minutes) = 0)
      from (select 1) anchor left join pro_appointment_schedules s on s.owner_id = p_owner;
    $$
  $f$;

  -- Derived public copy (630). Without the 630 column there is nothing to keep in sync.
  if to_regprocedure('public.sync_professional_work_hours()') is null then return; end if;

  execute $f$
    create or replace function public.work_hours_from_schedule(p_weekly jsonb, p_closed jsonb, p_special jsonb) returns jsonb
    language sql immutable set search_path = public, pg_temp as $$
      select public.work_hours_from_schedule(p_weekly, p_closed)
        || case when jsonb_typeof(p_special) = 'array' and p_special <> '[]'::jsonb
             then jsonb_build_object('specialHours', p_special) else '{}'::jsonb end;
    $$
  $f$;

  execute $f$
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
        v_value := public.work_hours_from_schedule(new.weekly, new.closed_dates, new.special_hours);
      end if;
      perform set_config('contratacr.work_hours_sync', 'yes', true);
      begin
        update public.professionals set work_hours = v_value
         where profile_id = v_owner and work_hours is distinct from v_value;
      exception when insufficient_privilege then
        -- Restricted or held profiles refuse updates (261); the schedule save must not fail because of the copy.
        null;
      end;
      perform set_config('contratacr.work_hours_sync', '', true);
      return null;
    end $$
  $f$;

  drop trigger if exists sync_professional_work_hours on public.pro_appointment_schedules;
  create trigger sync_professional_work_hours
    after insert or update of weekly, closed_dates, special_hours or delete on public.pro_appointment_schedules
    for each row execute function public.sync_professional_work_hours();
end $migration$;

notify pgrst, 'reload schema';
