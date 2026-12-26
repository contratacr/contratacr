-- 839 (2026-12-25): what D1 needs to repeat here the lists of businesses it saved first (docs/infra/escrituras-d1.md, guardados-d1.md section 7).
-- Needs 286, 810 and 837.
--  1. apply_dir_saved_lists, for area_apply: a list as its owner left it. The higher revision stays: what arrives late changes nothing. It never
--     changes the owner nor the link (sharing is always written here first, by dir_saved_list_mutate), never opens a deleted list again, and does not
--     create one for an account that no longer exists.
--  2. apply_dir_saved_list_items: whether a business is in a list. If the list has not arrived yet, it is tried again.
-- Each change that arrives leaves its line in dir_saved_list_changes; several quick ones may arrive as one.
-- Nothing calls them while SAVED_D1_WRITE is off; no table and no other function changes. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/839_saved_lists_from_d1.sql (before that of 837).
begin;
set local lock_timeout='5s';

create function public.apply_dir_saved_lists(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare item uuid:=(p_key->>0)::uuid;l public.dir_saved_lists;owner uuid:=(p_row->>'owner_id')::uuid;what text;
begin
 if p_row is null then return jsonb_build_array(item)::text;end if;
 if p_row->>'status' is null or p_row->>'status' not in('active','deleted') then raise exception 'Invalid write request' using errcode='22023';end if;
 select * into l from public.dir_saved_lists where id=item for update;
 if not found then
  if not exists(select 1 from public.profiles where id=owner) then raise exception 'Refused' using errcode='23503';end if;
  insert into public.dir_saved_lists(id,owner_id,name,status,revision,created_at)
   values(item,owner,p_row->>'name',p_row->>'status',(p_row->>'revision')::integer,(p_row->>'created_at')::timestamptz);
  insert into public.dir_saved_list_changes(list_id,actor_id,action_id,action) values(item,owner,gen_random_uuid(),'create');
  if p_row->>'status'='deleted' then insert into public.dir_saved_list_changes(list_id,actor_id,action_id,action) values(item,owner,gen_random_uuid(),'delete');end if;
 elsif l.owner_id<>owner then raise exception 'Refused' using errcode='23514';
 elsif l.status='active' and l.revision<(p_row->>'revision')::integer then
  what:=case when p_row->>'status'='deleted' then 'delete' when l.name<>p_row->>'name' then 'rename' end;
  update public.dir_saved_lists set name=p_row->>'name',status=p_row->>'status',share_token=case when p_row->>'status'='active' then share_token end,revision=(p_row->>'revision')::integer where id=item;
  if what is not null then insert into public.dir_saved_list_changes(list_id,actor_id,action_id,action) values(item,owner,gen_random_uuid(),what);end if;
 end if;
 return jsonb_build_array(item)::text;
end $$;

create function public.apply_dir_saved_list_items(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare list uuid:=(p_key->>0)::uuid;place uuid:=(p_key->>1)::uuid;l public.dir_saved_lists;i public.dir_saved_list_items;gone timestamptz:=(p_row->>'removed_at')::timestamptz;
begin
 if p_row is null then return jsonb_build_array(list,place)::text;end if;
 select * into l from public.dir_saved_lists where id=list for update;
 if not found then raise exception 'The list has not arrived yet' using errcode='55000';end if;
 select * into i from public.dir_saved_list_items where list_id=list and place_id=place;
 if i.list_id is null then
  if l.status<>'active' then raise exception 'Refused' using errcode='23514';end if;
  insert into public.dir_saved_list_items(list_id,place_id,added_at,removed_at) values(list,place,(p_row->>'added_at')::timestamptz,gone);
 elsif l.status='active' and (i.added_at,i.removed_at) is distinct from ((p_row->>'added_at')::timestamptz,gone) then
  update public.dir_saved_list_items set added_at=(p_row->>'added_at')::timestamptz,removed_at=gone where list_id=list and place_id=place;
 else return jsonb_build_array(list,place)::text;end if;
 insert into public.dir_saved_list_changes(list_id,actor_id,action_id,action,place_id) values(list,l.owner_id,gen_random_uuid(),case when gone is null then 'add' else 'remove' end,place);
 return jsonb_build_array(list,place)::text;
end $$;

revoke all on function public.apply_dir_saved_lists(jsonb,jsonb),public.apply_dir_saved_list_items(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_dir_saved_lists(jsonb,jsonb),public.apply_dir_saved_list_items(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
