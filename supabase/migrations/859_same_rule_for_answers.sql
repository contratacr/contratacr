-- 859 (2026-12-26): the rule of 261 for accounts with a temporary restriction, also for proposals and applications to jobs. Needs 261, 650, 660 and 855.
--  1. A trigger on `proposals` (a new one, or another price, date or text) and on `job_applications` (a new one). Choosing, closing, answering and withdrawing
--     do not go through it. The site already says it before (src/lib/moderation/restriccion.ts).
--  2. apply_proposals (855), with the same rule among its own: what D1 saved first is decided here in the same way. Only that line changes.
-- No table changes. Undo: docs/infra/rollback/859_same_rule_for_answers.sql (before that of 855).
begin;
set local lock_timeout='5s';

create function public.enforce_answer_write() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare who uuid;
begin
 if tg_table_name='job_applications' then who:=new.applicant_id;else select profile_id into who from public.professionals where id=new.professional_id;end if;
 if exists(select 1 from public.moderation_restrictions where user_id=who and expires_at>clock_timestamp()) then
  raise exception 'Cuenta restringida temporalmente; consulta soporte.' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function public.enforce_answer_write() from public,anon,authenticated;

create trigger moderation_proposals before insert or update of price,price_max,needs_visit,start_when,message on public.proposals for each row execute function public.enforce_answer_write();
create trigger moderation_applications before insert on public.job_applications for each row execute function public.enforce_answer_write();

create or replace function public.apply_proposals(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare request uuid:=(p_key->>0)::uuid;pro uuid:=(p_key->>1)::uuid;r public.projects;x public.proposals;who uuid;named text;allowed boolean;
begin
 -- As whoever closes or chooses: first the request, then its proposals.
 select * into r from public.projects where id=request for share;
 select * into x from public.proposals where project_id=request and professional_id=pro for update;
 select p.profile_id,coalesce(nullif(btrim(p.business_name),''),nullif(btrim(f.full_name),''),'Un profesional') into who,named
  from public.professionals p left join public.profiles f on f.id=p.profile_id where p.id=pro and p.is_banned is not true;
 allowed:=p_row is not null and who is not null and coalesce(r.status='open' and r.contact_mode='proposals' and r.client_id<>who,false) and (r.target_professional_id is null or r.target_professional_id=pro)
  and not exists(select 1 from public.moderation_restrictions s where s.user_id=who and s.expires_at>clock_timestamp());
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
