-- 937 (2026-12-28): what the round of the publications did (docs/infra/reglas-de-publicaciones.md).
-- One row per reminder, notice or pause. The unique key is what makes it happen once: the round saves the row first and sends after; if nothing could be sent, the
-- row goes away and the next round tries again. It also says who already had their e-mail of the day, and what Analítica shows.
--  action   what was done; `episode` tells one time from another when it can happen again (a new last day, a new conversation about something else).
--  via      correo, aviso (only in Notificaciones) or ninguno (nothing could reach them).
-- No names, texts, e-mails or phones. It goes with the account. Service role only. Additive: without it the round does nothing. Needs nothing else.
-- Undo: docs/infra/rollback/937_publication_round_log.sql
begin;
set local lock_timeout='5s';

create table public.publication_round_log(
 id uuid primary key default gen_random_uuid(),
 rule text not null check(rule ~ '^[a-z_]{2,32}$'),
 action text not null check(action ~ '^[a-z_]{2,32}$'),
 ref_id uuid not null,
 episode text not null default '' check(char_length(episode)<=200),
 person_id uuid not null references public.profiles(id) on delete cascade,
 via text not null default 'ninguno' check(via in('correo','aviso','ninguno')),
 at timestamptz not null default now(),
 unique(rule,action,ref_id,episode,person_id)
);
create index publication_round_log_person on public.publication_round_log(person_id,at desc);
create index publication_round_log_at on public.publication_round_log(at desc);
alter table public.publication_round_log enable row level security;
revoke all on public.publication_round_log from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.publication_round_log to service_role;

notify pgrst,'reload schema';
commit;
