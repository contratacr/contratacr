-- 802 (2026-12-23): the WhatsApp number of a job or a promotion is read by the server only.
--
-- Migration 209 added contact_whatsapp to job_posts and professional_offers. The tables were readable column by column
-- with the browser key like the rest of each row, although no screen shows that number: it is handed out one at a time by
-- /api/contact/whatsapp-link, with its hourly limit, and to the owner of the publication by the server.
--
-- Same rule as migrations 175 (projects) and 781 (professionals): the table-level SELECT of the browser roles becomes a
-- grant on every other column. INSERT and UPDATE are not touched: the owner still saves the number from the forms.
-- A role that could not read the table before is left as it was; if a role already had column-level grants, the
-- migration stops without changing anything.
--
-- IMPORTANT for later migrations: a column ADDED to these two tables starts without browser read access. Grant it in
-- the migration that adds it (grant select (new_column) on table ... to anon, authenticated) when a page reads it with
-- the session; the application names its columns in src/lib/marketplace/publication-columns.ts.
--
-- Order: 1) publish the application version that names its columns (no select("*") on these tables with a session),
-- 2) wait until open tabs have reloaded (one day), 3) apply this. The application works with and without it.
-- Undo: docs/infra/rollback/802_publication_contact_column.sql (kept out of supabase/migrations until then: the workflow applies every pending file)
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
declare
  v_table text;
  v_role text;
  v_columns text;
  v_readers text[];
begin
  foreach v_table in array array['job_posts', 'professional_offers'] loop
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
      into v_columns
      from information_schema.columns
     where table_schema = 'public' and table_name = v_table and column_name <> 'contact_whatsapp';
    if v_columns is null or not exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = v_table and column_name = 'contact_whatsapp') then
      raise exception 'Unexpected columns in public.%; nothing was changed.', v_table;
    end if;
    v_readers := array(select r from unnest(array['anon', 'authenticated']) r
                        where has_table_privilege(r::name, format('public.%I', v_table), 'SELECT'));
    -- A role that already reads this table column by column is not what this migration expects: stop and look.
    if exists (select 1 from unnest(array['anon', 'authenticated']) r
                where r <> all (v_readers) and has_any_column_privilege(r::name, format('public.%I', v_table), 'SELECT')) then
      raise exception 'public.% already has column-level read grants; nothing was changed.', v_table;
    end if;
    execute format('revoke select on table public.%I from public, anon, authenticated', v_table);
    foreach v_role in array v_readers loop
      execute format('grant select (%s) on table public.%I to %I', v_columns, v_table, v_role);
    end loop;
  end loop;
end $$;

do $$
declare
  v_table text;
  v_role text;
begin
  foreach v_table in array array['public.job_posts', 'public.professional_offers'] loop
    foreach v_role in array array['anon', 'authenticated'] loop
      if has_column_privilege(v_role::name, v_table, 'contact_whatsapp', 'SELECT') then
        raise exception 'Unexpected effective permissions on %; nothing was changed.', v_table;
      end if;
    end loop;
    -- The pages still read the publications and the owner still saves the number.
    if not has_column_privilege('authenticated', v_table, 'title', 'SELECT')
      or not has_column_privilege('authenticated', v_table, 'status', 'SELECT')
      or not has_column_privilege('authenticated', v_table, 'contact_whatsapp', 'UPDATE')
      or not has_column_privilege('service_role', v_table, 'contact_whatsapp', 'SELECT') then
      raise exception 'Unexpected effective permissions on %; nothing was changed.', v_table;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
