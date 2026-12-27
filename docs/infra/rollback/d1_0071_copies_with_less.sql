-- Undoes 0071 of D1. Before: the code before it, and 926 of Supabase undone. The tables and columns come back empty; each area is copied again, WITH personal data.
create table quote_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,professional_id text,client_id text,client_name text,client_phone text,client_email text,quote_number integer,project_id text,proposal_id text,title text,items text,tax_mode text,subtotal integer,tax_amount integer,total integer,
 notes text,valid_until text,status text,accepted_at text,declined_at text,created_at text,updated_at text,has_client_id integer) without rowid;
create index quote_rows_professional on quote_rows(professional_id,created_at);
create index quote_rows_client on quote_rows(client_id,created_at);
create table support_case_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,user_id text not null,subject text,topic text,message text,status text,case_number integer,user_confirmed integer,created_at text,last_reply_at text,last_reply_role text,identity_review integer not null) without rowid;
create index support_case_rows_user on support_case_rows(user_id);
create index support_case_rows_id on support_case_rows(id);
create table support_message_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,ticket_id text not null,sender_role text,sender_name text,body text,created_at text,has_files integer not null) without rowid;
create index support_message_rows_ticket on support_message_rows(ticket_id,created_at);
create table email_bajas(_k text primary key,_h text not null,_at integer not null,_seen integer not null,correo text not null,motivo text,dado_de_baja_en text) without rowid;
create index email_bajas_correo on email_bajas(correo);
create table user_action_audit(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,created_at text,actor_user_id text,actor_role text,action text,entity_table text,entity_id text,entity_owner_user_id text,request_method text,request_path text,
 request_host text,request_ip text,user_agent text,referer text,app_environment text,supabase_project_ref text,source text,before_data text,after_data text,metadata text);
create index user_action_audit_owner on user_action_audit(entity_owner_user_id,created_at);
create table email_delivery_suppressions(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 recipient text,reason text,created_at text) without rowid;
create table admin_campaign_sends(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text,campana text,email text,enviado_en text,entregado_en text,abierto_en text,click_en text,rebote_en text,status text,profile_id text) without rowid;
create index admin_campaign_sends_id on admin_campaign_sends(id);
alter table client_errors add column pathname text;
alter table client_errors add column message text;
alter table client_errors add column stack text;
alter table client_errors add column user_agent text;
alter table dir_saved_lists add column share_token text;
alter table dir_open_reports add column message text;
alter table dir_open_reports add column contact_email text;
alter table dir_open_review_flags add column message text;
alter table dir_open_photo_flags add column message text;
alter table dir_open_qa_flags add column message text;
alter table dir_reservation_book add column name text;
alter table dir_reservation_book add column phone text;
alter table dir_reservation_book add column email text;
alter table dir_reservation_book add column note text;
alter table dir_place_inbox add column customer_name text;
alter table email_deliveries add column event_key text;
alter table email_deliveries add column recipient text;
alter table email_deliveries add column provider_id text;
alter table email_deliveries add column last_error text;
alter table chat_people add column full_name text;
alter table chat_people add column whatsapp text;
alter table user_blocks add column reason text;
alter table projects add column client_name_snapshot text;
alter table dir_saved_lists drop column shared;
create index dir_saved_lists_token on dir_saved_lists(share_token) where share_token is not null;
insert into copy_state(area,k,v) select a.value,s.key,s.value from json_each('["cotizaciones","soporte","correo","auditoria"]') a,json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
update copy_state set v='0' where k in('walk_done_at','complete') and area in('eventos','guardados','colas','contactos','envios','personas','chat','solicitudes');
