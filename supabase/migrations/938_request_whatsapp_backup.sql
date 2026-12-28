-- 938 (2026-12-28): the requests that were published accepting the WhatsApp backup (docs/infra/reglas-de-publicaciones.md).
-- Whoever publishes one with the rule `whatsapp_backup` (936) on reads, before publishing, that if they do not answer a proposal in three days that professional may
-- write to them by WhatsApp. This row says that they were told. The requests without it keep what they were promised: the phone is private until they choose.
-- A table of its own and not a column of `projects`: the copies of the requests in D1 do not change.
-- Written once, by the server, when the request is published. No browser reads it. Additive. Without it, or with the rule off, nobody gets anything. Needs nothing else.
-- Undo: docs/infra/rollback/938_request_whatsapp_backup.sql
begin;
set local lock_timeout='5s';

create table public.request_whatsapp_backup(
 project_id uuid primary key references public.projects(id) on delete cascade,
 accepted_at timestamptz not null default now()
);
alter table public.request_whatsapp_backup enable row level security;
revoke all on public.request_whatsapp_backup from public,anon,authenticated,service_role;
grant select,insert on public.request_whatsapp_backup to service_role;

notify pgrst,'reload schema';
commit;
