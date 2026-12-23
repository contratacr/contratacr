-- 791 (infra, 2026-12-23, docs/infra/directory-lean.md «Segunda reducción»): the audit log keeps every row and every value,
-- written once instead of twice. An UPDATE noted by the row trigger stored the full row before AND after; now before_data holds
-- only the keys that changed and before_only_changes=true says so. The full «before» is after_data || before_data:
--   select public.audit_before_full(before_data,after_data,before_only_changes) from public.user_action_audit …
-- A row whose «after» has a key the «before» lacks stays complete (it could not be rebuilt). Rows written by the API
-- (source 'api': the history of /api/admin/users/[id]/datos, convert-to-job) are never touched: screens read them as they are.
-- finalize_account_deletion needs no change: it searches before_data and after_data of the same row, and it empties both.
-- ALTER … USING rewrites the table (no delete, no insert), so the space returns in this migration. All or nothing: a
-- fingerprint of every rebuilt row must equal the one taken before. Undo: docs/infra/directory-lean.md.
begin;
set local lock_timeout='15s';

create or replace function public.audit_before_reducible(p_action text,p_source text,p_before jsonb,p_after jsonb) returns boolean
language sql immutable set search_path=pg_catalog,pg_temp as $$
 select coalesce(p_source='db_trigger' and p_action like '%.update' and jsonb_typeof(p_before)='object' and jsonb_typeof(p_after)='object'
  and not exists(select 1 from jsonb_object_keys(case when jsonb_typeof(p_after)='object' then p_after else '{}' end) k where not p_before ? k),false) $$;
-- Compared as text: jsonb takes 1 and 1.0 as equal, and the log must give back exactly what it had.
create or replace function public.audit_before_changes(p_before jsonb,p_after jsonb) returns jsonb
language sql immutable set search_path=pg_catalog,pg_temp as $$
 select coalesce(jsonb_object_agg(b.key,b.value),'{}') from jsonb_each(p_before) b where (p_after->b.key)::text is distinct from b.value::text $$;
create or replace function public.audit_before_full(p_before jsonb,p_after jsonb,p_only_changes boolean) returns jsonb
language sql immutable set search_path=pg_catalog,pg_temp as $$ select case when p_only_changes then p_after||p_before else p_before end $$;
revoke all on function public.audit_before_reducible(text,text,jsonb,jsonb),public.audit_before_changes(jsonb,jsonb),public.audit_before_full(jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.audit_before_reducible(text,text,jsonb,jsonb),public.audit_before_changes(jsonb,jsonb),public.audit_before_full(jsonb,jsonb,boolean) to service_role;

lock table public.user_action_audit in access exclusive mode;
alter table public.user_action_audit add column if not exists before_only_changes boolean not null default false;
comment on column public.user_action_audit.before_only_changes is 'true: before_data has only the keys that changed; full value = audit_before_full(before_data,after_data,before_only_changes)';

create temp table audit_check on commit drop as
 select count(*) n,md5(string_agg(md5(id::text||'|'||coalesce(public.audit_before_full(before_data,after_data,before_only_changes)::text,'-')||'|'||coalesce(after_data::text,'-')||'|'||metadata::text),'' order by id)) fp
 from public.user_action_audit;

-- USING reads the old row in both columns, so the flag and the reduced value always agree.
alter table public.user_action_audit
 alter column before_data type jsonb using case when not before_only_changes and public.audit_before_reducible(action,source,before_data,after_data)
  then public.audit_before_changes(before_data,after_data) else before_data end,
 alter column before_only_changes type boolean using before_only_changes or public.audit_before_reducible(action,source,before_data,after_data);

do $$begin
 if exists(select 1 from audit_check c,(select count(*) n,md5(string_agg(md5(id::text||'|'||coalesce(public.audit_before_full(before_data,after_data,before_only_changes)::text,'-')||'|'||coalesce(after_data::text,'-')||'|'||metadata::text),'' order by id)) fp
   from public.user_action_audit) x where x.n<>c.n or x.fp is distinct from c.fp) then
  raise exception 'The audit log does not read the same after the rewrite: nothing changed';
 end if;
end $$;

-- Body of 172; the only change is the insert.
create or replace function public.audit_user_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  row_id text;
  owner_id uuid;
  before_json jsonb;
  after_json jsonb;
  candidate_owner text;
  only_changes boolean;
begin
  if tg_table_name = 'availability_slots' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if nullif(current_setting('app.account_deletion_user_id', true), '') is not null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    after_json := to_jsonb(new);
    row_id := after_json->>'id';
  elsif tg_op = 'UPDATE' then
    before_json := to_jsonb(old);
    after_json := to_jsonb(new);
    row_id := coalesce(after_json->>'id', before_json->>'id');
  else
    before_json := to_jsonb(old);
    row_id := before_json->>'id';
  end if;

  candidate_owner := coalesce(
    after_json->>'client_id',
    after_json->>'profile_id',
    after_json->>'user_id',
    after_json->>'owner_id',
    before_json->>'client_id',
    before_json->>'profile_id',
    before_json->>'user_id',
    before_json->>'owner_id'
  );

  if candidate_owner ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    owner_id := candidate_owner::uuid;
  else
    owner_id := actor;
  end if;

  if actor is not null and not exists (select 1 from public.profiles where id = actor) then
    actor := null;
  end if;
  if owner_id is not null and not exists (select 1 from public.profiles where id = owner_id) then
    owner_id := null;
  end if;

  before_json := public.compact_audit_payload(tg_table_name, before_json);
  after_json := public.compact_audit_payload(tg_table_name, after_json);
  only_changes := public.audit_before_reducible(tg_table_name || '.' || lower(tg_op), 'db_trigger', before_json, after_json);
  if only_changes then before_json := public.audit_before_changes(before_json, after_json); end if;

  insert into public.user_action_audit (
    actor_user_id,
    action,
    entity_table,
    entity_id,
    entity_owner_user_id,
    app_environment,
    supabase_project_ref,
    source,
    before_data,
    after_data,
    before_only_changes
  )
  values (
    actor,
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    row_id,
    owner_id,
    'database',
    current_setting('app.supabase_project_ref', true),
    'db_trigger',
    before_json,
    after_json,
    only_changes
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
commit;
analyze public.user_action_audit;
notify pgrst, 'reload schema';
