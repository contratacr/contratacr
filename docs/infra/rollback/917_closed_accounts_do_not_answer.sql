-- Undo 917: the function goes back to the one of 916. Before the undo of 916. No answer is touched.
begin;
set local lock_timeout='5s';

create or replace function public.apply_dir_answers(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare answer uuid:=(p_key->>0)::uuid;step jsonb:=case when jsonb_typeof(p_row->'carried')='array' then p_row->'carried'->0 end;who uuid:=public.dir_try_uuid(step->>'actor');hint text;
begin
 -- Received twice. What the team decided about it since then stays.
 if exists(select 1 from public.dir_answers where id=answer and author_id=who and member_id is null and is_owner) then return jsonb_build_array(answer)::text;end if;
 if who is null or lower(step->'change'->>'answerId') is distinct from answer::text or not exists(select 1 from public.profiles where id=who) then raise exception 'Refused' using errcode='23514';end if;
 begin
  if (public.dir_answer_post(who,null,step->'change')->>'isOwner')::boolean is not true then raise exception 'Refused' using errcode='23514';end if;
 exception when others then
  get stacked diagnostics hint=pg_exception_hint;
  -- Any other error (a lock, a permission of the database) is not an answer: it is tried again.
  if not(sqlstate in('P0002','22023','23514','54000') or (sqlstate='42501' and coalesce(hint like 'dir\_%',false))) then raise;end if;
  raise exception 'Refused' using errcode='23514';
 end;
 -- A receipt of another answer with the same action is not this one.
 if not exists(select 1 from public.dir_answers where id=answer) then raise exception 'Refused' using errcode='23514';end if;
 return jsonb_build_array(answer)::text;
end $$;
notify pgrst,'reload schema';
commit;
