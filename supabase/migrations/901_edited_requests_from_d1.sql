-- 901 (2026-12-26): what D1 needs to repeat here the correction of a request that its client saved first there (docs/infra/publicaciones-primero-d1.md, section 8). Needs 900.
--  apply_projects (900), and now also the words of an edit: service, text, title and place. Only by its client, only when D1 says that this is an edit (`carried`),
--  and only when nobody changed the request later: a closing never brings back an old text. The rules of the table and those of the sanctions (261) run as
--  always; what they refuse stays as it was, and D1 takes it from the answer. The choice of a proposal, closing and archiving do not change.
-- Nothing calls it while REQUESTS_D1_WRITE is off. No table changes. Service role only.
-- Undo: docs/infra/rollback/901_edited_requests_from_d1.sql (before that of 900).
begin;
set local lock_timeout='5s';

create or replace function public.apply_projects(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare request uuid:=(p_key->>0)::uuid;r public.projects;chosen uuid:=(p_row->>'accepted_professional_id')::uuid;at timestamptz:=(p_row->>'updated_at')::timestamptz;
begin
 select * into r from public.projects where id=request for update;
 if r.id is null then raise exception 'Refused' using errcode='23503';end if;
 if r.client_id=(p_row->>'client_id')::uuid then
  begin
   if (p_row->'carried'->>'edit')::boolean and r.updated_at<at then
    update public.projects set category_id=p_row->>'category_id',description=p_row->>'description',title=p_row->>'title',provincia_id=p_row->>'provincia_id',canton_id=p_row->>'canton_id',updated_at=at where id=request returning * into r;
   end if;
   if r.status='open' and p_row->>'status'='in_progress' and exists(select 1 from public.proposals where project_id=request and professional_id=chosen and status='pending') then
    update public.projects set status='in_progress',accepted_professional_id=chosen,chosen_at=at,updated_at=at where id=request;
    update public.proposals set status=case when professional_id=chosen then 'accepted' else 'declined' end,updated_at=at where project_id=request and status='pending';
   elsif p_row->>'status'='cancelled' then
    if r.status in('open','in_progress') then update public.projects set status='cancelled',updated_at=at where id=request returning * into r;end if;
    if r.status='cancelled' and (p_row->>'archived_by_client')::boolean then update public.projects set archived_by_client=true where id=request and archived_by_client is not true;end if;
   end if;
  exception when insufficient_privilege or integrity_constraint_violation then null;
  end;
 end if;
 return jsonb_build_array(request)::text;
end $$;

notify pgrst,'reload schema';
commit;
