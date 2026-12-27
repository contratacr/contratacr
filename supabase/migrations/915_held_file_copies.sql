-- 915 (2026-12-26): one more area of the private copy, `retenidos` (docs/infra/archivos-retenidos-d1.md): which files of a conversation or a support case the
-- team holds back now, so that a conversation read again does not ask the database for it every time. Needs 261, 808, 813 and 848.
--  held_files: only the SHA-256 of "bucket/path" of each file that is held back. Never the path, the reason, the report or who decided.
-- The rules do not change: 261 decides in the database. No table changes, and nobody reads the view while HELD_FILES_D1_SYNC is off.
-- Service role only. Undo: docs/infra/rollback/915_held_file_copies.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if (select prosrc from pg_proc where oid='public.area_sync_pending(text[])'::regprocedure) !~ '>60' then raise exception 'Apply 848 first';end if;
end $$;

create view public.held_files with(security_invoker=true) as
 select encode(sha256(convert_to(f.bucket||'/'||f.path,'UTF8')),'hex') as id from public.moderation_files f where f.status='quarantined';
revoke all on public.held_files from public,anon,authenticated,service_role;
grant select on public.held_files to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('held_files','retenidos','{id}');
insert into public.area_sync_state(area) values('retenidos');

-- As in 856: a file that is held back without its note is not saved, so that it never goes unseen.
create function public.area_sync_note_held_file() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('retenidos') then
  insert into public.area_sync_log(area,tbl,k) select distinct 'retenidos','held_files',jsonb_build_array(encode(sha256(convert_to(v.b||'/'||v.p,'UTF8')),'hex'))::text
  from(values(case when tg_op<>'DELETE' then new.bucket end,case when tg_op<>'DELETE' then new.path end),(case when tg_op<>'INSERT' then old.bucket end,case when tg_op<>'INSERT' then old.path end)) v(b,p) where v.p is not null;
 end if;
 return null;
end $$;
revoke all on function public.area_sync_note_held_file() from public,anon,authenticated;
create trigger area_sync_held_file after insert or update or delete on public.moderation_files for each row execute function public.area_sync_note_held_file();
notify pgrst,'reload schema';
commit;
