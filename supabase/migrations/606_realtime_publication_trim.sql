-- 606 (infra, 2026-11-30, Supabase IO budget; docs/infra/supabase-io-budget.md 2.7): Realtime only where a screen
-- listens with a row filter. The supabase_realtime publication carried seven tables; no code subscribes to
-- bookings, projects, proposals or availability_slots (availability_slots alone had 182 000 inserts), yet Realtime
-- decoded every one of their changes from the WAL. They leave the publication. What stays:
-- * notifications       — the bell, filtered by user_id (one shared channel per person, open only while the tab is visible);
-- * direct_conversations — chat inbox and unread badge, filtered by client_id / professional_profile_id;
-- * direct_messages     — the open chat thread only, filtered by conversation_id.
-- Idempotent; skipped where the publication does not exist (CI stacks without Realtime).
begin;
do $$declare t text;
begin
 if not exists(select 1 from pg_publication where pubname='supabase_realtime') then return;end if;
 foreach t in array array['bookings','projects','proposals','availability_slots'] loop
  if exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
   execute format('alter publication supabase_realtime drop table public.%I',t);
  end if;
 end loop;
end $$;
commit;
