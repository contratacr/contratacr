# Una puerta para los avisos del servidor

Fecha: 2026-12-25. Paso 4 del orden de `escrituras-d1.md`, sección 11. Sin variables y sin SQL. Textos, destinos y personas son los de antes.

## 1. Cómo funciona

`avisar(db, avisos)` en `src/lib/notifications/avisar.ts` guarda la fila en `notifications` y pide su push. Todo aviso del servidor pasa por ahí.

- **Llave.** Dice qué pasó (`solicitud:<id>:nueva`), no cuándo se avisó. La puerta le agrega la persona, y de las dos sale el `id` de la fila. La clave primaria que ya existe rechaza el segundo: no hizo falta ninguna migración.
- **Si algo puede volver a pasar**, la llave lleva lo que distingue una vez de otra, guardado con el hecho: el último movimiento de la solicitud antes de cerrarla, la última respuesta del caso, el momento de la decisión.
- **Un aviso repetido** no cambia el que ya está ni manda push. Los de un mismo hecho se guardan todos o ninguno.
- **Push.** Igual que antes: sale de la cola que llena la fila (167). `empujarGuardado()` es para los avisos que la base guarda junto con el hecho (mensajes, respuesta de soporte con la 844).
- **A quién se avisa** lo decide quien llama, después de sus permisos. La puerta no consulta personas ni devuelve lo que otro tiene.
- Si la persona borra el aviso y el mismo hecho se repite, vuelve a entrar, como antes.

## 2. Qué pasa por ella

"Activa": se revisa que la cuenta no esté desactivada o suspendida. "Repetido": qué pasaba con dos llamadas a la vez.

| Hecho | Para quién | Llave (más la persona) | Activa | Repetido antes | Correo |
|---|---|---|---|---|---|
| Solicitud nueva | profesionales del servicio y la zona | `solicitud:<id>:nueva` | sí | doble | sí |
| Solicitud cerrada por el cliente | quien envió propuesta | `solicitud:<id>:cerrada:<último cambio>` | no | doble | no |
| Solicitud cerrada por inactividad | el cliente | `solicitud:<id>:sin-movimiento:<último cambio>` | no | doble | no |
| Propuesta nueva o cambiada, si no se pudo dejar el mensaje | el cliente | `propuesta:<id>:nueva` o `:cambio:<llave del envío>` | no; bloqueo sí | doble | nueva |
| Propuesta elegida, y las demás | cada profesional | `solicitud:<id>:<momento guardado>:elegida` u `:otra` | no | una: la solicitud se cierra una vez | al elegido |
| Vacante nueva | profesionales del servicio | `vacante:<id>` | suspendida u oculta | doble | sí |
| Empleo cerrado | quien espera respuesta | `empleo-cerrado:<id>:<último cambio>` | no | doble | no |
| Empleo de cliente revisado | el dueño | `empleo-revisado:<id>:<decisión>:<último cambio>` | no | doble | sí |
| Promoción nueva | quien buscó o contactó en 30 días | `promocion:<id>` | sí | doble | no |
| Reseña a un profesional, con o sin cuenta | el profesional | `resena:<id>` | no | una por reseña | no |
| Verificación decidida | el profesional | `verificacion:<id>:<decisión>:<momento guardado>:<motivo>` | no | doble | sí |
| Apelación recibida (hoy nadie la llama) | administración | `apelacion:<id>:<texto>` | no | — | no |
| Soporte: respuesta sin llave de envío | la persona del caso | `soporte-respuesta:<mensaje>` | no | una por mensaje | sí |
| Soporte: caso cerrado, a mano o por silencio | la persona del caso | `soporte-cierre:<caso>:<última respuesta>` | no | doble | sí |
| Cuenta eliminada | con quien tenía una conversación abierta | `cuenta-eliminada:<solicitud>` | no | doble | no |
| Servicio sugerido: decisión | quien lo sugirió | la de antes (`service-request:…`) | no | una | no |
| Negocios: reseña, respuesta, reserva, lista de espera | quien administra, o el autor | la de antes (`dir-…`) | acceso activo | una | no |
| Solicitud en un anuncio | quien anuncia | la de antes (`dir-listing-request:…`) | no | una | no |
| Negocio agregado: decisión | quien lo pidió | la de antes (`place-request-notice:…`) | no | una | sí |
| Invitaciones de una vez (reseñar en Google, publicar, completar perfil, pedir reseñas, precio) | la cuenta | `una-vez:<tipo>` | sí, en la base (236) | una | no |

