-- 926 (2026-12-27): the private copies carry less (docs/infra/datos-personales-en-d1.md). Needs 808, 809 and 843; of each area that is not here yet, nothing happens.
--  1. Areas that leave: `cotizaciones`, `soporte`, `correo`, `auditoria`; and two tables of `envios`.
--  2. Of the others, `cols` (809) is the list of what may leave this database. It gets shorter.
--  3. dir_saved_lists.shared: whether a list has a link, for the copy not to carry the link.
-- AFTER the code that knows it is published, and BEFORE 0071 of D1, which deletes what was copied. Undo: docs/infra/rollback/926_copies_with_less.sql.
begin;
set local lock_timeout='5s';

do $$ declare t text;s text;begin
 foreach t in array array['quotes','support_tickets','support_ticket_messages'] loop
  foreach s in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_account_%s on public.%I',s,t);end loop;
 end loop;
 execute 'drop trigger if exists area_sync_account_thread on public.support_tickets';
 foreach t in array array['email_bajas','user_action_audit','email_delivery_suppressions','admin_campaign_sends'] loop
  foreach s in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_note_%s on public.%I',s,t);end loop;
 end loop;
end $$;
drop function if exists public.area_sync_note_support_thread();
delete from public.area_sync_log where area in('cotizaciones','soporte','correo','auditoria') or tbl in('email_delivery_suppressions','admin_campaign_sends');
delete from public.area_sync_tables where area in('cotizaciones','soporte','correo','auditoria') or tbl in('email_delivery_suppressions','admin_campaign_sends');
delete from public.area_sync_state where area in('cotizaciones','soporte','correo','auditoria');
drop view if exists public.quote_rows;drop view if exists public.support_case_rows;drop view if exists public.support_message_rows;

alter table if exists public.dir_saved_lists add column if not exists shared boolean generated always as(share_token is not null) stored;

update public.area_sync_tables a set cols=x.cols,heavy='{}' from(values
 ('client_errors','{id,user_id,origen,native,app_environment,created_at}'::text[]),
 ('dir_saved_lists','{id,owner_id,name,status,shared,revision,created_at}'),
 ('dir_open_reports','{id,place_id,kind,signed_in,created_at}'),
 ('dir_open_review_flags','{id,review_id,reason,created_at}'),
 ('dir_open_photo_flags','{id,media_id,reason,created_at}'),
 ('dir_open_qa_flags','{id,target_kind,target_id,reason,created_at}'),
 ('dir_reservation_book','{id,place_id,kind,reference,day,slot_time,party_size,customer_id,has_link,status,revision,created_at}'),
 ('dir_place_inbox','{id,place_id,customer_id,kind,subject,request_group,last_message_at,customer_unread,business_unread,last_sender,last_body}'),
 ('email_deliveries','{id,purpose,level,user_id,professional_id,verification_sequence,campaign,status,attempts,available_at,expires_at,created_at,lease_until,reserved_day,accepted_at,delivered_at,bounced_at,opened_at,clicked_at}'),
 ('chat_people','{id,avatar_url,professional_id,slug,business_name,public_business_name_only,seen_on,whole}'),
 ('user_blocks','{blocker_id,blocked_id,created_at}'),
 ('projects','{id,client_id,category_id,title,description,provincia_id,canton_id,photo_urls,status,created_at,updated_at,work_done_at,completed_at,accepted_professional_id,archived_by_client,allow_direct_contact,contact_mode,guided_answers,target_professional_id}')
) x(tbl,cols) where a.tbl=x.tbl;
notify pgrst,'reload schema';
commit;
