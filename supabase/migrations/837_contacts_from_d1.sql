-- 837 (2026-12-25): what D1 needs to repeat here the contacts it saved first (docs/infra/escrituras-d1.md, seguimientos-d1.md). Needs 832.
--  1. area_apply: the part that is the same for every area after the favourites (836, unchanged): the lock of the copy, the time limit, one
--     refusal without failing the others, and the rows that resulted, as area_sync_rows does. What each table needs is in apply_<table>,
--     which leaves one row as D1 has it (null: it is not there) and answers its key. The names come only from area_sync_tables.
--  2. apply_contact_followup_rows: a new contact, or the same one again while its question is open. It never reopens a contact that was
--     answered or reviewed, never changes whose it is, and never deletes one: all of that is still decided in this database.
-- Nothing calls them while FOLLOWUPS_D1_WRITE is off; no table and no reader changes. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/837_contacts_from_d1.sql (before that of 832).
begin;
set local lock_timeout='5s';

create function public.area_apply(p_tables text[],p_writes jsonb,p_until timestamptz) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' set lock_timeout='3s' as $$
declare w jsonb;t text;k text;ok boolean;keys text[];done jsonb:='{}';results jsonb:='[]';tables jsonb:='[]';
begin
 if p_writes is null or jsonb_typeof(p_writes)<>'array' or jsonb_array_length(p_writes)>50 or p_until is null or coalesce(cardinality(p_tables),0)=0 then raise exception 'Invalid write request' using errcode='22023';end if;
 foreach t in array p_tables loop
  if not exists(select 1 from public.area_sync_tables a where a.tbl=t) or to_regprocedure(format('public.%I(jsonb,jsonb)','apply_'||t)) is null then raise exception 'Invalid write request' using errcode='22023';end if;
 end loop;
 -- The same lock as the reads of the copy: their answers are of before or of after all of this.
 perform pg_advisory_xact_lock(8080001);
 -- While it is held every area waits: a row that someone else keeps busy is left for the next try.
 perform set_config('lock_timeout','500ms',true);
 for w in select value from jsonb_array_elements(p_writes) loop
  if clock_timestamp()>p_until then raise exception 'Write request too late' using errcode='57014';end if;
  t:=w->>'t';ok:=true;
  if t is null or t<>all(p_tables) then raise exception 'Invalid write request' using errcode='22023';end if;
  begin
   execute format('select public.%I($1,$2)','apply_'||t) into k using w->'key',nullif(w->'row','null'::jsonb);
   done:=jsonb_set(done,array[t],coalesce(done->t,'[]')||to_jsonb(k));
  exception when integrity_constraint_violation then ok:=false;
  end;
  results:=results||jsonb_build_array(jsonb_build_object('k',w->>'k','ok',ok));
 end loop;
 -- D1 takes these rows from this answer: the notes that the triggers just made would only bring them again. They are deleted
 -- before the rows are read: a change noted by someone else until now is already in them.
 foreach t in array p_tables loop
  keys:=array(select jsonb_array_elements_text(done->t));
  -- The area is written in the statement so that its index is used: the log is long while a large import is being copied.
  execute format('delete from public.area_sync_log where area=%L and tbl=%L and k=any($1)',(select a.area from public.area_sync_tables a where a.tbl=t),t) using keys;
  tables:=tables||jsonb_build_array(public.area_sync_rows(t,keys)||jsonb_build_object('t',t));
 end loop;
 return jsonb_build_object('results',results,'tables',tables);
end $$;

create function public.apply_contact_followup_rows(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare item uuid:=(p_key->>0)::uuid;
begin
 if p_row is not null then
  insert into public.whatsapp_contact_followups as f(id,professional_id,client_id,anonymous_token_hash,professional_name,service_name,contact_method,status,contacted_at,follow_up_at,created_at)
   values(item,(p_row->>'professional_id')::uuid,(p_row->>'client_id')::uuid,p_row->>'visitor_hash',p_row->>'professional_name',p_row->>'service_name',p_row->>'contact_method','contacted',(p_row->>'contacted_at')::timestamptz,(p_row->>'follow_up_at')::timestamptz,(p_row->>'contacted_at')::timestamptz)
   on conflict(id) do update set status='contacted',follow_up_at=excluded.follow_up_at,responded_at=null,updated_at=clock_timestamp()
    where f.status in('contacted','hire_intent') and (f.status,f.follow_up_at) is distinct from (excluded.status,excluded.follow_up_at);
 end if;
 return jsonb_build_array(item)::text;
end $$;

revoke all on function public.area_apply(text[],jsonb,timestamptz),public.apply_contact_followup_rows(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.area_apply(text[],jsonb,timestamptz),public.apply_contact_followup_rows(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
