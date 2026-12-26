-- 853 (2026-12-26): one more area of the private copy, `personas` (docs/infra/lista-mensajes-d1.md): what the list of Mensajes shows of the other person.
-- Needs 808, 813, 824 and 848 (it is area number 33).
--  chat_people: of each account with a direct conversation, what the list already gives to the other person: name, photo and, if it has a professional
--  profile, its number, address, business name, whether only that name is shown, and its public WhatsApp; and the last day (UTC) that its app was opened.
--  Never an e-mail, an identity number, the phone of the account, a token or a device. A photo or a text out of the ordinary is not sent (`whole` is
--  false): the list of whoever talks to that account is asked of the database.
-- No table changes, and nobody reads the view while PEOPLE_D1_SYNC is off. Service role only. Undo: docs/infra/rollback/853_chat_people_copies.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if (select prosrc from pg_proc where oid='public.area_sync_pending(text[])'::regprocedure) !~ '>60' then raise exception 'Apply 848 first';end if;
end $$;

create view public.chat_people with(security_invoker=true) as
 select p.id,case when x.whole then p.full_name end full_name,case when x.whole then p.avatar_url end avatar_url,r.id professional_id,case when x.whole then r.slug end slug,
  case when x.whole then r.business_name end business_name,r.public_business_name_only,case when x.whole then r.whatsapp end whatsapp,
  (select max((t.last_seen_at at time zone 'UTC')::date) from public.user_push_tokens t where t.user_id=p.id and t.is_active) seen_on,x.whole
 from public.profiles p left join public.professionals r on r.profile_id=p.id
 cross join lateral(select coalesce(octet_length(p.avatar_url)<=2048,true) and coalesce(octet_length(concat(p.full_name,r.slug,r.business_name,r.whatsapp))<=2048,true) whole) x
 where exists(select 1 from public.direct_conversations c where c.client_id=p.id) or exists(select 1 from public.direct_conversations c where c.professional_profile_id=p.id);
revoke all on public.chat_people from public,anon,authenticated,service_role;
grant select on public.chat_people to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('chat_people','personas','{id}');
insert into public.area_sync_state(area) values('personas');

-- The columns of the row with the account are the arguments. A change of a name, or of what is shown of it, does not stay without its note. Writing to
-- somebody, opening the app or registering never fails because of one: a person that the copy does not know is asked of the database, and an app that was
-- opened or removed is known with the daily comparison.
create function public.area_sync_note_people() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('personas') then
  insert into public.area_sync_log(area,tbl,k) select distinct 'personas','chat_people',jsonb_build_array(x.id)::text
  from unnest(tg_argv) a(col) cross join lateral(values(case when tg_op<>'DELETE' then to_jsonb(new)->>a.col end),(case when tg_op<>'INSERT' then to_jsonb(old)->>a.col end)) x(id) where x.id is not null;
 end if;
 return null;
exception when others then
 if tg_table_name in('profiles','professionals') and tg_op<>'INSERT' then raise;end if;
 raise warning 'area_sync_note_people: %',sqlerrm;
 return null;
end $$;
revoke all on function public.area_sync_note_people() from public,anon,authenticated;

-- As in 846: nobody waits for this more than a moment. If a table is busy it lets go of all and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create trigger area_sync_people_insert after insert on public.direct_conversations for each row execute function public.area_sync_note_people('client_id','professional_profile_id');
   create trigger area_sync_people_delete after delete on public.direct_conversations for each row execute function public.area_sync_note_people('client_id','professional_profile_id');
   create trigger area_sync_people_update after update on public.profiles for each row when((old.full_name,old.avatar_url) is distinct from (new.full_name,new.avatar_url)) execute function public.area_sync_note_people('id');
   create trigger area_sync_people_delete after delete on public.profiles for each row execute function public.area_sync_note_people('id');
   create trigger area_sync_people_insert after insert on public.professionals for each row execute function public.area_sync_note_people('profile_id');
   create trigger area_sync_people_update after update on public.professionals for each row when((old.profile_id,old.slug,old.business_name,old.public_business_name_only,old.whatsapp) is distinct from (new.profile_id,new.slug,new.business_name,new.public_business_name_only,new.whatsapp)) execute function public.area_sync_note_people('profile_id');
   create trigger area_sync_people_delete after delete on public.professionals for each row execute function public.area_sync_note_people('profile_id');
   create trigger area_sync_people_insert after insert on public.user_push_tokens for each row when(new.is_active) execute function public.area_sync_note_people('user_id');
   create trigger area_sync_people_update after update on public.user_push_tokens for each row when((old.user_id,old.is_active,(old.last_seen_at at time zone 'UTC')::date) is distinct from (new.user_id,new.is_active,(new.last_seen_at at time zone 'UTC')::date)) execute function public.area_sync_note_people('user_id');
   create trigger area_sync_people_delete after delete on public.user_push_tokens for each row when(old.is_active) execute function public.area_sync_note_people('user_id');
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
