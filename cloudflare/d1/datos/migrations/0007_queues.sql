-- The queues of the team (docs/infra/colas-d1.md): area `colas`, same rules as 0001. PRIVATE, only for the panel: what people write in a
-- report and the e-mail they leave, only while it is open; who asked and answered; who asked to add a business; the decisions of the team.
-- The rest of each queue is in the tables of `resenas`, `ficha`, `negocio` and `preguntas`: no existing table changes.
create table dir_open_reports(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,kind text,message text,contact_email text,signed_in integer,created_at text) without rowid;
create index dir_open_reports_place on dir_open_reports(place_id);
create table dir_open_review_flags(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,review_id text not null,reason text,message text,created_at text) without rowid;
create index dir_open_review_flags_review on dir_open_review_flags(review_id,created_at);
create table dir_open_photo_flags(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,media_id text not null,reason text,message text,created_at text) without rowid;
create index dir_open_photo_flags_photo on dir_open_photo_flags(media_id,created_at);
create table dir_open_qa_flags(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,target_kind text not null,target_id text not null,reason text,message text,created_at text) without rowid;
create index dir_open_qa_flags_target on dir_open_qa_flags(target_id,target_kind,created_at);
-- Each of these has the same `_k` as the row it completes: they are joined by it.
create table dir_review_decisions(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,moderated_at text) without rowid;
create table dir_question_details(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,author_id text,moderation_reason text) without rowid;
create table dir_answer_details(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,author_id text,moderation_reason text) without rowid;
create table dir_event_details(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,moderation_reason text,reviewed integer,revision integer,updated_at text) without rowid;
create table dir_photo_details(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,review_id text,width integer,height integer,revision integer) without rowid;
create table dir_brand_details(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,wikidata text,revision integer,name_normalized text) without rowid;
create table dir_place_brand_sources(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,source text) without rowid;
create table dir_place_requests(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 actor_id text not null,action_id text not null,place_id text not null,created_at text,place_created_at text) without rowid;
create index dir_place_requests_time on dir_place_requests(created_at);
create table dir_moderation_log(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id integer not null,kind text,decision text,reason text,target_id text,place_id text,actor_id text,at text) without rowid;
create index dir_moderation_log_id on dir_moderation_log(id);
insert into copy_state(area,k,v) select 'colas',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
