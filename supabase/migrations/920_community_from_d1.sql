-- 920 (2026-12-27): what D1 needs to save first, and repeat here, what anybody with an account leaves on the page of a business (docs/infra/comunidad-primero-d1.md). Needs 285, 603, 813, 904 and 917.
--  apply_dir_questions, for area_apply: the same function as always saves it (dir_question_ask, 285), which asks again who, where and how many, and keeps its receipt.
--  apply_dir_answers (917): also an answer that is not of the business. The one of the business stays the same.
--  apply_dir_place_checkins: a visit, once for each person, place and day. It comes with whether it was near, never with where the person was.
-- The name of whoever writes is put here, from their account: D1 does not have it. A closed account is refused. Received twice, each is done once.
-- Nothing calls the new ones while `asks` and `visits` of `preguntas` in D1 are off. No table changes. Service role only. Undo: docs/infra/rollback/920_community_from_d1.sql.
begin;
set local lock_timeout='5s';

-- The same name that the page puts: that of the account, or a neutral one in their language.
create function public.dir_page_author(p_actor uuid,p_en boolean) returns text language sql stable set search_path=public,pg_temp as $$
 select coalesce(nullif(left(regexp_replace(coalesce(full_name,''),'^\s+|\s+$','','g'),80),''),case when p_en then 'ContrataCR user' else 'Persona usuaria de ContrataCR' end) from public.profiles where id=p_actor and not coalesce(is_disabled,false) $$;

create function public.apply_dir_questions(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare question uuid:=(p_key->>0)::uuid;step jsonb:=case when jsonb_typeof(p_row->'carried')='array' then p_row->'carried'->0 end;who uuid:=public.dir_try_uuid(step->>'actor');named text;hint text;
begin
 -- Received twice. What the team decided about it since then stays.
 if exists(select 1 from public.dir_questions where id=question and author_id=who) then return jsonb_build_array(question)::text;end if;
 named:=public.dir_page_author(who,(step->>'en')::boolean);
 if named is null or lower(step->'change'->>'questionId') is distinct from question::text then raise exception 'Refused' using errcode='23514';end if;
 begin
  perform public.dir_question_ask(who,(step->'change')||jsonb_build_object('authorName',named));
 exception when others then
  get stacked diagnostics hint=pg_exception_hint;
  -- Any other error (a lock, a permission of the database) is not an answer: it is tried again.
  if not(sqlstate in('P0002','22023','23514','54000') or (sqlstate='42501' and coalesce(hint like 'dir\_%',false))) then raise;end if;
  raise exception 'Refused' using errcode='23514';
 end;
 -- A receipt of another question with the same action is not this one.
 if not exists(select 1 from public.dir_questions where id=question) then raise exception 'Refused' using errcode='23514';end if;
 return jsonb_build_array(question)::text;
end $$;

create or replace function public.apply_dir_answers(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare answer uuid:=(p_key->>0)::uuid;step jsonb:=case when jsonb_typeof(p_row->'carried')='array' then p_row->'carried'->0 end;who uuid:=public.dir_try_uuid(step->>'actor');hint text;
 -- Of somebody who does not manage it: only then it says the language, and brings no name.
 own boolean:=jsonb_typeof(step->'en')='boolean';change jsonb:=step->'change';named text;
begin
 -- Received twice. What the team decided about it since then stays.
 if exists(select 1 from public.dir_answers where id=answer and author_id=who and member_id is null and is_owner is distinct from coalesce(own,false)) then return jsonb_build_array(answer)::text;end if;
 if who is null or lower(change->>'answerId') is distinct from answer::text or not exists(select 1 from public.profiles where id=who and not coalesce(is_disabled,false)) then raise exception 'Refused' using errcode='23514';end if;
 if own then
  if change ? 'authorName' then raise exception 'Refused' using errcode='23514';end if;
  change:=change||jsonb_build_object('authorName',public.dir_page_author(who,(step->>'en')::boolean));
 end if;
 begin
  if (public.dir_answer_post(who,null,change)->>'isOwner')::boolean is distinct from not coalesce(own,false) then raise exception 'Refused' using errcode='23514';end if;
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

create function public.apply_dir_place_checkins(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare place uuid:=(p_key->>0)::uuid;who uuid:=(p_key->>1)::uuid;d date:=(p_key->>2)::date;near boolean:=coalesce((p_row->>'verified')::boolean,false);made timestamptz:=(p_row->>'created_at')::timestamptz;x public.dir_place_checkins;allowed boolean;
begin
 allowed:=p_row is not null and exists(select 1 from public.profiles where id=who and not coalesce(is_disabled,false)) and exists(select 1 from public.dir_places where id=place and status='published')
  and not exists(select 1 from public.dir_place_managers m where m.place_id=place and m.user_id=who and m.status='active');
 select * into x from public.dir_place_checkins where place_id=place and user_id=who and day=d for update;
 if x.id is not null then
  -- Already here: it stays, and goes back to D1, as it was.
  if allowed and near and not x.verified then update public.dir_place_checkins set verified=true where id=x.id;end if;
  return jsonb_build_array(x.id)::text;
 end if;
 -- The day is the one of when it was done, also when it arrives later.
 if not allowed or made is null or (made at time zone 'America/Costa_Rica')::date<>d or d not between public.dir_cr_today()-31 and public.dir_cr_today()
  or (select count(*) from public.dir_place_checkins where user_id=who and day=d)>=30 then raise exception 'Refused' using errcode='23514';end if;
 insert into public.dir_place_checkins(id,place_id,user_id,day,verified,created_at) values((p_row->>'id')::uuid,place,who,d,near,made)
  on conflict(place_id,user_id,day) do update set verified=public.dir_place_checkins.verified or excluded.verified returning * into x;
 return jsonb_build_array(x.id)::text;
end $$;

revoke all on function public.dir_page_author(uuid,boolean) from public,anon,authenticated;grant execute on function public.dir_page_author(uuid,boolean) to service_role;
revoke all on function public.apply_dir_questions(jsonb,jsonb) from public,anon,authenticated;grant execute on function public.apply_dir_questions(jsonb,jsonb) to service_role;
revoke all on function public.apply_dir_place_checkins(jsonb,jsonb) from public,anon,authenticated;grant execute on function public.apply_dir_place_checkins(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
