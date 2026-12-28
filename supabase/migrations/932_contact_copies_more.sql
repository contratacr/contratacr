-- 932 (2026-12-27): the same as 931 for the numbers of jobs and promotions, the phone and e-mail of an account, and those of a professional profile (docs/infra/datos-de-contacto.md). Goes after 931.
--  1. contact_copy_marks: only what changed and a number that grows. Never what the contact says. One row for each, whatever happens.
--  2. Notes: a job or a promotion, an account, a professional profile: it appears, goes, or changes its contact.
--  3. contact_copy_take_kinds: what is pending of the kinds that are asked, requests included, in one question. contact_copy_page_kind: all of a kind in order, to compare.
-- What has no owner is given without a contact: it stays in Supabase. Everything is left pending. Service role only. Undo: docs/infra/rollback/932_contact_copies_more.sql.
begin;
set local lock_timeout='5s';

create table public.contact_copy_marks(
 kind text not null check(kind in('job','offer','account','professional')),
 item uuid not null,
 v bigint not null default nextval('public.contact_copy_turn'),
 primary key(kind,item)
);
create index contact_copy_marks_turn on public.contact_copy_marks(v);
alter table public.contact_copy_marks enable row level security;
revoke all on public.contact_copy_marks from public,anon,authenticated,service_role;

-- Saving never fails because of a note: what could not be noted is seen by the comparison of each day.
create function public.contact_copy_mark() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 begin
  insert into public.contact_copy_marks(kind,item) values(tg_argv[0],case when tg_op='DELETE' then old.id else new.id end)
  on conflict(kind,item) do update set v=excluded.v;
 exception when lock_not_available then null;end;
 return null;
end $$;
revoke all on function public.contact_copy_mark() from public,anon,authenticated,service_role;

create trigger contact_copy_job_new after insert or delete on public.job_posts for each row execute function public.contact_copy_mark('job');
create trigger contact_copy_job_edit after update on public.job_posts for each row
 when((old.employer_id,old.employer_profile_id,old.contact_whatsapp) is distinct from(new.employer_id,new.employer_profile_id,new.contact_whatsapp)) execute function public.contact_copy_mark('job');
create trigger contact_copy_offer_new after insert or delete on public.professional_offers for each row execute function public.contact_copy_mark('offer');
create trigger contact_copy_offer_edit after update on public.professional_offers for each row
 when((old.professional_id,old.contact_whatsapp) is distinct from(new.professional_id,new.contact_whatsapp)) execute function public.contact_copy_mark('offer');
create trigger contact_copy_account_new after insert or delete on public.profiles for each row execute function public.contact_copy_mark('account');
create trigger contact_copy_account_edit after update on public.profiles for each row
 when((old.phone,old.email) is distinct from(new.phone,new.email)) execute function public.contact_copy_mark('account');
create trigger contact_copy_professional_new after insert or delete on public.professionals for each row execute function public.contact_copy_mark('professional');
create trigger contact_copy_professional_edit after update on public.professionals for each row
 when((old.profile_id,old.whatsapp,old.call_phone,old.contact_email) is distinct from(new.profile_id,new.whatsapp,new.call_phone,new.contact_email)) execute function public.contact_copy_mark('professional');

-- As they are written: the site cleans them when it uses them. A publication without a number of its own has none here; the site then uses the one of the account.
create function public.contact_copy_rows_of(p_kind text,p_ids uuid[]) returns table(id uuid,owner uuid,phone text,email text,call text) language sql stable security definer set search_path=public,pg_temp as $$
 select x.id,x.owner,case when x.owner is not null then x.phone end,case when x.owner is not null then x.email end,case when x.owner is not null then x.call end from(
  select r.id,r.owner,r.phone,r.email,null::text call from public.contact_copy_rows(p_ids) r where p_kind='request'
  union all
  select j.id,coalesce(p.profile_id,e.profile_id),j.contact_whatsapp,null,null from public.job_posts j left join public.professionals p on p.id=j.employer_id
   left join public.employer_profiles e on e.id=j.employer_profile_id where p_kind='job' and j.id=any(p_ids)
  union all
  select o.id,p.profile_id,o.contact_whatsapp,null,null from public.professional_offers o left join public.professionals p on p.id=o.professional_id where p_kind='offer' and o.id=any(p_ids)
  union all
  select a.id,a.id,a.phone,a.email,null from public.profiles a where p_kind='account' and a.id=any(p_ids)
  union all
  select p.id,p.profile_id,p.whatsapp,p.contact_email,p.call_phone from public.professionals p where p_kind='professional' and p.id=any(p_ids)
 ) x
