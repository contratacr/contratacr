-- Which accounts already have the invitation to review ContrataCR on Google, so that Supabase is not asked again each time they do something (docs/infra/mensajes-do.md,
-- section 17). Needs 0029. Only the account and when it was noted: a row is written after Supabase said that it has it, and is asked again after 90 days.
create table review_invites(account_id text primary key,at integer not null) without rowid;
create index review_invites_at on review_invites(at);
-- `invite`: `off`, `compare` (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into message_object_state(k,v) values('invite','off');
