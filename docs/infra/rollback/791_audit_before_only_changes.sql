-- Rollback of supabase/migrations/791_audit_before_only_changes.sql: before_data complete again in every row, exactly as it
-- was (rehearsed: same fingerprint of all rows). First the trigger of 172, then the values, then what 791 added.
begin;
set local lock_timeout='15s';
CREATE OR REPLACE FUNCTION public.audit_user_row_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := auth.uid();
  row_id text;
  owner_id uuid;
  before_json jsonb;
  after_json jsonb;
  candidate_owner text;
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
    after_data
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
    public.compact_audit_payload(tg_table_name, before_json),
    public.compact_audit_payload(tg_table_name, after_json)
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;
lock table public.user_action_audit in access exclusive mode;
alter table public.user_action_audit
 alter column before_data type jsonb using public.audit_before_full(before_data,after_data,before_only_changes);
alter table public.user_action_audit drop column before_only_changes;
drop function if exists public.audit_before_reducible(text,text,jsonb,jsonb),public.audit_before_changes(jsonb,jsonb),public.audit_before_full(jsonb,jsonb,boolean);
commit;
notify pgrst, 'reload schema';
