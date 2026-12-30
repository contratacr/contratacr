# El estado de cotizaciones y casos de soporte, guardado primero en D1

**Código listo y apagado (2026-12-27).** Área `estados`: 925 en Supabase, 0070 en D1. Nada aplicado en bases alojadas. Solo se muda **cómo está** una cotización o un caso, no lo que dice: teléfonos, correos y datos de otras personas no van a D1.

## 1. Qué columnas llevan datos de personas

| Tabla | Con datos de contacto o de otra persona | Texto libre, que puede traerlos |
|---|---|---|
| `quotes` | `client_name`, `client_phone`, `client_email`, `client_cedula`; `public_code` abre la cotización sin cuenta | `title`, `notes`, `items` (descripción de cada línea) |
| `support_tickets` | `name`, `email`, `handled_by_name` | `subject`, `message` |
| `support_ticket_messages` | `sender_name`, `attachments` (ruta y nombre de cada archivo) | `body` |

Ninguna está en lo que esto agrega. Las filas de cotizaciones y de soporte no se copian: `datos-personales-en-d1.md`.

## 2. Qué se guarda primero en D1

| | Acciones |
|---|---|
| Cotización, quien la hizo | retirar, quitar de la solicitud, eliminar |
| Cotización, el cliente | aceptar, rechazar |
| Caso de soporte | "sí se resolvió" y "sigue el problema", sin escribir nada |

`quote_states` guarda de quién es, su solicitud, estado, vencimiento y horas; `case_states`, de quién es, estado, si lo confirmó y la última respuesta (cuándo y de qué lado).

## 3. Qué se queda en Supabase

| Qué | Por qué |
|---|---|
| Crear una cotización o cambiar su documento | lleva los datos del cliente |
| Ponerla en una solicitud | pide permiso sobre la solicitud en el momento |
| Cotizaciones de Pro (`pro_request_quotes`, `pro_quote_choices`) | cambian junto con lo de Pro |
| Abrir un caso, contestar o reabrir con texto o archivos | texto libre, archivos y correos. Abrir y contestar tienen su propio camino, cifrado: `soporte-primero-d1.md` |
| Casos sin cuenta e identidad | correo y documentos |
| El equipo y el cierre por silencio | sección 6 |

**Por eso las filas completas de cotizaciones y soporte no se pueden mudar todavía.** Falta decidir dónde viven los datos de contacto, igual que en reclamos y reservas.

## 4. Cómo decide

1. D1 acepta solo lo claramente permitido: quien es, en espera de respuesta, sin vencer y sin Pro. Lo demás va a la ruta de siempre, que da su propia respuesta.
2. Se guarda y se manda de una vez a Supabase (`area_apply`, 904). `apply_quote_states` y `apply_case_states` preguntan otra vez quién puede y si sigue **igual que como D1 la tenía** (si cambió el precio mientras esperaba, no queda aceptada), y que la cuenta de quien cambia la cotización no esté deshabilitada. Recibido dos veces, se hace una.
3. Si Supabase dice que no mientras la persona espera, oye la respuesta de siempre. Si lo dice después, recibe un aviso, una sola vez, sin datos de la cotización ni del caso.
4. Si Supabase no contesta, espera en D1 y las pantallas de cada persona (lista, solicitud, enlace público y soporte) ya lo muestran.
5. Lo que se escribe en Supabase sobre la misma cotización espera a lo pendiente. Una respuesta escrita a soporte se guarda siempre.
6. "Sí se resolvió" no cierra un caso que el equipo contestó mientras tanto. "Sigue el problema" nunca se pierde: es un mensaje más, con la llave del envío (844).

## 5. Viajes a Supabase

Con las rutas reales, sin contar la sesión ni la auditoría (`MEDIR=1` en la prueba):

| Acción | Antes | Con D1 primero |
|---|---|---|
| Aceptar o rechazar | 7 | **1** |
| Retirar, quitar o eliminar | 4 | **1** |
| "Sí se resolvió", "sigue el problema" | 3 | **1** |

Son acciones poco frecuentes: lo que se gana es que funcionen con Supabase caído, no tráfico.

El Worker entero, compilado en local, pasa de 50 600,00 a 50 602,69 KiB; comprimido queda igual (12 377 KiB). No se midió por Worker separado.

## 6. Límites

- El equipo no ve lo que espera en la cola mientras Supabase no conteste. Su panel lee Supabase.
- El cierre por silencio no choca: estas dos acciones salen de un caso ya resuelto, que esa tarea no mira.
- Con D1 caída y el área encendida, estas acciones contestan que se intente de nuevo: podría haber algo esperando.
- Justo después de regresar a 0, si algo quedó a medio enviar, el siguiente cambio de esa misma cotización puede pedir que se intente de nuevo por unos segundos.
- La auditoría de un doble toque queda una vez; antes, "sí se resolvió" repetido quedaba dos.

## 7. Encender en test

1. En `D1_SWITCHES`: `STATES_D1_SYNC=1 STATES_D1_READ=1 STATES_D1_WRITE=1`. Desplegar. Sin lo que sigue, todo queda como hoy.
2. 925 en Supabase y **después** 0070 en D1. Al revés, la copia fallaría cada minuto hasta aplicar la 925.
3. Esperar a que la copia esté completa: `select k,v from copy_state where area='estados'`, con `complete` y `leads` en 1. Después, `node scripts/data-d1/compare.mjs --project=<ref de test> --areas=estados` en 0.
4. Comparar: `update copy_state set v='compare' where area='estados' and k in('quotes','cases')`. Usar las acciones y mirar `select k,v from copy_state where area='estados' and (k like 'quotes_%' or k like 'cases_%')`.

