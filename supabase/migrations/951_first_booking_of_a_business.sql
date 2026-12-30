-- 951 (2026-12-28): a business that never saved anything in "Mi negocio" can take its first appointment. Needs 292.
-- pro_appointment_mutate (confirm, accept, and the hour that is taken right away) first writes the row of the business with revision 0 and raises it to 1
-- in the same transaction. The table did not admit that 0, so the first appointment failed with 23514.
-- Only the rule changes: 0 is a business that is being opened. No row changes, and nobody else sees that 0.
-- Undo: docs/infra/rollback/951_first_booking_of_a_business.sql.
begin;
set local lock_timeout='5s';
alter table public.pro_workspace_core drop constraint if exists pro_workspaces_revision_check;
alter table public.pro_workspace_core add constraint pro_workspaces_revision_check check(revision>=0);
commit;
