-- 980 (2026-12-30): what D1 saved first of the review of a place that somebody writes without an account, and of the contact that lets them (docs/infra/resenas-sin-cuenta-primero-d1.md). Needs 274 and 842.
--  1. dir_guest_review_facts: when that contact was made, and whether that device already reviewed the place. The site signs it for the device that asked; it is never copied.
--  2. dir_first_apply_guest makes one of those two calls through the same function as always, which asks everything again and keeps its receipt: received twice, it is done once.
--  * What the function does not allow comes back as an answer ({ok:false, code, hint}). Any other error (a lock, the database) is raised: it is tried again.
--  * `p_until`: a request that arrives after that does nothing.
-- No table changes, and nobody calls it until its variable is on. Service role only. Undo: docs/infra/rollback/980_guest_reviews_from_d1.sql.
begin;
set local lock_timeout='5s';

create function public.dir_guest_review_facts(p_contact uuid,p_visitor text) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('at',c.created_at,'reviewed',exists(select 1 from public.dir_reviews r where r.guest_contact_id=c.id or(r.place_id=c.place_id and r.guest_visitor_hash=c.visitor_hash)))
 from public.dir_place_contacts c where c.id=p_contact and c.visitor_hash=p_visitor $$;

create function public.dir_first_apply_guest(p_call text,p_actor uuid,p_input jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r jsonb;said text;hint text;code text;
begin
 if p_until is null or clock_timestamp()>p_until then raise exception 'Too late' using errcode='57014';end if;
 begin
  if p_actor is not null or jsonb_typeof(p_input) is distinct from 'object' or coalesce(p_input->>'visitorHash','')='' then raise exception 'Invalid call' using errcode='22023';end if;
  if p_call='dir_place_contact_record' then
   r:=public.dir_place_contact_record(null,p_input->>'slug',p_input-'slug');
   r:=r||coalesce(public.dir_guest_review_facts((p_input->>'contactId')::uuid,p_input->>'visitorHash'),'{}'::jsonb);
  elsif p_call='dir_review_submit' then r:=public.dir_review_submit(null,p_input);
  else raise exception 'Unknown call' using errcode='22023';end if;
 exception when others then
  get stacked diagnostics said=message_text,hint=pg_exception_hint,code=returned_sqlstate;
  if not(code in('P0002','22023','22P02','23505','23514','54000','PT409') or (code='42501' and coalesce(hint like 'dir\_%',false))) then raise;end if;
  return jsonb_build_object('ok',false,'code',code,'hint',nullif(hint,''),'message',said);
 end;
 return jsonb_build_object('ok',true,'result',r);
end $$;
revoke all on function public.dir_guest_review_facts(uuid,text),public.dir_first_apply_guest(text,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.dir_guest_review_facts(uuid,text),public.dir_first_apply_guest(text,uuid,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
