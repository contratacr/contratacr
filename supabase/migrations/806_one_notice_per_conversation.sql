-- 806 (2026-12-24): every chat has ONE entry in Notificaciones, with who wrote and what they wrote.
--
-- 1. The notice of a new message said "Nuevo mensaje" without the sender. It now carries the public name of the sender
--    (the business name when there is one) as the title, the text as the message, and the profile it came from, so the
--    phone and Notificaciones can show the same thing and the photo.
-- 2. One entry per conversation: a new message updates the unread entry, or replaces the one already read. It is marked
--    read when that person reads the chat and disappears when they delete the conversation. Same for the conversations
--    with a business (dir_place_threads).
-- 3. A second message that arrived while the first push was being sent never reached the phone: the queue allowed one
--    row per notice. It now takes the new one too.
--
-- Order: apply BEFORE publishing the application that lists the messages in Notificaciones. The previous application
-- works with it (it keeps leaving direct_message out of the list). Idempotent.
-- Undo: docs/infra/rollback/806_one_notice_per_conversation.sql
begin;
set local lock_timeout = '5s';

-- The queue: several rows per notice are possible, the unique index becomes a plain one. The trigger that fills it
-- must stop naming that index first.
create or replace function public.capture_notification_push_outbox()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_silent boolean := lower(coalesce(new.data ->> 'push_suppressed', 'false')) in ('true', '1', 'yes', 'on');
begin
  insert into public.notification_push_outbox (notification_id, user_id, status, completed_at)
  values (new.id, new.user_id, case when v_silent then 'suppressed' else 'pending' end, case when v_silent then now() end);
  return new;
end;
$$;
revoke all on function public.capture_notification_push_outbox() from public, anon, authenticated;
grant execute on function public.capture_notification_push_outbox() to service_role;

create index if not exists notification_push_outbox_notification_idx on public.notification_push_outbox (notification_id);
drop index if exists public.notification_push_outbox_notification_uidx;

-- The name the other person already sees in the chat: the business, or the person when there is no business name.
create or replace function public.direct_chat_public_name(p_profile uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(btrim(p.business_name), '') from public.professionals p where p.profile_id = p_profile limit 1),
    (select nullif(btrim(f.full_name), '') from public.profiles f where f.id = p_profile))
$$;
revoke all on function public.direct_chat_public_name(uuid) from public, anon, authenticated;
grant execute on function public.direct_chat_public_name(uuid) to service_role;

-- A business name is shown as written; the name of a person is shortened to name and surname by the application.
create or replace function public.direct_chat_is_business(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.professionals p where p.profile_id = p_profile and btrim(coalesce(p.business_name, '')) <> '')
$$;
revoke all on function public.direct_chat_is_business(uuid) from public, anon, authenticated;
grant execute on function public.direct_chat_is_business(uuid) to service_role;

create or replace function public.notify_direct_message_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation public.direct_conversations%rowtype;
  v_receiver_id uuid;
  v_text text := btrim(coalesce(new.body, ''));
  v_files integer := 0;
  v_name text;
  v_data jsonb;
  v_pendiente uuid;
begin
  -- A job application card has its own notice ("Nueva postulación").
  if new.card is not null and new.card->>'type' = 'job_application' then
    return new;
  end if;

  -- Same order as send_direct_message_atomic (conversation, then its notice), so two messages at once wait for each other.
  select * into v_conversation from public.direct_conversations where id = new.conversation_id for no key update;
  if not found then
    return new;
  end if;

  v_receiver_id := case
    when new.sender_id = v_conversation.client_id then v_conversation.professional_profile_id
    else v_conversation.client_id
  end;

  if v_text = '' then
    if jsonb_typeof(new.attachment_urls) = 'array' then v_files := jsonb_array_length(new.attachment_urls); end if;
    v_text := case
      when v_files > 0 and not exists (select 1 from jsonb_array_elements(new.attachment_urls) a where coalesce(a->>'type', '') not like 'image/%')
        then case when v_files = 1 then 'Foto' else v_files || ' fotos' end
      when v_files > 1 then v_files || ' archivos'
      else 'Archivo'
    end;
  elsif char_length(v_text) > 240 then
    v_text := rtrim(left(v_text, 240)) || '…';
  end if;

  v_name := public.direct_chat_public_name(new.sender_id);
  v_data := jsonb_strip_nulls(jsonb_build_object(
    'link', '/mensajes?conversation=' || new.conversation_id,
    'conversation_id', new.conversation_id,
    'actor_profile_id', new.sender_id,
    'sender_name', v_name,
    'sender_business', case when public.direct_chat_is_business(new.sender_id) then true end));

  select n.id into v_pendiente
  from public.notifications n
  where n.user_id = v_receiver_id
    and n.type = 'direct_message'
    and n.read = false
    and n.data->>'conversation_id' = new.conversation_id::text
  order by n.created_at desc
  limit 1;

  if v_pendiente is not null then
    update public.notifications
    set title = coalesce(v_name, 'Nuevo mensaje'), message = v_text, data = v_data, created_at = now()
    where id = v_pendiente;
    -- Every message goes back to the phone queue. The row being sent at this moment is left alone: that push carries
    -- the previous text, so the new one gets its own row.
    delete from public.notification_push_outbox where notification_id = v_pendiente and status <> 'processing';
    insert into public.notification_push_outbox (notification_id, user_id) values (v_pendiente, v_receiver_id);
    return new;
  end if;

  delete from public.notifications n
  where n.user_id = v_receiver_id and n.type = 'direct_message' and n.data->>'conversation_id' = new.conversation_id::text;
  insert into public.notifications (user_id, type, title, message, data)
  values (v_receiver_id, 'direct_message', coalesce(v_name, 'Nuevo mensaje'), v_text, v_data);
  return new;
