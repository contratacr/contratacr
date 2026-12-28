# Solicitudes, propuestas, empleos, postulaciones y promociones: ¿primero en D1?

Fecha: 2026-12-25. Orden 6 de `escrituras-d1.md`, sección 8. **Decisión: publicar lo propio, todavía no** (sección 9). Construidos y apagados: cerrar, pausar y archivar (sección 7) y corregir una solicitud (sección 8). Al 2026-12-26 sí están construidas, apagadas, enviar y elegir propuestas: `solicitudes-d1.md`, sección 12. Aquí está el inventario, para no repetirlo.

## 1. Lo que costaría y lo que ahorraría

Llamadas a Supabase por acción, contadas al correr las rutas reales con las copias encendidas (`solicitudes-d1.test.mjs` y `empleos-d1.test.mjs`; promociones, leídas en el código). Aparte, cada una pregunta por la sesión y por el segundo factor: 2 más, que no cambian. No incluye la auditoría ni la medición.

| Acción | Hoy | Quién escribe |
|---|---|---|
| Publicar o editar un empleo o una promoción (profesional) | 3 | el dueño |
| Publicar un empleo (cliente) | 5 | el dueño; siempre espera aprobación |
| Pausar, cerrar, volver a publicar o eliminar un empleo o una promoción | 3; 4 al cerrar un empleo | el dueño |
| Publicar una solicitud | 4 | el cliente |
| Editar / archivar / reabrir / eliminar una solicitud | 4 / 3 / 5 / 5 | el cliente |
| Cerrar una solicitud | 7 | el cliente; avisa a quien envió propuesta |
| Enviar o cambiar una propuesta | 6; 2 con `REQUESTS_D1_WRITE` | el profesional, sobre la solicitud de otro |
| Elegir una propuesta | 9; 4 con `REQUESTS_D1_WRITE` (las dos cuentan abrir la conversación) | el cliente, sobre lo de varios profesionales |
| Postularse | 11 | quien se postula, sobre el empleo de otro; abre un chat |
| Cambiar o retirar una postulación | 3 | las dos partes, cada una con sus estados |

**La mejor candidata** era pausar o cerrar lo propio. Con D1 primero quedarían la sesión, el segundo factor, la sanción vigente y el envío a Supabase: **de 5 a 4 llamadas**, o a 3 si se copiaran también las sanciones. Se hace una a tres veces en la vida de una publicación. Una página con sesión gasta unas 9 cada vez que se abre, y los avisos entre 35 y 175 por persona y día. Archivar una solicitud ahorra lo mismo y se usa menos.

## 2. Qué reglas pone la base

| Regla | Dónde | Al mudar la escritura |
|---|---|---|
| Cuenta con sanción vigente no publica ni cambia; contenido retenido no se cambia | `enforce_moderation_write` (261), en solicitudes, empleos y promociones | habría que copiar las sanciones y retenciones, o preguntar en vivo cada vez |
| Empleo de cliente: nunca se publica solo; editarlo borra la aprobación | `enforce_client_job_review` (775) | solo puede ir a D1 lo que quita del tablero |
| Solo el dueño cambia lo suyo | políticas de la 150, 151 y 775 | la ruta y la base lo revisan las dos; pasaría a revisarlo solo la primera |
| Largos, precios, cupos (100 vacantes), fechas y opciones | `check` de cada tabla | la ruta los revisa casi todos |
| Una propuesta por profesional y solicitud; una postulación por persona y empleo | índices únicos | índice en D1 |
| Aviso de postulación recibida, retirada o con otro estado | disparadores de la 660 y 775 | nacen con la escritura: habría que mudarlos antes |
| Lo que ve el tablero y la ficha profesional | vistas de la 820; `prof_sync_note` (793) | una publicación cambia tres copias, y la del tablero la calcula Supabase |

Topes por hora y por día: en las rutas, ya fuera de la base (`docs/pro/rate-limits.md`).

## 3. Por qué no ahora

