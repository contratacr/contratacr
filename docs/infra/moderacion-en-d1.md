# Moderación con las publicaciones en D1

Área `moderacion` de la puerta de datos. Apagada. SQL 993 con su reversa, D1 0103. Pruebas: `tests/datos/moderacion.test.mjs`.

## 1. Qué resuelve

Una publicación guardada en D1 tiene su tabla de Supabase cerrada: `moderate_content` no la podría pausar. Y al guardar una publicación hay que saber, en ese mismo paso, si la persona está restringida.

`moderation_marks` tiene una marca por cada persona restringida y por cada publicación o perfil retirado. No dice el motivo ni quién decidió: eso, con el historial, sigue solo en Supabase.

Las copias de `sanciones-d1.md` no sirven para esto: pueden ir tres minutos atrás y, si hay duda, mandan a Supabase, que ya no es quien decide.

## 2. Cómo se decide

1. **D1 empieza** (`moderation_begin`): anota la acción con un número. Si es retirar o detener, la publicación se esconde en este paso.
2. **Supabase guarda** (`moderate_content_once`) la decisión y una línea de historial con ese número, con la sesión del administrador y los mismos permisos y segundo paso de siempre.
3. **D1 termina** (`moderation_finish`). Solo aquí se vuelve a publicar algo.

| Se corta | Cómo queda | Qué hace repetir la misma acción |
|---|---|---|
| Antes del 1 | Nada cambió | Empieza |
| Entre el 1 y el 3 | Escondida o restringida, y "a medias" en el panel | Sigue con el mismo número: una sola línea de historial |
| Después del 3, sin respuesta | Terminada | "Ya retirado", como hoy |
| Supabase dice que no (permiso, motivo corto) | Como estaba antes | Empieza de nuevo |

Mientras hay una a medias, otra acción distinta sobre lo mismo recibe un 409. "Reportes y moderación" las muestra con el botón "Terminar la decisión", que pide el motivo.

**Al retirar, D1 esconde antes de que Supabase guarde la retención**, al revés de lo que se había hablado. Los tableros y el mapa del sitio miran solo `status = 'published'`, no las retenciones: con el otro orden, un corte dejaba el contenido a la vista.

Advertir va como siempre. Un perfil se retira en Supabase; aquí solo queda su marca, igual que una reseña mientras `resenas_pro` esté allá. Con las reseñas en D1, ocultar y restaurar cambia su fila aquí, con el motivo y quién.

## 3. Cuentas restringidas

`sinSancion` lee la marca dentro de la decisión de guardar. El motor la vuelve a comprobar en el mismo paso en que guarda, así que una restricción que entra en medio lo detiene. Si no se puede saber, contesta 503 y no guarda.

`enforce_moderation_write` sigue igual para lo que está en Supabase.

## 4. Encender y regresar

1. Aplicar la 993. Apagada no cambia nada: dos triggers mantienen las marcas al día.
2. `select moderation_marks_different();` tiene que dar 0.
3. Pasar `moderacion` a `d1` **antes** que promociones, empleos y solicitudes. Sin ella, esas áreas no guardan.
4. `DATA_DOOR_D1=1` en el sitio antes de pasarla: sin la puerta, retirar contesta error.

Para regresar, primero esas tres áreas y después `moderacion`. Antes: `select count(*) from datos_moderation_marks where accion is not null` en D1 da 0. Una que quede a medias se rechaza en Supabase y la reversa de la 993 se niega.
