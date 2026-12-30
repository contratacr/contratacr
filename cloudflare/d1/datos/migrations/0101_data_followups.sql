-- Whom somebody contacted and the question that follows, and what a professional said of its week, whole (src/lib/datos/seguimientos). The partial copy contact_followup_rows (0022) stays as it is.
-- `anonymous_token_hash` is only a ref of the encrypted base; `_h`, what it is looked for by.
create table datos_whatsapp_contact_followups(id text primary key,professional_id text not null,client_id text,anonymous_token_hash text,professional_name text not null,service_name text,status text not null,contacted_at text not null,
 follow_up_at text not null,responded_at text,created_at text not null,updated_at text not null,contact_method text not null,anonymous_token_hash_h text,check(client_id is not null or anonymous_token_hash is not null)) without rowid;
create index datos_whatsapp_contact_followups_client on datos_whatsapp_contact_followups(client_id,status,follow_up_at);
create index datos_whatsapp_contact_followups_browser on datos_whatsapp_contact_followups(anonymous_token_hash_h,status,follow_up_at) where client_id is null;
create index datos_whatsapp_contact_followups_professional on datos_whatsapp_contact_followups(professional_id,contacted_at);
create index datos_whatsapp_contact_followups_silent on datos_whatsapp_contact_followups(responded_at) where status='no_response';
create index datos_whatsapp_contact_followups_created on datos_whatsapp_contact_followups(created_at);
create table datos_trabajos_reportados(id text primary key,professional_id text not null,semana text not null,contactos integer not null,cerrados integer,enviado_en text not null,respondido_en text) without rowid;
create unique index trabajos_reportados_semana_uidx on datos_trabajos_reportados(professional_id,semana);
insert into datos_areas(area) values('seguimientos');