1. **No quita carga.** Uno o dos pedidos menos en acciones raras; la escritura llega igual a Supabase.
2. **Abre un riesgo de permisos.** Con una copia atrasada, alguien sancionado podría volver a mostrar algo durante un momento. Preguntar en vivo lo evita y gasta el ahorro.
3. **Lo que más pesa** (postularse, elegir, cerrar) toca a dos o más personas, avisos y chat: va con ellos.
4. **La sesión** es la parte que se repite en cada página y en cada acción, y no cambia hasta mudar las cuentas.

## 4. Cuándo sí

Con las cuentas y los avisos en Cloudflare. Orden: cerrar, pausar y archivar lo propio; publicar y editar lo propio, con las sanciones ya en D1; postulaciones al final, con los mensajes. Los estados que solo avanzan, con `Act` y `first_actions`, nunca "gana el último".

## 5. Primer tramo, ya pensado (2026-12-26)

El plan con que se construyó la sección 7:

1. **Solo tres cambios, que quitan de la vista y no publican nada:** archivar una solicitud cancelada, cancelar una abierta, y pausar o cerrar un empleo o una promoción publicados. Volver a publicar, editar y eliminar siguen en Supabase.
2. **Antes, las sanciones en D1:** una copia de quién tiene sanción vigente y qué contenido está retenido (`moderation_restrictions`, `moderation_holds`), sin motivos. Si la copia no está completa y reciente, decide Supabase.
3. **En D1, un `Act`** con la condición: es de esta persona, está en el estado de partida, sin sanción y sin retención. En la misma transacción sale de la copia del tablero.
4. **En Supabase, `apply_projects`, `apply_job_posts` y `apply_professional_offers`** para `area_apply` (837): solo aceptan esos cambios, y solo si `updated_at` es el que tenía la persona. Así, algo reabierto mientras tanto no se vuelve a cerrar, y las otras escrituras no tienen que esperar la cola.
5. **Lo que acompaña:** al cancelar una solicitud o cerrar un empleo se avisa a otras personas; sale después de guardar, con el mismo identificador de hoy. `area_apply` borra solo las notas de su tabla: las del tablero y de la ficha profesional quedan, y la copia las recoge.
6. **Mis promociones no tienen copia propia** (`own_offer_rows` lleva título y fecha): hay que copiarlas antes, o dejar las promociones fuera del primer tramo.

**Ganancia:** pequeña, una a tres veces en la vida de una publicación (medida en la sección 7). Es un paso de la mudanza, no un alivio de carga. Las reseñas de profesionales siguen el mismo orden que publicar y editar: llevan sanciones, moderación y el promedio de la ficha.

## 6. Postularse a un empleo

**Hecho y apagado** (2026-12-26): `empleos-d1.md`, sección 11. Las tres trabas y cómo quedaron:

1. **Documentos privados.** D1 no los guarda: solo los nombra, aparte de la copia, y Supabase los toma al recibir la postulación.
2. **Avisos que nacen en la base.** Los puede dar el sitio, una sola vez (`avisos-del-sitio.md`). Postularse funciona con cualquiera de los dos.
3. **El chat.** La tarjeta sale cuando Supabase ya tiene la postulación. Lo que se corta lo termina la tarea del minuto.

## 7. Cerrar, pausar y archivar lo propio

Fecha: 2026-12-26. **Apagado** y nada aplicado. SQL 900, sin D1 nueva. Las solicitudes van con `REQUESTS_D1_WRITE` y los empleos con `JOBS_D1_WRITE`: no hay variables nuevas.

Consultas a Supabase, contadas al correr las rutas reales, sin la sesión:

| Acción | Hoy | Encendido | Lo que queda |
|---|---|---|---|
| Cerrar una solicitud con una propuesta | 7 | **4** | si la cuenta está abierta, el envío, traer de vuelta las propuestas y a quién avisar |
| Archivarla | 4 | **2** | si la cuenta está abierta y el envío |
| Cerrar un empleo con una postulación | 4 | 4 | el envío, el tablero, de quién es el empleo y si la cuenta puede escribir. Esta última se va con las sesiones en D1 |

