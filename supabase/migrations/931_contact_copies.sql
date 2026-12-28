-- 931 (2026-12-27): which requests have a contact that the encrypted base does not have yet (docs/infra/datos-de-contacto.md). Needs nothing of 845 or later.
--  1. contact_copy_pending: only the id of the request and a number that grows. Never what the contact says. One row per request, whatever happens.
--  2. Three notes: the request changes its contact, appears or goes; the profile of its owner changes phone or e-mail; the business of its owner changes WhatsApp.
--  3. contact_copy_take: what is pending, with the contact that the site would give today, and it closes what was already kept. contact_copy_page: every request in order, to compare.
-- It leaves every request pending, so that the first copy is complete. Service role only. Undo: docs/infra/rollback/931_contact_copies.sql.
begin;
set local lock_timeout='5s';

create sequence public.contact_copy_turn;
revoke all on sequence public.contact_copy_turn from public,anon,authenticated,service_role;
create table public.contact_copy_pending(request_id uuid primary key,v bigint not null default nextval('public.contact_copy_turn'));
alter table public.contact_copy_pending enable row level security;
revoke all on public.contact_copy_pending from public,anon,authenticated,service_role;

-- Publishing, deleting or changing a phone never fails because of a note: what could not be noted is seen by the comparison of each day.
create function public.contact_copy_note() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 begin
  insert into public.contact_copy_pending(request_id)
  select x.id from(
   select case when tg_op='DELETE' then old.id else new.id end id where tg_table_name='projects'
   union
   select r.id from public.projects r where tg_table_name='profiles' and r.client_id=(case when tg_op='DELETE' then old.id else new.id end)
  ) x where x.id is not null order by x.id
  on conflict(request_id) do update set v=excluded.v;
 exception when lock_not_available then null;end;
 return null;
end $$;
-- Apart, because its row has other columns.
create function public.contact_copy_note_business() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 begin
  insert into public.contact_copy_pending(request_id)
  select r.id from public.projects r where r.client_id in(case when tg_op<>'DELETE' then new.profile_id end,case when tg_op<>'INSERT' then old.profile_id end) order by r.id
  on conflict(request_id) do update set v=excluded.v;
 exception when lock_not_available then null;end;
 return null;
end $$;
revoke all on function public.contact_copy_note() from public,anon,authenticated;
revoke all on function public.contact_copy_note_business() from public,anon,authenticated;

create trigger contact_copy_request_new after insert or delete on public.projects for each row execute function public.contact_copy_note();
create trigger contact_copy_request_edit after update on public.projects for each row
 when((old.client_id,old.client_phone_snapshot,old.client_email_snapshot) is distinct from(new.client_id,new.client_phone_snapshot,new.client_email_snapshot)) execute function public.contact_copy_note();
create trigger contact_copy_profile after update on public.profiles for each row
 when((old.phone,old.email) is distinct from(new.phone,new.email)) execute function public.contact_copy_note();
create trigger contact_copy_business_new after insert or delete on public.professionals for each row execute function public.contact_copy_note_business();
create trigger contact_copy_business_edit after update on public.professionals for each row
 when((old.profile_id,old.whatsapp) is distinct from(new.profile_id,new.whatsapp)) execute function public.contact_copy_note_business();

-- The same phone that /api/contact/project-lead gives: that of the account; if there is none, the one of the request; and if that is not a whole number, the WhatsApp of their business.
create function public.contact_copy_rows(p_ids uuid[]) returns table(id uuid,owner uuid,phone text,email text) language sql stable security definer set search_path=public,pg_temp as $$
 select r.id,r.client_id,nullif(case when length(regexp_replace(coalesce(f.said,''),'\D','','g'))<8 then coalesce(nullif(b.whatsapp,''),f.said) else f.said end,''),
  coalesce(nullif(r.client_email_snapshot,''),nullif(p.email,''))
 from public.projects r left join public.profiles p on p.id=r.client_id
 left join lateral(select x.whatsapp from public.professionals x where x.profile_id=r.client_id limit 1) b on true
 cross join lateral(select coalesce(nullif(p.phone,''),nullif(r.client_phone_snapshot,'')) said) f
 where r.id=any(p_ids)
$$;

/* p_done: [{id,v}] what the encrypted base already has. One that changed since then stays pending. A request without `owner` no longer exists. */
create function public.contact_copy_take(p_done jsonb,p_limit int) returns jsonb language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
declare ids uuid[];answer jsonb;
begin
 delete from public.contact_copy_pending c using jsonb_to_recordset(coalesce(p_done,'[]')) d(id uuid,v bigint) where c.request_id=d.id and c.v=d.v;
 select array_agg(t.request_id) into ids from(select request_id from public.contact_copy_pending order by v limit least(greatest(p_limit,1),500)) t;
 select coalesce(jsonb_agg(jsonb_build_object('id',t.request_id,'v',t.v::text,'owner',c.owner,'phone',c.phone,'email',c.email) order by t.v),'[]') into answer
 from public.contact_copy_pending t left join public.contact_copy_rows(ids) c on c.id=t.request_id where t.request_id=any(ids);
 return answer;
end $$;
create function public.contact_copy_page(p_after uuid,p_limit int) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with t as(select r.id from public.projects r where p_after is null or r.id>p_after order by r.id limit least(greatest(p_limit,1),500))
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'owner',c.owner,'phone',c.phone,'email',c.email,'waits',exists(select 1 from public.contact_copy_pending w where w.request_id=c.id)) order by c.id),'[]')
 from public.contact_copy_rows((select array_agg(t.id) from t)) c
$$;
revoke all on function public.contact_copy_rows(uuid[]) from public,anon,authenticated,service_role;
revoke all on function public.contact_copy_take(jsonb,int) from public,anon,authenticated;
revoke all on function public.contact_copy_page(uuid,int) from public,anon,authenticated;
grant execute on function public.contact_copy_take(jsonb,int) to service_role;
grant execute on function public.contact_copy_page(uuid,int) to service_role;

insert into public.contact_copy_pending(request_id) select id from public.projects on conflict do nothing;
commit;
