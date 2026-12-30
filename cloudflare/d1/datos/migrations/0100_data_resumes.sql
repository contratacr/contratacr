-- The résumés and letters of each person, the file that a professional shows and the application that somebody is writing, whole (src/lib/datos/curriculum, docs/infra/puerta-de-datos-publicaciones.md).
-- `titulo` and `datos` are only refs of the encrypted base. That there is one public résumé at most is checked by the engine: an index would compare in the middle of the step.
create table datos_cv_documents(id text primary key,user_id text not null,tipo text not null check(tipo in('cv','carta')),titulo text not null,datos text not null,created_at text not null,updated_at text not null,publico integer not null) without rowid;
create index datos_cv_documents_user on datos_cv_documents(user_id,updated_at);
create table datos_professional_cv_files(professional_id text primary key,path text not null,mime text not null,size integer not null,visible integer not null,version text not null) without rowid;
create unique index professional_cv_files_path_key on datos_professional_cv_files(path);
create table datos_job_application_drafts(user_id text not null,job_id text not null,datos text not null,updated_at text not null,primary key(user_id,job_id)) without rowid;
insert into datos_areas(area) values('curriculum');