Además, una más con el tablero copiado en las solicitudes, y el aviso, igual que hoy. **En los empleos no baja la carga:** solo dejan de depender de que Supabase conteste.

### Reglas

- **Solo quita de la vista.** Una solicitud abierta o asignada se cierra; una cerrada se archiva; un empleo publicado se pausa o se cierra, y uno pausado se cierra. Lo demás sigue por el camino de hoy.
- **D1 acepta lo claro:** de esta persona, como se vio al mirarla, sin nada de esa publicación en camino y, con `sanciones-d1.md`, sin sanciones. Supabase lo decide otra vez (900), con las reglas de la 261 y la 775.
- **Si D1 no confirma,** una solicitud se cierra en Supabase: hacerlo dos veces deja lo mismo. En un empleo, igual que hoy, no se escribe sin saber si hay postulaciones en camino.
- **Los avisos** salen cuando Supabase ya lo tiene, una vez, con el identificador de hoy. Lo que se corta queda en `proposal_tells` o `application_tells` (con `cerrar` en lugar de la persona) y lo termina la tarea del minuto. El tope por día se cuenta una vez, y pasado el tope se cierra igual, sin avisar.
- **Lo que Supabase no acepta** vuelve a como estaba y la persona recibe la respuesta de siempre.
- **Si lo rechaza después de haber dicho que sí** (Supabase no contestaba y lo recibió más tarde), quien cerró o pausó recibe un aviso en la aplicación, una vez, con el enlace para intentarlo de nuevo. No dice el motivo. Antes de avisar se pregunta en Supabase cómo quedó: no se avisa si la publicación ya no existe, cambió de estado o la persona la volvió a publicar. Archivar no avisa. El código es `no-se-guardo.ts` (`escrituras-d1.md`, sección 12). Sin SQL ni variables nuevas; no cambia las consultas de cerrar.
- **Cuenta eliminada:** sus solicitudes y empleos salen de D1 y de la cola.
- **Cada nota dice qué hizo la persona** (`carried`: cerrar, archivar, editar) y qué versión vio. Supabase toma solo eso, no el resto de la fila. Archivar exige que nadie la haya cambiado: si se volvió a publicar desde otra pestaña, sigue publicada.
- **Archivar espera** a lo que venga en camino de esa solicitud. Si Supabase no contesta, se pide intentar de nuevo. Si es D1 la que no contesta, archiva Supabase como hoy; la espera total es de 5 segundos como máximo.
- **Un "no" de la base sin código propio** (P0001) también la deja como estaba; antes se reintentaba sin fin. Para las propuestas, las postulaciones y lo demás que D1 guarda primero, lo mismo llega con la 904.

### Encender

Con cada área ya guardando primero (`solicitudes-d1.md`, sección 12; `empleos-d1.md`, sección 11): SQL 900, después de la 855, la 858 y la 859. **Si `REQUESTS_D1_WRITE` o `JOBS_D1_WRITE` ya están en 1, aplicar la 900 y la 901 antes de desplegar este código.** Sin ellas, un cierre guardado en D1 se deshace en las solicitudes, y las postulaciones esperan en D1. En test, `REQUESTS_D1_WRITE` ya está en 1.

### Regresar

Con el interruptor de cada área, igual que sus secciones. Para quitar el SQL: las dos variables en 0, las colas vacías y la reversa de la 900, antes que la de la 859.

Pruebas: `cerrar-primero-d1.test.mjs` (18) y `postular-primero-d1.test.mjs` (21). Sin comprobar: Supabase alojado, D1 remota, dos conexiones de verdad a la vez y navegadores.

## 8. Corregir una solicitud

Fecha: 2026-12-26. **Apagado**, con `REQUESTS_D1_WRITE`, y nada aplicado. SQL 901, después de la 900; sin D1 nueva. Contado al correr la ruta real, sin la sesión: de 4 consultas a **1**, el envío (más una con el tablero copiado).

