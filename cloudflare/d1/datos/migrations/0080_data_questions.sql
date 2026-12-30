-- Questions and answers of the businesses, whole (src/lib/datos/preguntas, docs/infra/puerta-de-datos.md). The partial copies dir_questions and dir_answers go on as they are, fed by the mirror.
create table datos_dir_questions(id text primary key,place_id text not null,author_id text not null,author_name_snapshot text not null,body text not null,status text not null check(status in('published','hidden')),
 moderation_reason text,moderated_by text,moderated_at text,created_at text not null) without rowid;
create index datos_dir_questions_place on datos_dir_questions(place_id,created_at,id,status);
create index datos_dir_questions_author on datos_dir_questions(author_id,created_at);
create index datos_dir_questions_at on datos_dir_questions(created_at);
create index datos_dir_questions_hidden on datos_dir_questions(created_at) where status='hidden';
create table datos_dir_answers(id text primary key,question_id text not null,author_id text not null,member_id text,author_name_snapshot text not null,is_owner integer not null,body text not null,status text not null check(status in('published','hidden')),
 moderation_reason text,moderated_by text,moderated_at text,created_at text not null) without rowid;
create index datos_dir_answers_question on datos_dir_answers(question_id,created_at);
create index datos_dir_answers_author on datos_dir_answers(author_id,created_at);
create index datos_dir_answers_member on datos_dir_answers(member_id) where member_id is not null;
create index datos_dir_answers_at on datos_dir_answers(created_at);
create index datos_dir_answers_hidden on datos_dir_answers(created_at) where status='hidden';
-- `message` is what somebody told the team: here only its ref in the encrypted base.
create table datos_dir_qa_flags(id text primary key,target_kind text not null,target_id text not null,reporter_id text,reason text not null,message text,status text not null,resolved_by text,resolved_at text,created_at text not null) without rowid;
create unique index dir_qa_flags_target_kind_target_id_reporter_id_key on datos_dir_qa_flags(target_kind,target_id,reporter_id);
create index datos_dir_qa_flags_open on datos_dir_qa_flags(target_kind,target_id) where status='open';
create index datos_dir_qa_flags_reporter on datos_dir_qa_flags(reporter_id,created_at) where reporter_id is not null;
-- Its part of two tables of the whole directory.
create table datos_dir_place_actions_preguntas(actor_id text not null,action_id text not null,input text not null,result text not null,created_at text not null,primary key(actor_id,action_id)) without rowid;
create table datos_dir_moderation_log_preguntas(id integer primary key,actor_id text not null,action_id text not null,kind text not null,target_id text not null,place_id text,decision text not null,reason text,before text,after text not null,at text not null);
create unique index dir_moderation_log_actor_id_action_id_key_preguntas on datos_dir_moderation_log_preguntas(actor_id,action_id);
insert into datos_areas(area) values('preguntas');
