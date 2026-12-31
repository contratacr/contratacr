# La cola de correos en un Durable Object: por ahora no

Fecha: 2026-12-25. Punto 7 de `escrituras-d1.md`, sección 11. **Decisión: la cola y el cupo del día se quedan en Supabase** hasta la noche en que se muden también las cuentas. No hay variable `CORREO_COLA_DO`. Lo que cambió en el código está en las secciones 4 y 5.

Revisado el 2026-12-30: la decisión se mantiene. Se agregó lo que sí se puede sin mudar las cuentas: el cupo en una sola lectura (962) y que un correo no se pierda si Supabase no contesta (sección 8).

## 1. Por qué no

**No reduce nada.** Los correos son pocos y no pueden ser muchos: el plan tiene un tope de 300 al día.

| Llamadas a Supabase al día | Hoy | Con el objeto |
|---|---|---|
| Por correo: anotar, reservar, cerrar | 3, más lo que se vuelve a mirar (de 0 a 9) | las mismas para revisar cuenta, baja y vigencia, más pasar la fila de dueño |
| Con unos 10 correos (la medida que anota `cuota.ts`, de septiembre) | de 30 a 120 | igual o más |
| Con 300, el tope | de 900 a 3 600 | igual o más |
| La ronda de cada 10 minutos, con la cola vacía | 7 cada vez, unas 1 000 | se podría quitar |

Lo único que se ahorraría son esas 1 000 consultas pequeñas por índice, y para eso no hace falta un objeto. El costo en Cloudflare tampoco decide: 9 000 correos al mes son unos 36 000 pedidos, de 1 millón incluido.

**Y agrega un riesgo que hoy no existe.** La reserva (`claim_email_delivery`, 245) decide en una sola transacción, con candados, mirando 8 tablas: la cola, el cupo, las cuentas, los profesionales, las bajas, los rebotes, las campañas y la historia de verificación. Las otras reglas (una promoción cada 14 días, 24 horas entre correos, uno a la vez por persona) salen de esas mismas tablas. Con el cupo en un objeto, la decisión queda partida en dos lugares: hay que ofrecer, confirmar, conciliar y traspasar el cupo a media jornada. Son más cortes posibles para el mismo resultado, y un correo doble no se puede deshacer.

**En el push sí convenía** (`push-do.md`): se reparte por persona, no tiene cupo compartido y no necesita guardar un texto. El correo es una sola cola para todos, y su contenido tiene que seguir en la base hasta que salga.

## 2. Inventario

| Qué | Dónde |
|---|---|
| Puerta única | `sendBrevoEmail` → `deliverRecordedEmail` → `processEmailDelivery` (`src/lib/email`) |
| Quién anota | soporte, contraseña, decisión de verificación, moderación, avisos de solicitudes y empleos, chat, resumen semanal, campañas, reclamo y reservas del directorio, Pro (en modo de prueba). Ninguna función de SQL anota correos sola |
| Quién reserva y gasta el cupo | solo `claim_email_delivery` y `finish_email_delivery`. Las campañas reservan antes su propia fila (`claim_outreach_email`), con el mismo candado |
| Quién reintenta | `email-drain` (cada 10 minutos) y `lifecycle-emails` (una vez al día) |
| Códigos para entrar | los manda Supabase por Resend: **no pasan por esta cola ni gastan este cupo** |
| Lo demás | Brevo. Se corta en 250 para promociones, 260 para avisos y 300 para cuenta y soporte. El día es el del proveedor (UTC) |
| Bajas | `email_bajas` (enlace, botón del buzón, "no deseado") y `email_delivery_suppressions` (rebotes). Se miran al reservar, en la base, no en la copia |
| Confirmaciones | `/api/webhooks/brevo` → `record_email_delivery_event` |

## 3. Lo que se pedía al objeto, y cómo está hoy

| Pedido | Hoy |
|---|---|
| Un dueño a la vez | Sí. Candado y testigo por intento |
| Un único lugar que reserva | Sí. Un detalle en la sección 4 |
| "Enviando" guardado antes de llamar | Sí |
| Lo dudoso no se reenvía y se concilia | Sí: queda `uncertain`, guarda su lugar en el cupo del día y lo cierra la confirmación |
| Revisar antes de enviar | Sí: cuenta, baja, rebote y vigencia; en promociones, también el permiso |
| Prioridad | Sí: cuenta y soporte primero, y salen en el momento, sin esperar la ronda |
| Caducidad por tipo | Sí: 30 minutos lo de seguridad, 2 días los avisos, 45 días lo demás |
| Contenido | Se borra al terminar. La dirección queda en la fila |
| Cuenta eliminada | Sus filas se borran con ella. Los rebotes se conservan, para no volver a escribir a una dirección que no sirve |

