-- 907 (2026-12-26): what the object of a conversation saved first is not only text any more (docs/infra/mensajes-do.md, section 13). Needs 776, 806 and 854.
-- The same function as 854, with the same rules, and besides:
--  * a message may carry photos or a voice note (`datos`: {archivos} or {voz}). A file has to be in the folder of this conversation and of whoever writes.
--  * `tipo` says when it is not a message: editar, eliminar, ocultar, leido, marcar, archivar, borrar or bloquear. Here is where it is decided whether that person may.
--  * a change counts once: the hour of the last one that was applied is kept, so a queue that arrives late does not undo what came after.
--  * a message with `anulado` was waiting when somebody blocked: it is only said whether it was already here.
--  * the message of an account with a restriction (261) is said as refused, and what the other person wrote goes on.
-- The site calls it with messages of text only until `files` and `changes` say otherwise in D1 (0046). Service role only. Undo: docs/infra/rollback/907_*.sql.
begin;
set local lock_timeout='5s';
create table public.direct_conversation_queue(
 conversation_id uuid primary key references public.direct_conversations(id) on delete cascade,
 applied_at timestamptz not null
);
alter table public.direct_conversation_queue enable row level security;
revoke all on public.direct_conversation_queue from public,anon,authenticated;
grant select,insert,update,delete on public.direct_conversation_queue to service_role;

