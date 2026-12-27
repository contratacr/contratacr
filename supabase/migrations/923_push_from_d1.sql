-- 923 (2026-12-27): the push of a notice that D1 saved first belongs to the object of its person from the start (docs/infra/push-directo.md). Needs 807, 813, 845 and 848.
--  1. app_phone_accounts, area `aparatos` of the private copy: which accounts have an active installation. Never a token, a device or an hour.
--  2. apply_notifications: as in 845, and it closes the row of the queue in the same transaction in which the notice enters, when D1 says so (`carried`): `push`, the object has it (the same
--     mark as docs/infra/push-do.md, with the number that the object knows); `quiet`, there is no phone, and only if here there is none either. Without `carried`, the queue sends it, as always.
--     Whoever inserts the notice first decides whose the push is: one that reached this database by another way stays in the queue, and the object is told that it is not its own.
--  3. push_ask: everything an object needs right before sending, in one question. Nothing about a push that is not of that object, that notice and that person, or of a closed account.
--  4. push_compare: for the comparison, whether each notice had one push and its person a phone.
-- Nothing changes while `push` is 0 in D1. Service role only. Undo: docs/infra/rollback/923_push_from_d1.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if (select prosrc from pg_proc where oid='public.area_sync_pending(text[])'::regprocedure) !~ '>60' then raise exception 'Apply 848 first';end if;
 if not exists(select 1 from pg_attribute where attrelid='public.user_push_tokens'::regclass and attname='locale' and not attisdropped) then raise exception 'Apply 807 first';end if;
end $$;

create view public.app_phone_accounts with(security_invoker=true) as
 select p.id from public.profiles p where exists(select 1 from public.user_push_tokens t where t.user_id=p.id and t.transport='fcm' and t.is_active);
revoke all on public.app_phone_accounts from public,anon,authenticated,service_role;
grant select on public.app_phone_accounts to service_role;
insert into public.area_sync_tables(tbl,area,keys) values('app_phone_accounts','aparatos','{id}');
insert into public.area_sync_state(area) values('aparatos');

-- Opening the app or turning its notices off never fails because of a note: with an earlier copy the queue sends that push, or its object finds no phone.
create function public.area_sync_note_app_phone() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('aparatos') then
  insert into public.area_sync_log(area,tbl,k) select distinct 'aparatos','app_phone_accounts',jsonb_build_array(x.id)::text
  from(values(case when tg_op<>'DELETE' then new.user_id end),(case when tg_op<>'INSERT' then old.user_id end)) x(id) where x.id is not null;
 end if;
 return null;
exception when others then
 raise warning 'area_sync_note_app_phone: %',sqlerrm;
 return null;
end $$;
revoke all on function public.area_sync_note_app_phone() from public,anon,authenticated;

create or replace function public.apply_notifications(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare who uuid:=(p_key->>0)::uuid;item uuid:=(p_key->>1)::uuid;born timestamptz:=(p_key->>2)::timestamptz;
begin
 if p_row is null then delete from public.notifications n where n.id=item and n.user_id=who and n.created_at=born;
 else
  if p_row->'born_here'='true' then
   insert into public.notifications(id,user_id,type,title,message,data,read,created_at)
    values(item,who,p_row->>'type',p_row->>'title',p_row->>'message',nullif(p_row->'data','null'::jsonb),(p_row->>'read')::boolean,born) on conflict(id) do nothing;
   if found then
    if born<now()-interval '6 hours' then
     update public.notification_push_outbox set status='suppressed',completed_at=now() where notification_id=item and status='pending';
    elsif p_row->'carried'->>'push' is not null then
     update public.notification_push_outbox set id=(p_row->'carried'->>'push')::uuid,status='delivered',last_error='en_objeto',completed_at=now(),updated_at=now() where notification_id=item and status='pending';
    elsif p_row->'carried'->'quiet'='true' and not exists(select 1 from public.user_push_tokens t where t.user_id=who and t.transport='fcm' and t.is_active) then
     update public.notification_push_outbox set status='suppressed',completed_at=now(),updated_at=now() where notification_id=item and status='pending';
    end if;
   end if;
  end if;
  if (p_row->>'read')::boolean then update public.notifications n set read=true where n.id=item and n.user_id=who and n.created_at=born and not n.read;end if;
 end if;
 return jsonb_build_array(item)::text;
end $$;

create function public.push_ask(p_push uuid,p_notice uuid,p_person uuid) returns jsonb language sql stable set search_path=public,pg_temp as $$
 select coalesce((select jsonb_build_object('own',true,'role',p.role,'closed',coalesce(p.is_disabled,false),
   'notice',jsonb_build_object('type',n.type,'title',n.title,'message',n.message,'data',n.data,'read',n.read),
   'photo',(select a.avatar_url from public.profiles a where a.id=case when n.data->>'actor_profile_id'~'^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then (n.data->>'actor_profile_id')::uuid end),
   'phones',case when coalesce(p.is_disabled,false) then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'token',t.token,'locale',t.locale) order by t.id)
     from public.user_push_tokens t where t.user_id=p.id and t.transport='fcm' and t.is_active),'[]') end)
  from public.notification_push_outbox o join public.notifications n on n.id=o.notification_id and n.user_id=o.user_id join public.profiles p on p.id=o.user_id
  where o.id=p_push and o.notification_id=p_notice and o.user_id=p_person and o.status='delivered' and o.last_error='en_objeto'),'{"own":false}');
$$;

create function public.push_compare(p_notices uuid[]) returns jsonb language sql stable set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'queued',(select count(*) from public.notification_push_outbox o where o.notification_id=n.id),
  'phone',exists(select 1 from public.user_push_tokens t where t.user_id=n.user_id and t.transport='fcm' and t.is_active))),'[]') from public.notifications n where n.id=any(p_notices);
$$;
revoke all on function public.push_ask(uuid,uuid,uuid),public.push_compare(uuid[]) from public,anon,authenticated;
grant execute on function public.push_ask(uuid,uuid,uuid),public.push_compare(uuid[]) to service_role;

-- As in 850: nobody waits for this more than a moment. If the table is busy it lets go and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create trigger area_sync_app_phone_insert after insert on public.user_push_tokens for each row when(new.is_active) execute function public.area_sync_note_app_phone();
   create trigger area_sync_app_phone_update after update on public.user_push_tokens for each row when((old.user_id,old.is_active,old.transport) is distinct from (new.user_id,new.is_active,new.transport)) execute function public.area_sync_note_app_phone();
   create trigger area_sync_app_phone_delete after delete on public.user_push_tokens for each row when(old.is_active) execute function public.area_sync_note_app_phone();
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
notify pgrst,'reload schema';
commit;
