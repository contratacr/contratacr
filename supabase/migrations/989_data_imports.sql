-- The bulk loads of the directory may move to D1 with the rest of `negocios`: the batches and their rows (docs/infra/puerta-de-datos.md). It moves nothing by itself. Needs 987. Its number is of the range of
-- this agent. Undo: docs/infra/rollback/989_data_imports.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if to_regclass('public.datos_tablas') is null then raise exception 'Apply 987_data_door first';end if;
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is in D1: bring it back first';end if;
end $$;
insert into public.datos_tablas(tabla,area) values('dir_import_batches','negocios'),('dir_import_rows','negocios'),('dir_import_extra_batches','negocios'),('dir_import_extra_rows','negocios') on conflict do nothing;
-- Table reservations and the waitlist may move to D1 too, as the area `reservas` (added here while nobody has applied this file on a hosted base). It moves nothing by itself.
insert into public.datos_tablas(tabla,area,siguen) values('dir_reservation_settings','reservas','{area_sync_note,area_sync_note_row,area_sync_note_view,dir_sync_note_child}'),
 ('dir_reservation_settings_history','reservas','{}'),('dir_reservations','reservas','{area_sync_note_view}'),('dir_reservation_events','reservas','{}'),('dir_reservation_notices','reservas','{}') on conflict do nothing;
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_place_actions','reservas',true,'d.input->>''partySize'' is not null or d.input->>''reservationId'' is not null or d.input->>''accessHash'' is not null or d.input->>''waitlistEnabled'' is not null','{area_sync_note_view}') on conflict do nothing;
-- 815, plus the condition around the reservations.
create or replace function public.dir_records_end_with_account() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.dir_reservations;ends text;
begin
 -- With the reservations in D1 the engine already did their part (src/lib/datos/reservas), and no row of a closed table is touched.
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_reservations'::regclass and tgname='datos_cerrada') then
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
 end if;
 update public.dir_reports set reporter_id=null,contact_email=null,input_hash=repeat('0',64),
  message=case status when 'open' then message else '[Contenido eliminado por solicitud del usuario]' end where reporter_id=old.id;
 return null;
end $$;
notify pgrst,'reload schema';
commit;