| Cuenta | Qué es | Qué se espera |
|---|---|---|
| `_same` | los dos dijeron lo mismo | casi todo |
| `_db_no` | D1 habría dicho que sí y Supabase dijo que no | 0, salvo cuentas deshabilitadas |
| `_d1_no` | Supabase aceptó y D1 no lo tenía claro | pocas: cotizaciones de Pro o copia atrasada |

5. Encender, primero `cases` y después `quotes`: `update copy_state set v='1' where area='estados' and k='cases'`.

**No encender `quotes` antes de que todos tengan el código nuevo en el navegador:** la respuesta trae solo lo que cambió, y una pantalla vieja espera la cotización entera. Un día entre desplegar y encender alcanza.

## 8. Regresar

- De inmediato, sin desplegar: `update copy_state set v='0' where area='estados' and k in('quotes','cases')`. Lo que espera se manda igual.
- Del todo: `STATES_D1_WRITE=0` y desplegar; con `select count(*) from pending_writes where area='estados'` en 0, quitar las tres. No quitar la variable antes: `0` es lo que manda lo pendiente.
- Las migraciones: `docs/infra/rollback/d1_0070_states_first.sql` y después `docs/infra/rollback/925_states_from_d1.sql`.

## 9. El panel del equipo: solo inventario

No se tocó ninguna de las 45 rutas de `/api/admin`, ni la verificación de dos pasos del equipo, que se comprueba con su sesión. Contado en el código, no en el tráfico.

| Parte | Lee | Escribe | Ya tiene copia en D1 |
|---|---|---|---|
| Moderar y sancionar | `reports`, `moderation_actions`, `moderation_holds`, `moderation_restrictions`, `profiles`, `admin_moderation_signals` | `moderate_content` | solo el resultado: `sanctioned_accounts`, `held_content` |
| Reportes | `reports`, `reviews`, `professionals`, `profiles` | `admin_case_update`, `reports` | no |
| Archivos retenidos | `moderation_files`, `moderation_retention_state` | `moderate_reported_file` | `held_files` |
| Directorio (tres decisiones ya se pueden guardar primero: `equipo-primero-d1.md`) | reclamos, fotos, reportes, reseñas y negocios | esas mismas tablas | colas, fotos, reportes y reseñas; los reclamos solo sin el contacto |
| Soporte | `support_tickets`, `support_ticket_messages`, `profiles` | mensaje, estado, quién atiende | solo el estado (`case_states`) |
| Proveedores e identidad | `professionals`, `provider_verification_log`, `provider_appeals`, documentos | decisión, bitácora | no; lleva documentos |
| Usuarios y cuentas | `profiles`, `professionals`, `account_deletion_requests`, `user_action_audit` | datos de la cuenta, eliminación | no |
| Publicaciones, empleos y solicitudes | `projects`, `job_posts`, `professional_offers`, `moderation_holds` | esas mismas tablas | `projects` y `job_posts` |
| Conversaciones | funciones `admin_chat_*` | registro de cada acceso | no debe: cada apertura queda registrada en Supabase |
| Servicios sugeridos | catálogo y `category_suggestions` | esas mismas tablas y soporte | catálogo y sugerencias |
| Cifras, costos, campañas, cobertura, salud | eventos, costos, envíos, bajas, errores | costos, envíos | sí, casi todo ya se lee de D1 |
| Permisos del equipo | `admin_staff_directory` | `admin_set_staff` | no debe, hasta mudar las cuentas |

**Reportes y retenciones: revisado el 2026-12-27, no se mudan todavía.** Decidir un caso, sancionar y retener un archivo (`admin_case_update`, `moderate_content`, `moderate_reported_file`, 261) no se pueden separar de su función:

- **El permiso está dentro.** La función comprueba la sesión de quien decide, su segundo paso y su permiso de moderar, y de esa sesión toma quién firma. Repetirla después desde una cola pide otra función que le crea a la llave de servicio quién fue: una segunda puerta, sin esa comprobación.
- **La auditoría va en la misma transacción, con el motivo.** El motivo es obligatorio y es texto sobre el caso de una persona. Sin guardarlo en D1 no se puede repetir la decisión, y guardarlo es lo que no se quiere.
- **Depende de lo que hay en ese momento.** Ocultar guarda el estado anterior para poder restaurarlo; retener comprueba, con el caso abierto, que el archivo sea de ese reporte; la persona puede apelar y reabrirlo. Una decisión que llega tarde podría pisar eso, y el equipo ya la habría visto guardada. El aviso a la persona sale con el número de la auditoría.
- **No quita viajes.** La cola muestra lo que dice el reporte y de quién es, que solo están en Supabase: con Supabase caído no hay nada que decidir.

Lo que sí hacía falta que fuera inmediato ya lo es: el resultado se anota en D1 antes de decidir y se copia al terminar (`sanciones-d1.md`, `archivos-retenidos-d1.md`). Esto se muda cuando las cuentas y los permisos del equipo vivan en Cloudflare, y con ellos la auditoría. Identidad, usuarios y permisos, igual.

## 10. Prueba

`node --test tests/direct-chat/estados-primero-d1.test.mjs`, 15 pruebas con las rutas reales, la 925 en PGlite y la 0070 en SQLite: apagado, comparando y encendido contestan lo mismo; otra cuenta, sin sesión y cuenta deshabilitada; cliente y profesional; doble toque, reintento y respuesta perdida; Supabase o D1 caídos; dos personas a la vez; regreso, cuenta eliminada y ambos rollbacks.

**Sin comprobar:** bases alojadas, navegador y teléfonos.