**Probado** con Postgres 17 local y la 245 real: 160 días simulados de 400 correos, 24 conexiones reservando los mismos a la vez y resultados mezclados (aceptado, reintentar, dudoso). Ningún correo tomado dos veces. En 159 el cupo cerró exacto en 300, y en 1 llegó a 301.

## 4. Lo que se encontró en la cola actual

Nada de esto manda un correo dos veces. Los puntos 3, 4 y 5 ya están corregidos, solo con código; el 1, con la 962, sin aplicar; el 2 queda para decidir.

1. **El cupo puede pasarse de a uno.** La reserva cuenta los enviados y los que están en curso en dos lecturas seguidas; si uno termina entre las dos, no aparece en ninguna. Reproducido a propósito: 301. Con las dos cuentas en una sola consulta, la misma prueba da 300. Hoy no hace daño: cerca del tope el proveedor lo rechaza y el correo vuelve a la cola. Es una migración corta, solo de esa función: la **962**, escrita y sin aplicar.
2. **Lo que sale por fuera no se cuenta.** Los avisos de fallas de GitHub (`avisar-por-correo.mjs`) llaman al proveedor directo. Si dos ambientes usaran la misma cuenta del proveedor, cada uno contaría solo lo suyo.
3. **Los avisos del directorio iban con prioridad de cuenta** y podían gastar la reserva de 40 que existe para contraseñas y soporte. **Corregido:** solo el código de reclamo va así; reservas, lista de espera y negocios agregados son avisos.
4. **Dos correos a la misma persona a la vez:** el segundo esperaba 2 minutos y la siguiente ronda, aunque fuera de seguridad. **Corregido para cuenta y soporte:** la misma llamada vuelve a pedir su turno a los 0,5, 1, 2 y 3 segundos. Solo cambia la hora en que se puede pedir, y solo de un correo nunca intentado que la base apartó por esta causa; quien lo entrega a uno solo sigue siendo `claim_email_delivery`. Si el primero tarda más de 6,5 segundos, queda como antes. Los avisos y las promociones siguen esperando.
5. **"Enviarme una prueba" de una campaña, dos veces con el mismo texto,** decía que salió, y la segunda no salía. **Corregido:** cada toque es otro correo, y no cuenta como promoción (con esa regla la segunda esperaría 14 días). Si no hay cupo, dice que está en espera.

Pruebas: `tests/direct-chat/correo-cola.test.mjs`, con la 245 real y el proveedor inventado.

## 5. La llave del caso cerrado a mano

Salía de la hora: dos toques a la vez pedían dos correos distintos. Ahora es `support-close:<caso>:<última respuesta>`, la misma idea que ya usaba su aviso. Los dos toques leen la misma última respuesta y la cola deja uno. Si la persona contesta y el caso se cierra otra vez, es otro correo. El cierre automático usa la misma llave. El mensaje del hilo también queda una vez: la base deja que solo uno pase el caso a cerrado, y solo ese escribe, avisa y manda el correo. El cierre automático no dice nada si alguien contestó o cerró el caso mientras tanto.

## 6. Cuándo sí, y con qué reglas

**Cuando las cuentas, las bajas y las campañas ya no se guarden primero en Supabase.** Ese día la reserva tiene que salir de ahí de todos modos. También si se contrata un plan sin tope diario y el volumen crece de verdad. Entonces:

1. **Un solo objeto para toda la cola**, con el cupo adentro. Guarda número de correo, tipo, estado, horas y nivel; no la dirección ni el contenido.
2. **La fila cambia de dueño como en el push:** reservar, ofrecer, cerrar en la base, confirmar. Solo cuenta el cierre.
3. **El cupo no se reparte: se entrega entero.** Bajo el mismo candado (`outreach-daily`), la base anota "el día pasó al objeto", deja de reservar y le dice cuántos lleva, contando los que están en curso y los dudosos. La reserva de la base tiene que mirar esa marca, así que hace falta una migración **antes** de encender.
4. **Regresar es la misma entrega al revés**, y solo cuando el objeto dejó de reservar. Si no contesta, la base espera al día siguiente del proveedor (6 p. m. de Costa Rica) para volver a reservar: tarde, pero no doble ni pasado.
5. **Las confirmaciones** siguen llegando a la misma ruta y van a quien sea dueño de la fila.

El paso a paso de esa noche está en `actividad-d1.md`.

## 7. Sin comprobar

