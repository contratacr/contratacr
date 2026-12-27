-- 914 (2026-12-26): the hours and the services of a claimed business, for D1 to be the first to save them (docs/infra/lo-del-dueno-primero-d1.md, section 8). Needs 283, 548, 582, 770, 814, 842 and 904.
--  1. dir_place_facts: one row for each claimed business, in an area of the private copy of its own (`horarios`): its hours, the answers of "Servicios y facilidades", and the revision that they
--     share with its contact. It is a view: nothing is moved, and nobody reads anything different. NEVER its phone, its e-mail, its website or its address, nor any other key of its details.
--  2. apply_dir_place_facts, for area_apply: each change that D1 saved, in order, through the same functions as always (dir_owner_place_update, only the hours, and dir_owner_place_attributes_write):
--     they ask who and what again, and keep the history, the source and the receipt. Received twice, it is done once. What they do not allow stays as it was.
-- AFTER the code that knows it is published, and BEFORE 0053 of D1, which is what begins to copy it. No table changes. Service role only. Undo: docs/infra/rollback/914_place_facts_apart.sql.
begin;
set local lock_timeout='5s';

create view public.dir_place_facts with(security_invoker=true) as
 select p.id place_id,p.revision,p.updated_at,
  coalesce((select jsonb_agg(jsonb_build_object('weekday',h.weekday,'opens',to_char(h.opens,'HH24:MI'),'closes',to_char(h.closes,'HH24:MI')) order by h.weekday,h.seq)
   from public.dir_place_hours h where h.place_id=p.id),'[]') hours,
  coalesce((select jsonb_object_agg(a.key,a.value) from jsonb_each(p.attributes) a where a.key=any(public.dir_attr_question_keys(p.vertical_id)) or a.key='paymentMethods'),'{}') attributes
 from public.dir_places p where p.claim_status='claimed';
revoke all on public.dir_place_facts from public,anon,authenticated,service_role;
grant select on public.dir_place_facts to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('dir_place_facts','horarios','{place_id}');
insert into public.area_sync_state(area) values('horarios');
-- An edit of the hours changes the revision of the place too. Nothing for the places that nobody manages, which are nearly all: an import does not write here.
create trigger area_sync_facts_insert after insert on public.dir_places for each row when(new.claim_status='claimed') execute function public.area_sync_note_view('dir_place_facts','id');
create trigger area_sync_facts_update after update on public.dir_places for each row when(
 (old.claim_status='claimed' or new.claim_status='claimed') and (old.claim_status,old.attributes,old.revision,old.updated_at) is distinct from (new.claim_status,new.attributes,new.revision,new.updated_at))
 execute function public.area_sync_note_view('dir_place_facts','id');
create trigger area_sync_facts_delete after delete on public.dir_places for each row when(old.claim_status='claimed') execute function public.area_sync_note_view('dir_place_facts','id');

create function public.apply_dir_place_facts(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare place uuid:=(p_key->>0)::uuid;x record;hint text;receipt jsonb;
begin
 for x in select (s->>'actor')::uuid actor,s->'change' change from jsonb_array_elements(case when jsonb_typeof(p_row->'carried')='array' then p_row->'carried' else '[]' end) s order by (s->>'turn')::integer loop
  if x.actor is null or lower(x.change->>'placeId') is distinct from place::text or not exists(select 1 from public.profiles where id=x.actor) then exit;end if;
  -- Already here: what a receipt of the services says depends on what the business had then, so it is not asked again.
  select a.input into receipt from public.dir_place_actions a where a.actor_id=x.actor and a.action_id=public.dir_try_uuid(x.change->>'actionId');
  if found then if lower(receipt->>'placeId')=place::text then continue;end if;exit;end if;
  begin
   if x.change ? 'attributes' then perform public.dir_owner_place_attributes_write(x.actor,null,x.change);
   elsif x.change->>'action'='hours' then perform public.dir_owner_place_update(x.actor,null,x.change);
   else exit;end if;-- the contact of a business is never saved first
  exception when others then
   get stacked diagnostics hint=pg_exception_hint;
   -- Any other error (a lock, a permission of the database) is not an answer: it is tried again.
   if not(sqlstate in('P0002','22023','PT409') or (sqlstate='42501' and coalesce(hint like 'dir\_tool%',false))) then raise;end if;
   exit;-- it stays as it was, and what came after it was about that change
  end;
 end loop;
 if not exists(select 1 from public.dir_places where id=place and claim_status='claimed') then raise exception 'Refused' using errcode='23514';end if;
 return jsonb_build_array(place)::text;
end $$;
revoke all on function public.apply_dir_place_facts(jsonb,jsonb) from public,anon,authenticated;grant execute on function public.apply_dir_place_facts(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
