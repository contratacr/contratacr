-- Questions, visits and reports of a place (docs/infra/preguntas-d1.md): area `preguntas`, same rules as 0001. PRIVATE: who visited a place, and
-- questions that the team hid. Who asked, answered or reported, and what a report says, stay in the source.
create table dir_questions(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,author_name_snapshot text,body text,status text,created_at text) without rowid;
create index dir_questions_place on dir_questions(place_id,status,created_at,id);
create table dir_answers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,question_id text not null,author_name_snapshot text,is_owner integer,body text,status text,created_at text) without rowid;
create index dir_answers_question on dir_answers(question_id,status);
create table dir_place_checkins(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,user_id text not null,day text,verified integer,created_at text) without rowid;
create index dir_place_checkins_person on dir_place_checkins(user_id,place_id,day);
create table dir_reports(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,status text,created_at text) without rowid;
create index dir_reports_status on dir_reports(status,created_at);
create table dir_review_flags(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,review_id text not null,status text) without rowid;
create index dir_review_flags_status on dir_review_flags(status,review_id,id);
insert into copy_state(area,k,v) select 'preguntas',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
