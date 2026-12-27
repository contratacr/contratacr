-- 913 (2026-12-26): the public answers of a business to its reviews, apart from the reviews (docs/infra/lo-del-dueno-primero-d1.md, section 7). Needs 277, 814, 842, 904 and 910.
--  1. dir_place_replies: each answer as it is now, the earlier ones too, in an area of the private copy of its own (`respuestas`). It is a view: the answers stay where they have always been,
--     so nothing is moved or lost, and nobody reads anything different. Never who wrote it.
--  2. apply_dir_place_replies, for area_apply: each change that D1 saved, in order, through the same function as always (dir_review_reply_write, 277): it asks who and what again, keeps every
--     version and its receipt. Received twice, it is done once. What it does not allow stays as it was.
-- AFTER the code that knows it is published, and BEFORE 0052 of D1, which is what begins to copy it. No table changes. Service role only. Undo: docs/infra/rollback/913_review_replies_apart.sql.
begin;
set local lock_timeout='5s';

create view public.dir_place_replies with(security_invoker=true) as
 select r.id review_id,r.place_id,r.owner_reply reply,r.owner_reply_at reply_at,r.owner_reply_status reply_status,coalesce(r.owner_reply_revision,1) revision,
  case when coalesce(r.owner_reply_revision,1)>1 then (select h.at from public.dir_review_reply_history h where h.review_id=r.id and h.revision=r.owner_reply_revision) end edited_at
 from public.dir_reviews r where r.owner_reply is not null;
revoke all on public.dir_place_replies from public,anon,authenticated,service_role;
grant select on public.dir_place_replies to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('dir_place_replies','respuestas','{review_id}');
insert into public.area_sync_state(area) values('respuestas');
create trigger area_sync_reply_insert after insert on public.dir_reviews for each row when(new.owner_reply is not null) execute function public.area_sync_note_view('dir_place_replies','id');
create trigger area_sync_reply_update after update on public.dir_reviews for each row when(
 (old.owner_reply,old.owner_reply_at,old.owner_reply_status,old.owner_reply_revision,old.place_id) is distinct from (new.owner_reply,new.owner_reply_at,new.owner_reply_status,new.owner_reply_revision,new.place_id))
 execute function public.area_sync_note_view('dir_place_replies','id');
create trigger area_sync_reply_delete after delete on public.dir_reviews for each row when(old.owner_reply is not null) execute function public.area_sync_note_view('dir_place_replies','id');

create function public.apply_dir_place_replies(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare review uuid:=(p_key->>0)::uuid;x record;hint text;
begin
 for x in select (s->>'actor')::uuid actor,s->'change' change from jsonb_array_elements(case when jsonb_typeof(p_row->'carried')='array' then p_row->'carried' else '[]' end) s order by (s->>'turn')::integer loop
  if x.actor is null or lower(x.change->>'reviewId') is distinct from review::text or not exists(select 1 from public.profiles where id=x.actor) then exit;end if;
  begin perform public.dir_review_reply_write(x.actor,null,x.change);
  exception when others then
   get stacked diagnostics hint=pg_exception_hint;
   -- Any other error (a lock, a permission of the database) is not an answer: it is tried again.
   if not(sqlstate in('P0002','22023','PT409') or (sqlstate='42501' and coalesce(hint like 'dir\_reply%',false))) then raise;end if;
   exit;-- it stays as it was, and what came after it was about that change
  end;
 end loop;
 if not exists(select 1 from public.dir_reviews where id=review and owner_reply is not null) then raise exception 'Refused' using errcode='23514';end if;
 return jsonb_build_array(review)::text;
end $$;
revoke all on function public.apply_dir_place_replies(jsonb,jsonb) from public,anon,authenticated;grant execute on function public.apply_dir_place_replies(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
