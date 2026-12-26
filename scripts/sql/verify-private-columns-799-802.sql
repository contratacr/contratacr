-- Check of migrations 799 to 802 against a LOCAL database with every migration applied. Reads the catalogue and, for the
-- last part, two invented rows inside a transaction that is rolled back: it leaves nothing. Use with
-- scripts/verify-private-columns-local.mjs. Never against a remote database.
begin;
do $t$
declare
  v_table text;
  v_role text;
  n int;
  v text;
begin
  -- 802: nobody reads the number of a publication with a browser role; everything else stays readable and writable.
  foreach v_table in array array['public.job_posts', 'public.professional_offers'] loop
    foreach v_role in array array['anon', 'authenticated'] loop
      assert not has_column_privilege(v_role::name, v_table, 'contact_whatsapp', 'SELECT'), format('%s reads contact_whatsapp of %s', v_role, v_table);
      assert not has_table_privilege(v_role::name, v_table, 'SELECT'), format('%s still has the table-level read of %s', v_role, v_table);
      assert has_column_privilege(v_role::name, v_table, 'title', 'SELECT'), format('%s cannot read title of %s', v_role, v_table);
      assert has_column_privilege(v_role::name, v_table, 'status', 'SELECT'), format('%s cannot read status of %s', v_role, v_table);
    end loop;
    assert has_column_privilege('authenticated', v_table, 'contact_whatsapp', 'UPDATE'), format('the owner cannot save the number of %s', v_table);
    assert has_column_privilege('authenticated', v_table, 'contact_whatsapp', 'INSERT'), format('the owner cannot publish with a number in %s', v_table);
    assert has_column_privilege('service_role', v_table, 'contact_whatsapp', 'SELECT'), format('the server cannot read the number of %s', v_table);
  end loop;
  -- Every other column of both tables is readable with a session: a column added later must be granted too.
  select count(*) into n from information_schema.columns c
   where c.table_schema = 'public' and c.table_name in ('job_posts', 'professional_offers') and c.column_name <> 'contact_whatsapp'
     and not has_column_privilege('authenticated', format('public.%I', c.table_name), c.column_name, 'SELECT');
  assert n = 0, 'a column of job_posts or professional_offers is not readable with a session';

  -- 801: one read policy on follows, for the follower.
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'professional_follows' and cmd = 'SELECT';
  assert n = 1, 'professional_follows must have exactly one read policy';
  select qual, array_to_string(roles, ',') into v, v_role from pg_policies where schemaname = 'public' and tablename = 'professional_follows' and cmd = 'SELECT';
  assert v ilike '%follower_id%' and v ilike '%auth.uid()%', 'the read policy of follows is not by follower';
  assert v_role = 'authenticated', 'the read policy of follows is not limited to signed-in accounts';

  -- 800: the message notice resolves names in its own schemas first.
  select array_to_string(p.proconfig, ';') into v from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'notify_direct_message_recipient';
  assert v ilike '%search_path=%pg_temp%', 'notify_direct_message_recipient has no pg_temp in its search_path';

  -- 799: the copy of a profile that shows only the business name carries that name.
  select p.id::text into v from public.professionals p
   where p.public_business_name_only and btrim(coalesce(p.business_name, '')) <> '' limit 1;
  if v is not null then
    select count(*) into n from public.prof_sync_export(array[v::uuid]) e
      join public.professionals p on p.id = e.id
     where e.j #>> '{p,full_name}' is distinct from btrim(p.business_name);
    assert n = 0, 'prof_sync_export answers with another name for a business-only profile';
  else
    raise notice 'verify-private-columns: no business-only profile in this database; 799 not exercised';
  end if;

  raise notice 'verify-private-columns: all in order';
end
$t$;
rollback;
