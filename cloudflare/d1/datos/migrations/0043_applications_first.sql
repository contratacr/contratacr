-- D1 may be the first to save an application to a job (docs/infra/escrituras-d1.md, empleos-d1.md section 11). Needs 0017, 0024 and 0027. Deploy the code that knows it
-- BEFORE applying it. `leads` as in 0024: only the cron changes it.
-- One for each person and job, as in Supabase. A copy that was halfway may have two: the one read last stays.
delete from job_applications where _k in(select a._k from job_applications a join job_applications b on b.job_id=a.job_id and b.applicant_id=a.applicant_id and(b._at>a._at or(b._at=a._at and b._k>a._k)));
create unique index job_applications_own on job_applications(job_id,applicant_id);
-- What Supabase still needs, and who still has to be told. PRIVATE, and no page reads it. `data` NAMES the résumé and the letter (the number of the document, or the
-- path of the file); their content is never here. The row leaves once Supabase has the application and the employer was told, or when it is refused.
create table application_tells(job_id text not null,applicant_id text not null,application_id text not null,data text not null,at integer not null,next integer not null,tries integer not null default 0,primary key(job_id,applicant_id)) without rowid;
create index application_tells_next on application_tells(next);
create index application_tells_applicant on application_tells(applicant_id);
create index application_tells_application on application_tells(application_id);
insert into copy_state(area,k,v) values('empleos','leads','0');