end;
$$;
revoke all on function public.notify_direct_message_recipient() from public, anon, authenticated;

-- Reading the chat reads its notice; deleting the conversation takes the notice away.
create or replace function public.sync_direct_message_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.client_deleted_at is not null and old.client_deleted_at is null then
    delete from public.notifications n where n.user_id = new.client_id and n.type = 'direct_message' and n.data->>'conversation_id' = new.id::text;
  elsif new.client_unread_count = 0 and old.client_unread_count > 0 then
    update public.notifications n set read = true
    where n.user_id = new.client_id and n.type = 'direct_message' and n.read = false and n.data->>'conversation_id' = new.id::text;
  end if;
  if new.professional_deleted_at is not null and old.professional_deleted_at is null then
    delete from public.notifications n where n.user_id = new.professional_profile_id and n.type = 'direct_message' and n.data->>'conversation_id' = new.id::text;
  elsif new.professional_unread_count = 0 and old.professional_unread_count > 0 then
    update public.notifications n set read = true
    where n.user_id = new.professional_profile_id and n.type = 'direct_message' and n.read = false and n.data->>'conversation_id' = new.id::text;
  end if;
  return null;
end;
$$;
revoke all on function public.sync_direct_message_notice() from public, anon, authenticated;

drop trigger if exists trg_sync_direct_message_notice on public.direct_conversations;
create trigger trg_sync_direct_message_notice
  after update of client_unread_count, professional_unread_count, client_deleted_at, professional_deleted_at on public.direct_conversations
  for each row
  when ((new.client_unread_count = 0 and old.client_unread_count > 0)
     or (new.professional_unread_count = 0 and old.professional_unread_count > 0)
     or (new.client_deleted_at is not null and old.client_deleted_at is null)
     or (new.professional_deleted_at is not null and old.professional_deleted_at is null))
  execute function public.sync_direct_message_notice();

-- Conversations with a business (directory). They exist only where migration 581 was applied.
do $dir$
begin
  if to_regclass('public.dir_place_threads') is null then return; end if;

  execute $f$
