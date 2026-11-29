-- Multivertical V5 follow-up (2026-11-29): in-app notice to the seller when a request (interest, test drive, visit)
-- arrives on one of their listings. notifications_type_check gains dir_listing_request_received. In-app only: the
-- route writes data.push_suppressed=true, so the push outbox marks it suppressed; no e-mail or SMS. Idempotent.
begin;
do $$declare def text;
begin
 select pg_get_constraintdef(oid) into def from pg_constraint where conname='notifications_type_check' and conrelid='public.notifications'::regclass;
 if def is null then raise exception 'notifications_type_check not found';end if;
 if position('dir_listing_request_received' in def)>0 then return;end if;
 alter table public.notifications drop constraint notifications_type_check;
 execute 'alter table public.notifications add constraint notifications_type_check check ((('||regexp_replace(def,'^CHECK \((.*)\)$','\1')
  ||') OR (type = ANY (ARRAY[''dir_listing_request_received''::text]))))';
end $$;
notify pgrst,'reload schema';
commit;
