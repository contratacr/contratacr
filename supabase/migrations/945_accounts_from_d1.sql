-- 945 (2026-12-27): what Supabase needs while the accounts live in D1 and going back is possible (docs/infra/cuentas-d1.md, section 12). Needs no other.
--  * accounts_apply: leaves one account here as D1 has it: its row, ways in, second factors and open sessions. The rules of the data (auth.uid(), the second factor) and
--    everything that hangs from auth.users go on working, and going back finds each person with the password and the session of that moment.
--  * accounts_export: everything that D1 must bring, of one moment.
-- Both are closed: they answer only while accounts_door says so, which only SQL can change. Never called from a browser. No account is changed by this file.
-- Service role only. Undo: docs/infra/rollback/945_accounts_from_d1.sql.
begin;
set local lock_timeout='5s';

do $$ declare t text;begin
 foreach t in array array['auth.users','auth.identities','auth.sessions','auth.refresh_tokens','auth.mfa_factors','auth.mfa_amr_claims'] loop
  if not has_table_privilege(t,'select,insert,update,delete') then
   raise exception 'This project does not let this role write %: nothing was changed and the accounts stay in Supabase',t using errcode='42501';
  end if;
 end loop;
end $$;

-- `until`: open until then. 'apply' stays open as long as D1 leads ('infinity'); 'export', an hour each time.
create table public.accounts_door(k text primary key check(k in('apply','export')),until timestamptz not null default '-infinity');
insert into public.accounts_door(k) values('apply'),('export');
-- The last copy of each account that arrived: an older one never covers it.
create table public.accounts_from_d1(user_id uuid primary key,v bigint not null,at timestamptz not null default now());
alter table public.accounts_door enable row level security;
alter table public.accounts_from_d1 enable row level security;
revoke all on public.accounts_door,public.accounts_from_d1 from public,anon,authenticated,service_role;

create function public.accounts_apply(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare who uuid:=(p->>'id')::uuid;ver bigint:=(p->>'v')::bigint;u jsonb:=p->'person';s jsonb;
begin
 if not exists(select 1 from public.accounts_door where k='apply' and until>now()) then raise exception 'accounts: closed' using errcode='42501';end if;
 if who is null or ver is null then raise exception 'accounts: incomplete' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('accounts:'||who,0));
 if exists(select 1 from public.accounts_from_d1 where user_id=who and v>=ver) then return 'old';end if;
 if jsonb_typeof(u) is distinct from 'object' then
  delete from auth.users where id=who;
 elsif exists(select 1 from auth.users where id=who) then
  update auth.users set email=u->>'email',encrypted_password=coalesce(u->>'password',''),email_confirmed_at=(u->>'confirmed_at')::timestamptz,banned_until=(u->>'banned_until')::timestamptz,
   raw_app_meta_data=u->'app_meta',raw_user_meta_data=u->'user_meta',last_sign_in_at=(u->>'last_sign_in_at')::timestamptz,updated_at=now()
  where id=who and (email,coalesce(encrypted_password,''),email_confirmed_at,banned_until,raw_app_meta_data,raw_user_meta_data,last_sign_in_at)
   is distinct from (u->>'email',coalesce(u->>'password',''),(u->>'confirmed_at')::timestamptz,(u->>'banned_until')::timestamptz,u->'app_meta',u->'user_meta',(u->>'last_sign_in_at')::timestamptz);
 elsif (p->>'new')::boolean then
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,banned_until,raw_app_meta_data,raw_user_meta_data,last_sign_in_at,created_at,updated_at,
   confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,phone_change,phone_change_token,reauthentication_token)
  values('00000000-0000-0000-0000-000000000000',who,'authenticated','authenticated',u->>'email',coalesce(u->>'password',''),(u->>'confirmed_at')::timestamptz,(u->>'banned_until')::timestamptz,
   u->'app_meta',u->'user_meta',(u->>'last_sign_in_at')::timestamptz,(u->>'created_at')::timestamptz,now(),'','','','','','','','');
 else
  -- It was here and it is not: the deletion of the account, which is made here, already took it.
  return 'absent';
 end if;

 if jsonb_typeof(u)='object' then
  delete from auth.identities where user_id=who and id not in(select (i->>'id')::uuid from jsonb_array_elements(p->'identities') i);
  insert into auth.identities(id,user_id,provider,provider_id,identity_data,created_at,updated_at,last_sign_in_at)
   select (i->>'id')::uuid,who,i->>'provider',i->>'provider_id',i->'data',(i->>'created_at')::timestamptz,now(),(i->>'last_sign_in_at')::timestamptz from jsonb_array_elements(p->'identities') i
   on conflict(id) do update set identity_data=excluded.identity_data,last_sign_in_at=excluded.last_sign_in_at,updated_at=now();

  -- Only the ones that are in use travel: one half made here is of an attempt that will not go on.
  delete from auth.mfa_factors where user_id=who and id not in(select (f->>'id')::uuid from jsonb_array_elements(p->'factors') f);
  insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,secret,created_at,updated_at)
   select (f->>'id')::uuid,who,f->>'name','totp','verified',f->>'secret',(f->>'created_at')::timestamptz,now() from jsonb_array_elements(p->'factors') f
   on conflict(id) do update set status='verified',secret=excluded.secret,updated_at=now() where auth.mfa_factors.status<>'verified' or auth.mfa_factors.secret is distinct from excluded.secret;

  delete from auth.sessions where user_id=who and id not in(select (x->>'id')::uuid from jsonb_array_elements(p->'sessions') x);
  for s in select * from jsonb_array_elements(p->'sessions') loop
   insert into auth.sessions(id,user_id,aal,factor_id,created_at,updated_at,not_after) values((s->>'id')::uuid,who,(s->>'aal')::auth.aal_level,(s->>'factor_id')::uuid,(s->>'created_at')::timestamptz,now(),(s->>'not_after')::timestamptz)
    on conflict(id) do update set aal=excluded.aal,factor_id=excluded.factor_id,updated_at=now() where (auth.sessions.aal,auth.sessions.factor_id) is distinct from (excluded.aal,excluded.factor_id);
   delete from auth.mfa_amr_claims where session_id=(s->>'id')::uuid and authentication_method not in(select a->>'method' from jsonb_array_elements(s->'amr') a);
   insert into auth.mfa_amr_claims(id,session_id,created_at,updated_at,authentication_method)
    select gen_random_uuid(),(s->>'id')::uuid,to_timestamp(max((a->>'timestamp')::bigint)),to_timestamp(max((a->>'timestamp')::bigint)),a->>'method' from jsonb_array_elements(s->'amr') a group by a->>'method'
    on conflict(session_id,authentication_method) do nothing;
   -- Null: the key is still the one that was given here.
   if s->>'key' is not null and not exists(select 1 from auth.refresh_tokens where token=s->>'key' and not revoked) then
    update auth.refresh_tokens set revoked=true,updated_at=now() where session_id=(s->>'id')::uuid and not revoked;
    if s->>'before' is not null and not exists(select 1 from auth.refresh_tokens where token=s->>'before') then
     insert into auth.refresh_tokens(instance_id,token,user_id,revoked,created_at,updated_at,session_id) values('00000000-0000-0000-0000-000000000000',s->>'before',who::text,true,now(),now(),(s->>'id')::uuid);
    end if;
    -- `parent`: Supabase also takes the key before the last one, for two tabs that renew at once.
    insert into auth.refresh_tokens(instance_id,token,user_id,revoked,created_at,updated_at,session_id,parent) values('00000000-0000-0000-0000-000000000000',s->>'key',who::text,false,now(),now(),(s->>'id')::uuid,
     coalesce(s->>'before',(select token from auth.refresh_tokens where session_id=(s->>'id')::uuid order by id desc limit 1)));
   end if;
  end loop;
 end if;
 insert into public.accounts_from_d1(user_id,v) values(who,ver) on conflict(user_id) do update set v=excluded.v,at=now();
 return 'ok';
