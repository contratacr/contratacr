-- 904 (2026-12-26): a rule that says no without a code of its own (P0001) is a "no" too for what D1 saved first (docs/infra/escrituras-d1.md). Until now it was
-- taken for a failure and sent again for ever, and whatever waited for that row waited with it. Needs 843 and 859.
--  area_apply (843): such a "no" answers `ok` false, as when a constraint refuses it: D1 lets it go. Only that line changes.
--  apply_proposals (859): a correction refused in that way leaves the proposal as it was in Supabase, and D1 takes that one. Only that changes.
--  Requests and jobs already do it (900, 901). Anything else (a lock, a time limit, a value that cannot be read) is still tried again.
-- No table changes. Undo: docs/infra/rollback/904_refusals_without_code.sql.
begin;
set local lock_timeout='5s';

create or replace function public.area_apply(p_tables text[],p_writes jsonb,p_until timestamptz) returns jsonb language plpgsql set search_path=public,pg_temp set timezone='UTC' set lock_timeout='3s' as $$
declare w jsonb;t text;k text;ok boolean;keys text[];done jsonb:='{}';results jsonb:='[]';tables jsonb:='[]';
begin
 if p_writes is null or jsonb_typeof(p_writes)<>'array' or jsonb_array_length(p_writes)>50 or p_until is null or coalesce(cardinality(p_tables),0)=0 then raise exception 'Invalid write request' using errcode='22023';end if;
 foreach t in array p_tables loop
  if not exists(select 1 from public.area_sync_tables a where a.tbl=t) or to_regprocedure(format('public.%I(jsonb,jsonb)','apply_'||t)) is null then raise exception 'Invalid write request' using errcode='22023';end if;
 end loop;
 -- The same locks as the reads of the copy: their answers are of before or of after all of this. The area is that of each table, not of who asks.
 perform public.area_sync_lock(array(select a.area from public.area_sync_tables a where a.tbl=any(p_tables)));
 -- While they are held the copy of these areas waits: a row that someone else keeps busy is left for the next try.
 perform set_config('lock_timeout','500ms',true);
 for w in select value from jsonb_array_elements(p_writes) loop
  if clock_timestamp()>p_until then raise exception 'Write request too late' using errcode='57014';end if;
  t:=w->>'t';ok:=true;
  if t is null or t<>all(p_tables) then raise exception 'Invalid write request' using errcode='22023';end if;
  begin
   execute format('select public.%I($1,$2)','apply_'||t) into k using w->'key',nullif(w->'row','null'::jsonb);
   done:=jsonb_set(done,array[t],coalesce(done->t,'[]')||to_jsonb(k));
  exception when integrity_constraint_violation or raise_exception then ok:=false;
  end;
  results:=results||jsonb_build_array(jsonb_build_object('k',w->>'k','ok',ok));
 end loop;
 -- D1 takes these rows from this answer: the notes that the triggers just made would only bring them again. They are deleted
 -- before the rows are read: a change noted by someone else until now is already in them.
 foreach t in array p_tables loop
  keys:=array(select jsonb_array_elements_text(done->t));
  -- The area is written in the statement so that its index is used: the log is long while a large import is being copied.
  execute format('delete from public.area_sync_log where area=%L and tbl=%L and k=any($1)',(select a.area from public.area_sync_tables a where a.tbl=t),t) using keys;
  tables:=tables||jsonb_build_array(public.area_sync_read(t,keys)||jsonb_build_object('t',t));
 end loop;
 return jsonb_build_object('results',results,'tables',tables);
end $$;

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
   begin
    update public.proposals set price=(p_row->>'price')::integer,price_max=(p_row->>'price_max')::integer,needs_visit=(p_row->>'needs_visit')::boolean,start_when=p_row->>'start_when',message=p_row->>'message',updated_at=clock_timestamp()
     where id=x.id and (price,price_max,needs_visit,start_when,message) is distinct from ((p_row->>'price')::integer,(p_row->>'price_max')::integer,(p_row->>'needs_visit')::boolean,p_row->>'start_when',p_row->>'message');
   exception when raise_exception then null;-- it stays, and goes back to D1, as it was
   end;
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
