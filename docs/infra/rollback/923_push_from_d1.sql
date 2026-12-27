-- Undo 923 (docs/infra/push-directo.md), before those of 848 and 845. First `push` of `avisos` in 0 in D1, `push_dues` empty, APP_PHONES_D1_READ and APP_PHONES_D1_SYNC in 0 and deployed, and six hours
-- without the switch: an object that still has one of these pushes could no longer ask about it, and it would not ring. No notice, push or phone is touched.
begin;
set local lock_timeout='5s';
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   drop function if exists public.area_sync_note_app_phone() cascade;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
-- As in 845.
create or replace function public.apply_notifications(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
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
drop function if exists public.push_ask(uuid,uuid,uuid);
drop function if exists public.push_compare(uuid[]);
delete from public.area_sync_log where area='aparatos';
delete from public.area_sync_tables where area='aparatos';
delete from public.area_sync_state where area='aparatos';
drop view if exists public.app_phone_accounts;
notify pgrst,'reload schema';
commit;
