-- Undoes 989. Only with `negocios` and `reservas` in Supabase: never with one of them in D1.
begin;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='reservas' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='negocios' and tabla in('dir_import_batches','dir_import_rows','dir_import_extra_batches','dir_import_extra_rows');
delete from public.datos_tablas where area='reservas';
-- dir_records_end_with_account, as 815 leaves it.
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
notify pgrst,'reload schema';
commit;