El volumen real de hoy (no se consultó producción), si dos ambientes comparten la cuenta del proveedor, y el Postgres alojado. No se envió ningún correo ni se llamó a ningún proveedor.

## 8. Un correo que Supabase no pudo anotar

Fecha: 2026-12-30. Escrito y probado en local. **Nada aplicado ni encendido.**

Hoy, si Supabase no contesta al anotar un correo, ese correo se pierde: no queda en ninguna cola. Con `MAIL_D1_WRITE=1` y el interruptor `first:mail` en `1`, espera cifrado en la base de contactos (`negocio-primero-d1.md`) y la tarea de cada minuto lo anota cuando Supabase vuelve. **Con Supabase contestando no cambia nada:** no se pregunta ni se escribe nada en D1.

- **La cola, el cupo y a quién se le puede escribir los sigue decidiendo la base.** Esto solo anota tarde; quien entrega cada correo a uno solo es `claim_email_delivery`.
- **Uno, nunca dos:** va con la misma llave de siempre. Si se había anotado y se perdió la respuesta, es el mismo.
- **Su tiempo cuenta desde que se pidió:** media hora lo de seguridad, dos días los avisos. Pasado eso no sale: un código vencido no sirve.
- **No esperan** las campañas ni los recordatorios de verificación, que se vuelven a pedir solos, ni un correo con archivos que juntos no caben en una fila (cerca de 700 KB).
- **Lo que no se puede guardar y lo apartado:** `negocio-primero-d1.md`, sección 3.
- **Que Supabase no contestó** lo dice la misma regla de lo demás (`src/lib/contact/answered.ts`): caída, arrancando, llena o sin tiempo, espera; si contestó, no.
- **La baja del enlace** (`/api/email/baja`) también espera, con la misma variable y el mismo interruptor: sin eso, con Supabase caído se perdía, y al buzón (que no la repite) se le contestaba 200. No tiene tope ni vence, sale antes que los correos que esperan y repetida es una. La dirección va cifrada y el número de la fila no la dice. La firma del enlace se revisa antes: nadie da de baja una dirección ajena. Entre que Supabase vuelve y la tarea la anota pueden pasar hasta 15 minutos; una campaña lanzada en ese rato todavía no la vería. No necesita SQL nuevo ni modo de comparar (solo actúa cuando Supabase falla).
- **Cuenta eliminada:** se borra lo que espera para su dirección (una baja en espera no: igual que las filas de `email_bajas`, se queda a propósito), leído por tandas.
- Solo en el Worker principal, el único con la base cifrada. Lo que manda Pro sigue igual.

**Encender en test.** Antes, `RATE_LIMIT_DO=on` (`docs/pro/rate-limits.md`): sin eso la publicación se detiene al poner la variable. Publicar; Supabase: **962** y **963** (independientes entre sí); base cifrada: **0007**, después de 0004 a 0006; `MAIL_D1_WRITE=1` y publicar; `update contact_state set v='1' where k='first:mail'`. No tiene modo de comparar, porque solo actúa cuando Supabase falla, ni parte en `uso-real-en-test.mjs`: ese guion usa direcciones a las que no se manda nada, y no puede hacer fallar a Supabase. Se revisa que `select count(*) from sealed_writes where part='mail'` quede en cero.

**Volver.** `v='0'`, de inmediato. La variable pasa a `0`, no se quita, hasta que esa cuenta sea cero. Reversas: `962_email_quota_one_read.sql`, `963_mail_from_d1.sql` y `d1_contacto_0007_mail_waits.sql`, en `docs/infra/rollback`.

**Pruebas:** `node --test tests/direct-chat/correo-en-espera-d1.test.mjs` (13), con el proveedor inventado. No se envió ningún correo.

## 9. Los avisos que nacen en SQL

Ya no queda nada útil que hacer sin mudar lo que los causa. Se guardan en la misma transacción que su hecho (el mensaje, la postulación, la respuesta de soporte), y separarlos permitiría un mensaje sin aviso. El inventario está en `puerta-de-avisos.md`, sección 3, y cómo llegan a D1, en `avisos-primero-d1.md`.

| Avisos | Cuándo dejan de nacer en SQL |
|---|---|
| Postulaciones y los del equipo | listo y apagado: `avisos-del-sitio.md` |
| Mensajes, también con negocios | con los mensajes: `mensajes-do.md` |
| Respuesta de soporte y pregunta sobre un servicio | cuando el equipo escriba primero en D1, después de las cuentas |
| Correo de verificación enviado | con la cola de correos, la noche de las cuentas |
| Citas y cuotas | con Mi negocio |
