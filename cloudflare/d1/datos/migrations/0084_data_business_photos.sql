-- The first part of the main data of the businesses, whole (src/lib/datos/negocios, docs/infra/puerta-de-datos.md): their photos and the reports of them. The partial copies go on as they are, fed by
-- the mirror. The area is not to be turned on until the rest of it is here.
create table datos_dir_place_media(id text primary key,place_id text not null,kind text not null check(kind in('photo','logo')),url text not null,alt_es text,alt_en text,source_id text not null,sort integer not null,
 status text not null check(status in('active','hidden','pending','rejected','removed')),created_at text not null,origin text not null,uploader_id text,member_id text,review_id text,sha256 text,width integer,height integer,
 path_1600 text,path_800 text,path_320 text,caption text,revision integer not null,moderated_by text,moderated_at text,moderation_reason text,updated_at text not null,photo_store text not null,attribution text,category text) without rowid;
create unique index dir_place_media_dedupe on datos_dir_place_media(place_id,sha256) where sha256 is not null and status in('pending','active');
create index datos_dir_place_media_place on datos_dir_place_media(place_id,sort);
create index datos_dir_place_media_uploader on datos_dir_place_media(uploader_id,created_at) where uploader_id is not null;
create index datos_dir_place_media_review on datos_dir_place_media(place_id,review_id) where review_id is not null;
create index datos_dir_place_media_pending on datos_dir_place_media(created_at) where status='pending';
create index datos_dir_place_media_recent on datos_dir_place_media(created_at) where origin<>'seed' and status<>'removed';
-- `message` is what somebody told the team: here only its ref in the encrypted base.
create table datos_dir_place_media_flags(id text primary key,media_id text not null,reporter_id text,visitor_hash text,reason text not null,message text,input_hash text not null,status text not null check(status in('open','upheld','dismissed')),
 resolved_by text,resolved_at text,resolution_action text,created_at text not null) without rowid;
create unique index dir_place_media_flags_person on datos_dir_place_media_flags(media_id,reporter_id) where reporter_id is not null;
create unique index dir_place_media_flags_device on datos_dir_place_media_flags(media_id,visitor_hash) where visitor_hash is not null;
create index datos_dir_place_media_flags_media on datos_dir_place_media_flags(media_id);
create index datos_dir_place_media_flags_open on datos_dir_place_media_flags(media_id,created_at) where status='open';
create index datos_dir_place_media_flags_reporter on datos_dir_place_media_flags(reporter_id,created_at) where reporter_id is not null;
create index datos_dir_place_media_flags_visitor on datos_dir_place_media_flags(visitor_hash,created_at) where visitor_hash is not null;
-- Its part of three tables of the whole directory.
create table datos_dir_field_provenance_negocios(id integer primary key,place_id text not null,field text not null,source_id text not null,source_ref text,observed_at text,action_id text not null,recorded_at text not null);
create index datos_dir_field_provenance_negocios_place on datos_dir_field_provenance_negocios(place_id,field);
create table datos_dir_place_actions_negocios(actor_id text not null,action_id text not null,input text not null,result text not null,created_at text not null,primary key(actor_id,action_id)) without rowid;
create table datos_dir_moderation_log_negocios(id integer primary key,actor_id text not null,action_id text not null,kind text not null,target_id text not null,place_id text,decision text not null,reason text,before text,after text not null,at text not null);
create unique index dir_moderation_log_actor_id_action_id_key_negocios on datos_dir_moderation_log_negocios(actor_id,action_id);
create index datos_dir_moderation_log_negocios_target on datos_dir_moderation_log_negocios(target_id);
insert into datos_areas(area) values('negocios');
