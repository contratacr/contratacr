-- What fails in the browser and in the server, and what somebody did from the site (src/lib/datos/registros). Encrypted, here only a reference: the path, message, stack and browser of an error, and of
-- what somebody did: the path, network address, browser, page before, what there was, what there is and the rest.
create table datos_client_errors(id text primary key,user_id text,pathname text,message text,stack text,origen text,user_agent text,native integer not null,app_environment text,created_at text not null) without rowid;
create index datos_client_errors_created on datos_client_errors(created_at);
create index datos_client_errors_person on datos_client_errors(user_id) where user_id is not null;
create table datos_user_action_audit(id text primary key,created_at text not null,actor_user_id text,actor_role text,action text not null,entity_table text not null,entity_id text,entity_owner_user_id text,
 request_method text,request_path text,request_host text,request_ip text,user_agent text,referer text,app_environment text not null,supabase_project_ref text,source text not null,before_data text,after_data text,metadata text not null) without rowid;
create index datos_user_action_audit_actor on datos_user_action_audit(actor_user_id) where actor_user_id is not null;
create index datos_user_action_audit_owner on datos_user_action_audit(entity_owner_user_id) where entity_owner_user_id is not null;
insert into datos_areas(area) values('registros');
