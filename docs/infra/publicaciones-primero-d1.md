# Solicitudes, propuestas, empleos, postulaciones y promociones: ¿primero en D1?

Fecha: 2026-12-25. Orden 6 de `escrituras-d1.md`, sección 8. **Decisión: publicar, editar y cerrar lo propio, todavía no.** Primero las cuentas (`cuentas-d1.md`). Al 2026-12-26 sí están construidas, apagadas, enviar y elegir propuestas: `solicitudes-d1.md`, sección 12. Aquí está el inventario, para no repetirlo.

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

Revisado otra vez: la decisión no cambia, porque las condiciones de la sección 4 no se cumplen todavía (las sesiones y los avisos están escritos y apagados). No hay código de esto. Lo que haría el primer tramo, para no volver a pensarlo:

1. **Solo tres cambios, que quitan de la vista y no publican nada:** archivar una solicitud cancelada, cancelar una abierta, y pausar o cerrar un empleo o una promoción publicados. Volver a publicar, editar y eliminar siguen en Supabase.
2. **Antes, las sanciones en D1:** una copia de quién tiene sanción vigente y qué contenido está retenido (`moderation_restrictions`, `moderation_holds`), sin motivos. Si la copia no está completa y reciente, decide Supabase.
3. **En D1, un `Act`** con la condición: es de esta persona, está en el estado de partida, sin sanción y sin retención. En la misma transacción sale de la copia del tablero.
4. **En Supabase, `apply_projects`, `apply_job_posts` y `apply_professional_offers`** para `area_apply` (837): solo aceptan esos cambios, y solo si `updated_at` es el que tenía la persona. Así, algo reabierto mientras tanto no se vuelve a cerrar, y las otras escrituras no tienen que esperar la cola.
5. **Lo que acompaña:** al cancelar una solicitud o cerrar un empleo se avisa a otras personas; sale después de guardar, con el mismo identificador de hoy. `area_apply` borra solo las notas de su tabla: las del tablero y de la ficha profesional quedan, y la copia las recoge.
6. **Mis promociones no tienen copia propia** (`own_offer_rows` lleva título y fecha): hay que copiarlas antes, o dejar las promociones fuera del primer tramo.

**Ganancia:** de 5 a 3 llamadas por acción, una a tres veces en la vida de una publicación. Es un paso de la mudanza, no un alivio de carga. Las reseñas de profesionales siguen el mismo orden que publicar y editar: llevan sanciones, moderación y el promedio de la ficha.

## 6. Postularse a un empleo: por qué no entró con las propuestas (2026-12-26)

Son 11 consultas, la acción más cara, pero no sirve el mismo camino:

1. **Lleva documentos privados.** La fila guarda una copia del currículum y de la carta. La copia de empleos los deja fuera a propósito (`empleos-d1.md`); guardarla primero en D1 los pondría en la base y en la cola.
2. **Los avisos nacen en la base**, por disparador (660 y 775). Hay que mudarlos a la puerta de avisos antes; si no, salen dos veces o ninguna.
3. **Abre un chat** con la postulación adentro, que se escribe en Supabase.

**Orden cuando toque:** los avisos de la 660 y la 775 a `avisar()`; el currículum y la carta de cada postulación como archivo privado en R2, con la fila llevando solo su dirección; y después la postulación en D1 con la cola de la sección 12 de `solicitudes-d1.md`, donde el dueño de la cola es el empleo. Tamaño: M.
