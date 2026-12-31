-- Offers, the text "about" and events of the businesses, whole (src/lib/datos/vitrina, docs/infra/puerta-de-datos.md). The partial copies go on as they are, fed by the mirror.
create table datos_dir_place_offers(id text primary key,place_id text not null,title text not null,terms text not null,starts_on text not null,ends_on text not null,on_checkin integer not null,status text not null check(status in('active','ended')),
 created_by text not null,created_at text not null,ended_at text) without rowid;
create index datos_dir_place_offers_place on datos_dir_place_offers(place_id,status,ends_on);
create table datos_dir_place_about(place_id text primary key,about text not null,revision integer not null,updated_by text not null,updated_at text not null) without rowid;
create table datos_dir_events(id text primary key,place_id text not null,title text not null,starts_at text not null,ends_at text,price_text text,description text,status text not null check(status in('published','cancelled')),
 moderation_status text not null check(moderation_status in('published','hidden')),moderation_reason text,moderated_by text,moderated_at text,reviewed integer not null,revision integer not null,created_by text not null,member_id text,
 created_at text not null,updated_at text not null) without rowid;
create index datos_dir_events_place on datos_dir_events(place_id,starts_at);
create index datos_dir_events_new_of_place on datos_dir_events(place_id,created_at);
create index datos_dir_events_public on datos_dir_events(starts_at,id) where status='published' and moderation_status='published';
create index datos_dir_events_unreviewed on datos_dir_events(updated_at) where reviewed=0;
create index datos_dir_events_hidden on datos_dir_events(updated_at) where moderation_status='hidden';
create index datos_dir_events_changed on datos_dir_events(updated_at);
create table datos_dir_event_history(id integer primary key,event_id text not null,revision integer not null,action text not null,actor_id text not null,member_id text,action_id text not null,snapshot text not null,at text not null);
create index datos_dir_event_history_event on datos_dir_event_history(event_id,id);
-- Its part of two tables of the whole directory.
create table datos_dir_place_actions_vitrina(actor_id text not null,action_id text not null,input text not null,result text not null,created_at text not null,primary key(actor_id,action_id)) without rowid;
create table datos_dir_moderation_log_vitrina(id integer primary key,actor_id text not null,action_id text not null,kind text not null,target_id text not null,place_id text,decision text not null,reason text,before text,after text not null,at text not null);
create unique index dir_moderation_log_actor_id_action_id_key_vitrina on datos_dir_moderation_log_vitrina(actor_id,action_id);
insert into datos_areas(area) values('vitrina');
