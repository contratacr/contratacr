-- «Conversaciones por responder» without test conversations (owner 2026-12-31). Nothing existing changes and no
-- conversation is touched: a list of test accounts that only administrators (role + second step) can read or write,
-- and a second version of the queue that leaves out the conversations of those accounts and of administrators.
begin;

create table public.admin_chat_test_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  added_by uuid not null,
  added_at timestamptz not null default now()
);
alter table public.admin_chat_test_accounts enable row level security;
revoke all on public.admin_chat_test_accounts from public, anon, authenticated, service_role;

create function public.admin_chat_test_account(p_user uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_chat_authorized() then raise insufficient_privilege; end if;
  if p_user is null or p_hidden is null then raise invalid_parameter_value; end if;
  if p_hidden then
    insert into admin_chat_test_accounts(user_id, added_by) values (p_user, auth.uid()) on conflict (user_id) do nothing;
  else
    delete from admin_chat_test_accounts where user_id = p_user;
  end if;
end;
$$;

create function public.admin_chat_waiting_v2(p_offset integer default 0, p_side text default 'all', p_hours integer default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  if not public.admin_chat_authorized() then raise insufficient_privilege; end if;
  if p_offset < 0 or p_offset > 100000 or p_side not in ('all','professional','client') or p_hours not in (0,24,48) then
    raise invalid_parameter_value;
  end if;
  with waiting as (
    select c.id, c.client_id, c.professional_profile_id professional_id, cp.full_name client_name, pp.full_name professional_name,
      case when last_msg.sender_id = c.client_id then 'professional' else 'client' end waiting_for,
      first_msg.since, last_msg.created_at last_message_at
    from direct_conversations c
    join profiles cp on cp.id = c.client_id
    join profiles pp on pp.id = c.professional_profile_id
    cross join lateral (
      select m.id,m.sender_id,m.created_at from direct_messages m
      where m.conversation_id = c.id and m.deleted_at is null
      order by m.created_at desc,m.id desc limit 1
    ) last_msg
    cross join lateral (
      select min(m.created_at) since from direct_messages m
      where m.conversation_id = c.id and m.deleted_at is null and m.sender_id = last_msg.sender_id
      and not exists (
        select 1 from direct_messages reply where reply.conversation_id = c.id and reply.deleted_at is null
        and reply.sender_id <> last_msg.sender_id and (reply.created_at,reply.id) > (m.created_at,m.id)
      )
    ) first_msg
    where c.status = 'open' and last_msg.sender_id in (c.client_id,c.professional_profile_id)
      and not coalesce(cp.is_disabled,false) and not coalesce(pp.is_disabled,false)
      and coalesce(cp.role,'') <> 'admin' and coalesce(pp.role,'') <> 'admin'
      and not exists (select 1 from admin_chat_test_accounts t where t.user_id in (c.client_id,c.professional_profile_id))
  ), filtered as (
    select * from waiting where (p_side = 'all' or waiting_for = p_side)
      and since <= now() - make_interval(hours => p_hours)
  )
  select jsonb_build_object('rows', coalesce((select jsonb_agg(to_jsonb(page)) from (
    select * from filtered order by since,id limit 50 offset p_offset
  ) page),'[]'::jsonb), 'total',(select count(*) from filtered),
    'hidden', coalesce((select jsonb_agg(jsonb_build_object('id', t.user_id, 'name', p.full_name) order by t.added_at desc)
      from admin_chat_test_accounts t join profiles p on p.id = t.user_id),'[]'::jsonb),
    'canReview',exists(select 1 from admin_chat_reviewers where user_id = auth.uid())) into result;
  return result;
end;
$$;

revoke all on function public.admin_chat_test_account(uuid,boolean), public.admin_chat_waiting_v2(integer,text,integer) from public,anon;
grant execute on function public.admin_chat_test_account(uuid,boolean), public.admin_chat_waiting_v2(integer,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;

-- Reversa (run by hand; the screen goes back to the previous queue by itself):
--   begin;
--   drop function public.admin_chat_waiting_v2(integer,text,integer);
--   drop function public.admin_chat_test_account(uuid,boolean);
--   drop table public.admin_chat_test_accounts;
--   notify pgrst,'reload schema';
--   commit;
