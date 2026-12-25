-- 846 (2026-12-25): what the copy in D1 needs to confirm a session without asking the accounts server (docs/infra/sesion-en-d1.md). Needs 813,
-- 814 and 843.
--  1. session_accounts: of each account, its role, whether it is closed or blocked, whether it has a second factor and whether it finished
--     registering. Yes or no: never an e-mail, a phone, a key, a date or a reason.
--  2. session_rows: the sessions that are open, by number. Never the renewal key, the address or the device. One with a fixed end is not in it.
--  3. Notes of what changes, in the same transaction, so every path counts: the site, the panel of Supabase, SQL and the accounts server itself.
--     The renewal of a token, which touches the session every hour, notes nothing.
-- Both are views with the rights of their owner on purpose: the service role cannot read the schema of the accounts, and must not need to.
-- Nobody reads them while SESSIONS_D1_SYNC is off, and an area without a reader notes nothing (808). No table, account or session is changed.
-- Service role only. Undo: docs/infra/rollback/846_sessions_in_d1.sql.
begin;
set local lock_timeout='5s';

do $$ declare t text;begin
 foreach t in array array['auth.users','auth.sessions','auth.mfa_factors'] loop
  if not has_table_privilege(t,'select') or not has_table_privilege(t,'trigger') then
   raise exception 'This project does not let this role watch %: nothing was changed and the sessions stay in Supabase',t using errcode='42501';
  end if;
 end loop;
end $$;

create view public.session_accounts as select p.id,p.role::text as role,coalesce(p.is_disabled,false) as is_disabled,
 (u.banned_until is not null or u.deleted_at is not null) as blocked,
 exists(select 1 from auth.mfa_factors f where f.user_id=p.id and f.status='verified') as enrolled,
 (p.onboarding_completed is distinct from false) as onboarded
 from public.profiles p join auth.users u on u.id=p.id;
create view public.session_rows as select s.id,s.user_id from auth.sessions s where s.not_after is null;
revoke all on public.session_accounts,public.session_rows from public,anon,authenticated,service_role;
grant select on public.session_accounts,public.session_rows to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('session_accounts','sesiones','{id}'),('session_rows','sesiones','{id}');
insert into public.area_sync_state(area) values('sesiones');

-- Like area_sync_note_view (814), of its own so that undoing it needs no right over the tables of the accounts. `entry`: what signing in and
-- registering write. If that note fails they go on all the same, and nothing is believed wrongly: a session or an account that the copy does not
-- know is asked about in Supabase. Any other change is undone with its note: one that closes something must never go unseen.
create function public.area_sync_note_session() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('sesiones') then
  if tg_level='ROW' then insert into public.area_sync_log(area,tbl,k) values('sesiones',tg_argv[0],jsonb_build_array(to_jsonb(new)->tg_argv[1])::text);
  else insert into public.area_sync_log(area,tbl,k) select distinct 'sesiones',tg_argv[0],jsonb_build_array(to_jsonb(a)->tg_argv[1])::text from changed a;end if;
 end if;
 return null;
exception when others then
 if tg_argv[2] is distinct from 'entry' then raise;end if;
 raise warning 'area_sync_note_session: %',sqlerrm;
 return null;
end $$;
revoke all on function public.area_sync_note_session() from public,anon,authenticated;

-- People are signing in meanwhile: nobody waits for this more than a moment, nor is chosen to end a deadlock. If a table is busy it lets go of all
-- of them and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create trigger area_sync_session_insert after insert on public.profiles referencing new table as changed for each statement execute function public.area_sync_note_session('session_accounts','id','entry');
   create trigger area_sync_session_update after update on public.profiles for each row when((old.role,old.is_disabled,old.onboarding_completed) is distinct from (new.role,new.is_disabled,new.onboarding_completed)) execute function public.area_sync_note_session('session_accounts','id');
   create trigger area_sync_session_delete after delete on public.profiles referencing old table as changed for each statement execute function public.area_sync_note_session('session_accounts','id');
   create trigger area_sync_session_update after update on auth.users for each row when((old.banned_until,old.deleted_at) is distinct from (new.banned_until,new.deleted_at)) execute function public.area_sync_note_session('session_accounts','id');
   create trigger area_sync_session_insert after insert on auth.mfa_factors referencing new table as changed for each statement execute function public.area_sync_note_session('session_accounts','user_id');
   create trigger area_sync_session_update after update on auth.mfa_factors for each row when(old.status is distinct from new.status) execute function public.area_sync_note_session('session_accounts','user_id');
   create trigger area_sync_session_delete after delete on auth.mfa_factors referencing old table as changed for each statement execute function public.area_sync_note_session('session_accounts','user_id');
   create trigger area_sync_session_insert after insert on auth.sessions referencing new table as changed for each statement execute function public.area_sync_note_session('session_rows','id','entry');
   create trigger area_sync_session_update after update on auth.sessions for each row when((old.user_id,old.not_after) is distinct from (new.user_id,new.not_after)) execute function public.area_sync_note_session('session_rows','id');
   create trigger area_sync_session_delete after delete on auth.sessions referencing old table as changed for each statement execute function public.area_sync_note_session('session_rows','id');
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
notify pgrst,'reload schema';
commit;
