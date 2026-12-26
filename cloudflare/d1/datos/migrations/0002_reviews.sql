-- The reviews of the directory (docs/infra/resenas-d1.md): area `resenas`, same rules as 0001. PRIVATE: accounts of authors, voters
-- and managers. The device and the contact of a guest review, and the contact data of a place, are never copied.
create table dir_reviews(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,author_id text,author_name_snapshot text,rating real,comment text,moderation_status text,moderation_reason text,
 owner_reply text,owner_reply_at text,owner_reply_status text,owner_reply_revision integer,revision integer,created_at text,updated_at text) without rowid;
create index dir_reviews_id on dir_reviews(id);
create index dir_reviews_place on dir_reviews(place_id,moderation_status,created_at desc,id desc);
create index dir_reviews_author on dir_reviews(author_id,created_at desc) where author_id is not null;
create index dir_reviews_created on dir_reviews(created_at);
create table dir_review_helpful_votes(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 review_id text not null,voter_id text not null,active integer) without rowid;
create index dir_review_helpful_votes_review on dir_review_helpful_votes(review_id,voter_id,active);
create table dir_review_reply_history(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id integer not null,review_id text not null,revision integer not null,at text) without rowid;
create index dir_review_reply_history_review on dir_review_reply_history(review_id,revision,at);
create table review_reactions(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 review_kind text not null,review_id text not null,user_id text not null,reaction text not null) without rowid;
create index review_reactions_review on review_reactions(review_kind,review_id,reaction,user_id);
create table dir_place_managers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,user_id text not null,status text not null) without rowid;
create index dir_place_managers_place on dir_place_managers(place_id,user_id,status);
create table dir_places(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,slug text not null,name text,vertical_id text,status text,verification_level text,rating_avg real,rating_count integer) without rowid;
create index dir_places_slug on dir_places(slug);
create index dir_places_id on dir_places(id);
create table dir_verticals(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null,active integer,requires_license integer) without rowid;
create index dir_verticals_id on dir_verticals(id,active,requires_license);
insert into copy_state(area,k,v) select 'resenas',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
