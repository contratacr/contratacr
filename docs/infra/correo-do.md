# La cola de correos en un Durable Object: por ahora no

Fecha: 2026-12-25. Punto 7 de `escrituras-d1.md`, sección 11. **Decisión: la cola y el cupo del día se quedan en Supabase** hasta la noche en que se muden también las cuentas. No hay variable (`CORREO_COLA_DO` no existe) ni migración nueva. Lo que cambió en el código está en las secciones 4 y 5.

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

Nada de esto manda un correo dos veces. Los puntos 3, 4 y 5 ya están corregidos, solo con código; el 1 y el 2 quedan para decidir.

1. **El cupo puede pasarse de a uno.** La reserva cuenta los enviados y los que están en curso en dos lecturas seguidas; si uno termina entre las dos, no aparece en ninguna. Reproducido a propósito: 301. Con las dos cuentas en una sola consulta, la misma prueba da 300. Hoy no hace daño: cerca del tope el proveedor lo rechaza y el correo vuelve a la cola. Sería una migración corta (la 845), solo de esa función.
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
