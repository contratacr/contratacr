-- The copy of the jobs of each person and the applications to them (docs/infra/empleos-d1.md): area `empleos`. PRIVATE: jobs in any state and who
-- applied. Same columns as src/lib/data-d1/tables.ts. No résumé, no letter, no file, no phone, no e-mail.
create table job_posts(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,employer_id text,employer_profile_id text,service_category_id text,duration_label text,experience_level text,title text,description text,responsibilities text,requirements text,benefits text,employment_type text,workplace_type text,provincia_id text,canton_id text,location_label text,salary_min integer,salary_max integer,salary_period text,currency text,show_salary integer,openings integer,application_deadline text,status text,created_at text,updated_at text,screening_questions text,approved_at text,review_note text) without rowid;
create index job_posts_employer on job_posts(employer_id,created_at);
create index job_posts_employer_profile on job_posts(employer_profile_id,created_at);
create index job_posts_id on job_posts(id);
create table job_applications(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,job_id text,applicant_id text,status text,created_at text,note text,answers text,cv_source text,letter_source text,conversation_id text) without rowid;
create index job_applications_job on job_applications(job_id,created_at);
create index job_applications_applicant on job_applications(applicant_id,created_at);
insert into copy_state(area,k,v) select 'empleos',s.key,s.value
 from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
