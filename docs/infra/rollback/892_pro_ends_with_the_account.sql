-- Undo 892. The rows that were erased do not come back; from here on, deleting an account leaves them behind again.
begin;
set local lock_timeout='5s';
do $$declare k record;begin
 for k in select conrelid::regclass as t,conname from pg_constraint where contype='f' and connamespace='public'::regnamespace and conname ~ '^pro_.*_(owner_id|user_id|actor_id|person_id|request_id)_account$' loop
  execute format('alter table %s drop constraint %I',k.t,k.conname);end loop;
end $$;
create or replace function public.pro_edition_history_immutable() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 -- Account deletion: the owner's profile is already gone, so the ON DELETE CASCADE of its edition events may proceed
 -- (same rule as the other immutable Pro histories, e.g. work-budget-local.sql). Anything else stays immutable.
 if tg_op='DELETE' and tg_table_name='pro_workspace_edition_events' then
  if not exists(select 1 from public.profiles where id=old.owner_id) then return old;end if;
 end if;
 raise exception 'Immutable edition history' using errcode='23514';
end $$;
create or replace function public.pro_work_file_comparison_events_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin raise exception 'Comparison history is immutable' using errcode='22023';end $$;
notify pgrst,'reload schema';
commit;
