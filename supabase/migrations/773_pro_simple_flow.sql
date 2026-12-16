-- 773: «Administrar mi negocio» sencillo (owner 2026-12-16, Jobber as flow benchmark). Additive, idempotent, test-safe.
--  * pro_business_prefs: per-business «Modo sencillo», editable WhatsApp templates and the job-tracking statuses.
--  * pro_client_activity: the client-level log (WhatsApp messages sent from a record, review requests). The 6-month
--    review throttle reads the last 'review_request' of a client here.
--  * pro_client_timeline_sources: read-only feed sources of one client, keyset-filtered per source; the API merges them.
--  * pro_work_tracking + pro_work_tracking_events: the public, unguessable tracking link of a job and its status history.
--  * pro_work_tracking_public: what the public page may show (business-allowed fields, client first name only).
-- Service role only (the routes check the session and Pro access); nothing is deleted or rewritten.
begin;

create table if not exists public.pro_business_prefs(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 simple_mode boolean not null default true,
 whatsapp_templates jsonb not null default '{}'::jsonb check(jsonb_typeof(whatsapp_templates)='object' and length(whatsapp_templates::text)<=20000),
 tracking_statuses jsonb check(tracking_statuses is null or (jsonb_typeof(tracking_statuses)='array' and jsonb_array_length(tracking_statuses) between 2 and 12)),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table public.pro_business_prefs enable row level security;
revoke all on public.pro_business_prefs from public,anon,authenticated;
grant select,insert,update on public.pro_business_prefs to service_role;

create table if not exists public.pro_client_activity(
 user_id uuid not null,
 id uuid not null default gen_random_uuid(),
 client_id text not null,
 work_id text,
 kind text not null check(kind in('whatsapp','review_request')),
 template text not null check(length(template) between 1 and 40),
 body text not null check(length(body) between 1 and 4000),
 created_at timestamptz not null default now(),
 primary key(user_id,id),
 foreign key(user_id,client_id) references public.pro_clients(user_id,id) on delete cascade
);
create index if not exists pro_client_activity_client_idx on public.pro_client_activity(user_id,client_id,created_at desc);
alter table public.pro_client_activity enable row level security;
revoke all on public.pro_client_activity from public,anon,authenticated;
grant select,insert on public.pro_client_activity to service_role;

create table if not exists public.pro_work_tracking(
 user_id uuid not null,
 work_id text not null,
 token text not null unique check(token ~ '^[A-Za-z0-9_-]{43}$'),
 status text not null check(length(status) between 1 and 60),
 description text not null default '' check(length(description)<=1000),
 promised_on date,
 show_balance boolean not null default false,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(user_id,work_id),
 foreign key(user_id,work_id) references public.pro_work(user_id,id) on delete cascade
);
alter table public.pro_work_tracking enable row level security;
revoke all on public.pro_work_tracking from public,anon,authenticated;
grant select,insert,update on public.pro_work_tracking to service_role;

create table if not exists public.pro_work_tracking_events(
 user_id uuid not null,
 work_id text not null,
 id uuid not null default gen_random_uuid(),
 status text not null check(length(status) between 1 and 60),
 note text not null default '' check(length(note)<=500),
 created_at timestamptz not null default now(),
 primary key(user_id,id),
 foreign key(user_id,work_id) references public.pro_work_tracking(user_id,work_id) on delete cascade
);
create index if not exists pro_work_tracking_events_work_idx on public.pro_work_tracking_events(user_id,work_id,created_at desc);
alter table public.pro_work_tracking_events enable row level security;
revoke all on public.pro_work_tracking_events from public,anon,authenticated;
grant select,insert on public.pro_work_tracking_events to service_role;

-- Balance of a job for the tracking card and the public page; null when the account cannot be read.
create or replace function public.pro_work_tracking_balance(p_user uuid,p_work text) returns bigint
language plpgsql stable security invoker set search_path=public,pg_temp as $$
begin
 return greatest(coalesce((public.pro_work_account(p_user,p_work)->>'customerBalanceCents')::bigint,0),0);
exception when others then return null;
end $$;

-- Client feed sources. Each list is already filtered by the cursor (at desc, key asc) and limited to p_limit+1 rows;
-- src/lib/pro/field-flow.ts mergeTimeline() merges them and cuts the page.
create or replace function public.pro_client_timeline_sources(p_user uuid,p_client text,p_after_at text default null,p_after_key text default null,p_limit integer default 20)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 with rows as (
  select 'work:'||w.id as key,'work'::text as kind,w.id,w.service as title,case when w.cancelled then 'cancelled' else w.stage end as status,
   coalesce(to_char(pro_instant(w.start) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'') as at,null::numeric as total,null::text as body
  from pro_work w where w.user_id=p_user and w."clientId"=p_client
  union all
  select 'standard:'||q.id::text,'quote',q.id::text,coalesce(q.title,''),q.status,to_char(q.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),q.total,null
  from pro_quote_links l join quotes q on q.id::text=l."quoteId" join professionals p on p.id=q.professional_id and p.profile_id=p_user
  where l.user_id=p_user and l."clientId"=p_client and q.deleted_at is null
  union all
  select 'legacy:'||q.id,'quote',q.id,q.title,q.status,'',null,null from pro_legacy_quotes q where q.user_id=p_user and q."clientId"=p_client
  union all
  select 'note:'||n.id::text,n.kind,n.work_id,w.service,coalesce(n.direction,''),to_char(n.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),null,coalesce(n.body,n.contact,'')
  from pro_project_notes n join pro_work w on w.user_id=n.owner_id and w.id=n.work_id
  where n.owner_id=p_user and w."clientId"=p_client and n.archived_at is null
  union all
  select 'invoice:'||d.id::text,'invoice',d.id::text,d.title,d.status,to_char(d.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),d.total_cents/100.0,null
  from pro_invoice_drafts d where d.user_id=p_user and d.client_id=p_client
  union all
  select 'payment:'||e.id::text,'payment',e.work_id,e.label,'paid',to_char(e.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),e.amount_cents/100.0,null
  from pro_client_entries e where e.user_id=p_user and e.client_id=p_client and e.kind='payment'
   and not exists(select 1 from pro_client_entries r where r.user_id=e.user_id and r.reversal_id=e.id and r.kind='payment_void')
  union all
  select 'invoice_payment:'||ip.id::text,'payment',ip.id::text,ip.reference,'paid',to_char(ip.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),ip.amount_cents/100.0,null
  from pro_invoice_payments ip where ip.user_id=p_user and ip.client_id=p_client and ip.entry_id is null
  union all
  select 'activity:'||a.id::text,a.kind,a.id::text,a.template,'sent',to_char(a.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),null,a.body
  from pro_client_activity a where a.user_id=p_user and a.client_id=p_client
 ), filtered as (
  select r.*,split_part(r.key,':',1) as source,row_number() over(partition by split_part(r.key,':',1) order by r.at desc,r.key) as n
  from rows r where p_after_at is null or r.at<p_after_at or (r.at=p_after_at and r.key>p_after_key)
 )
 select coalesce(jsonb_object_agg(source,items),'{}'::jsonb) from (
  select source,jsonb_agg(to_jsonb(f)-'n'-'source' order by at desc,key) as items from filtered f where n<=least(greatest(p_limit,1),50)+1 group by source
 ) s;
$$;

create or replace function public.pro_work_tracking_public(p_token text) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare t public.pro_work_tracking;w record;c record;p record;
begin
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return null;end if;
 select * into t from public.pro_work_tracking where token=p_token and revoked_at is null;
 if not found then return null;end if;
 select id,service,"clientId",start,created_at into w from public.pro_work where user_id=t.user_id and id=t.work_id;
 if not found then return null;end if;
 select name into c from public.pro_clients where user_id=t.user_id and id=w."clientId";
 select pr.business_name,pr.whatsapp,pr.slug,pf.full_name,pf.avatar_url into p
  from public.profiles pf left join public.professionals pr on pr.profile_id=pf.id where pf.id=t.user_id limit 1;
 return jsonb_build_object(
  'business',coalesce(nullif(btrim(p.business_name),''),nullif(btrim(p.full_name),''),'ContrataCR'),
  'logo',p.avatar_url,'whatsapp',p.whatsapp,'slug',p.slug,
  'clientFirstName',split_part(btrim(coalesce(c.name,'')),' ',1),
  'service',w.service,'status',t.status,'description',t.description,
  'receivedAt',to_char(t.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'promisedOn',t.promised_on,
  'balanceCents',case when t.show_balance then public.pro_work_tracking_balance(t.user_id,t.work_id) end,
  'events',coalesce((select jsonb_agg(jsonb_build_object('status',e.status,'note',e.note,'at',to_char(e.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')) order by e.created_at desc)
   from (select * from public.pro_work_tracking_events where user_id=t.user_id and work_id=t.work_id and created_at>=t.created_at order by created_at desc limit 50) e),'[]'::jsonb));
end $$;

revoke all on function public.pro_work_tracking_balance(uuid,text),public.pro_client_timeline_sources(uuid,text,text,text,integer),public.pro_work_tracking_public(text) from public,anon,authenticated;
grant execute on function public.pro_work_tracking_balance(uuid,text),public.pro_client_timeline_sources(uuid,text,text,text,integer),public.pro_work_tracking_public(text) to service_role;
notify pgrst,'reload schema';
commit;
