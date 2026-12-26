-- 900 (2026-12-26): what D1 needs to repeat here what a person takes out of sight and saved first there (docs/infra/publicaciones-primero-d1.md, section 7).
-- Needs 261, 775, 828, 855 and 858.
--  1. apply_projects (855): the choice of a proposal, as it was, and now also closing a request that is open or given to somebody, and archiving one that is
--     closed. Only by its client.
--  2. apply_job_posts: pausing or closing a job that is published, and closing a paused one. Only while its employer is the same.
-- They only take out of sight: nothing is published, edited nor deleted from here. What is no longer so is left as it is, and D1 takes it from the answer.
-- The rules of the sanctions (261) and of the jobs of clients (775) run as always; what they refuse stays as it was.
-- Nothing calls them while REQUESTS_D1_WRITE and JOBS_D1_WRITE are off. No table changes. Service role only.
-- With JOBS_D1_WRITE in 1, apply it BEFORE deploying the code that knows it.
-- Undo: docs/infra/rollback/900_closing_from_d1.sql (before that of 859, 858 and 855).
begin;
set local lock_timeout='5s';

create or replace function public.apply_projects(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare request uuid:=(p_key->>0)::uuid;r public.projects;chosen uuid:=(p_row->>'accepted_professional_id')::uuid;at timestamptz:=(p_row->>'updated_at')::timestamptz;
begin
 select * into r from public.projects where id=request for update;
 if r.id is null then raise exception 'Refused' using errcode='23503';end if;
 if r.client_id=(p_row->>'client_id')::uuid then
  begin
   if r.status='open' and p_row->>'status'='in_progress' and exists(select 1 from public.proposals where project_id=request and professional_id=chosen and status='pending') then
    update public.projects set status='in_progress',accepted_professional_id=chosen,chosen_at=at,updated_at=at where id=request;
    update public.proposals set status=case when professional_id=chosen then 'accepted' else 'declined' end,updated_at=at where project_id=request and status='pending';
   elsif p_row->>'status'='cancelled' then
    if r.status in('open','in_progress') then update public.projects set status='cancelled',updated_at=at where id=request returning * into r;end if;
    if r.status='cancelled' and (p_row->>'archived_by_client')::boolean then update public.projects set archived_by_client=true where id=request and archived_by_client is not true;end if;
   end if;
  exception when insufficient_privilege then null;
  end;
 end if;
 return jsonb_build_array(request)::text;
end $$;

create function public.apply_job_posts(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare job uuid:=(p_key->>0)::uuid;j public.job_posts;
begin
 select * into j from public.job_posts where id=job for update;
 if j.id is null then raise exception 'Refused' using errcode='23503';end if;
 if (j.employer_id,j.employer_profile_id) is not distinct from ((p_row->>'employer_id')::uuid,(p_row->>'employer_profile_id')::uuid)
  and (j.status='published' and p_row->>'status' in('paused','closed') or j.status='paused' and p_row->>'status'='closed') then
  begin
   update public.job_posts set status=p_row->>'status' where id=job;
  exception when insufficient_privilege then null;
  end;
 end if;
 return jsonb_build_array(job)::text;
end $$;

revoke all on function public.apply_job_posts(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_job_posts(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
