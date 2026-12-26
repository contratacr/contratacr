-- 855 (2026-12-26): what D1 needs to repeat here the proposals, and the choice of one, that it saved first (docs/infra/escrituras-d1.md, solicitudes-d1.md
-- section 12). Needs 261, 650, 826 and 837. Everything is decided here again, with the request locked.
--  1. apply_proposals, for area_apply: the proposal of one professional to one request, as D1 has it. The request is open, takes proposals, is not of the
--     same person nor for another professional, and the profile is not suspended. One that was already answered is left as it is, and D1 takes it from the
--     answer. A new one that is no longer allowed is refused, and leaves D1. It never deletes a proposal nor changes its status.
--  2. apply_projects: only the choice of a proposal. The request is still open and that professional has one waiting: it is closed with them, theirs is
--     accepted and the others declined, in one step. Whatever else D1 says of a request changes nothing here: the answer carries it as it is. The rule
--     of the sanctions (261) runs as always; what it refuses is not chosen.
-- Nothing calls them while REQUESTS_D1_WRITE is off; no table and no other function changes. Service role only.
-- Undo: docs/infra/rollback/855_requests_from_d1.sql (before that of 837).
begin;
set local lock_timeout='5s';

create function public.apply_proposals(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare request uuid:=(p_key->>0)::uuid;pro uuid:=(p_key->>1)::uuid;r public.projects;x public.proposals;who uuid;named text;allowed boolean;
begin
 -- As whoever closes or chooses: first the request, then its proposals.
 select * into r from public.projects where id=request for share;
 select * into x from public.proposals where project_id=request and professional_id=pro for update;
 select p.profile_id,coalesce(nullif(btrim(p.business_name),''),nullif(btrim(f.full_name),''),'Un profesional') into who,named
  from public.professionals p left join public.profiles f on f.id=p.profile_id where p.id=pro and p.is_banned is not true;
 allowed:=p_row is not null and who is not null and coalesce(r.status='open' and r.contact_mode='proposals' and r.client_id<>who,false) and (r.target_professional_id is null or r.target_professional_id=pro);
 if x.id is not null then
  if allowed and x.status='pending' then
   update public.proposals set price=(p_row->>'price')::integer,price_max=(p_row->>'price_max')::integer,needs_visit=(p_row->>'needs_visit')::boolean,start_when=p_row->>'start_when',message=p_row->>'message',updated_at=clock_timestamp()
    where id=x.id and (price,price_max,needs_visit,start_when,message) is distinct from ((p_row->>'price')::integer,(p_row->>'price_max')::integer,(p_row->>'needs_visit')::boolean,p_row->>'start_when',p_row->>'message');
  end if;
  return jsonb_build_array(x.id)::text;
 end if;
 if not allowed then raise exception 'Refused' using errcode='23514';end if;
 insert into public.proposals(id,project_id,professional_id,price,price_max,needs_visit,start_when,message,status,created_at,updated_at,professional_user_id_snapshot,professional_name_snapshot)
  values((p_row->>'id')::uuid,request,pro,(p_row->>'price')::integer,(p_row->>'price_max')::integer,(p_row->>'needs_visit')::boolean,p_row->>'start_when',p_row->>'message','pending',(p_row->>'created_at')::timestamptz,clock_timestamp(),who,named);
 return jsonb_build_array((p_row->>'id')::uuid)::text;
end $$;

create function public.apply_projects(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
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

revoke all on function public.apply_proposals(jsonb,jsonb),public.apply_projects(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_proposals(jsonb,jsonb),public.apply_projects(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
