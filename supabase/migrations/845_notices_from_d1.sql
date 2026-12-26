-- 845 (2026-12-25): what D1 needs to be the first to save the notices of a person (docs/infra/avisos-primero-d1.md). Needs 814, 823, 837 and 843.
--  1. apply_notifications, for area_apply: leaves one notice as D1 has it. A notice is its person, its id and its hour: a chat that gets
--     another message keeps the id and takes a new hour (806), so what D1 says about the earlier one never touches the new one. Read only
--     goes forward, the words are never changed, and only a notice that was born in D1 is inserted: one deleted here does not come back.
--     The push still leaves from the row (167): the same one, once. One that arrives six hours late does not ring (201).
--  2. account_states: role and closed or not of each account, in the same private copy. D1 is never first for an administrator or a closed account.
-- Nothing calls the first while NOTICES_D1_WRITE is off; no table changes. Service role only. Undo: docs/infra/rollback/845_notices_from_d1.sql.
begin;
set local lock_timeout='5s';

create function public.apply_notifications(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare who uuid:=(p_key->>0)::uuid;item uuid:=(p_key->>1)::uuid;born timestamptz:=(p_key->>2)::timestamptz;
begin
 if p_row is null then delete from public.notifications n where n.id=item and n.user_id=who and n.created_at=born;
 else
  if p_row->'born_here'='true' then
   insert into public.notifications(id,user_id,type,title,message,data,read,created_at)
    values(item,who,p_row->>'type',p_row->>'title',p_row->>'message',nullif(p_row->'data','null'::jsonb),(p_row->>'read')::boolean,born) on conflict(id) do nothing;
   if found and born<now()-interval '6 hours' then
    update public.notification_push_outbox set status='suppressed',completed_at=now() where notification_id=item and status='pending';
   end if;
  end if;
  if (p_row->>'read')::boolean then update public.notifications n set read=true where n.id=item and n.user_id=who and n.created_at=born and not n.read;end if;
 end if;
 return jsonb_build_array(item)::text;
end $$;
revoke all on function public.apply_notifications(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_notifications(jsonb,jsonb) to service_role;

create view public.account_states with(security_invoker=true) as select p.id,p.role::text as role,coalesce(p.is_disabled,false) is_disabled from public.profiles p;
revoke all on public.account_states from public,anon,authenticated,service_role;
grant select on public.account_states to service_role;
insert into public.area_sync_tables(tbl,area,keys) values('account_states','avisos','{id}');
create trigger area_sync_account_state_insert after insert on public.profiles referencing new table as changed for each statement execute function public.area_sync_note_view('account_states','id');
create trigger area_sync_account_state_update after update on public.profiles for each row when((old.role,old.is_disabled) is distinct from (new.role,new.is_disabled)) execute function public.area_sync_note_view('account_states','id');
create trigger area_sync_account_state_delete after delete on public.profiles referencing old table as changed for each statement execute function public.area_sync_note_view('account_states','id');
notify pgrst,'reload schema';
commit;
