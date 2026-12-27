# Lo que escribe el negocio, guardado primero en D1: ofertas, eventos, descripción, respuestas, horario, servicios y preguntas

Fecha: 2026-12-26. Sigue a `menu-primero-d1.md`, con el mismo mecanismo (`escrituras-d1.md`), la misma cola por negocio y la copia de `ficha-d1.md`. **Todo apagado por defecto.** Código: `src/lib/directory/place-write.ts` y `src/lib/directory/d1/place-first.ts`.

## 1. Qué entra y qué no

| Parte | Interruptor en D1 | D1 | Supabase | Rutas |
|---|---|---|---|---|
| Ofertas | `offers` | `0048` | 910 | `/api/negocio/ofertas` |
| Eventos | `events` | `0049` | 911 | `/api/negocio/lugar` y `/api/pro/place-events` |
| Descripción | `about` | `0050` | 912 | `/api/negocio/perfil`, solo la descripción |
| Respuestas a reseñas | `replies`, área `respuestas` | `0052` | 913 | `/api/negocio/respuestas` (sección 7) |
| Horario | `hours`, área `horarios` | `0053` | 914 | `/api/negocio/perfil` (sección 8) |
| Servicios y facilidades | `attributes`, área `horarios` | `0053` | 914 | `/api/negocio/perfil` (sección 8) |
| Respuestas a preguntas | `answers`, área `preguntas`, con `QUESTIONS_D1_WRITE` | `0055` | 916 | `/api/lugar/[slug]/preguntas` (sección 9) |

**La `0051` va antes que todas**, también antes de encender el menú: sin ella nada de `ficha` se guarda primero en D1 (sección 6).

Cada parte necesita `PLACE_D1_WRITE=1`, la misma variable del menú, y su propio interruptor en `copy_state` (`area='ficha'`, salvo las cuatro últimas). Solo las respuestas a preguntas tienen variable propia. Con el interruptor en `0`, esa parte escribe y se lee como antes, después de enviar lo pendiente del negocio.

**Se quedan en Supabase:**

| Qué | Por qué |
|---|---|
| Teléfono, correo, sitio web y dirección | falta decidir dónde viven los datos de contacto |
| Respuesta a una reseña o a una pregunta desde el espacio Pro de otra cuenta | los permisos por rol no están en D1 |
| Preguntar, y la respuesta de quien no maneja el negocio | llevan el nombre de una persona |
| Botón "Pedir" | lleva teléfono o un enlace de WhatsApp |
| Eventos de alguien del equipo en Pro | los permisos por rol no están en D1 |

Las ofertas, los eventos y la descripción no tienen campos de teléfono, correo ni de terceros. Son texto libre que el negocio publica y que la copia ya tenía. Quien hizo el cambio va aparte, por su identificador, y D1 lo borra al día siguiente.

## 2. Reglas

Las de cada función de Supabase (581, 603 y las de eventos) son la condición del cambio en D1. Lo que no está claramente permitido lo contesta la función de siempre, con su error de siempre. Al recibir el cambio, Supabase vuelve a preguntar quién puede (`place_change_allowed`, 910) y qué se puede; si no, D1 vuelve a lo que tiene Supabase.

- **Revisión:** quien trae una vieja recibe "recargue", en la misma transacción que escribe.
- **Repetir la misma acción** no la hace dos veces: por su identificador, el de la oferta o la revisión.
- **Quitar la descripción:** en D1 queda la fila vacía hasta que Supabase la borra, porque dice quién la quitó. Nadie la ve.
- **Un cambio rechazado tarde** (perdió el negocio en ese minuto) se le avisa a quien lo hizo: sección 6.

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

1. `0051`, `0048`, `0049` y `0050` en D1. Solo agregan.
2. Desplegar este código **en los tres Workers**.
3. **Ofertas:** 910 en Supabase, y `update copy_state set v='1' where area='ficha' and k='offers'`.
4. **Eventos:** 911. `ficha` se compara entera: esperar a que `complete` vuelva a `1` y `compare.mjs --areas=resenas,ficha` en 0. Entonces `events` en `1`.
5. **Descripción:** 912, la misma espera y comparación, y `about` en `1`.

**El interruptor siempre va después de su SQL.** Al revés, lo guardado esperaría en la cola. La 911 y la 912 antes del código dejarían de copiar `ficha`; las páginas preguntarían a Supabase mientras tanto.

**Regresar:** `update copy_state set v='0' where area='ficha' and k='offers'` (o `events`, `about`). Es inmediato y lo pendiente se envía igual. Para todo a la vez, como el menú. Las reversas de SQL están en `docs/infra/rollback/`: 912, 911, 910 y 909, en ese orden, con el interruptor en `0` y la cola sin filas de esa tabla.

## 5. Pruebas

