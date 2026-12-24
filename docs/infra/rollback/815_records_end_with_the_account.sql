-- Undo 815. What was already erased does not come back, and dir_reservations_contact_check stays: those rows need it.
begin;
set local lock_timeout='5s';
drop trigger if exists dir_records_end_with_account on public.profiles;
drop function if exists public.dir_records_end_with_account();
create or replace function public.dir_reservations_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Reservations are never deleted' using errcode='23514';end if;
 if (to_jsonb(new)-'status'-'revision'-'updated_at') is distinct from (to_jsonb(old)-'status'-'revision'-'updated_at') then
  raise exception 'Reservation details are immutable' using errcode='23514';end if;
 new.updated_at:=clock_timestamp();return new;
end $$;
drop trigger if exists dir_place_actions_immutable on public.dir_place_actions;
create trigger dir_place_actions_immutable before update or delete on public.dir_place_actions for each row execute function public.dir_immutable();
drop function if exists public.dir_place_actions_guard();
drop function if exists public.dir_reservation_receipt_without_person(jsonb);
do $$begin
 if exists(select 1 from pg_trigger where tgname='area_sync_queue_update' and tgrelid='public.dir_reports'::regclass) then
  drop trigger area_sync_queue_update on public.dir_reports;
  create trigger area_sync_queue_update after update on public.dir_reports for each row
   when((old.status,old.place_id,old.kind,old.message,old.contact_email) is distinct from (new.status,new.place_id,new.kind,new.message,new.contact_email))
   execute function public.area_sync_note_view('dir_open_reports','id');
 end if;
end $$;
commit;
