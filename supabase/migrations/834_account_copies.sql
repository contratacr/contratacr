-- 834 (2026-12-25): three more areas of the private copy (docs/infra/cuenta-d1.md). Needs 814, 822, 826 and 828; independent of 829 to 833.
--  estadisticas  own_offer_rows: the title of every promotion, in any state. The visits and taps, the requests and the jobs that
--                get_account_activity counts are already in `actividad`, `solicitudes` and `empleos`.
--  cotizaciones  quote_rows: the quotes that were not deleted. The identity number of the client and the code of the public link never
--                leave this database: `has_client_id` only says that there is a number.
--  soporte       support_case_rows, support_message_rows: the cases of an account and what was written in them. Never a case without an
--                account, an e-mail address, a file or its name (`has_files` says that there are). Of an identity review, only that it exists.
-- What decides a write, a permission or a notice keeps reading the tables themselves. No table changes, and nothing changes for the
-- current readers or for the areas already copied. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/834_account_copies.sql (before that of 828).
begin;
set local lock_timeout='5s';

create view public.own_offer_rows with(security_invoker=true) as select o.id,o.professional_id,o.title,o.created_at from public.professional_offers o;
create view public.quote_rows with(security_invoker=true) as
 select q.id,q.professional_id,q.client_id,q.client_name,q.client_phone,q.client_email,q.quote_number,q.project_id,q.proposal_id,q.title,q.items,q.tax_mode,q.subtotal,q.tax_amount,q.total,
  q.notes,q.valid_until,q.status,q.accepted_at,q.declined_at,q.created_at,q.updated_at,q.client_cedula is not null has_client_id
 from public.quotes q where q.deleted_at is null;
create view public.support_case_rows with(security_invoker=true) as
 select t.id,t.user_id,case when not x.review then t.subject end subject,t.topic,case when not x.review then t.message end message,t.status,t.case_number,t.user_confirmed,t.created_at,t.last_reply_at,t.last_reply_role,x.review identity_review
 from public.support_tickets t cross join lateral(select coalesce(t.topic in('verification_documents','verification_appeal'),false) review) x where t.user_id is not null;
create view public.support_message_rows with(security_invoker=true) as
 select m.id,m.ticket_id,m.sender_role,case when m.sender_role='admin' then m.sender_name end sender_name,m.body,m.created_at,m.attachments<>'[]'::jsonb has_files
 from public.support_ticket_messages m join public.support_tickets t on t.id=m.ticket_id
 where t.user_id is not null and coalesce(t.topic not in('verification_documents','verification_appeal'),true);
revoke all on public.own_offer_rows,public.quote_rows,public.support_case_rows,public.support_message_rows from public,anon,authenticated,service_role;
grant select on public.own_offer_rows,public.quote_rows,public.support_case_rows,public.support_message_rows to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('own_offer_rows','estadisticas','{id}'),('quote_rows','cotizaciones','{id}'),('support_case_rows','soporte','{id}'),('support_message_rows','soporte','{id}');
insert into public.area_sync_state(area) values('estadisticas'),('cotizaciones'),('soporte');

-- Only a change of a column that the copy carries is noted.
do $$ declare t record;changed text;begin
 for t in select * from(values
   ('professional_offers','own_offer_rows','{professional_id,title,created_at}'::text[]),
   ('quotes','quote_rows','{professional_id,client_id,client_name,client_phone,client_email,quote_number,project_id,proposal_id,title,items,tax_mode,subtotal,tax_amount,total,notes,valid_until,status,accepted_at,declined_at,created_at,updated_at,client_cedula,deleted_at}'),
   ('support_tickets','support_case_rows','{user_id,subject,topic,message,status,case_number,user_confirmed,created_at,last_reply_at,last_reply_role}'),
   ('support_ticket_messages','support_message_rows','{ticket_id,sender_role,sender_name,body,created_at,attachments}')) x(src,tbl,watched) loop
  select string_agg(format('old.%1$I is distinct from new.%1$I',c),' or ') into changed from unnest(t.watched) c;
  execute format('create trigger area_sync_account_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.tbl);
  execute format('create trigger area_sync_account_update after update on public.%I for each row when (%s) execute function public.area_sync_note_view(%L,''id'')',t.src,changed,t.tbl);
  execute format('create trigger area_sync_account_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.tbl);
 end loop;
end $$;
-- A case that gets or loses its account, or becomes an identity review, takes its messages with it.
create function public.area_sync_note_support_thread() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.area_sync_active('soporte') then
  insert into public.area_sync_log(area,tbl,k) select 'soporte','support_message_rows',jsonb_build_array(m.id)::text from public.support_ticket_messages m where m.ticket_id=new.id;
 end if;
 return null;
end $$;
revoke all on function public.area_sync_note_support_thread() from public,anon,authenticated;
create trigger area_sync_account_thread after update on public.support_tickets for each row when(old.user_id is distinct from new.user_id or old.topic is distinct from new.topic) execute function public.area_sync_note_support_thread();
notify pgrst,'reload schema';
commit;