create or replace function public.save_messages_from_object(p_conversation_id uuid,p_messages jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.direct_conversations;s public.direct_message_sends;m public.direct_messages;x jsonb;d jsonb;que text;quien uuid;cliente boolean;cuerpo text;archivos jsonb;voz text;pedida timestamptz;hora timestamptz;
 hasta timestamptz;quedan integer;otra boolean;no text;antes integer;salida jsonb:='[]';
begin
 if p_conversation_id is null or jsonb_typeof(p_messages) is distinct from 'array' or jsonb_array_length(p_messages) not between 1 and 50 then raise exception 'Invalid messages' using errcode='22023';end if;
 for x in select e.value from jsonb_array_elements(p_messages) with ordinality e(value,n) order by e.n loop
  no:=null;otra:=false;antes:=null;m:=null;que:=coalesce(x->>'tipo','mensaje');d:=case when jsonb_typeof(x->'datos')='object' then x->'datos' else '{}' end;
  begin
   -- The same lock as any other send: one at a time in each conversation.
   select * into c from public.direct_conversations where id=p_conversation_id for update;
   if not found then no:='falta';
   else
    quien:=(x->>'persona')::uuid;cliente:=quien=c.client_id;cuerpo:=btrim(coalesce(x->>'texto',''));pedida:=(x->>'creado')::timestamptz;
    if que='mensaje' then
     select * into s from public.direct_message_sends where conversation_id=c.id and sender_id=quien and send_key=(x->>'llave')::uuid;
     if found then
      if s.content<>x->>'pedido' then no:='llave';else otra:=true;select * into m from public.direct_messages where id=s.message_id;end if;
     else
      -- Its key was already forgotten here (two days): the identifier says the same.
      select * into m from public.direct_messages where id=(x->>'id')::uuid and conversation_id=c.id and sender_id=quien;
      otra:=found;archivos:=coalesce(d->'archivos','[]');voz:=d->'voz'->>'key';
      if otra then null;
      elsif quien is null or quien not in(c.client_id,c.professional_profile_id) then no:='persona';
      elsif c.status<>'open' or x->'anulado'='true' then no:='cerrada';
      elsif char_length(cuerpo)>2000 or (cuerpo='' and archivos='[]') then no:='texto';
      elsif jsonb_typeof(archivos)<>'array' or jsonb_array_length(archivos)>3 or (voz is not null and archivos<>'[]') then no:='dato';
      elsif exists(select 1 from jsonb_array_elements(archivos) a where not coalesce(starts_with(a.value->>'path',c.id||'/'||quien||'/'),false) or a.value->>'path' like '%..%')
       or voz !~ ('/mensajes-voz/'||c.id||'/[0-9a-f-]{36}\.(webm|ogg|m4a)$') then no:='archivo';
      else
       hora:=greatest(least(pedida,clock_timestamp()),c.last_message_at+interval '1 millisecond');
       insert into public.direct_messages(id,conversation_id,sender_id,body,attachment_urls,created_at,reply_to_id,message_type,voice_key,voice_duration_ms)
        values((x->>'id')::uuid,c.id,quien,cuerpo,archivos,hora,(select r.id from public.direct_messages r where r.id=(x->>'responde')::uuid and r.conversation_id=c.id),
         case when voz is null then 'texto' else 'voz' end,voz,case when voz is not null then (d->'voz'->>'durationMs')::integer end) returning * into m;
       -- As send_direct_message_atomic (660).
       antes:=case when cliente then c.professional_unread_count else c.client_unread_count end;
       update public.direct_conversations v set last_message=case when m.body='' then 'Archivo adjunto' else m.body end,last_message_at=hora,last_sender_id=quien,client_deleted_at=null,professional_deleted_at=null,updated_at=now(),
        professional_archived_at=case when cliente then null else v.professional_archived_at end,client_archived_at=case when cliente then v.client_archived_at end,
        professional_unread_count=v.professional_unread_count+case when cliente then 1 else 0 end,client_unread_count=v.client_unread_count+case when cliente then 0 else 1 end
        where v.id=c.id;
       insert into public.direct_message_sends(conversation_id,sender_id,send_key,message_id,content) values(c.id,quien,(x->>'llave')::uuid,m.id,x->>'pedido');
      end if;
     end if;
    elsif quien is null or quien not in(c.client_id,c.professional_profile_id) then no:='persona';
    elsif pedida is null then no:='dato';
    elsif exists(select 1 from public.direct_conversation_queue q where q.conversation_id=c.id and q.applied_at>=pedida) then otra:=true;
    else
     hora:=least(pedida,clock_timestamp());
     if que in('editar','eliminar','ocultar') then
      select * into m from public.direct_messages where id=(d->>'id')::uuid and conversation_id=c.id;
      if not found then no:='falta';
      elsif que='ocultar' then
       if not quien=any(m.hidden_for) then update public.direct_messages set hidden_for=hidden_for||quien where id=m.id;end if;
      elsif m.sender_id<>quien then no:='persona';
      elsif m.deleted_at is not null then no:=case when que='editar' then 'falta' end;
      -- The 15 minutes are those of when the person asked, whatever it took to arrive. The hour of the object and this one are not the same clock.
      elsif pedida>m.created_at+interval '16 minutes' then no:='tarde';
      elsif que='editar' and c.status='blocked' then no:='cerrada';
      elsif que='editar' and m.message_type='voz' then no:='dato';
      elsif que='editar' and (char_length(cuerpo)>2000 or (cuerpo='' and m.attachment_urls='[]')) then no:='texto';
      else
       if que='editar' then update public.direct_messages set body=cuerpo,edited_at=hora where id=m.id returning * into m;
       else
        update public.direct_messages set body='',attachment_urls='[]',deleted_at=hora,voice_key=null where id=m.id returning * into m;
        cuerpo:=coalesce(d->>'vista','');
       end if;
       if cuerpo='' then cuerpo:='Archivo adjunto';end if;
       -- The list, and the notice that the other person has not read, say the text of the last message.
       if m.id=(select u.id from public.direct_messages u where u.conversation_id=c.id order by u.created_at desc limit 1) then
        update public.direct_conversations set last_message=cuerpo where id=c.id;
        update public.notifications set message=case when char_length(cuerpo)>240 then rtrim(left(cuerpo,240))||'…' else cuerpo end
         where user_id=case when cliente then c.professional_profile_id else c.client_id end and type='direct_message' and read=false and data->>'conversation_id'=c.id::text;
       end if;
       if que='eliminar' and m.read_at is null then
        update public.direct_conversations v set professional_unread_count=case when cliente then greatest(v.professional_unread_count-1,0) else v.professional_unread_count end,
         client_unread_count=case when cliente then v.client_unread_count else greatest(v.client_unread_count-1,0) end where v.id=c.id;
       end if;
      end if;
     elsif que='leido' then
      hasta:=(d->>'hasta')::timestamptz;
      if hasta is null then no:='dato';
      else
       if (d->>'visto')::boolean then update public.direct_messages set read_at=hora where conversation_id=c.id and sender_id<>quien and read_at is null and created_at<=hasta;end if;
       update public.direct_messages set delivered_at=hora where conversation_id=c.id and sender_id<>quien and delivered_at is null and created_at<=hasta;
       -- What arrived after what this person saw goes on being new.
       select count(*) into quedan from public.direct_messages where conversation_id=c.id and sender_id<>quien and created_at>hasta and deleted_at is null;
       update public.direct_conversations v set client_unread_count=case when cliente then least(v.client_unread_count,quedan) else v.client_unread_count end,
        professional_unread_count=case when cliente then v.professional_unread_count else least(v.professional_unread_count,quedan) end where v.id=c.id;
      end if;
     elsif que='marcar' then
      quedan:=case when (d->>'leido')::boolean then 0 else 1 end;
      update public.direct_conversations v set client_unread_count=case when cliente then quedan else v.client_unread_count end,
       professional_unread_count=case when cliente then v.professional_unread_count else quedan end,updated_at=now() where v.id=c.id;
     elsif que='archivar' then
      hora:=case when (d->>'si')::boolean then hora end;
      update public.direct_conversations v set client_archived_at=case when cliente then hora else v.client_archived_at end,
       professional_archived_at=case when cliente then v.professional_archived_at else hora end,updated_at=now() where v.id=c.id;
     elsif que='borrar' then
      update public.direct_conversations v set client_deleted_at=case when cliente then hora else v.client_deleted_at end,
       professional_deleted_at=case when cliente then v.professional_deleted_at else hora end,updated_at=now() where v.id=c.id;
     elsif que='bloquear' then
      -- Whoever blocked first is the one who may take it away.
      update public.direct_conversations set status='blocked',blocked_by=quien,updated_at=now() where id=c.id and status<>'blocked';
      insert into public.user_blocks(blocker_id,blocked_id) values(quien,case when cliente then c.professional_profile_id else c.client_id end) on conflict(blocker_id,blocked_id) do update
       -- A new block over a row from before starts now (908); the same person blocking again changes nothing.
       set created_at=now() where c.status<>'blocked' or c.blocked_by is distinct from quien;
     else no:='dato';
     end if;
     if no is null then
      insert into public.direct_conversation_queue(conversation_id,applied_at) values(c.id,pedida) on conflict(conversation_id) do update set applied_at=excluded.applied_at;
     end if;
    end if;
   end if;
  exception when integrity_constraint_violation or data_exception then no:='dato';when insufficient_privilege then no:='restringida';
  end;
  -- Not whether the other person read it or hid it: the history says that, with its own rules.
  salida:=salida||jsonb_build_array(case when no is not null then jsonb_build_object('id',x->>'id','rechazo',no)
   when m.id is null then jsonb_build_object('id',x->>'id','repetido',otra)
   else jsonb_build_object('id',x->>'id','repetido',otra,'antes',antes,'mensaje',to_jsonb(m)-'read_at'-'hidden_for') end);
 end loop;
 return salida;
end $$;
revoke all on function public.save_messages_from_object(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_messages_from_object(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
