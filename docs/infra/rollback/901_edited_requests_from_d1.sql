-- Undo 901, before that of 900: apply_projects is again that of 900. An edit that D1 still had to send would be left out, so first REQUESTS_D1_WRITE in 0 and deployed, and
-- `pending_writes` without anything of `solicitudes` in D1. No request is touched.
begin;
set local lock_timeout='5s';

create or replace function public.apply_projects(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare request uuid:=(p_key->>0)::uuid;r public.projects;chosen uuid:=(p_row->>'accepted_professional_id')::uuid;at timestamptz:=(p_row->>'updated_at')::timestamptz;
 -- What the person did (first_actions of D1): the row that comes with it also says things they did not touch.
 act text:=coalesce(p_row->'carried'->>'act','');
begin
 select * into r from public.projects where id=request for update;
 if r.id is null then raise exception 'Refused' using errcode='23503';end if;
 if r.client_id=(p_row->>'client_id')::uuid then
  begin
   if act='editar' then null;-- 901
   elsif act='archivar' then
    -- As they saw it: published again meanwhile, it stays published.
    update public.projects set archived_by_client=true where id=request and status='cancelled' and archived_by_client is not true and updated_at is not distinct from nullif(p_row->'carried'->>'seen','')::timestamptz;
   elsif p_row->>'status'='cancelled' then
    update public.projects set status='cancelled',updated_at=at where id=request and status in('open','in_progress');
   elsif r.status='open' and p_row->>'status'='in_progress' and exists(select 1 from public.proposals where project_id=request and professional_id=chosen and status='pending') then
    update public.projects set status='in_progress',accepted_professional_id=chosen,chosen_at=at,updated_at=at where id=request;
    update public.proposals set status=case when professional_id=chosen then 'accepted' else 'declined' end,updated_at=at where project_id=request and status='pending';
   end if;
  -- Any "no" of the rules leaves it as it was, also one without a code of its own: it is not asked for ever.
  exception when insufficient_privilege or integrity_constraint_violation or data_exception or raise_exception then null;
  end;
 end if;
 return jsonb_build_array(request)::text;
end $$;

notify pgrst,'reload schema';
commit;
