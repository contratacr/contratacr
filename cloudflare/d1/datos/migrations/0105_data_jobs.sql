-- The jobs and their applications, whole (src/lib/datos/empleos). Encrypted, here only a reference: `contact_whatsapp` of a job, and of an application everything that it says of a person.
create table datos_job_posts(id text primary key,employer_id text,title text not null,description text not null,responsibilities text not null,requirements text not null,benefits text not null,employment_type text not null,workplace_type text not null,provincia_id text,canton_id text,location_label text,
 salary_min integer,salary_max integer,salary_period text not null,currency text not null,show_salary integer not null,openings integer not null,application_deadline text,status text not null,created_at text not null,updated_at text not null,service_category_id text,duration_label text,experience_level text not null,
 screening_questions text not null,employer_profile_id text,approved_at text,approved_by text,review_note text,contact_whatsapp text) without rowid;
create index datos_job_posts_public on datos_job_posts(status,created_at desc);
create index datos_job_posts_recent on datos_job_posts(created_at);
create index datos_job_posts_own on datos_job_posts(employer_id,created_at desc);
create index datos_job_posts_client on datos_job_posts(employer_profile_id,created_at desc) where employer_profile_id is not null;
create index datos_job_posts_approved on datos_job_posts(approved_by) where approved_by is not null;
create table datos_job_applications(id text primary key,job_id text not null,applicant_id text not null,cover_letter text,phone text,resume_url text,portfolio_url text,status text not null,created_at text not null,updated_at text not null,applicant_email text,note text,answers text not null,
 cv_source text,cv_document_id text,cv_snapshot text,cv_file_path text,cv_file_mime text,letter_source text not null,letter_document_id text,letter_snapshot text,letter_file_path text,letter_file_mime text,conversation_id text,withdrawn_at text) without rowid;
create unique index job_applications_job_id_applicant_id_key on datos_job_applications(job_id,applicant_id);
create index datos_job_applications_person on datos_job_applications(applicant_id,created_at desc);
create index datos_job_applications_recent on datos_job_applications(created_at);
create index datos_job_applications_pending on datos_job_applications(status,created_at);
create index datos_job_applications_conversation on datos_job_applications(conversation_id) where conversation_id is not null;
create index if not exists datos_job_application_drafts_job on datos_job_application_drafts(job_id);
insert into datos_areas(area) values('empleos');
