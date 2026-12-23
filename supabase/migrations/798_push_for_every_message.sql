-- Todo mensaje llega al teléfono.
--
-- 1. Un segundo mensaje, con el primero aún sin leer, solo actualizaba el aviso
--    de la campana. La cola del teléfono nace al INSERTAR un aviso, así que los
--    siguientes mensajes de esa conversación quedaban en silencio.
-- 2. Los mensajes y pedidos de cotización a un negocio se guardaban marcados
--    para no enviarse al teléfono: el negocio no se enteraba.
--
-- Mismas funciones de la 660 y la 581 con esos únicos cambios.
begin;

create or replace function public.notify_direct_message_recipient()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_conversation public.direct_conversations%rowtype;
  v_receiver_id uuid;
  v_resumen text;
  v_pendiente uuid;
begin
  if new.card is not null and new.card->>'type' = 'job_application' then
    return new;
  end if;

  select * into v_conversation
  from public.direct_conversations
  where id = new.conversation_id;

  if not found then
    return new;
  end if;

  v_receiver_id := case
    when new.sender_id = v_conversation.client_id then v_conversation.professional_profile_id
    else v_conversation.client_id
  end;

  v_resumen := case
    when char_length(new.body) > 96 then left(new.body, 96) || '...'
    else new.body
  end;

  select n.id into v_pendiente
  from public.notifications as n
  where n.user_id = v_receiver_id
    and n.type = 'direct_message'
    and n.read = false
    and n.data->>'conversation_id' = new.conversation_id::text
  order by n.created_at desc
  limit 1;

  if v_pendiente is not null then
    update public.notifications
    set message = v_resumen,
        created_at = now()
    where id = v_pendiente;
    -- La campana conserva un solo aviso por conversación, pero cada mensaje
    -- vuelve a la cola del teléfono. Lo que se está enviando en este instante
    -- no se toca: ese envío ya lleva el aviso.
    delete from public.notification_push_outbox
    where notification_id = v_pendiente and status <> 'processing';
    insert into public.notification_push_outbox (notification_id, user_id)
    values (v_pendiente, v_receiver_id)
    on conflict (notification_id) do nothing;
    return new;
  end if;

  insert into public.notifications (user_id, type, title, message, data)
  values (
    v_receiver_id,
    'direct_message',
    'Nuevo mensaje',
    v_resumen,
    jsonb_build_object(
      'link', '/es/mensajes?conversation=' || new.conversation_id,
      'conversation_id', new.conversation_id,
      'booking_id', v_conversation.booking_id,
      'project_id', v_conversation.project_id
    )
  );

  return new;
end;
$$;

create or replace function public.dir_place_thread_notify(p_thread uuid,p_to text,p_type text) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare th public.dir_place_threads;pl public.dir_places;
begin
 select * into th from public.dir_place_threads where id=p_thread;
 select * into pl from public.dir_places where id=th.place_id;
 if p_to='business' then
  insert into public.notifications(user_id,type,title,message,data)
  select m.user_id,p_type,case p_type when 'dir_quote_received' then 'Nueva solicitud de cotización' else 'Nuevo mensaje de un cliente' end,
   case p_type when 'dir_quote_received' then format('"%s" recibió una solicitud de cotización.',pl.name) else format('"%s" recibió un mensaje.',pl.name) end,
   jsonb_build_object('link','/dashboard/negocio/mensajes?conversacion='||th.id,'thread_id',th.id,'place_name',pl.name,'place_slug',pl.slug,'audience','business')
  from public.dir_place_managers m join public.profiles pr on pr.id=m.user_id
  where m.place_id=th.place_id and m.status='active' and m.user_id<>th.customer_id;
 else
  insert into public.notifications(user_id,type,title,message,data)
  values(th.customer_id,'dir_message_received','Nuevo mensaje de un negocio',format('"%s" le respondió.',pl.name),
   jsonb_build_object('link','/mis-mensajes?conversacion='||th.id,'thread_id',th.id,'place_name',pl.name,'place_slug',pl.slug,'audience','customer'));
 end if;
end $$;

commit;
