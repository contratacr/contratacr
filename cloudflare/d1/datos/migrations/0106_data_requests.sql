-- The requests of the clients and their proposals, whole (src/lib/datos/solicitudes). Encrypted, here only a reference: the name, phone and e-mail kept with each one, and who it is for.
create table datos_projects(id text primary key,client_id text not null,category_id text,title text not null,description text not null,provincia_id text,canton_id text,budget_min integer,budget_max integer,timeline text,photo_urls text,status text not null,created_at text not null,updated_at text not null,
 work_done_at text,completed_at text,accepted_professional_id text,client_identity_status text not null,archived_by_client integer not null,for_someone_else integer not null,beneficiary_name text,beneficiary_dob text,beneficiary_is_minor integer not null,client_name_snapshot text,client_email_snapshot text,
 client_phone_snapshot text,created_source_host text,created_app_environment text,created_supabase_project_ref text,allow_direct_contact integer not null,allow_phone_contact integer not null,guided_answers text not null,contact_mode text not null,target_professional_id text,chosen_at text) without rowid;
create index datos_projects_public on datos_projects(status,created_at desc);
create index datos_projects_recent on datos_projects(created_at desc);
create index datos_projects_client on datos_projects(client_id,created_at desc);
create index datos_projects_target on datos_projects(target_professional_id,created_at desc) where target_professional_id is not null;
create index datos_projects_accepted on datos_projects(accepted_professional_id) where accepted_professional_id is not null;
create table datos_proposals(id text primary key,project_id text not null,professional_id text not null,price integer,message text not null,status text not null,created_at text not null,archived_by_professional integer not null,professional_user_id_snapshot text,professional_name_snapshot text,
 professional_email_snapshot text,created_source_host text,created_app_environment text,created_supabase_project_ref text,withdrawn_at text,withdraw_reason text,price_max integer,needs_visit integer not null,start_when text,updated_at text not null) without rowid;
create unique index proposals_project_id_professional_id_key on datos_proposals(project_id,professional_id);
create index datos_proposals_professional on datos_proposals(professional_id,created_at desc);
create index datos_proposals_recent on datos_proposals(created_at);
create index datos_proposals_pending on datos_proposals(status,created_at);
create index datos_proposals_person on datos_proposals(professional_user_id_snapshot) where professional_user_id_snapshot is not null;
create table datos_request_whatsapp_backup(project_id text primary key,accepted_at text not null) without rowid;
insert into datos_areas(area) values('solicitudes');
