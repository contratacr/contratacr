-- 825 (2026-12-25): what cannot be worked out from the contacts themselves (src/lib/contact/no-response.ts): when a professional
-- said «Sigo activo», which clears the earlier reports, and when the last e-mail about their contact went out (one per period).
-- How many clients reported somebody is never stored: it is counted every time from whatsapp_contact_followups and reviews.
-- Additive. Without it, or with NO_RESPONSE_RULES off, the site works as before. Service role only: nobody reads or writes it
-- with their own session. It ends with the professional. It waits here until it is applied; then it moves to supabase/migrations.
-- Undo: docs/infra/rollback/825_professional_response_state.sql
begin;
set local lock_timeout='5s';

create table if not exists public.professional_response_state(
  professional_id uuid primary key references public.professionals(id) on delete cascade,
  active_at timestamptz,
  notified_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.professional_response_state enable row level security;
revoke all on public.professional_response_state from public,anon,authenticated;
grant select,insert,update,delete on public.professional_response_state to service_role;

-- The only read that goes over everybody: the reports of the last 60 days.
create index if not exists whatsapp_contact_followups_no_response_idx
  on public.whatsapp_contact_followups(responded_at) where status='no_response';
notify pgrst,'reload schema';
commit;
