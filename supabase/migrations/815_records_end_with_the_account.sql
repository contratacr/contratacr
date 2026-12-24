-- 815 (2026-12-24): the table reservations and the reports of a person end with their account. Before, both stayed as they were written.
--  * Reservations still to come are cancelled (a place in the waitlist of today is given up). All of them lose the name, phone, e-mail, note and
--    private link; the business keeps the day, the time, how many people and the state. Their receipts, which repeat what was typed, lose it too.
--  * Reports lose the contact e-mail and who sent them; the text goes as well if the report is already resolved. An open one keeps it: someone
--    still has to read it.
-- No row is deleted. Accounts that no longer exist are not touched: docs/infra/contactos-d1.md, section 7, says how to count what is left of them.
-- The history of the directory stays immutable: the only change allowed is this one, and only when the account is really gone.
-- Undo: docs/infra/rollback/815_records_end_with_the_account.sql
begin;
set local lock_timeout='5s';

-- A reservation without its person has no contact.
do $$declare c record;n integer:=0;begin
 for c in select conname from pg_constraint where conrelid='public.dir_reservations'::regclass and contype='c' and pg_get_constraintdef(oid)='CHECK (((phone IS NOT NULL) OR (email IS NOT NULL)))' loop
  execute format('alter table public.dir_reservations drop constraint %I',c.conname);n:=n+1;end loop;
 if n<>1 then raise exception 'The contact rule of dir_reservations is not the expected one';end if;
end $$;
alter table public.dir_reservations add constraint dir_reservations_contact_check check(phone is not null or email is not null or name='Cuenta eliminada');

create or replace function public.dir_reservations_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare fixed text[]:='{status,revision,updated_at}';personal text[]:='{name,phone,email,note,access_hash}';
begin
 if tg_op='DELETE' then raise exception 'Reservations are never deleted' using errcode='23514';end if;
 if (to_jsonb(new)-fixed) is distinct from (to_jsonb(old)-fixed) then
  -- 815: the account behind it was deleted.
  if new.name<>'Cuenta eliminada' or num_nonnulls(new.phone,new.email,new.note,new.access_hash)>0 or old.customer_id is null
   or (to_jsonb(new)-fixed-personal) is distinct from (to_jsonb(old)-fixed-personal) or exists(select 1 from public.profiles p where p.id=old.customer_id) then
   raise exception 'Reservation details are immutable' using errcode='23514';end if;
 end if;
 new.updated_at:=clock_timestamp();return new;
end $$;

-- What a receipt of a reservation keeps without its person: what was asked and answered, not who.
create or replace function public.dir_reservation_receipt_without_person(p jsonb) returns jsonb
language sql immutable security invoker set search_path=public,pg_temp as $$
 select x||case when jsonb_typeof(x->'notice')='object' then jsonb_build_object('notice',(x->'notice')-'{name,to}'::text[]) else '{}' end
  ||case when jsonb_typeof(x->'ownerNotice')='object' then jsonb_build_object('ownerNotice',(x->'ownerNotice')-'{name,to}'::text[]) else '{}' end
 from(select p-'{name,phone,email,note,accessHash,visitorHash}'::text[] x) j $$;
create or replace function public.dir_place_actions_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' then
  if (new.actor_id,new.action_id,new.created_at)=(old.actor_id,old.action_id,old.created_at)
   and new.input=public.dir_reservation_receipt_without_person(old.input) and new.result=public.dir_reservation_receipt_without_person(old.result)
   and exists(select 1 from public.dir_reservations r where r.name='Cuenta eliminada' and r.customer_id is not null and r.reference=old.result->>'reference' or r.name='Cuenta eliminada' and r.customer_id is not null and r.id=public.dir_try_uuid(old.input->>'reservationId')) then
   return new;end if;
 end if;
 raise exception 'Directory history, receipts and provenance are immutable' using errcode='23514';
end $$;
drop trigger if exists dir_place_actions_immutable on public.dir_place_actions;
create trigger dir_place_actions_immutable before update or delete on public.dir_place_actions for each row execute function public.dir_place_actions_guard();

create or replace function public.dir_records_end_with_account() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.dir_reservations;ends text;
begin
 for r in select * from public.dir_reservations where customer_id=old.id order by place_id,id for update loop
  ends:=case when public.dir_reservation_customer_can_cancel(r) then case r.kind when 'booking' then 'cancelled' else 'left' end end;
  if ends is not null then
   insert into public.dir_reservation_events(reservation_id,action_id,action,from_status,to_status) values(r.id,gen_random_uuid(),'customer_cancel',r.status,ends);end if;
  update public.dir_reservations set status=coalesce(ends,status),name='Cuenta eliminada',phone=null,email=null,note=null,access_hash=null,revision=revision+1 where id=r.id;
 end loop;
 -- The receipts of whoever asked, of the business that decided and of the private link, by the actions of each reservation.
 update public.dir_place_actions a set input=public.dir_reservation_receipt_without_person(a.input),result=public.dir_reservation_receipt_without_person(a.result)
  from(select distinct w.who,e.action_id from public.dir_reservations x join public.dir_reservation_events e on e.reservation_id=x.id
    cross join lateral(values(coalesce(e.member_id,e.actor_id)),(public.dir_derived_uuid(x.id,'reservation-access'))) w(who) where x.customer_id=old.id and w.who is not null) k
  where a.actor_id=k.who and a.action_id=k.action_id;
 update public.dir_reports set reporter_id=null,contact_email=null,input_hash=repeat('0',64),
  message=case status when 'open' then message else '[Contenido eliminado por solicitud del usuario]' end where reporter_id=old.id;
 return null;
end $$;
revoke all on function public.dir_records_end_with_account(),public.dir_place_actions_guard(),public.dir_reservation_receipt_without_person(jsonb) from public,anon,authenticated;
drop trigger if exists dir_records_end_with_account on public.profiles;
create trigger dir_records_end_with_account after delete on public.profiles for each row execute function public.dir_records_end_with_account();

-- With the copies of 814: an open report without its person is a change of the queue of the team, also when it had no e-mail.
do $$begin
 if exists(select 1 from pg_trigger where tgname='area_sync_queue_update' and tgrelid='public.dir_reports'::regclass) then
  drop trigger area_sync_queue_update on public.dir_reports;
  create trigger area_sync_queue_update after update on public.dir_reports for each row
   when((old.status,old.place_id,old.kind,old.message,old.contact_email,old.reporter_id is null) is distinct from (new.status,new.place_id,new.kind,new.message,new.contact_email,new.reporter_id is null))
   execute function public.area_sync_note_view('dir_open_reports','id');
 end if;
end $$;
commit;
