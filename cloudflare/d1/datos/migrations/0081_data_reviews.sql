-- Reviews of the businesses, their votes, replies and reports, whole (src/lib/datos/resenas, docs/infra/puerta-de-datos.md). The partial copies go on as they are, fed by the mirror.
create table datos_dir_reviews(id text primary key,place_id text not null,author_id text,guest_contact_id text,guest_visitor_hash text,author_name_snapshot text not null,rating real not null,comment text not null,
 moderation_status text not null check(moderation_status in('published','hidden')),moderation_reason text,moderated_at text,moderated_by text,owner_reply text,owner_reply_by text,owner_reply_at text,owner_reply_status text,
 revision integer not null,created_at text not null,updated_at text not null,owner_reply_revision integer) without rowid;
create unique index dir_reviews_person_place on datos_dir_reviews(author_id,place_id) where author_id is not null;
create unique index dir_reviews_guest_contact on datos_dir_reviews(guest_contact_id) where guest_contact_id is not null;
create unique index dir_reviews_guest_device on datos_dir_reviews(place_id,guest_visitor_hash) where guest_visitor_hash is not null;
create index datos_dir_reviews_place on datos_dir_reviews(place_id,moderation_status,created_at,id);
create index datos_dir_reviews_rating on datos_dir_reviews(place_id,moderation_status,rating);
create index datos_dir_reviews_author on datos_dir_reviews(author_id,created_at) where author_id is not null;
create index datos_dir_reviews_at on datos_dir_reviews(created_at);
create index datos_dir_reviews_status on datos_dir_reviews(moderation_status,created_at);
create index datos_dir_reviews_changed on datos_dir_reviews(updated_at);
create index datos_dir_reviews_hidden on datos_dir_reviews(updated_at) where moderation_status='hidden' or owner_reply_status='hidden';
-- `message` is what somebody told the team: here only its ref in the encrypted base.
create table datos_dir_review_flags(id text primary key,review_id text not null,reporter_id text,visitor_hash text,reason text not null,message text,input_hash text not null,status text not null,resolved_by text,resolved_at text,resolution_action text,created_at text not null) without rowid;
create unique index dir_review_flags_device on datos_dir_review_flags(review_id,visitor_hash) where visitor_hash is not null;
create unique index dir_review_flags_person on datos_dir_review_flags(review_id,reporter_id) where reporter_id is not null;
create index datos_dir_review_flags_review on datos_dir_review_flags(review_id);
create index datos_dir_review_flags_open on datos_dir_review_flags(review_id,created_at) where status='open';
create index datos_dir_review_flags_reporter on datos_dir_review_flags(coalesce(reporter_id,visitor_hash),created_at);
create index datos_dir_review_flags_who on datos_dir_review_flags(reporter_id) where reporter_id is not null;
create table datos_dir_review_helpful_votes(review_id text not null,voter_id text not null,active integer not null,created_at text not null,updated_at text not null,primary key(review_id,voter_id)) without rowid;
create index datos_dir_review_helpful_votes_active on datos_dir_review_helpful_votes(review_id) where active=1;
create index datos_dir_review_helpful_votes_voter on datos_dir_review_helpful_votes(voter_id,created_at);
create table datos_dir_review_reply_history(id integer primary key,review_id text not null,revision integer not null,reply text not null,edited_by text not null,member_id text,action_id text not null,at text not null);
create unique index dir_review_reply_history_review_id_revision_key on datos_dir_review_reply_history(review_id,revision);
-- Its part of two tables of the whole directory.
create table datos_dir_place_actions_resenas(actor_id text not null,action_id text not null,input text not null,result text not null,created_at text not null,primary key(actor_id,action_id)) without rowid;
create table datos_dir_moderation_log_resenas(id integer primary key,actor_id text not null,action_id text not null,kind text not null,target_id text not null,place_id text,decision text not null,reason text,before text,after text not null,at text not null);
create unique index dir_moderation_log_actor_id_action_id_key_resenas on datos_dir_moderation_log_resenas(actor_id,action_id);
insert into datos_areas(area) values('resenas');
