-- Which switches of the copies are off, comparing or on, what the comparisons counted, how old each copy is and what waits. Only reads; no text and no person.
--   npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "$(grep -v '^--' scripts/data-d1/estado.sql)"
-- What it means and what is missing for each one: docs/infra/encender-d1-en-test.md, section 8. D1 takes at most five parts in a union.
select interruptor,valor,case when valor in('0','off') then 'apagado' when valor='compare' then 'comparando' when valor='chosen' then 'solo elegidas' else 'encendido' end estado from (
 select area||'.'||k interruptor,v valor from copy_state where instr(k,'_')=0 and k not in('schema','complete','lease','hold')
 union all select 'mensajes.'||k,v from message_object_state where instr(k,'round')=0
 union all select 'tareas.'||k,v from cron_state where k in('scope','more','quiet','hour')
 union all select 'visitas.'||k,v from visit_state where k in('ready','mode','profiles')
 union all select 'uso.'||k,v from event_state where k in('ready','screens')) order by estado,interruptor;
select 'mensajes.relectura' interruptor,v valor from chat_reread_state where k='scope'
 union all select 'mensajes.sin_leer',v from chat_unread_state where k='scope'
 union all select 'telefonos.una_vez_al_dia',v from phone_seen_state where k='scope'
 union all select 'contadores.'||k,v from activity_state where k in('ready','last_compare');
select area copia,max(case when k='complete' then v end) completa,max(case when k='schema' then v end) esquema,max(case when k='hold' then v end) detenida,round((unixepoch()*1000-max(case when k='fresh_at' then cast(v as integer) end))/60000.0,1) minutos from copy_state group by area having completa is not null order by area;
select cuenta,n from (
 select area||'.'||k cuenta,cast(v as integer) n from copy_state where k like '%\_same' escape '\' or k like '%\_other' escape '\' or k like '%\_no' escape '\' or k like '%\_gone' escape '\' or k like '%\_only\_%' escape '\'
 union all select 'visitas.'||k,cast(v as integer) from visit_state where k in('same','other','gone')
 union all select 'tareas.'||k,cast(v as integer) from cron_state where k in('rest:right','rest:late','hour:right','hour:wrong')
 union all select 'propia.'||what,sum(n) from own_row_checks where day>=date('now','-7 days') group by what
 union all select 'sombra.'||what,sum(n) from message_shadow where day>=date('now','-7 days') group by what) order by cuenta;
select 'cambios.'||area cola,count(*) n,max(tries) intentos from pending_writes group by area
 union all select 'mensajes',count(*),max(tries) from message_outbox where waits=1
 union all select 'visitas',count(*),null from visit_queue
 union all select 'uso',(select count(*) from event_queue)+(select count(*) from screen_queue),null
 union all select 'avisos al telefono',count(*),null from push_dues;