create or replace function public.dir_place_thread_notify(p_thread uuid, p_to text, p_type text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  th public.dir_place_threads;
  pl public.dir_places;
  v_text text;
  v_name text;
  v_data jsonb;
  v_user uuid;
  v_pendiente uuid;
begin
  select * into th from public.dir_place_threads where id = p_thread for no key update;
  select * into pl from public.dir_places where id = th.place_id;
  select btrim(m.body) into v_text from public.dir_place_thread_messages m where m.thread_id = p_thread order by m.created_at desc limit 1;
  v_text := coalesce(nullif(v_text, ''), 'Mensaje');
  if char_length(v_text) > 240 then v_text := rtrim(left(v_text, 240)) || '…'; end if;
  -- The business sees the first name only, as in its list of conversations.
  v_name := case when p_to = 'business'
    then coalesce((select nullif(btrim(split_part(f.full_name, ' ', 1)), '') from public.profiles f where f.id = th.customer_id), 'Cliente')
    else pl.name end;
  v_data := jsonb_build_object(
    'link', case when p_to = 'business' then '/dashboard/negocio/mensajes?conversacion=' else '/mis-mensajes?conversacion=' end || th.id,
    'thread_id', th.id, 'place_name', pl.name, 'place_slug', pl.slug,
    'audience', case when p_to = 'business' then 'business' else 'customer' end, 'sender_name', v_name)
    || case when p_to = 'business' then jsonb_build_object('actor_profile_id', th.customer_id) else '{}'::jsonb end;

  for v_user in
    select m.user_id from public.dir_place_managers m join public.profiles pr on pr.id = m.user_id
    where p_to = 'business' and m.place_id = th.place_id and m.status = 'active' and m.user_id <> th.customer_id
    union
    select th.customer_id where p_to <> 'business'
  loop
    select n.id into v_pendiente from public.notifications n
    where n.user_id = v_user and n.type in ('dir_message_received', 'dir_quote_received') and n.read = false and n.data->>'thread_id' = th.id::text
    order by n.created_at desc limit 1;
    if v_pendiente is not null then
      update public.notifications set type = p_type, title = v_name, message = v_text, data = v_data, created_at = now() where id = v_pendiente;
      delete from public.notification_push_outbox where notification_id = v_pendiente and status <> 'processing';
      insert into public.notification_push_outbox (notification_id, user_id) values (v_pendiente, v_user);
    else
      delete from public.notifications n
      where n.user_id = v_user and n.type in ('dir_message_received', 'dir_quote_received') and n.data->>'thread_id' = th.id::text;
      insert into public.notifications (user_id, type, title, message, data) values (v_user, p_type, v_name, v_text, v_data);
    end if;
  end loop;
end $$
  $f$;
  execute 'revoke all on function public.dir_place_thread_notify(uuid, text, text) from public, anon, authenticated';
  execute 'grant execute on function public.dir_place_thread_notify(uuid, text, text) to service_role';

  execute $f$
create or replace function public.sync_dir_thread_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.customer_read_at is distinct from old.customer_read_at then
    update public.notifications n set read = true
    where n.user_id = new.customer_id and n.read = false and n.type in ('dir_message_received', 'dir_quote_received') and n.data->>'thread_id' = new.id::text;
  end if;
  if new.business_read_at is distinct from old.business_read_at then
    update public.notifications n set read = true
    where n.user_id in (select m.user_id from public.dir_place_managers m where m.place_id = new.place_id)
      and n.user_id <> new.customer_id and n.read = false
      and n.type in ('dir_message_received', 'dir_quote_received') and n.data->>'thread_id' = new.id::text;
  end if;
  return null;
end $$
  $f$;
  execute 'revoke all on function public.sync_dir_thread_notice() from public, anon, authenticated';
  execute 'drop trigger if exists trg_sync_dir_thread_notice on public.dir_place_threads';
  execute 'create trigger trg_sync_dir_thread_notice after update of customer_read_at, business_read_at on public.dir_place_threads for each row
    when (new.customer_read_at is distinct from old.customer_read_at or new.business_read_at is distinct from old.business_read_at)
    execute function public.sync_dir_thread_notice()';
end
$dir$;

-- What is already stored: the newest entry of each conversation stays, with its sender, and read when the chat is read.
delete from public.notifications n
using public.notifications newer
where n.type = 'direct_message' and newer.type = 'direct_message' and n.user_id = newer.user_id
  and n.data->>'conversation_id' = newer.data->>'conversation_id'
  and (newer.created_at, newer.id) > (n.created_at, n.id);

update public.notifications n
set title = coalesce(s.name, 'Nuevo mensaje'),
    data = n.data || jsonb_strip_nulls(jsonb_build_object('link', '/mensajes?conversation=' || s.id, 'actor_profile_id', s.sender, 'sender_name', s.name,
      'sender_business', case when public.direct_chat_is_business(s.sender) then true end)),
    read = n.read or s.unread = 0
from (
  select c.id, side.receiver, side.sender, side.unread, public.direct_chat_public_name(side.sender) as name
  from public.direct_conversations c
  cross join lateral (values (c.client_id, c.professional_profile_id, c.client_unread_count),
                             (c.professional_profile_id, c.client_id, c.professional_unread_count)) side(receiver, sender, unread)
) s
where n.type = 'direct_message' and n.user_id = s.receiver and n.data->>'conversation_id' = s.id::text
  and n.data->>'sender_name' is null;

commit;
notify pgrst, 'reload schema';
