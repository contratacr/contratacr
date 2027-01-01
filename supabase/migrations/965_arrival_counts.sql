-- Anonymous arrivals by tagged link: how many per Costa Rica day, utm_source, utm_campaign and utm_content (the ad).
-- Nothing about the person is kept. Only the server writes (record_arrival) and reads. Undo: docs/infra/rollback/965_arrival_counts.sql.
begin;
set local lock_timeout='5s';
create table if not exists public.arrival_counts(
  day date not null,
  source text not null check(char_length(source) between 1 and 40),
  campaign text not null default '' check(char_length(campaign)<=60),
  content text not null default '' check(char_length(content)<=60),
  arrivals integer not null default 1 check(arrivals>0),
  primary key(day,source,campaign,content)
);
alter table public.arrival_counts enable row level security;
revoke all on public.arrival_counts from public,anon,authenticated,service_role;
grant select on public.arrival_counts to service_role;

-- Bounds against abuse: at most 200 different links a day (the rest add up to "otros") and 100000 arrivals in each.
create or replace function public.record_arrival(p_source text,p_campaign text,p_content text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  d date:=(now() at time zone 'America/Costa_Rica')::date;
  s text:=left(regexp_replace(lower(btrim(coalesce(p_source,''))),'[^a-z0-9._-]','_','g'),40);
  c text:=left(regexp_replace(lower(btrim(coalesce(p_campaign,''))),'[^a-z0-9._-]','_','g'),60);
  k text:=left(regexp_replace(lower(btrim(coalesce(p_content,''))),'[^a-z0-9._-]','_','g'),60);
begin
  if s='' then return;end if;
  update public.arrival_counts set arrivals=least(arrivals+1,100000) where day=d and source=s and campaign=c and content=k;
  if found then return;end if;
  perform pg_advisory_xact_lock(hashtext('arrival_counts'));
  if not exists(select 1 from public.arrival_counts where day=d and source=s and campaign=c and content=k)
     and (select count(*) from public.arrival_counts where day=d)>=200 then
    s:='otros';c:='otros';k:='otros';
  end if;
  insert into public.arrival_counts(day,source,campaign,content) values(d,s,c,k)
  on conflict(day,source,campaign,content) do update set arrivals=least(public.arrival_counts.arrivals+1,100000);
end $$;
revoke all on function public.record_arrival(text,text,text) from public,anon,authenticated;
grant execute on function public.record_arrival(text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
