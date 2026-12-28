-- Undo 951: the rule as it was. The first appointment of a business that never saved anything fails again.
begin;
set local lock_timeout='5s';
alter table public.pro_workspace_core drop constraint if exists pro_workspaces_revision_check;
alter table public.pro_workspace_core add constraint pro_workspaces_revision_check check(revision>0);
commit;
