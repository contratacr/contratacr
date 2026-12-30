-- 954: what each person closed or used among the suggestions of the home of «Mi negocio» (src/lib/pro/home-guide.ts).
-- Without this table everything works and the browser keeps it; with it, it follows the person to another device.
-- Only the service role reads and writes it (/api/pro/home-guide). Deleting an account or a business deletes its rows.
begin;
create table if not exists public.pro_home_memory(
 owner_id uuid not null references public.profiles(id) on delete cascade,
 person_id uuid not null references public.profiles(id) on delete cascade,
 memory jsonb not null default '{"kinds":{},"hidden":{}}'::jsonb check(jsonb_typeof(memory)='object' and pg_column_size(memory)<=32768),
 updated_at timestamptz not null default now(),
 primary key(owner_id,person_id)
);
create index if not exists pro_home_memory_person on public.pro_home_memory(person_id);
alter table public.pro_home_memory enable row level security;
revoke all on public.pro_home_memory from public,anon,authenticated;
grant select,insert,update,delete on public.pro_home_memory to service_role;
notify pgrst,'reload schema';
commit;
