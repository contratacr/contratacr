-- Deletes from D1 what the copies no longer carry (docs/infra/datos-personales-en-d1.md). AFTER the code that knows it is published and 926 of Supabase is applied: before, the copy would bring it again.
-- Before, `select count(*) from pending_writes where area='guardados'` in 0. Nothing here is the only copy of anything: all of it is in Supabase.
-- Each area compares everything once more, by itself. Time Travel of D1 still has the earlier state until its days pass (30, or 7 in the free plan): it cannot be shortened.
-- Undo: docs/infra/rollback/d1_0071_copies_with_less.sql.
drop table quote_rows;
drop table support_case_rows;
drop table support_message_rows;
drop table email_bajas;
drop table user_action_audit;
drop table email_delivery_suppressions;
drop table admin_campaign_sends;
delete from copy_state where area in('cotizaciones','soporte','correo','auditoria');
delete from copy_gone where tbl in('quote_rows','support_case_rows','support_message_rows','email_bajas','user_action_audit','email_delivery_suppressions','admin_campaign_sends');
alter table client_errors drop column pathname;
alter table client_errors drop column message;
alter table client_errors drop column stack;
alter table client_errors drop column user_agent;
drop index dir_saved_lists_token;
alter table dir_saved_lists drop column share_token;
alter table dir_saved_lists add column shared integer;
alter table dir_open_reports drop column message;
alter table dir_open_reports drop column contact_email;
alter table dir_open_review_flags drop column message;
alter table dir_open_photo_flags drop column message;
alter table dir_open_qa_flags drop column message;
alter table dir_reservation_book drop column name;
alter table dir_reservation_book drop column phone;
alter table dir_reservation_book drop column email;
alter table dir_reservation_book drop column note;
alter table dir_place_inbox drop column customer_name;
alter table email_deliveries drop column event_key;
alter table email_deliveries drop column recipient;
alter table email_deliveries drop column provider_id;
alter table email_deliveries drop column last_error;
alter table chat_people drop column full_name;
alter table chat_people drop column whatsapp;
alter table user_blocks drop column reason;
alter table projects drop column client_name_snapshot;
update copy_state set v='0' where k='walk_done_at' and area in('eventos','guardados','colas','contactos','envios','personas','chat','solicitudes');
-- The lists, now: until each one says whether it is shared, Supabase answers for all of them.
update copy_state set v='0' where k='complete' and area='guardados';