- **Solo lo que el cliente escribió:** servicio, texto, título y zona. D1 lo acepta si la solicitud es suya, está como la vio, no tiene nada en camino y no hay sanción.
- **Supabase toma las palabras solo si D1 dice que es una edición** (`editar:` en `proposal_tells`, con la hora exacta) y si nadie cambió la solicitud después. Así un cierre nunca trae de vuelta un texto viejo.
- **Si D1 no confirma, o hay algo en camino,** se guarda en Supabase como hoy. Lo que D1 tuviera es más viejo y Supabase lo deja fuera.
- **Lo que Supabase no acepta** vuelve a como estaba, con la respuesta de siempre.

- **Nunca cambia el estado ni a quién se eligió.** Si la solicitud se cierra o se vuelve a publicar mientras la corrección va en camino, quedan las dos cosas. Para eso, un cierre que no pudo esperar la corrección no cambia la fecha de la solicitud.

Encender: la 901, junto con la 900, antes de poner `REQUESTS_D1_WRITE` en 1 o, si ya está en 1, antes de desplegar este código. Sin ella, una corrección guardada mientras Supabase no contestaba se descarta al llegar. Regresar: el interruptor de siempre; la reversa de la 901 va antes que la de la 900, con la variable en 0 y sin cola.

Pruebas: `editar-primero-d1.test.mjs` (12). Sin comprobar: lo mismo que en la sección 7.

## 9. Lo que no se construyó, y por qué

| Acción | Qué la detiene |
|---|---|
| Publicar una solicitud | la fila lleva teléfono, correo, presupuesto y, en salud, los datos de otra persona, que por decisión no están en D1. Además cambia la cuenta (identidad) y avisa a todo el oficio |
| Publicar o editar un empleo | lleva el número de contacto, que tampoco está en D1; el de un cliente cambia además su perfil de empleador y pasa por aprobación |
| Volver a publicar o sacar al tablero | muestra algo a todos: con una copia atrasada podría saltarse una sanción. Se usa muy poco |
| Eliminar | arrastra lo de otras personas en la base |
| Promociones | no hay copia de la fila, solo título y fecha. Copiarlas agrega una tabla y una tarea para ahorrar una consulta en acciones raras |

**Decidido (2026-12-26):** los teléfonos, los correos y los datos de otra persona **no van a D1**, ni cifrados ni en una base aparte. Publicar solicitudes y empleos se muda el día que se deje Supabase, junto con las cuentas. Mientras tanto no se construye nada más aquí: son acciones raras y no quitan carga.

## 10. Revisado otra vez: crear y editar (2026-12-27)

Las sanciones ya están en D1 y las colas de `solicitudes` y `empleos` existen, así que se miró de nuevo, leyendo las rutas de hoy. **No se construye.** Cambiar de quién decide primero no quita el envío: Supabase recibe la misma fila, un poco después.

| Acción | Qué bajaría | Qué la detiene |
|---|---|---|
| Crear una solicitud, en el tablero o a un profesional | nada en el envío; la lectura del perfil sigue, porque de ahí salen el teléfono y el correo | la fila lleva nombre, teléfono y correo, y en salud los datos de otra persona. Además puede cambiar el perfil y la verificación, y lleva fotos |
| Editar una solicitud | ya está: de 5 a 2 (una es si la cuenta está abierta) | sección 8. Volver a publicarla la muestra a todos, y sigue por Supabase |
| Crear o editar un empleo | una, saber de quién es | la fila lleva el WhatsApp de contacto. El de un cliente cambia además su perfil de empleador y espera aprobación, que decide un disparador de la base |
| Crear o editar una promoción | una, saber de quién es | la fila también lleva el WhatsApp. No tiene cola: habría que crear tabla, cola y tarea |

**Partir la fila** (el texto a D1 y el contacto a Supabase) son dos escrituras en lugar de una. Si la segunda falla, queda publicado algo sin a quién contactar. Y la moderación se decidiría en dos lugares: D1 diría que sí antes de que la base revise la sanción y la aprobación, y habría que retirar algo que ya se vio.

**Cuándo cambia:** cuando se decida dónde viven los datos de contacto fuera de Supabase (`datos-de-contacto.md`), o junto con las cuentas (paso 9). Ahí la fila entera se muda de una vez.
