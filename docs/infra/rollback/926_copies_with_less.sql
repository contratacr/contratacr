-- Undoes 926: the copies carry again what they carried, WITH personal data. Only together with 0071 of D1 undone and the code before it. That code works without this as well: what the copy does not
-- have is read here. So this is only needed to have those copies again.
begin;
set local lock_timeout='5s';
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
revoke all on public.quote_rows,public.support_case_rows,public.support_message_rows from public,anon,authenticated,service_role;
grant select on public.quote_rows,public.support_case_rows,public.support_message_rows to service_role;
insert into public.area_sync_state(area) values('cotizaciones'),('soporte'),('correo'),('auditoria');
insert into public.area_sync_tables(tbl,area,keys) values('quote_rows','cotizaciones','{id}'),('support_case_rows','soporte','{id}'),('support_message_rows','soporte','{id}'),('email_bajas','correo','{correo}'),
 ('email_delivery_suppressions','envios','{recipient}'),('admin_campaign_sends','envios','{id}');
insert into public.area_sync_tables(tbl,area,keys,heavy) values('user_action_audit','auditoria','{id}','{before_data,after_data}');
-- Only a change of a column that the copy carries is noted.
do $$ declare t record;changed text;begin
 for t in select * from(values
   ('quotes','quote_rows','{professional_id,client_id,client_name,client_phone,client_email,quote_number,project_id,proposal_id,title,items,tax_mode,subtotal,tax_amount,total,notes,valid_until,status,accepted_at,declined_at,created_at,updated_at,client_cedula,deleted_at}'::text[]),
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
do $$ declare t record;args text;begin
 for t in select * from public.area_sync_tables a where a.tbl in('email_bajas','user_action_audit','email_delivery_suppressions','admin_campaign_sends') loop
  select string_agg(quote_literal(c),',' order by n) into args from unnest(array[t.area]||t.keys) with ordinality x(c,n);
  execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_update after update on public.%I referencing old table as before new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
 end loop;
end $$;
update public.area_sync_tables a set cols=x.cols from(values
 ('dir_open_reports','{id,place_id,kind,message,contact_email,signed_in,created_at}'::text[]),
 ('dir_open_review_flags','{id,review_id,reason,message,created_at}'),
 ('dir_open_photo_flags','{id,media_id,reason,message,created_at}'),
 ('dir_open_qa_flags','{id,target_kind,target_id,reason,message,created_at}'),
 ('dir_reservation_book','{id,place_id,kind,reference,day,slot_time,party_size,name,phone,email,note,customer_id,has_link,status,revision,created_at}'),
 ('dir_place_inbox','{id,place_id,customer_id,kind,subject,request_group,last_message_at,customer_name,customer_unread,business_unread,last_sender,last_body}'),
 ('email_deliveries','{id,event_key,recipient,purpose,level,user_id,professional_id,verification_sequence,campaign,status,attempts,available_at,expires_at,created_at,lease_until,reserved_day,provider_id,accepted_at,delivered_at,bounced_at,opened_at,clicked_at,last_error}'),
 ('projects','{id,client_id,category_id,title,description,provincia_id,canton_id,photo_urls,status,created_at,updated_at,work_done_at,completed_at,accepted_professional_id,archived_by_client,allow_direct_contact,contact_mode,guided_answers,target_professional_id,client_name_snapshot}'),
 ('dir_saved_lists','{id,owner_id,name,status,share_token,revision,created_at}'),
 ('client_errors',null),
 ('chat_people',null),
 ('user_blocks',null)
) x(tbl,cols) where a.tbl=x.tbl;
alter table if exists public.dir_saved_lists drop column if exists shared;
notify pgrst,'reload schema';
commit;
