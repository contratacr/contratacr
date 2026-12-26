-- 858 (2026-12-26): what D1 needs to repeat here the applications to a job that it saved first (docs/infra/escrituras-d1.md, empleos-d1.md section 11).
-- Needs 261, 268, 775, 828, 837 and 843.
--  apply_job_applications, for area_apply: the application of one person to one job. Everything is decided here again, with the job locked: it is published,
--  was within its last day when the person applied, and is not of the same person, whose account has no temporary restriction (261). Whoever already has one keeps it as it is, and D1 takes it from the answer.
--  D1 never has a résumé or a letter: it names them, and their content is read here, only from the documents of the same person, or from the files that they
--  uploaded for this application. Without its document it is refused, and leaves D1. The draft goes with it, in the same step. It never changes nor deletes
--  an application.
-- Nothing calls it while JOBS_D1_WRITE is off; no table and no other function changes. Service role only.
-- Undo: docs/infra/rollback/858_applications_from_d1.sql (before that of 837 and of 828).
begin;
set local lock_timeout='5s';

create function public.apply_job_applications(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare job uuid:=(p_key->>0)::uuid;who uuid:=(p_key->>1)::uuid;j public.job_posts;owner uuid;x uuid;d jsonb:=p_row->'carried'->'papers';mine uuid:=(p_row->>'id')::uuid;cv jsonb;letter jsonb;
 at timestamptz:=(p_row->>'created_at')::timestamptz;folder text;
begin
 -- As whoever closes it: first the job.
 select * into j from public.job_posts where id=job for share;
 select id into x from public.job_applications where job_id=job and applicant_id=who;
 if x is not null then return jsonb_build_array(x)::text;end if;
 select coalesce(p.profile_id,e.profile_id) into owner from (select 1) o left join public.professionals p on p.id=j.employer_id left join public.employer_profiles e on e.id=j.employer_profile_id;
 if exists(select 1 from public.moderation_restrictions s where s.user_id=who and s.expires_at>clock_timestamp()) then raise exception 'Refused' using errcode='23514';end if;
 if p_row is null or j.id is null or j.status<>'published' or owner is null or owner=who or at>clock_timestamp()+interval '5 minutes'
  or j.application_deadline<(at at time zone 'America/Costa_Rica')::date then raise exception 'Refused' using errcode='23514';end if;
 folder:=who||'/postulaciones/'||mine||'/';
 if d->>'cv_source'='builder' then select datos into cv from public.cv_documents where id=(d->>'cv_document_id')::uuid and user_id=who and tipo='cv';end if;
 if d->>'letter_source'='builder' then select datos into letter from public.cv_documents where id=(d->>'letter_document_id')::uuid and user_id=who and tipo='carta';end if;
 -- One that is not theirs is null here, and the rules of the table (660) refuse it.
 if coalesce(d->>'cv_source','') not in('builder','upload')
  or not starts_with(coalesce(d->>'cv_file_path',folder),folder) or not starts_with(coalesce(d->>'letter_file_path',folder),folder) then raise exception 'Refused' using errcode='23514';end if;
 insert into public.job_applications(id,job_id,applicant_id,status,created_at,note,answers,cover_letter,cv_source,cv_document_id,cv_snapshot,cv_file_path,cv_file_mime,letter_source,letter_document_id,letter_snapshot,letter_file_path,letter_file_mime)
  values(mine,job,who,'submitted',at,p_row->>'note',coalesce(p_row->'answers','[]'),null,d->>'cv_source',(d->>'cv_document_id')::uuid,cv,d->>'cv_file_path',d->>'cv_file_mime',coalesce(d->>'letter_source','none'),(d->>'letter_document_id')::uuid,letter,d->>'letter_file_path',d->>'letter_file_mime');
 delete from public.job_application_drafts where user_id=who and job_id=job;
 return jsonb_build_array(mine)::text;
end $$;

revoke all on function public.apply_job_applications(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_job_applications(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
