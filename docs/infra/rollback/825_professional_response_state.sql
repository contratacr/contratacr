-- Rollback of 825_professional_response_state.sql. Turn NO_RESPONSE_RULES off first (without the table the rules do nothing).
-- What is lost: who said «Sigo activo» and when each e-mail went out.
begin;
set local lock_timeout='5s';
drop index if exists public.whatsapp_contact_followups_no_response_idx;
drop table if exists public.professional_response_state;
notify pgrst,'reload schema';
commit;
