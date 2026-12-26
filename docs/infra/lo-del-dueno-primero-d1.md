# Lo que escribe el negocio, guardado primero en D1: ofertas, eventos y descripción

Fecha: 2026-12-26. Sigue a `menu-primero-d1.md`, con el mismo mecanismo (`escrituras-d1.md`), la misma cola por negocio y la copia de `ficha-d1.md`. **Todo apagado por defecto.** Código: `src/lib/directory/place-write.ts` y `src/lib/directory/d1/place-first.ts`.

## 1. Qué entra y qué no

| Parte | Interruptor en D1 | D1 | Supabase | Rutas |
|---|---|---|---|---|
| Ofertas | `offers` | `0048` | 910 | `/api/negocio/ofertas` |
| Eventos | `events` | `0049` | 911 | `/api/negocio/lugar` y `/api/pro/place-events` |
| Descripción | `about` | `0050` | 912 | `/api/negocio/perfil`, solo la descripción |

Cada parte necesita `PLACE_D1_WRITE=1`, la misma variable del menú, y su propio interruptor en `copy_state` (`area='ficha'`). No hay variables nuevas en los Workers. Con el interruptor en `0`, esa parte escribe y se lee como antes, después de enviar lo pendiente del negocio.

**Se quedan en Supabase:**

| Qué | Por qué |
|---|---|
| Horarios y características | comparten fila y revisión con el teléfono, el correo y el sitio web del negocio (`dir_place_mutate`). Mandar esa fila por la cola llevaría el contacto; separarla pide otra revisión, en la base y en los editores |
| Respuesta a una reseña | es la misma fila que la reseña, y esa ya la manda la cola de quien la escribió (`votos-d1.md`, sección 6). Dos colas sobre una fila no guardan orden. Habría que separar la respuesta en su propia tabla. Además el aviso a la persona lee la respuesta en Supabase |
| Respuesta a una pregunta | **se puede, y no está hecha.** Pide un área de escritura nueva para `preguntas`, con los topes diarios y los permisos del equipo en D1. Quita una consulta de una acción poco frecuente |
| Botón "Pedir" | lleva teléfono o un enlace de WhatsApp |
| Eventos de alguien del equipo en Pro | los permisos por rol no están en D1 |

Las ofertas, los eventos y la descripción no tienen campos de teléfono, correo ni de terceros. Son texto libre que el negocio publica y que la copia ya tenía. Quien hizo el cambio va aparte, por su identificador, y D1 lo borra al día siguiente.

## 2. Reglas

Las de cada función de Supabase (581, 603 y las de eventos) son la condición del cambio en D1. Lo que no está claramente permitido lo contesta la función de siempre, con su error de siempre. Al recibir el cambio, Supabase vuelve a preguntar quién puede (`place_change_allowed`, 910) y qué se puede; si no, D1 vuelve a lo que tiene Supabase.

- **Revisión:** quien trae una vieja recibe "recargue", en la misma transacción que escribe.
- **Repetir la misma acción** no la hace dos veces: por su identificador, el de la oferta o la revisión.
- **Quitar la descripción:** en D1 queda la fila vacía hasta que Supabase la borra, porque dice quién la quitó. Nadie la ve.
- **Un cambio rechazado tarde** (perdió el negocio en ese minuto) no le avisa a quien lo hizo. Igual que en el menú.

## 3. Consultas a Supabase por acción

Medidas en las pruebas, sin la revisión de la sesión y la cuenta, igual en todos los modos. "Las dos" es guardar y volver a leer.

| Las dos | Sin copia | Con la copia | D1 primero |
|---|---|---|---|
| Ofertas | 2 | 4 | **1** |
| Eventos | 3 | 5 | **2** (una es el botón "Pedir") |
| Descripción | 2 | 4 | **1** |

La que envía el cambio va después de contestar.

## 4. Encender

Primero el menú, completo (`menu-primero-d1.md`, sección 5), con `leads` de `ficha` en `1`. Después, una parte a la vez:

1. `0048`, `0049` y `0050` en D1. Solo agregan.
2. Desplegar este código **en los tres Workers**.
3. **Ofertas:** 910 en Supabase, y `update copy_state set v='1' where area='ficha' and k='offers'`.
4. **Eventos:** 911. `ficha` se compara entera: esperar a que `complete` vuelva a `1` y `compare.mjs --areas=resenas,ficha` en 0. Entonces `events` en `1`.
5. **Descripción:** 912, la misma espera y comparación, y `about` en `1`.

**El interruptor siempre va después de su SQL.** Al revés, lo guardado esperaría en la cola. La 911 y la 912 antes del código dejarían de copiar `ficha`; las páginas preguntarían a Supabase mientras tanto.

**Regresar:** `update copy_state set v='0' where area='ficha' and k='offers'` (o `events`, `about`). Es inmediato y lo pendiente se envía igual. Para todo a la vez, como el menú. Las reversas de SQL están en `docs/infra/rollback/`: 912, 911, 910 y 909, en ese orden, con el interruptor en `0` y la cola sin filas de esa tabla.

## 5. Pruebas

`node --test tests/direct-chat/{ofertas,eventos,descripcion}-primero-d1.test.mjs`: 24 pruebas, con las rutas y el SQL reales. Las mismas respuestas y filas apagado, copiando, con el interruptor en `0` y con D1 primero. Clienta, otro profesional, encargada anterior, administradora y sin sesión no pueden leer para editar ni cambiar nada. También: permiso perdido a medio camino, Supabase caído, respuesta perdida, dos a la vez, apagar con cambios en camino, antes y después de cada SQL, y su reversa. `node scripts/data-d1/compare.mjs --bench`: 0 diferencias.

**Sin comprobar:** 910, 911 y 912 en el Postgres alojado, la D1 real, tiempos, el tamaño final de los Workers, navegadores y teléfonos.
