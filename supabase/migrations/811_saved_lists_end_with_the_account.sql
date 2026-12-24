-- 811 (2026-12-24): the saved lists and saved listings of a person end with their account. Before, the link of a shared list kept
-- opening (without a name) after the account was deleted. Lists are never deleted (286): they become "deleted", without link nor name.
-- Undo: drop trigger saved_end_with_account on public.profiles; drop function public.saved_end_with_account().
begin;
set local lock_timeout='5s';

create or replace function public.saved_end_with_account() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update public.dir_saved_lists set status='deleted',share_token=null,name='-',revision=revision+1 where owner_id=old.id and status='active';
 delete from public.dir_listing_saves where profile_id=old.id;
 return null;
end $$;
revoke all on function public.saved_end_with_account() from public,anon,authenticated;

drop trigger if exists saved_end_with_account on public.profiles;
create trigger saved_end_with_account after delete on public.profiles for each row execute function public.saved_end_with_account();

-- Accounts deleted before today.
update public.dir_saved_lists l set status='deleted',share_token=null,name='-',revision=revision+1
 where l.status='active' and not exists(select 1 from public.profiles p where p.id=l.owner_id);
delete from public.dir_listing_saves s where not exists(select 1 from public.profiles p where p.id=s.profile_id);
commit;
