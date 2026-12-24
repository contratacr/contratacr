-- Copies of the catalogue, events, e-mail and audit (docs/infra/areas-d1.md). Written only by the sync of the Worker and right
-- after an edit of the panel. PRIVATE: accounts, e-mail addresses and audit; read only by the server, never by the browser.
-- Same names and columns as the source (src/lib/data-d1/tables.ts; a test compares the three lists). In every table: _k = the
-- key as area_sync_list writes it, _h = fingerprint, _at = when it was read (microseconds of the source), _seen = last comparison.
-- Times are text exactly as the API answers them, in UTC, so they sort and compare as text.
create table provincias(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null,name text) without rowid;
create table cantones(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null,name text,provincia_id text) without rowid;
create table categories(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,name text,is_active integer,es_salud integer,supports_videoconsulta integer,name_en text,group_id text,is_hidden integer) without rowid;
create table category_groups(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,label text,label_en text,icon_key text,sort_order integer,is_hidden integer,created_at text,updated_at text) without rowid;
create table category_suggestions(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,label text,suggested_name text,approved integer,status text,suggested_by text,created_at text,reviewed_at text,review_reason text,resolved_category_id text) without rowid;
create table service_suggestion_requests(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 suggestion_id text not null,profile_id text not null,dismissed integer,created_at text,clarification_ticket_id text) without rowid;
create index service_suggestion_requests_profile on service_suggestion_requests(profile_id);
create table insurers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,label text,approved integer,status text,suggested_by text,suggested_name text,created_at text,reviewed_at text) without rowid;
create table client_errors(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,user_id text,pathname text,message text,stack text,origen text,user_agent text,native integer,app_environment text,created_at text);
create index client_errors_created on client_errors(created_at);
create table email_bajas(_k text primary key,_h text not null,_at integer not null,_seen integer not null,correo text not null,motivo text,dado_de_baja_en text) without rowid;
create index email_bajas_correo on email_bajas(correo);
create table user_action_audit(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,created_at text,actor_user_id text,actor_role text,action text,entity_table text,entity_id text,entity_owner_user_id text,request_method text,request_path text,
 request_host text,request_ip text,user_agent text,referer text,app_environment text,supabase_project_ref text,source text,before_data text,after_data text,metadata text);
create index user_action_audit_owner on user_action_audit(entity_owner_user_id,created_at);
-- Rows that left, and when: an older answer cannot bring them back.
create table copy_gone(tbl text not null,k text not null,at integer not null,primary key(tbl,k)) without rowid;
create table copy_state(area text not null,k text not null,v text not null,primary key(area,k)) without rowid;
insert into copy_state(area,k,v) select a.value,s.key,s.value
 from json_each('["catalogo","eventos","correo","auditoria"]') a,json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
