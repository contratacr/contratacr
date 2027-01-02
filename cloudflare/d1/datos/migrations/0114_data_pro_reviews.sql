-- Reviews of professionals, their photos and their «Útil» votes (src/lib/datos/resenas_pro, docs/infra/puerta-de-datos.md). Stage 1: the area is NOT selectable. It is not in the registry of the engine, it has
-- no row in datos_areas, and the triggers at the end refuse to take it out of `base` until the stages that are missing exist.
create table datos_reviews(id text primary key,professional_id text not null,client_id text,rating real not null,comment text not null,created_at text not null,edited_at text,job_title text,booking_id text,project_id text,
 client_name_snapshot text,client_email_snapshot text,created_source_host text,created_app_environment text,created_supabase_project_ref text,whatsapp_contact_id text,moderation_status text not null check(moderation_status in('published','hidden')),
 moderation_reason text,moderated_at text,moderated_by text) without rowid;
create unique index reviews_cliente_profesional_uidx on datos_reviews(client_id,professional_id) where client_id is not null;
create unique index reviews_client_booking_uidx on datos_reviews(client_id,booking_id) where booking_id is not null;
create unique index reviews_client_project_uidx on datos_reviews(client_id,project_id) where project_id is not null;
create unique index reviews_whatsapp_contact_uidx on datos_reviews(whatsapp_contact_id) where whatsapp_contact_id is not null;
create index datos_reviews_professional on datos_reviews(professional_id,moderation_status,created_at);
create table datos_review_photos(id text primary key,review_id text not null,uploader_id text not null,status text not null,slot integer,sha256 text not null,width integer not null,height integer not null,
 path_1600 text not null,path_800 text not null,path_320 text not null,photo_store text not null,moderated_by text,moderated_at text,moderation_reason text,created_at text not null,updated_at text not null) without rowid;
create unique index review_photos_slot on datos_review_photos(review_id,slot) where slot is not null;
create unique index review_photos_same on datos_review_photos(review_id,sha256) where slot is not null;
create index datos_review_photos_review on datos_review_photos(review_id);
create index datos_review_photos_uploader on datos_review_photos(uploader_id,created_at);
create index datos_review_photos_pending on datos_review_photos(created_at) where status='pending';
create table datos_review_helpful_votes(review_id text not null,voter_id text not null,active integer not null,created_at text not null,updated_at text not null,primary key(review_id,voter_id)) without rowid;
create index datos_review_helpful_votes_active on datos_review_helpful_votes(review_id) where active=1;
create index datos_review_helpful_votes_voter on datos_review_helpful_votes(voter_id,created_at);
create trigger datos_areas_resenas_pro_nueva before insert on datos_areas when new.area='resenas_pro' and new.estado<>'base' begin select raise(abort,'resenas_pro cannot leave base yet');end;
create trigger datos_areas_resenas_pro_ida before update on datos_areas when new.area='resenas_pro' and new.estado<>'base' begin select raise(abort,'resenas_pro cannot leave base yet');end;
