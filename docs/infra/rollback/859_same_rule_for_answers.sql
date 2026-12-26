-- Undo 859, before that of 855: the triggers leave, and apply_proposals is again that of 855. No proposal nor application is touched. The site keeps its own check.
begin;
set local lock_timeout='5s';
drop trigger if exists moderation_proposals on public.proposals;
drop trigger if exists moderation_applications on public.job_applications;
drop function if exists public.enforce_answer_write();

create or replace function public.apply_proposals(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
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

notify pgrst,'reload schema';
commit;
