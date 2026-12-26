-- 854 (2026-12-26): the messages that the object of a conversation saved first are saved here in their order, once (docs/infra/mensajes-do.md, section 12).
-- Needs 806 and 840. p_messages: ALL the ones that wait, in order, at most 50: {id, persona, llave, pedido, texto, responde, creado}. Whoever sends the queue always
-- sends it from its beginning, so two of them at once, or one that arrives late, cannot change the order.
--  * One that is already here, by its key or by its identifier, is given back and nothing else happens, also if the conversation was blocked afterwards.
--  * One that cannot be saved is said (`rechazo`) and the next ones go on. An error that says nothing of the message leaves everything as it was.
--  * The hour is the one of the object, never before the last message of the conversation nor in the future.
-- The notice and the push are born in the insert, as always. No table changes, and nobody calls it while MENSAJES_DO_WRITE is off. Service role only.
-- Undo: docs/infra/rollback/854_messages_from_their_object.sql.
begin;
set local lock_timeout='5s';
create function public.save_messages_from_object(p_conversation_id uuid,p_messages jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.direct_conversations;s public.direct_message_sends;m public.direct_messages;x jsonb;quien uuid;cuerpo text;hora timestamptz;otra boolean;no text;antes integer;salida jsonb:='[]';
begin
 if p_conversation_id is null or jsonb_typeof(p_messages) is distinct from 'array' or jsonb_array_length(p_messages) not between 1 and 50 then raise exception 'Invalid messages' using errcode='22023';end if;
 for x in select e.value from jsonb_array_elements(p_messages) with ordinality e(value,n) order by e.n loop
  no:=null;otra:=false;antes:=null;m:=null;
  begin
   -- The same lock as any other send: one at a time in each conversation.
   select * into c from public.direct_conversations where id=p_conversation_id for update;
   if not found then no:='falta';
   else
    quien:=(x->>'persona')::uuid;cuerpo:=btrim(coalesce(x->>'texto',''));
    select * into s from public.direct_message_sends where conversation_id=c.id and sender_id=quien and send_key=(x->>'llave')::uuid;
    if found then
     if s.content<>x->>'pedido' then no:='llave';else otra:=true;select * into m from public.direct_messages where id=s.message_id;end if;
    else
     -- Its key was already forgotten here (two days): the identifier says the same.
     select * into m from public.direct_messages where id=(x->>'id')::uuid and conversation_id=c.id and sender_id=quien;
     otra:=found;
     if otra then null;
     elsif quien is null or quien not in(c.client_id,c.professional_profile_id) then no:='persona';
     elsif c.status<>'open' then no:='cerrada';
     elsif char_length(cuerpo) not between 1 and 2000 then no:='texto';
     else
      hora:=greatest(least((x->>'creado')::timestamptz,clock_timestamp()),c.last_message_at+interval '1 millisecond');
      insert into public.direct_messages(id,conversation_id,sender_id,body,attachment_urls,created_at,reply_to_id)
       values((x->>'id')::uuid,c.id,quien,cuerpo,'[]'::jsonb,hora,(select r.id from public.direct_messages r where r.id=(x->>'responde')::uuid and r.conversation_id=c.id)) returning * into m;
      -- As send_direct_message_atomic (660).
      antes:=case when quien=c.client_id then c.professional_unread_count else c.client_unread_count end;
      update public.direct_conversations d set last_message=m.body,last_message_at=hora,last_sender_id=quien,client_deleted_at=null,professional_deleted_at=null,updated_at=now(),
       professional_archived_at=case when quien=c.client_id then null else d.professional_archived_at end,client_archived_at=case when quien=c.client_id then d.client_archived_at end,
       professional_unread_count=d.professional_unread_count+case when quien=c.client_id then 1 else 0 end,client_unread_count=d.client_unread_count+case when quien=c.client_id then 0 else 1 end
       where d.id=c.id;
      insert into public.direct_message_sends(conversation_id,sender_id,send_key,message_id,content) values(c.id,quien,(x->>'llave')::uuid,m.id,x->>'pedido');
     end if;
    end if;
   end if;
  exception when integrity_constraint_violation or data_exception then no:='dato';
  end;
  -- Not whether the other person read it or hid it: the history says that, with its own rules.
  salida:=salida||jsonb_build_array(case when no is null then jsonb_build_object('id',x->>'id','repetido',otra,'antes',antes,'mensaje',to_jsonb(m)-'read_at'-'hidden_for') else jsonb_build_object('id',x->>'id','rechazo',no) end);
 end loop;
 return salida;
end $$;
revoke all on function public.save_messages_from_object(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_messages_from_object(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
