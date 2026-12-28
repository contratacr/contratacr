-- 950 (2026-12-28): whoever receives a quote by its link answers it there, without an account or an e-mail. Needs 191-197, 294, 299 and 301.
--  * `quotes` (public_code, 192) and the versions of the quotes of "Mi negocio" (299), which get their own link here: pro_estimate_links.
--  * Each answer keeps what was accepted, word by word, with its total, its date and the name that was written. It belongs to that version: a quote that
--    changed is not accepted with the page of before (p_seen), and what was accepted no longer changes.
--  * The business can also write down that the client accepted by phone or WhatsApp. It is marked as such, and it can be undone until a job or a charge uses it.
--  * Withdrawn, expired, replaced, deleted, or of a suspended or closed account: it is not answered. Twice the same answer is one.
--  * A quote sent to an account is still answered from that account.
-- Service role only: the routes check who asks. The code works the same before this file (the link is only read). Undo: docs/infra/rollback/950_quote_link_answers.sql.
begin;
set local lock_timeout='5s';

create table if not exists public.pro_estimate_links(
 publication_id uuid primary key references public.pro_private_estimate_publications(id) on delete cascade,
 public_code text not null unique check(public_code~'^[a-z0-9]{20}$'),
 email text check(length(email) between 3 and 254),
 created_at timestamptz not null default clock_timestamp()
);
create table if not exists public.quote_answers(
 id uuid primary key default gen_random_uuid(),
 quote_id uuid references public.quotes(id) on delete cascade,
 publication_id uuid references public.pro_private_estimate_publications(id) on delete cascade,
 answer text not null check(answer in('accepted','declined')),
 source text not null check(source in('link','business')),
 method text check(method in('whatsapp','phone','in_person','other')),
 name text check(length(name) between 2 and 120),
 version text not null,
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
 at timestamptz not null default clock_timestamp(),
 undone_at timestamptz,
 check((quote_id is null)<>(publication_id is null)),
 check(answer<>'accepted' or source<>'link' or name is not null)
);
create unique index if not exists quote_answers_quote on public.quote_answers(quote_id) where quote_id is not null and undone_at is null;
create unique index if not exists quote_answers_publication on public.quote_answers(publication_id) where publication_id is not null and undone_at is null;
create index if not exists quote_answers_quote_all on public.quote_answers(quote_id) where quote_id is not null;
create index if not exists quote_answers_publication_all on public.quote_answers(publication_id) where publication_id is not null;

create or replace function public.quote_today() returns date language sql stable security invoker set search_path=public,pg_temp as $$select(clock_timestamp() at time zone 'America/Costa_Rica')::date$$;
create or replace function public.quote_answer_name(p_name text) returns text language sql immutable security invoker set search_path=public,pg_temp as $$select nullif(btrim(regexp_replace(regexp_replace(coalesce(p_name,''),'[[:cntrl:]]',' ','g'),'\s+',' ','g')),'')$$;
-- Nothing here says who the client is: neither the phone, nor the e-mail, nor the identity number.
create or replace function public.quote_answer_snapshot(q public.quotes) returns jsonb language sql immutable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('title',q.title,'items',q.items,'tax_mode',q.tax_mode,'subtotal',q.subtotal,'tax_amount',q.tax_amount,'total',q.total,'notes',q.notes,'valid_until',q.valid_until,'quote_number',q.quote_number)$$;
-- Answered from an account, or with choices of its own (294): not by its link.
create or replace function public.quote_is_loose(q public.quotes) returns boolean language sql stable security invoker set search_path=public,pg_temp as $$
 select q.client_id is null and q.project_id is null and not exists(select 1 from pro_request_quotes r where r.quote_id=q.id) and not exists(select 1 from pro_quote_choices c where c.quote_id=q.id)$$;