end $$;

create function public.accounts_export() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare j jsonb;
begin
 if not exists(select 1 from public.accounts_door where k='export' and until>now()) then raise exception 'accounts: closed' using errcode='42501';end if;
 select jsonb_build_object(
  'people',(select coalesce(json_agg(r),'[]') from (select u.id,lower(nullif(u.email,'')) email,to_char(u.email_confirmed_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') confirmed_at,nullif(u.encrypted_password,'') "password",to_char(u.banned_until at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') banned_until,coalesce(u.raw_app_meta_data,'{}') app_meta,coalesce(u.raw_user_meta_data,'{}') user_meta,to_char(u.last_sign_in_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') last_sign_in_at,to_char(u.created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,to_char(u.updated_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at from auth.users u where u.deleted_at is null and not u.is_anonymous) r),
  'identities',(select coalesce(json_agg(r),'[]') from (select i.id,i.user_id,i.provider,i.provider_id,lower(i.email) email,i.identity_data "data",to_char(i.created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,to_char(i.last_sign_in_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') last_sign_in_at from auth.identities i join auth.users u on u.id=i.user_id where u.deleted_at is null and not u.is_anonymous) r),
  'factors',(select coalesce(json_agg(r),'[]') from (select f.id,f.user_id,f.friendly_name "name",f.status::text status,f.secret,to_char(f.created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from auth.mfa_factors f join auth.users u on u.id=f.user_id where u.deleted_at is null and not u.is_anonymous and f.factor_type='totp' and f.status='verified') r),
  'sessions',(select coalesce(json_agg(r),'[]') from (select s.id,s.user_id,coalesce(s.aal::text,'aal1') aal,(select coalesce(json_agg(json_build_object('method',c.authentication_method,'timestamp',floor(extract(epoch from c.updated_at))::bigint) order by c.updated_at desc,c.authentication_method),'[]') from auth.mfa_amr_claims c where c.session_id=s.id) amr,s.factor_id,to_char(s.created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,to_char(s.not_after at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') not_after from auth.sessions s join auth.users u on u.id=s.user_id where u.deleted_at is null and not u.is_anonymous and (s.not_after is null or s.not_after>now())) r),
  'old_keys',(select coalesce(json_agg(r),'[]') from (select distinct x.token,x.session_id from (select r.token,r.session_id from auth.refresh_tokens r where not r.revoked union select r.parent,r.session_id from auth.refresh_tokens r where not r.revoked and r.parent<>'') x join auth.sessions s on s.id=x.session_id join auth.users u on u.id=s.user_id where u.deleted_at is null and not u.is_anonymous and (s.not_after is null or s.not_after>now())) r)) into j;
 return j;
end $$;
revoke all on function public.accounts_apply(jsonb),public.accounts_export() from public,anon,authenticated;
grant execute on function public.accounts_apply(jsonb),public.accounts_export() to service_role;
notify pgrst,'reload schema';
commit;