**Bloqueos entre personas:** solo se revisan donde hay conversación. **Preferencias:** la campana y el push no tienen ninguna en el sitio; el teléfono decide si los muestra. Los correos de actividad respetan la baja y las cuentas desactivadas o suspendidas.

## 3. Los que nacen en SQL

No se tocaron. Desde la 857, los de postulaciones y los del equipo los puede dar el sitio (`avisos-del-sitio.md`, apagado). La última versión de cada función:

| Función (migración) | Hecho y persona | Repetir |
|---|---|---|
| `notify_direct_message_recipient` (806) | mensaje, al otro participante. Una fila por conversación y un push por mensaje | la llave del envío (840) |
| `dir_place_thread_notify` (806) | mensaje o cotización con un negocio, a quien administra o al cliente. Igual | la llave del envío |
| `support_reply_once` (844) | respuesta de soporte | la llave del envío |
| `notify_job_application_received`, `notify_job_application_status` (775) | postulación recibida, enviada, retirada o con otro estado | una por postulación o cambio real |
| `notify_admin_attention` (257) | algo por atender, a administradores activos | índice por hecho |
| `request_service_clarification` (266) | pregunta sobre un servicio sugerido | llave del pedido |
| `finish_email_delivery` (245) | se envió el correo de verificación | uno por correo |
| `pro_insert_appointment_notice` (294), `pro_appointment_reminders_run` (772), `pro_client_installment_reminders_run` (309) | citas, recordatorios y cuotas de Pro. Citas y cuotas, sin push | recibo por hecho y persona |

**Ya no avisan:** seguir a un profesional, actividad publicada y propuesta recibida. Sus funciones quedan, pero la 210 quitó los disparadores. **Aparte:** `pro_notifications` es la lista interna de Pro; no usa esta tabla ni manda push.

**La 845** no avisa: guarda en Supabase el aviso que la puerta ya guardó en D1 (`avisos-primero-d1.md`). Con ese modo, los de esta tabla siguen naciendo en SQL y llegan a D1 con su mismo `id`.

## 4. Que nadie la rodee

`tests/direct-chat/puerta-de-avisos.test.mjs` falla si otra parte de `src` agrega filas a `notifications`, manda un push o escribe en la cola, y si una migración nueva avisa desde SQL. Leer, marcar y borrar siguen permitidos. Las excepciones están en la prueba, con su motivo: los archivos de `src/lib/push`, el conteo de Salud las migraciones de la sección 3 y `primero-d1.ts`, que guarda en D1 detrás de la puerta.

La misma prueba compara los 32 casos con lo que guardaba, encolaba y mandaba por correo el código de antes (`_avisos-de-antes.json`, escrito corriendo estos casos sobre `4bc2d5b2`).

## 5. Aplicar y regresar

Es solo código: se publica con el despliegue y se regresa con el despliegue anterior. Las filas son iguales; las dos versiones pueden convivir. Un hecho avisado por la versión anterior y repetido por la nueva puede salir una vez más, como hoy.

**Sin comprobar:** el Postgres alojado, dos conexiones de verdad con la misma llave, el tamaño del Worker compilado y teléfonos.

## 6. Volver a avisar por la misma publicación

Cerrar una solicitud o un empleo y volver a publicarlo se puede siempre. Lo que tiene tope es avisar otra vez a los demás (`src/lib/notifications/volver-a-avisar.ts`, con los límites de uso de siempre):

- **La primera vez del día de cada publicación avisa siempre.** Así, quien cierra veinte empleos en un día avisa por los veinte.
- **Después, 3 más al día por persona,** sumando todas sus publicaciones.
- Pasado el tope, la publicación cambia igual y el aviso no sale. Nadie ve un error.
- **Elegir una propuesta es la excepción:** quien fue elegido tiene que enterarse. Pasado el tope no se elige, y la persona ve "Ya eligió varias veces en esta solicitud hoy. Intente de nuevo mañana."
- Promociones: ya avisaban una vez; el tope cubre a quien borró ese aviso.
- Si el contador no contesta, el aviso sale.

Quien se postuló o envió su propuesta después del último cierre avisado puede no recibir ese aviso.
