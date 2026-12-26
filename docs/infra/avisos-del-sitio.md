# Los avisos que daba un disparador, dados por el sitio

Fecha: 2026-12-26. Apagado: `NOTICES_FROM_SITE` y la tabla `notice_sites`. SQL 857, sin D1. Sigue a `puerta-de-avisos.md`, sección 3.

## 1. Cómo funciona

El hecho (una postulación, un reporte) se guarda en Supabase. Con el grupo encendido, el disparador ya no da el aviso: **anota a quién hay que avisarle** en `notice_dues`, en la misma transacción. El sitio lo cuenta por la puerta única y borra la nota.

- **Una sola vez.** Para cada hecho actúa uno de los dos, nunca ambos: lo decide el disparador al guardar. El número de la nota es el número del aviso, y la clave primaria rechaza el segundo, en Supabase y en D1.
- **Nada se pierde.** Si el sitio se corta, la nota queda y la tarea de cada minuto la retoma: a 1, 2, 4, 8, 16 y luego cada 30 minutos.
- **Con D1 o sin D1.** La puerta decide dónde guarda (`avisos-primero-d1.md`); esto no cambia.
- Textos, enlaces y personas son los mismos, comparados uno por uno en la prueba.

| Grupo | Avisos | Cuándo salen |
|---|---|---|
| `postulaciones` | postulación recibida, enviada, retirada o con otro estado | al contestar a quien lo hizo |
| `equipo` | algo por atender, a administradores activos | con la tarea del minuto |

## 2. Qué no se mudó

- **Mensajes** (`notify_direct_message_recipient`, `dir_place_thread_notify`): su aviso es una fila por conversación que cambia con cada mensaje. Se mudan cuando los mensajes nazcan en su objeto.
- `support_reply_once`, `request_service_clarification` y `finish_email_delivery`: no son disparadores; guardan el aviso junto con lo que hacen.
- Pro.

## 3. Permisos

`notice_dues` y `notice_sites` son solo del servicio; ninguna cuenta las lee ni llama `notice_dues_take`. El interruptor solo se cambia con la función `notice_site_set` (902), también solo del servicio: la tabla no se puede escribir desde afuera. La nota se va con la cuenta de quien recibe o de quien trata.

## 4. Encender, en test

1. SQL 857 (necesita la 775, la 257 y la 847) y SQL 902. Nada cambia.
2. `NOTICES_FROM_SITE=1` y desplegar. Sigue avisando la base.
3. Con la llave de servicio, `POST /rest/v1/rpc/notice_site_set` con `{"p_group":"postulaciones","p_live":true}`; en SQL, `select notice_site_set('postulaciones',true)`. Contesta cómo quedó; un grupo que no existe da error. Probar, y después `equipo`.

**El orden importa:** con `live` en `true` y la variable sin poner, los avisos esperan anotados hasta que se despliegue con un valor. En `0`, los da la tarea del minuto.

## 5. Regresar

- **Con la variable:** `NOTICES_FROM_SITE=0`. Nada se avisa en el acto; lo anotado, y lo que se anote con un grupo en `live`, sale con la tarea del minuto.
- **De inmediato, sin desplegar:** `notice_site_set` con `p_live` en `false`, una vez por grupo. Lo siguiente lo avisa la base; lo anotado lo termina el sitio.
- **Del todo:** esperar `select count(*) from notice_dues` en 0, quitar la variable `NOTICES_FROM_SITE` (en `0` la tarea del minuto sigue atendiendo lo anotado), desplegar y las reversas de `docs/infra/rollback`: 902 y después `857_notices_from_the_site.sql`, que se niega si queda algo por avisar.

## 6. Consumo

No baja consultas por sí solo: cada cambio de una postulación hace **3 más** en Supabase, después de contestar (tomar la nota, guardar el aviso, borrar la nota). Con `NOTICES_D1_WRITE`, el aviso se guarda primero en D1. Con `CRON_ONE_QUESTION` la pregunta del minuto es la misma, con una cola más; sin ella hay una llamada más por minuto. Sirve para que la postulación pueda guardarse primero en D1 sin avisar dos veces.

## 7. Sin comprobar

Bases alojadas, dos conexiones de verdad a la vez (la base local tiene una sola) y teléfonos.
