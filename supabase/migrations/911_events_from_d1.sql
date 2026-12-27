-- 911 (2026-12-26): what D1 needs to save an event of a business first and repeat it here (docs/infra/lo-del-dueno-primero-d1.md, escrituras-d1.md). Needs 272, 282, 287, 812, 904 and 910.
--  1. The copy of the events also carries the revision, when each one was made and changed, and what the team told its owner when it was hidden. The copy of `ficha` is compared whole again.
--  2. apply_dir_events, for area_apply: an event as whoever manages the business left it. The rules are those of dir_event_mutate (287): who, texts, dates, ten new ones a day, sixty to come. The
--     higher revision stays; one that was cancelled does not come back; what the team hid stays hidden, and what changed goes to its queue again. Each change leaves its line in dir_event_history,
--     and its receipt; several quick ones may arrive as one.
-- AFTER the code that knows it is published, and after 0049 of D1: the earlier code stops copying `ficha` when it sees columns that it does not know, and the pages ask this database meanwhile.
-- Nothing calls the new function while PLACE_D1_WRITE or `events` of `ficha` in D1 are off. No table changes. Service role only. Undo: docs/infra/rollback/911_events_from_d1.sql.
begin;
set local lock_timeout='5s';

update public.area_sync_tables set cols=cols||'{revision,created_at,updated_at,moderation_reason}'::text[] where tbl='dir_events';
update public.area_sync_state set read_at=null where area='ficha';
do $$ declare t record;args text;changed text;begin
 select * into strict t from public.area_sync_tables where tbl='dir_events';
 select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
 select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
 drop trigger area_sync_note_update on public.dir_events;
 execute format('create trigger area_sync_note_update after update on public.dir_events for each row when (%s) execute function public.area_sync_note_row(%s)',changed,args);
end $$;

create function public.apply_dir_events(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare item uuid:=(p_key->>0)::uuid;place uuid:=(p_row->>'place_id')::uuid;d jsonb:=p_row->'carried';e public.dir_events;n public.dir_events;had boolean;allowed boolean;written timestamptz;
begin
 if p_row is null then return jsonb_build_array(item)::text;end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-events:'||place::text,0));
 allowed:=public.place_change_allowed(place,d) and exists(select 1 from public.dir_places p where p.id=place and p.vertical_id<>'banking');
 select * into e from public.dir_events where id=item for update;had:=found;
 if had and not(allowed and e.place_id=place and e.status='published' and (p_row->>'revision')::integer>e.revision) then return jsonb_build_array(item)::text;end if;
 n:=jsonb_populate_record(null::public.dir_events,p_row-'carried');
 -- The dates are those of the moment when it was written. One that was only cancelled keeps its own.
 written:=least(n.updated_at,clock_timestamp());
 if not allowed or n.status is null or n.status not in('published','cancelled') or n.revision is null or n.revision<1
  or ((not had or n.starts_at is distinct from e.starts_at) and not coalesce(n.starts_at>=written-interval '1 day 1 minute' and n.starts_at<=written+interval '366 days 1 minute',false))
  or (not had and ((select count(*) from public.dir_events where place_id=place and created_at>clock_timestamp()-interval '1 day')>=10
   or (select count(*) from public.dir_events where place_id=place and status='published' and coalesce(ends_at,starts_at)>=clock_timestamp())>=60)) then
  if had then return jsonb_build_array(item)::text;end if;
  raise exception 'Refused' using errcode='23514';
 end if;
 begin
  if had then
   perform set_config('dir.event_moderation','on',true);
   update public.dir_events set title=n.title,starts_at=n.starts_at,ends_at=n.ends_at,price_text=n.price_text,description=n.description,status=n.status,revision=n.revision,member_id=null,
    reviewed=reviewed and (title,starts_at,ends_at,price_text,description) is not distinct from (n.title,n.starts_at,n.ends_at,n.price_text,n.description) where id=item returning * into n;
   perform set_config('dir.event_moderation','off',true);
  else
   insert into public.dir_events(id,place_id,title,starts_at,ends_at,price_text,description,status,revision,created_by,created_at) values(item,place,n.title,n.starts_at,n.ends_at,n.price_text,n.description,n.status,n.revision,(d->>'actor')::uuid,least(n.created_at,clock_timestamp())) returning * into n;
  end if;
 exception when integrity_constraint_violation then
  if had then return jsonb_build_array(item)::text;end if;-- it stays as it was
  raise;
 end;
 insert into public.dir_event_history(event_id,revision,action,actor_id,member_id,action_id,snapshot) values(item,n.revision,case when not had then 'create' when n.status='cancelled' then 'cancel' else 'update' end,(d->>'actor')::uuid,null,(d->>'id')::uuid,public.dir_event_json(n));
 insert into public.dir_place_actions(actor_id,action_id,input,result) values((d->>'actor')::uuid,(d->>'id')::uuid,d->'change',public.dir_event_json(n)-'moderationReason') on conflict do nothing;
 return jsonb_build_array(item)::text;
end $$;
revoke all on function public.apply_dir_events(jsonb,jsonb) from public,anon,authenticated;grant execute on function public.apply_dir_events(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
