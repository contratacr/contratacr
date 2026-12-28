-- 936 (2026-12-28): the switches of the rules of Solicitudes, Empleos and Promociones (docs/infra/reglas-de-publicaciones.md).
-- One row per rule, all of them off. `since`: when it was turned on; a reminder never looks at anything from before.
--  channel          the first button is Mensajes only when both people use the app; WhatsApp otherwise.
--  proposals        a request with proposals nobody answered for two days: one reminder.
--  jobs             a job with applications nobody reviewed for seven days: it is asked whether it is still open, and paused seven days later.
--  expired          a job or a promotion whose last day passed: one notice.
--  messages         a message about one of the three that nobody read or answered for two days: one reminder.
--  stale            a request thirty days without movement closes in the round, and whoever sent a proposal is told.
--  closing_email    whoever does not use the app also hears by e-mail that another one was chosen, or that the request or the job was closed.
--  whatsapp_backup  a new request accepts that whoever sent a proposal writes by WhatsApp after three days without an answer.
-- Service role only. Additive: without it, everything works as before, as with every rule off. Needs nothing else.
-- Turn one on or off:  select public.publication_rule_set('channel','on');
-- Undo: docs/infra/rollback/936_publication_rules.sql, after those of 938 and 937.
begin;
set local lock_timeout='5s';

create table public.publication_rules(
 rule text primary key check(rule in('channel','proposals','jobs','expired','messages','stale','closing_email','whatsapp_backup')),
 state text not null default 'off' check(state in('off','on')),
 since timestamptz,
 updated_at timestamptz not null default now(),
 check(state='off' or since is not null)
);
insert into public.publication_rules(rule) values('channel'),('proposals'),('jobs'),('expired'),('messages'),('stale'),('closing_email'),('whatsapp_backup');
alter table public.publication_rules enable row level security;
revoke all on public.publication_rules from public,anon,authenticated,service_role;
grant select on public.publication_rules to service_role;

-- Turned on again after being off, it starts to count again. Already on, the date stays.
create function public.publication_rule_set(p_rule text,p_state text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare res jsonb;
begin
 if p_state is null or p_state not in('off','on') then raise exception 'Invalid state' using errcode='22023';end if;
 update public.publication_rules set since=case when p_state='on' and state='off' then now() else since end,state=p_state,updated_at=now()
  where rule=p_rule returning jsonb_build_object('rule',rule,'state',state,'since',since) into res;
 if res is null then raise exception 'Unknown rule' using errcode='22023';end if;
 return res;
end $$;
revoke all on function public.publication_rule_set(text,text) from public,anon,authenticated;
grant execute on function public.publication_rule_set(text,text) to service_role;

notify pgrst,'reload schema';
commit;
