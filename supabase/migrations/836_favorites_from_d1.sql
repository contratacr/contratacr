-- 836 (2026-12-25): what D1 needs to repeat here the favourites it saved first (docs/infra/escrituras-d1.md). Needs 831.
-- favorites_apply: leaves each favourite here as D1 has it (its row, or none) and answers the rows that resulted, as area_sync_rows does.
--  * The same request twice changes nothing the second time.
--  * One that arrives after p_until is refused: a slow request never lands on top of a newer one.
--  * What this database does not accept (the account or the profile no longer exists) is answered as refused, without failing the others.
-- Nothing calls it while FAVORITES_D1_WRITE is off; no table and no reader changes. Service role only.
-- Undo: docs/infra/rollback/836_favorites_from_d1.sql (before that of 831).
begin;
set local lock_timeout='5s';

create function public.favorites_apply(p_writes jsonb,p_until timestamptz) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' set lock_timeout='3s' as $$
declare w jsonb;own uuid;what text;item uuid;r jsonb;here uuid;ok boolean;claims text:=current_setting('request.jwt.claims',true);
 items text[]:='{}';pros text[]:='{}';results jsonb:='[]';
begin
 if p_writes is null or jsonb_typeof(p_writes)<>'array' or jsonb_array_length(p_writes)>50 or p_until is null then raise exception 'Invalid write request' using errcode='22023';end if;
 -- The same lock as the reads of the copy: their answers are of before or of after all of this.
 perform pg_advisory_xact_lock(8080001);
 for w in select value from jsonb_array_elements(p_writes) loop
  if clock_timestamp()>p_until then raise exception 'Write request too late' using errcode='57014';end if;
  r:=nullif(w->'row','null'::jsonb);ok:=true;here:=null;own:=(w->'key'->>0)::uuid;
  -- The audit of professionals (101) keeps saying who did it.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',own,'role','authenticated')::text,true);
  begin
   if w->>'t'='saved_item_rows' then
    what:=w->'key'->>1;item:=(w->'key'->>2)::uuid;
    if r is null then delete from public.saved_items s where s.user_id=own and s.item_type=what and s.item_id=item returning s.id into here;
    else
     insert into public.saved_items as s(id,user_id,item_type,item_id,snapshot,created_at) values((r->>'id')::uuid,own,what,item,r->'snapshot',(r->>'created_at')::timestamptz)
      on conflict(user_id,item_type,item_id) do update set snapshot=excluded.snapshot,created_at=excluded.created_at where(s.snapshot,s.created_at) is distinct from(excluded.snapshot,excluded.created_at);
     select s.id into here from public.saved_items s where s.user_id=own and s.item_type=what and s.item_id=item;
    end if;
    if here is not null then items:=items||jsonb_build_array(here)::text;end if;
   elsif w->>'t'='saved_professional_rows' then
    item:=(w->'key'->>1)::uuid;
    if r is null then delete from public.saved_professionals s where s.client_id=own and s.professional_id=item returning s.id into here;
    else
     insert into public.saved_professionals as s(id,client_id,professional_id,snapshot,created_at) values((r->>'id')::uuid,own,item,nullif(r->'snapshot','null'::jsonb),(r->>'created_at')::timestamptz)
      on conflict(client_id,professional_id) do update set snapshot=excluded.snapshot,created_at=excluded.created_at where(s.snapshot,s.created_at) is distinct from(excluded.snapshot,excluded.created_at);
     select s.id into here from public.saved_professionals s where s.client_id=own and s.professional_id=item;
    end if;
    if here is not null then pros:=pros||jsonb_build_array(here)::text;end if;
   else raise exception 'Invalid write request' using errcode='22023';
   end if;
  exception when integrity_constraint_violation then ok:=false;
  end;
  results:=results||jsonb_build_array(jsonb_build_object('k',w->>'k','ok',ok));
 end loop;
 perform set_config('request.jwt.claims',coalesce(claims,''),true);
 -- D1 takes these rows from this answer: the note that the triggers just made would only bring them again. The notes are
 -- deleted before the rows are read: a change noted by someone else until now is already in them.
 delete from public.area_sync_log where area='favoritos' and((tbl='saved_item_rows' and k=any(items)) or (tbl='saved_professional_rows' and k=any(pros)));
 return jsonb_build_object('results',results,'tables',jsonb_build_array(
  public.area_sync_rows('saved_item_rows',items)||'{"t":"saved_item_rows"}',public.area_sync_rows('saved_professional_rows',pros)||'{"t":"saved_professional_rows"}'));
end $$;
revoke all on function public.favorites_apply(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.favorites_apply(jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
