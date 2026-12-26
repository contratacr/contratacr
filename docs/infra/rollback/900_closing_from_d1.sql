-- Undo 900 (docs/infra/publicaciones-primero-d1.md, section 7), before that of 859, 858 and 855. First REQUESTS_D1_WRITE and JOBS_D1_WRITE in 0 and deployed, and
-- `pending_writes` without anything of `solicitudes` nor `empleos` in D1. apply_projects is again that of 855. No request nor job is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_job_posts(jsonb,jsonb);

create or replace function public.apply_projects(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare request uuid:=(p_key->>0)::uuid;r public.projects;chosen uuid:=(p_row->>'accepted_professional_id')::uuid;at timestamptz:=(p_row->>'updated_at')::timestamptz;
begin
 select * into r from public.projects where id=request for update;
 if r.id is null then raise exception 'Refused' using errcode='23503';end if;
 if r.status='open' and p_row->>'status'='in_progress' and r.client_id=(p_row->>'client_id')::uuid and exists(select 1 from public.proposals where project_id=request and professional_id=chosen and status='pending') then
  begin
   update public.projects set status='in_progress',accepted_professional_id=chosen,chosen_at=at,updated_at=at where id=request;
   update public.proposals set status=case when professional_id=chosen then 'accepted' else 'declined' end,updated_at=at where project_id=request and status='pending';
  exception when insufficient_privilege then null;
  end;
 end if;
 return jsonb_build_array(request)::text;
end $$;

notify pgrst,'reload schema';
commit;