`node --test tests/direct-chat/{ofertas,eventos,descripcion}-primero-d1.test.mjs`: 24 pruebas, con las rutas y el SQL reales. Las mismas respuestas y filas apagado, copiando, con el interruptor en `0` y con D1 primero. Clienta, otro profesional, encargada anterior, administradora y sin sesión no pueden leer para editar ni cambiar nada. También: permiso perdido a medio camino, Supabase caído, respuesta perdida, dos a la vez, apagar con cambios en camino, antes y después de cada SQL, y su reversa. `node scripts/data-d1/compare.mjs --bench`: 0 diferencias.

**Sin comprobar:** 910, 911 y 912 en el Postgres alojado, la D1 real, tiempos, el tamaño final de los Workers, navegadores y teléfonos.

## 6. Si Supabase rechaza tarde

Vale para el menú y para todo lo de esta página. Necesita la `0051` de D1.

- **Quien hizo el cambio se entera** la próxima vez que abre Mi negocio o esa pantalla: qué parte, de qué negocio y cuándo, y que revise cómo quedó. En español y en inglés. Se queda hasta que lo cierra, 90 días como máximo. Solo lo ve esa persona, aunque ya no maneje el negocio, y no guarda lo que decía el cambio (`refused_changes`; `/api/negocio/sin-guardar`).
- **Repetir una acción rechazada no contesta que sí:** se vuelve a revisar como si fuera nueva.
- **Repetir justo después de apagar** devuelve el mismo recibo, de D1 o de Supabase, y no "recargue".
- **Al borrar una cuenta** se envía lo que tenga pendiente y se borra su identificador de las colas y de los avisos. Si no se puede enviar, el borrado se detiene y se intenta otra vez.
- Si un aviso lleva varios cambios seguidos y se rechaza el último, el aviso habla de todos.

Las listas de negocios (`guardados-d1.md`, sección 7) avisan por la campana, no en esta pantalla.

## 7. Respuestas a reseñas

La reseña es de quien la escribió y la manda otra cola. Por eso la respuesta tiene en D1 su propia tabla (`dir_place_replies`), área (`respuestas`) y cola. En Supabase es una **vista** sobre `dir_reviews`: no se movió ni se perdió ninguna respuesta vieja, y se ve lo mismo. La tabla no dice quién contestó.

- Cada versión se manda en orden por la función de siempre (`dir_review_reply_write`), que revisa el permiso y guarda el historial.
- Las páginas toman la respuesta de revisión más alta. Sin la copia de reseñas encendida para leer, manda Supabase.
- Una reseña que todavía va en camino a Supabase la contesta Supabase.
- El aviso a la persona sale una vez, cuando Supabase ya tiene la respuesta; si no se pudo, lo termina la tarea del minuto (`reply_tells`).
- Mientras una respuesta espera, ya cuenta como contestada en Estadísticas y el equipo la ve en su cola. Si el equipo decide sobre ella, antes se envía a Supabase. Apagado no se pregunta nada.

## 8. Horario y servicios, sin el contacto

Comparten la revisión con el teléfono y el correo. En D1 van en una tabla aparte (`dir_place_facts`, área `horarios`), solo de negocios reclamados, con cinco columnas: negocio, revisión, fecha, horario y servicios. **Ni teléfono, ni correo, ni sitio, ni dirección, ni otra característica.** Tampoco entran en la cola ni en lo que se recuerda de cada acción. La copia de lectura `negocio`, que ya existía, sí tiene el contacto; esto no la cambia.

- Los dos cambios van en la misma cola y en orden, por las funciones de siempre (`dir_owner_place_update`, solo el horario, y `dir_owner_place_attributes_write`). La 914 rechaza un cambio de contacto que llegue por ahí.
- **El contacto se guarda en Supabase, después de enviar lo pendiente.** Si no se puede enviar, no se guarda y se pide intentar de nuevo.
- La pantalla no junta una revisión nueva con un teléfono viejo: si hubo otro cambio en medio, contesta Supabase.
- Las listas ("abierto ahora" y filtros) y el asistente usan la copia del directorio, que cambia cuando Supabase recibe el cambio, como hoy.
- Otro cambio del negocio en Supabase mientras uno espera (por ejemplo del equipo) gana, y a quien esperaba se le avisa. Al aprobar o rechazar un negocio nuevo, primero se envía lo pendiente.

### Consultas a Supabase, secciones 7 y 8

Sin la revisión de la sesión y la cuenta, igual en todos los modos.

| Acción | Sin copia | Con la copia | D1 primero |
|---|---|---|---|
| Primera respuesta a una reseña con cuenta | 6 | 7 | **6** (5 son del aviso) |
| Corregir una respuesta | 2 | 3 | **1** |
| Guardar el horario, o los servicios | 1 | 3 | **1** |
| Volver a leerlos | 1 | 0 | **0** |
| Guardar el contacto | 1 | 3 | **4** (trae también la copia del horario) |

En la primera respuesta y en el horario **no baja** frente a no tener copia: lo que se gana es que no se pierden si Supabase falla.

### Encender las secciones 7 y 8

Después de las secciones anteriores, con `ficha` ya primero en D1. El orden importa:

1. Desplegar este código en los tres Workers. La 842 tiene que estar aplicada: sin ella, un cambio con revisión vieja se reintentaría sin fin.
2. **Respuestas:** 913 en Supabase y **después** `0052` en D1, que es la que empieza a copiar. Esperar `complete` de `respuestas` en `1` y `compare.mjs --areas=resenas,respuestas` en 0. Entonces `update copy_state set v='1' where area='respuestas' and k='replies'`. Necesita `REVIEWS_D1_READ=1`.
3. **Horario y servicios:** 914 y **después** `0053`. La misma espera, con `--areas=resenas,ficha,negocio,horarios`. Entonces `hours` en `1` (`area='horarios'`) y, unos días después, `attributes`. Necesita `BUSINESS_D1_SYNC=1` y `BUSINESS_D1_READ=1`.

Si la `0052` y la `0053` entran antes que su SQL (wrangler aplica todas las pendientes juntas), esas dos áreas no se copian hasta que llegue; después se completan solas (`encender-d1-en-test.md`, sección 3).

**Regresar:** el interruptor en `0`; es inmediato y lo pendiente se envía igual. Las reversas de 914 y 913 van con su interruptor en `0`, la cola sin filas de esa tabla y `schema` de su área en `0`.

**Pruebas:** `node --test tests/direct-chat/{cambio-sin-guardar,respuestas-primero,horarios-primero}-d1.test.mjs`: 27 pruebas, con lo mismo que la sección 5 y las cinco cuentas que no pueden.

**Sin comprobar:** lo mismo de la sección 5, con la 913 y la 914.

## 9. Respuestas a las preguntas de la ficha

Aquí, solo la respuesta **del negocio** (lo de los demás, en `comunidad-primero-d1.md`): de quien lo maneja, con el nombre del negocio. Va en la tabla que ya se copiaba (`dir_answers`: texto, nombre del negocio, fecha y estado). **No lleva quién contestó ni quién preguntó.** Quien lo hizo va aparte, como en la sección 1, y D1 lo borra al día siguiente.

- D1 revisa que la persona maneje el negocio, que la ficha sea pública y que la pregunta sea de ella y esté publicada. También cuenta: tres respuestas del negocio por pregunta y veinte al día. Lo que no está claro lo contesta la función de siempre (`dir_answer_post`, 285).
- **Supabase vuelve a preguntar todo al recibirla** (`apply_dir_answers`, 916), también lo que D1 no sabe: si la pregunta era de la misma persona, y sus topes. Quien contesta espera ese envío: si no se acepta, recibe el error de siempre en ese momento.
- Si Supabase no contesta, la respuesta queda en D1, se ve en la ficha y se envía después. Si entonces la rechaza, sale de la ficha y se avisa en Mi negocio (sección 6).
- **Una cuenta deshabilitada no pregunta ni contesta** (403). La ruta lo ve en el perfil que ya leía. Guardada primero en D1 nadie ha leído ese perfil: lo revisa Supabase al recibirla (917) y la persona recibe el mismo 403, sin una consulta más. Reportar un texto no lee el perfil y sigue igual.
- Quien dejó de manejar el negocio mientras su respuesta esperaba: **se rechaza**, no queda como respuesta de una persona con el nombre del negocio.
- **Si D1 no contesta, guarda Supabase**, como siempre. Una respuesta nunca cae encima de otra, y la misma acción es una sola por su recibo.
- Antes de reportar una respuesta que todavía va en camino, se envía. La cola del equipo la muestra cuando Supabase ya la tiene.

| Consultas a Supabase, sin la revisión de la sesión | Apagado | Con la copia | D1 primero |
|---|---|---|---|
| El negocio contesta | 4 | 6 | **1** |
| Contesta otra persona | 4 | 6 | 6 |

**Encender,** con `preguntas` ya copiada y leída (`QUESTIONS_D1_SYNC` y `_READ`), sin depender de las secciones anteriores:

1. Desplegar este código en los tres Workers. Las variables siguen igual.
2. `0055` en D1 (necesita la `0051`), y 916 y 917 en Supabase, en ese orden. Ninguna copia de nuevo ni enciende nada.
3. `compare.mjs --areas=resenas,preguntas` en 0.
4. `QUESTIONS_D1_WRITE=1` y desplegar. En un minuto, `leads` de `preguntas` pasa a `1`.
5. `update copy_state set v='1' where area='preguntas' and k='answers'`.

**Regresar:** el mismo `update` con `v='0'`; es inmediato y lo pendiente se envía igual. Después, `QUESTIONS_D1_WRITE=0` (no borrarla: vacía es como si nunca se hubiera usado). Las reversas, `917_closed_accounts_do_not_answer.sql`, `916_answers_from_d1.sql` y `d1_0055_answers_first.sql`, con el interruptor en `0` y la cola sin filas de `dir_answers`.

**Pruebas:** `node --test tests/direct-chat/respuestas-a-preguntas-primero-d1.test.mjs`: 10 pruebas con la ruta y el SQL reales. **Sin comprobar:** lo mismo de la sección 5, con la 916.