$$;

/* p_done: [{kind,id,v}] what the encrypted base already has. One that changed since then stays pending. Without `owner`, it no longer exists or has none. */
create function public.contact_copy_take_kinds(p_kinds text[],p_done jsonb,p_limit int) returns jsonb language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
declare answer jsonb;
begin
 delete from public.contact_copy_pending c using jsonb_to_recordset(coalesce(p_done,'[]')) d(kind text,id uuid,v bigint) where d.kind='request' and c.request_id=d.id and c.v=d.v;
 delete from public.contact_copy_marks c using jsonb_to_recordset(coalesce(p_done,'[]')) d(kind text,id uuid,v bigint) where c.kind=d.kind and c.item=d.id and c.v=d.v;
 with t as materialized(
  select x.* from(
   select 'request' kind,q.request_id item,q.v from public.contact_copy_pending q where 'request'=any(p_kinds)
   union all select m.kind,m.item,m.v from public.contact_copy_marks m where m.kind=any(p_kinds)) x order by x.v limit least(greatest(p_limit,1),500)),
 c as(select k.kind,r.* from(select t.kind,array_agg(t.item) ids from t group by t.kind) k cross join lateral public.contact_copy_rows_of(k.kind,k.ids) r)
 select coalesce(jsonb_agg(jsonb_build_object('kind',t.kind,'id',t.item,'v',t.v::text,'owner',c.owner,'phone',c.phone,'email',c.email,'call',c.call) order by t.v),'[]') into answer
 from t left join c on c.kind=t.kind and c.id=t.item;
 return answer;
end $$;
create function public.contact_copy_page_kind(p_kind text,p_after uuid,p_limit int) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with t as(
  (select j.id from public.job_posts j where p_kind='job' and(p_after is null or j.id>p_after) order by j.id limit least(greatest(p_limit,1),500))
  union all(select o.id from public.professional_offers o where p_kind='offer' and(p_after is null or o.id>p_after) order by o.id limit least(greatest(p_limit,1),500))
  union all(select a.id from public.profiles a where p_kind='account' and(p_after is null or a.id>p_after) order by a.id limit least(greatest(p_limit,1),500))
  union all(select p.id from public.professionals p where p_kind='professional' and(p_after is null or p.id>p_after) order by p.id limit least(greatest(p_limit,1),500)))
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'owner',c.owner,'phone',c.phone,'email',c.email,'call',c.call,
  'waits',exists(select 1 from public.contact_copy_marks w where w.kind=p_kind and w.item=c.id)) order by c.id),'[]')
 from public.contact_copy_rows_of(p_kind,(select array_agg(t.id) from t)) c
$$;
revoke all on function public.contact_copy_rows_of(text,uuid[]) from public,anon,authenticated,service_role;
revoke all on function public.contact_copy_take_kinds(text[],jsonb,int) from public,anon,authenticated;
revoke all on function public.contact_copy_page_kind(text,uuid,int) from public,anon,authenticated;
grant execute on function public.contact_copy_take_kinds(text[],jsonb,int) to service_role;
grant execute on function public.contact_copy_page_kind(text,uuid,int) to service_role;

insert into public.contact_copy_marks(kind,item)
 select 'job',id from public.job_posts union all select 'offer',id from public.professional_offers union all select 'account',id from public.profiles union all select 'professional',id from public.professionals
 on conflict do nothing;
commit;
