-- 960 (2026-12-30): what D1 saved first of a table that is booked, and of what the business answers (docs/infra/reservas-primero-d1.md). Needs 284, 815 and 842. Independent of 955 and of the rest.
-- dir_first_apply_reservation makes one of those two calls through the same function as always, which asks who and what again and keeps its receipt: received twice, it is done once.
--  * What the function does not allow comes back as an answer ({ok:false, code, hint}). Any other error (a lock, the database) is raised: it is tried again.
--  * `p_until`: a request that arrives after that does nothing.
--  * An account that is gone or closed saves nothing. Without an account only a table is booked, with the hash of the device, as always.
-- No table changes, and nobody calls it until its variable is on. Service role only. Undo: docs/infra/rollback/960_reservations_from_d1.sql.
begin;
set local lock_timeout='5s';

create function public.dir_first_apply_reservation(p_call text,p_actor uuid,p_input jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r jsonb;said text;hint text;code text;
begin
 if p_until is null or clock_timestamp()>p_until then raise exception 'Too late' using errcode='57014';end if;
 begin
  if jsonb_typeof(p_input) is distinct from 'object' or(p_actor is null and(p_call is distinct from 'dir_reservation_request' or coalesce(p_input->>'visitorHash','')='')) then raise exception 'Invalid call' using errcode='22023';end if;
  if p_actor is not null then
   -- It waits for a deletion that is going on, and a deletion waits for this.
   perform 1 from public.profiles where id=p_actor and not coalesce(is_disabled,false) for share;
   if not found then raise exception 'Account unavailable' using errcode='42501',hint='dir_account_disabled';end if;
  end if;
  if p_call='dir_reservation_request' then r:=public.dir_reservation_request(p_actor,p_input);
  elsif p_call='dir_reservation_decide' then r:=public.dir_reservation_decide(p_actor,null,p_input);
  else raise exception 'Unknown call' using errcode='22023';end if;
 exception when others then
  get stacked diagnostics said=message_text,hint=pg_exception_hint,code=returned_sqlstate;
  if not(code in('P0002','22023','22P02','23505','23514','54000','PT409') or (code='42501' and coalesce(hint like 'dir\_%',false))) then raise;end if;
  return jsonb_build_object('ok',false,'code',code,'hint',nullif(hint,''),'message',said);
 end;
 return jsonb_build_object('ok',true,'result',r);
end $$;
revoke all on function public.dir_first_apply_reservation(text,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.dir_first_apply_reservation(text,uuid,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
