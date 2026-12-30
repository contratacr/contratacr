-- 953 (2026-12-29): the same as 932 for what a professional writes of their client in a quote: phone and e-mail (docs/infra/datos-de-contacto.md). Goes after 932.
-- The owner is the professional who made it; a deleted quote, or one without phone and e-mail, is given without owner or contact and leaves the copy. The identity number stays out.
-- What exists is left pending. Service role only. Undo: docs/infra/rollback/953_contact_copies_quotes.sql.
begin;
set local lock_timeout='5s';

alter table public.contact_copy_marks drop constraint contact_copy_marks_kind_check;
alter table public.contact_copy_marks add constraint contact_copy_marks_kind_check check(kind in('job','offer','account','professional','quote'));

create trigger contact_copy_quote_new after insert or delete on public.quotes for each row execute function public.contact_copy_mark('quote');
create trigger contact_copy_quote_edit after update on public.quotes for each row
 when((old.professional_id,old.client_phone,old.client_email,old.deleted_at) is distinct from(new.professional_id,new.client_phone,new.client_email,new.deleted_at)) execute function public.contact_copy_mark('quote');

create or replace function public.contact_copy_rows_of(p_kind text,p_ids uuid[]) returns table(id uuid,owner uuid,phone text,email text,call text) language sql stable security definer set search_path=public,pg_temp as $$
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
  union all
  select q.id,case when q.deleted_at is null and(q.client_phone is not null or q.client_email is not null) then p.profile_id end,q.client_phone,q.client_email,null
   from public.quotes q left join public.professionals p on p.id=q.professional_id where p_kind='quote' and q.id=any(p_ids)
 ) x
$$;
create or replace function public.contact_copy_page_kind(p_kind text,p_after uuid,p_limit int) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with t as(
  (select j.id from public.job_posts j where p_kind='job' and(p_after is null or j.id>p_after) order by j.id limit least(greatest(p_limit,1),500))
  union all(select o.id from public.professional_offers o where p_kind='offer' and(p_after is null or o.id>p_after) order by o.id limit least(greatest(p_limit,1),500))
  union all(select a.id from public.profiles a where p_kind='account' and(p_after is null or a.id>p_after) order by a.id limit least(greatest(p_limit,1),500))
  union all(select p.id from public.professionals p where p_kind='professional' and(p_after is null or p.id>p_after) order by p.id limit least(greatest(p_limit,1),500))
  union all(select q.id from public.quotes q where p_kind='quote' and(p_after is null or q.id>p_after) order by q.id limit least(greatest(p_limit,1),500)))
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'owner',c.owner,'phone',c.phone,'email',c.email,'call',c.call,
  'waits',exists(select 1 from public.contact_copy_marks w where w.kind=p_kind and w.item=c.id)) order by c.id),'[]')
 from public.contact_copy_rows_of(p_kind,(select array_agg(t.id) from t)) c
$$;

insert into public.contact_copy_marks(kind,item)
 select 'quote',id from public.quotes where deleted_at is null and(client_phone is not null or client_email is not null)
 on conflict do nothing;
commit;