create or replace function public.quote_link_answer(p_code text,p_action text,p_seen timestamptz,p_name text default null) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare q quotes;owner uuid;live quote_answers;who text:=quote_answer_name(p_name);moment timestamptz;wanted text:=case p_action when 'accept' then 'accepted' when 'decline' then 'declined' end;
begin
 if wanted is null or p_code is null or length(p_code)<12 then return jsonb_build_object('ok',false,'reason','not_found');end if;
 select * into q from quotes where public_code=p_code for update;
 if not found or q.deleted_at is not null then return jsonb_build_object('ok',false,'reason','not_found');end if;
 select p.profile_id into owner from professionals p join profiles u on u.id=p.profile_id where p.id=q.professional_id and not coalesce(p.is_banned,false) and not coalesce(u.is_disabled,false);
 if owner is null then return jsonb_build_object('ok',false,'reason','unavailable');end if;
 select * into live from quote_answers where quote_id=q.id and undone_at is null;
 if live.id is not null and live.answer=wanted and q.status=wanted then
  return jsonb_build_object('ok',true,'repeated',true,'kind','quote','id',q.id,'owner',owner,'answer',wanted,'at',live.at,'title',q.title,'number',q.quote_number);
 end if;
 if q.status='withdrawn' then return jsonb_build_object('ok',false,'reason','withdrawn');end if;
 if q.status<>'sent' then return jsonb_build_object('ok',false,'reason','answered');end if;
 if not quote_is_loose(q) then return jsonb_build_object('ok',false,'reason','account');end if;
 if q.valid_until<quote_today() then return jsonb_build_object('ok',false,'reason','expired');end if;
 if q.updated_at is distinct from p_seen then return jsonb_build_object('ok',false,'reason','changed');end if;
 if wanted='accepted' and coalesce(length(who),0) not between 2 and 120 then return jsonb_build_object('ok',false,'reason','name');end if;
 moment:=greatest(clock_timestamp(),q.updated_at+interval '1 millisecond');
 insert into quote_answers(quote_id,answer,source,name,version,snapshot,at) values(q.id,wanted,'link',case when wanted='accepted' then who end,to_json(q.updated_at)#>>'{}',quote_answer_snapshot(q),moment);
 update quotes set status=wanted,accepted_at=case when wanted='accepted' then moment end,declined_at=case when wanted='declined' then moment end,updated_at=moment where id=q.id;
 return jsonb_build_object('ok',true,'repeated',false,'kind','quote','id',q.id,'owner',owner,'answer',wanted,'at',moment,'title',q.title,'number',q.quote_number);
end $$;

-- What the business writes down itself, and takes back. Only its own, and only what nobody answers from an account.
create or replace function public.quote_business_answer(p_actor uuid,p_quote uuid,p_action text,p_method text default null) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare q quotes;live quote_answers;moment timestamptz;
begin
 if p_action not in('accept','undo') then return jsonb_build_object('ok',false,'reason','not_found');end if;
 select x.* into q from quotes x join professionals p on p.id=x.professional_id join profiles u on u.id=p.profile_id
  where x.id=p_quote and p.profile_id=p_actor and x.deleted_at is null and not coalesce(p.is_banned,false) and not coalesce(u.is_disabled,false) for update of x;
 if not found then return jsonb_build_object('ok',false,'reason','not_found');end if;
 select * into live from quote_answers where quote_id=q.id and undone_at is null;
 moment:=greatest(clock_timestamp(),q.updated_at+interval '1 millisecond');
 if p_action='accept' then
  if live.source='business' and q.status='accepted' then return jsonb_build_object('ok',true,'repeated',true,'at',live.at);end if;
  if q.status<>'sent' then return jsonb_build_object('ok',false,'reason','answered');end if;
  if not quote_is_loose(q) then return jsonb_build_object('ok',false,'reason','account');end if;
  insert into quote_answers(quote_id,answer,source,method,version,snapshot,at) values(q.id,'accepted','business',coalesce(p_method,'other'),to_json(q.updated_at)#>>'{}',quote_answer_snapshot(q),moment);
  update quotes set status='accepted',accepted_at=moment,declined_at=null,updated_at=moment where id=q.id;
  return jsonb_build_object('ok',true,'repeated',false,'at',moment);
 end if;
 if live.id is null and q.status='sent' then return jsonb_build_object('ok',true,'repeated',true);end if;
 if live.source is distinct from 'business' or q.status<>'accepted' then return jsonb_build_object('ok',false,'reason','answered');end if;
 if exists(select 1 from pro_work w where w.user_id=p_actor and w."externalQuoteId"=q.id::text and not coalesce(w.cancelled,false))
  or exists(select 1 from pro_invoice_drafts d where d.user_id=p_actor and(d.quote_origin_key='quote:'||q.id::text or d.source_kind='quote' and d.source_id=q.id::text)) then return jsonb_build_object('ok',false,'reason','in_use');end if;
 update quote_answers set undone_at=moment where id=live.id;
 update quotes set status='sent',accepted_at=null,updated_at=moment where id=q.id;
 return jsonb_build_object('ok',true,'repeated',false);
end $$;

-- What was accepted stays as it was accepted. It costs nothing to a quote that is not.
create or replace function public.quote_accepted_guard() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if exists(select 1 from quote_answers a where a.quote_id=old.id and a.undone_at is null and a.answer='accepted') then raise exception 'Accepted quote content is immutable' using errcode='23514';end if;
 return new;
end $$;
drop trigger if exists quote_accepted_guard on public.quotes;
create trigger quote_accepted_guard before update on public.quotes for each row
 when(old.status='accepted' and(new.items,new.tax_mode,new.subtotal,new.tax_amount,new.total,new.title,new.notes,new.valid_until) is distinct from(old.items,old.tax_mode,old.subtotal,old.tax_amount,old.total,old.title,old.notes,old.valid_until))
 execute function public.quote_accepted_guard();

-- The versions of "Mi negocio" (299).
-- Shares a version by its link: the version, its number and what it replaces are those of 299. No e-mail and no code of access; if there is an e-mail it is
--  only where to send the link. The same saved quote twice keeps its link.
create or replace function public.pro_estimate_link_publish(p_actor uuid,p_estimate uuid,p_revision integer,p_code text,p_email text default null) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare d pro_private_estimates;l pro_estimate_links;pid uuid:=gen_random_uuid();input jsonb;mail text:=nullif(lower(btrim(coalesce(p_email,''))),'');
begin
 if not coalesce(pro_private_work_tools_enabled(p_actor),false) then raise exception 'Forbidden' using errcode='42501';end if;
 if mail is not null and(length(mail)>254 or mail!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'Invalid e-mail' using errcode='22023';end if;
 select * into d from pro_private_estimates where owner_id=p_actor and id=p_estimate for update;
 if not found then raise exception 'Estimate unavailable' using errcode='P0002';end if;
 if d.archived or d.revision is distinct from p_revision then raise exception 'Saved draft changed' using errcode='40001';end if;
 select x.* into l from pro_estimate_links x join pro_private_estimate_publications v on v.id=x.publication_id join pro_private_estimate_publication_states s on s.publication_id=v.id
  where v.owner_id=p_actor and v.estimate_id=p_estimate and v.estimate_revision=p_revision and s.status='awaiting_claim';
 if found then
  if mail is not null then update pro_estimate_links set email=mail where publication_id=l.publication_id;end if;
  return jsonb_build_object('publicationId',l.publication_id,'code',l.public_code,'created',false);
 end if;
 if exists(select 1 from pro_private_estimate_publication_recipients where owner_id=p_actor and estimate_id=p_estimate) then raise exception 'Recipient has an account' using errcode='40001',hint='account';end if;
 -- 299 asks for the hash of a code and an e-mail. Nobody can use these: the invitation goes away in this same transaction.
 input:=jsonb_build_object('action','publish','actionId',gen_random_uuid(),'publicationId',pid,'estimateId',p_estimate,'estimateRevision',p_revision,
  'recipient',jsonb_build_object('kind','claim','email','link@invalid.invalid','codeHash',encode(sha256(convert_to('link:'||pid::text,'UTF8')),'hex')));
 perform pro_private_estimate_publication_mutate(p_actor,input,encode(sha256(convert_to(input::text,'UTF8')),'hex'));
 delete from pro_private_estimate_publication_invites where publication_id=pid;
 insert into pro_estimate_links(publication_id,public_code,email) values(pid,p_code,mail);
 return jsonb_build_object('publicationId',pid,'code',p_code,'created',true);
end $$;

-- What the page of the link shows. Of the business, its name; of the client, only the name that the business wrote.
create or replace function public.pro_estimate_link_read(p_code text) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('publicationId',v.id,'owner',v.owner_id,'version',v.version,'status',s.status,'seen',s.revision::text||'.'||v.content_hash,'createdAt',v.created_at,
  'answeredAt',a.at,'open',coalesce(pro_private_work_tools_enabled(v.owner_id),false) and not coalesce(u.is_disabled,false) and not exists(select 1 from professionals p where p.profile_id=v.owner_id and coalesce(p.is_banned,false)),
  'content',(v.content-'issuer'-'customer')||jsonb_build_object('issuerName',v.content->'issuer'->'issuerName','customerName',v.content->'customer'->'name'))
 from pro_estimate_links l join pro_private_estimate_publications v on v.id=l.publication_id join pro_private_estimate_publication_states s on s.publication_id=v.id join profiles u on u.id=v.owner_id
 left join quote_answers a on a.publication_id=v.id and a.undone_at is null where l.public_code=p_code$$;

create or replace function public.pro_estimate_link_answer(p_code text,p_action text,p_seen text,p_name text default null) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid;v pro_private_estimate_publications;s pro_private_estimate_publication_states;live quote_answers;who text:=quote_answer_name(p_name);guest uuid:=gen_random_uuid();
 wanted text:=case p_action when 'accept' then 'accepted' when 'decline' then 'declined' end;answer jsonb;moment timestamptz;
begin
 select publication_id into pid from pro_estimate_links where public_code=p_code;
 if pid is null or wanted is null then return jsonb_build_object('ok',false,'reason','not_found');end if;
 select * into v from pro_private_estimate_publications where id=pid;
 -- The order of 299: the quote, then the state of its version.
 perform 1 from pro_private_estimates where owner_id=v.owner_id and id=v.estimate_id for update;
 select * into s from pro_private_estimate_publication_states where publication_id=pid for update;
 if s.publication_id is null then return jsonb_build_object('ok',false,'reason','not_found');end if;
 if not coalesce(pro_private_work_tools_enabled(v.owner_id),false) or exists(select 1 from profiles where id=v.owner_id and coalesce(is_disabled,false))
  or exists(select 1 from professionals where profile_id=v.owner_id and coalesce(is_banned,false)) then return jsonb_build_object('ok',false,'reason','unavailable');end if;
 select * into live from quote_answers where publication_id=pid and undone_at is null;
 answer:=jsonb_build_object('ok',true,'repeated',false,'kind','estimate','id',pid,'estimateId',v.estimate_id,'owner',v.owner_id,'answer',wanted,'title',v.content->'title','number',null);
 if live.id is not null and live.answer=wanted and s.status=wanted then return answer||jsonb_build_object('repeated',true,'at',live.at);end if;
 if s.status='withdrawn' then return jsonb_build_object('ok',false,'reason','withdrawn');end if;
 if s.status='superseded' then return jsonb_build_object('ok',false,'reason','changed');end if;
 if s.status<>'awaiting_claim' or s.recipient_id is not null then return jsonb_build_object('ok',false,'reason','answered');end if;
 if(v.content->>'validUntil')::date<quote_today() then return jsonb_build_object('ok',false,'reason','expired');end if;
 if s.revision::text||'.'||v.content_hash is distinct from p_seen then return jsonb_build_object('ok',false,'reason','changed');end if;
 if wanted='accepted' and coalesce(length(who),0) not between 2 and 120 then return jsonb_build_object('ok',false,'reason','name');end if;
 moment:=clock_timestamp();
 insert into quote_answers(publication_id,answer,source,name,version,snapshot,at) values(pid,wanted,'link',case when wanted='accepted' then who end,v.version::text||'.'||v.content_hash,v.content-'issuer'-'customer',moment);
 perform pro_estimate_answer_apply(pid,wanted,guest,moment);
 return answer||jsonb_build_object('at',moment);
end $$;

-- 299 asks for somebody on the other side of an answer. Without an account it is nobody's: an id made for this answer, that is not of any profile.
create or replace function public.pro_estimate_answer_apply(p_publication uuid,p_status text,p_guest uuid,p_at timestamptz) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare n integer;
begin
 update pro_private_estimate_publication_states set status=p_status,recipient_id=p_guest,revision=revision+1 where publication_id=p_publication returning revision into n;
 insert into pro_private_estimate_publication_events values(p_publication,gen_random_uuid(),case p_status when 'accepted' then 'accept' else 'decline' end,n,p_guest,'',p_at);
end $$;

create or replace function public.pro_estimate_business_answer(p_actor uuid,p_publication uuid,p_action text,p_method text default null) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare v pro_private_estimate_publications;s pro_private_estimate_publication_states;live quote_answers;n integer;moment timestamptz;
begin
 if not coalesce(pro_private_work_tools_enabled(p_actor),false) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into v from pro_private_estimate_publications where id=p_publication and owner_id=p_actor;
 if not found or p_action not in('accept','undo') then return jsonb_build_object('ok',false,'reason','not_found');end if;
 perform 1 from pro_private_estimates where owner_id=v.owner_id and id=v.estimate_id for update;
 select * into s from pro_private_estimate_publication_states where publication_id=v.id for update;
 select * into live from quote_answers where publication_id=v.id and undone_at is null;
 moment:=clock_timestamp();
 if p_action='accept' then
  if live.source='business' and s.status='accepted' then return jsonb_build_object('ok',true,'repeated',true,'at',live.at);end if;
  if s.recipient_id is not null and live.id is null then return jsonb_build_object('ok',false,'reason','account');end if;
  if s.status<>'awaiting_claim' then return jsonb_build_object('ok',false,'reason','answered');end if;
  insert into quote_answers(publication_id,answer,source,method,version,snapshot,at) values(v.id,'accepted','business',coalesce(p_method,'other'),v.version::text||'.'||v.content_hash,v.content-'issuer'-'customer',moment);
  perform pro_estimate_answer_apply(v.id,'accepted',gen_random_uuid(),moment);
  return jsonb_build_object('ok',true,'repeated',false,'at',moment);
 end if;
 if live.id is null and s.status='awaiting_claim' then return jsonb_build_object('ok',true,'repeated',true);end if;
 if live.source is distinct from 'business' or s.status<>'accepted' then return jsonb_build_object('ok',false,'reason','answered');end if;
 if exists(select 1 from pro_private_estimate_work_agreements where publication_id=v.id) then return jsonb_build_object('ok',false,'reason','in_use');end if;
 update quote_answers set undone_at=moment where id=live.id;
 update pro_private_estimate_publication_states set status='awaiting_claim',recipient_id=null,revision=revision+1 where publication_id=v.id returning revision into n;
 insert into pro_private_estimate_publication_events values(v.id,gen_random_uuid(),'undo_accept',n,p_actor,'',moment);
 return jsonb_build_object('ok',true,'repeated',false);
end $$;

-- The two notices of 191, if a later list left them out (as 660).
do $$declare def text;
begin
 select pg_get_constraintdef(oid) into def from pg_constraint where conname='notifications_type_check' and conrelid='public.notifications'::regclass;
 if def is null or position('''quote_accepted''' in def)>0 and position('''quote_declined''' in def)>0 then return;end if;
 alter table public.notifications drop constraint notifications_type_check;
 execute 'alter table public.notifications add constraint notifications_type_check check (((' || regexp_replace(def,'^CHECK \((.*)\)$','\1') || ') OR (type = ANY (ARRAY[''quote_accepted''::text, ''quote_declined''::text]))))';
end $$;

do $$declare f record;begin
 alter table public.pro_estimate_links enable row level security;alter table public.quote_answers enable row level security;
 revoke all on public.pro_estimate_links,public.quote_answers from public,anon,authenticated;grant all on public.pro_estimate_links,public.quote_answers to service_role;
 for f in select p.oid::regprocedure signature from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in('quote_today','quote_answer_name','quote_answer_snapshot','quote_is_loose','quote_link_answer','quote_business_answer','quote_accepted_guard','pro_estimate_link_publish','pro_estimate_link_read','pro_estimate_link_answer','pro_estimate_answer_apply','pro_estimate_business_answer') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
