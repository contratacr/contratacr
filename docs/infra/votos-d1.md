# Votos y reacciones de las reseñas de profesionales, en Cloudflare D1

Fecha: 2026-12-25. Parte del octavo de `lo-que-queda-en-supabase.md`. **Apagado por defecto** y sin nada aplicado. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer. La sección 5 trae el paso siguiente: que el voto se guarde primero en D1.

## 1. Qué entra

| | |
|---|---|
| Área | `votos`: de quién es y si se ve cada reseña (`pro_review_states`) y quién la encuentra útil (`pro_review_votes`), en la base privada `contratacr-datos(-test)`. Las reacciones ya se copian en `resenas`: **necesita `REVIEWS_D1_SYNC=1`** |
| Variables | `REVIEW_VOTES_D1_SYNC` copia, `REVIEW_VOTES_D1_READ` lee (solo `1` enciende) |
| SQL | `supabase/migrations/833_professional_review_vote_copies.sql` (después de la 809 y la 814); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0021_professional_review_votes.sql` |
| Lee de la copia | `/api/reviews/votos` GET y `/api/review-reactions?kind=pro` GET, en `src/lib/directory/d1/review-votes-copy.ts` |
| Escribe | en Supabase primero, como antes, con las mismas reglas y topes; copia antes de contestar. Una reseña nueva o editada se copia enseguida; lo que decide el equipo, en el minuto siguiente |

**No se copia** el texto ni las estrellas de la reseña. La respuesta lleva cantidades y lo propio de quien pregunta; nunca quién votó.

**Sigue en Supabase:** votar y reaccionar, un perfil sin reseñas y, en vivo, los teléfonos para quien tiene sesión.

## 2. Permisos

Las mismas respuestas que `review_helpful_state` y `review_reaction_counts`, comparadas en `tests/direct-chat/votos-d1.test.mjs` para visitante, autor, quien votó, otra persona y el profesional. Una reseña oculta o retenida no se cuenta. La persona sale de la sesión, como antes. Cuenta eliminada: sus votos y su autoría salen de la copia.

Si la copia, o la de `resenas`, está vieja, incompleta o falla, contesta Supabase.

## 3. Encender y regresar

1. Los pasos 1 a 4 de `encender-d1-en-test.md`, con `resenas` encendida, la 0021 y la 833.
2. `REVIEW_VOTES_D1_SYNC=1`, desplegar, esperar `complete = 1` del área `votos`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=votos` debe dar `0 differences`.
4. `REVIEW_VOTES_D1_READ=1`, desplegar, revisar (`docs/testing-notes.md`).

Regresar: `REVIEW_VOTES_D1_READ=0`. De inmediato, `update copy_state set v='apagada' where area='votos' and k='schema'` en D1. Quitar el SQL: las dos en `0` y desplegado, la reversa de la 833 **antes** que la de la 814.

## 4. Medido y sin comprobar

Ensayo local (1 170 reseñas y 2 430 votos): 0 diferencias. Los votos de un perfil de 30 reseñas leen 203 filas de D1; las reacciones de 20 reseñas, 158.

**Sin comprobar:** la 833 y la 838 en el Postgres alojado, la D1 real, tiempos y ahorro reales, navegadores y teléfonos.

## 5. Guardar primero en D1

`REVIEW_VOTES_D1_WRITE=1` (apagada por defecto; exige `_SYNC` y `_READ`, y `REVIEWS_D1_SYNC`). El mecanismo es el de `escrituras-d1.md`; el código, `src/lib/directory/review-votes-write.ts`; el SQL, la 838; la migración de D1, la `0026`. Esta sección es la de reseñas de **profesionales**; lo de negocios y las reseñas mismas, en la sección 6.

**Los conteos no se guardan en ninguna parte.** Hay una fila por persona, y el número sale de contarlas. Muchas personas a la vez no se pisan: cada quien solo cambia su fila.

### Quién las escribe y lee

| Quién | Qué hace | Con la variable |
|---|---|---|
| `/api/reviews/votos` POST y `/api/review-reactions` POST con `kind=pro` (botones de la ficha; la app móvil abre el mismo sitio) | vota, reacciona, quita | **D1 primero** |
| Los mismos con GET | conteos y lo propio | la copia |
| `/api/lugar/[slug]/resenas/votos`, y reacciones con `kind=place` | reseñas de negocios | D1 primero solo con `scope` en `all` (sección 6) |
| Eliminar la cuenta (cascada) | borra los suyos | además `olvidarVotos`, en D1 y en la cola, antes y después |
| Ocultar, retener o borrar una reseña; cambiar de dueño un perfil | cambia si se cuenta o quién puede votar | Supabase, y la copia lo trae |
| Asistente, panel, tareas programadas, correos, avisos, auditoría | nada | — |
| Navegador directo | solo podría leer sus propias reacciones; ningún código lo usa | igual |

### Qué regla pone la base y dónde queda

| Regla (`review_helpful_vote`, 604; `review_react`, 720) | Con D1 primero |
|---|---|
| Con sesión | la ruta. Además, cuenta cerrada, eliminada o sin segundo factor: 401 o 403 en vivo, que antes esta ruta no revisaba |
| Reseña publicada y no retenida; no la propia; no en el perfil propio | se mira en D1. Si no está claramente permitido, contesta Supabase con su error de siempre. Al repetirlo, la función de Supabase lo decide otra vez |
| 60 votos nuevos por día (con los de negocios) y 120 reacciones | `review_marks_today` cuenta en Supabase, más lo que esté en la cola. Cerca del tope decide Supabase |
| Una por persona | la llave de la fila, en los dos lados |

**Quitar siempre llega**, aunque la reseña se haya ocultado mientras tanto. Si Supabase rechaza un voto al recibirlo (reseña ocultada o borrada en ese momento), sale también de D1.

**Límite:** la sesión, la cuenta y el tope se preguntan en Supabase. Si no contesta nada, nadie vota, igual que hoy. La cola cubre lo que falla después. Con D1 caída tampoco (503): podría haber en la cola un toque anterior, que llegaría después del último.

### Encender y regresar

1. Las lecturas de `votos` y `resenas` encendidas y `compare.mjs --areas=resenas,votos` en `0 differences`.
2. Desplegar este código, apagado. Después la `0026` en D1 (necesita la `0021` y la `0024`), y la 837 y la 838 en Supabase, en ese orden.
3. `REVIEW_VOTES_D1_WRITE=1` y desplegar. En uno o dos minutos `leads` de `votos` es `1`. El de `resenas` se queda en `0` siempre: solo protege lo que está en la cola. Es así en el código, no una falla: el área no tiene interruptor de escritura y la tarea del minuto no la mira. **No ponerlo en `1` a mano:** esa copia se leería aunque estuviera atrasada. Para saber si las reseñas van primero a D1 se mira `votos`: `select k,v from copy_state where area='votos' and k in('leads','scope');`, con `leads` en `1` y `scope` en `all` (sección 6).

Regresar: `REVIEW_VOTES_D1_WRITE=0` (en `0`, sin borrarla hasta que la cola esté vacía) y desplegar, con las demás en `1` hasta que la cola de `votos` esté vacía. De inmediato, `schema='apagada'` del área `votos` en D1; lo pendiente se envía igual. La reversa de la 838, con la cola vacía, antes que la de la 837 y la de la 833.

## 6. Reseñas y votos de negocios, primero en D1

Fecha: 2026-12-26. **Apagado** y nada aplicado. SQL 905, D1 0044. Usa la misma variable, `REVIEW_VOTES_D1_WRITE`, y además un valor en D1, `scope` del área `votos`, que nace en `off`. No agrega variables. La cola es la de `escrituras-d1.md`.

| Qué escribe la persona | Dónde se guarda primero |
|---|---|
| Reseñar un negocio, o corregir la reseña (con cuenta) | D1 |
| Reseñar a un profesional, o corregirla | D1. El texto va en la cola y en Supabase; la fila de D1 no lo lleva |
| "Me sirvió" y reacciones en reseñas de negocios | D1 |
| Reseña de negocio **sin cuenta** | Supabase: lleva datos de contacto |
| Respuesta del dueño a una reseña | otra cola, apagada: `lo-del-dueno-primero-d1.md`, sección 7 |

**Contacto:** el nombre y el correo que guarda la reseña de un profesional los lee Supabase de la cuenta al recibirla. No pasan por D1.

**Reglas.** Las decide Supabase otra vez al recibir: propia, cuenta suspendida, contacto que no es suyo, topes. En D1 se mira lo que está claro; lo demás sigue el camino de siempre.

**Si Supabase no contesta:** queda guardada, quien la escribió la ve, y se envía después. El dueño recibe su aviso cuando la reseña llegó a Supabase, una sola vez (`review_tells`, tarea de cada minuto). **Si la rechaza después,** sale de D1 y la persona recibe un aviso en la aplicación, sin el motivo.

**Correcciones antes del aviso.** Si la reseña nueva se corrige antes de que el dueño se entere, recibe un solo aviso, de reseña nueva. También si se corrige por el camino de siempre (con `scope` en `off` o la copia atrasada): antes de escribir se termina la nota pendiente (`terminarNota`), con una consulta más a D1. El aviso de un profesional va a quien tiene el perfil en ese momento, no a quien lo tenía al escribirse.

**Votos sobre una reseña en cola.** No se guardan primero en D1: Supabase todavía no la tiene y los rechazaría. Se envía primero la reseña y decide Supabase. Si no contesta, la persona ve que no se guardó.

**D1 caída.** Con la variable en `1`, reseñar, votar y reaccionar contestan 503, **también con `scope` en `off`**: `scope` está en D1, así que sin D1 no se sabe si hay algo en cola, y escribir en Supabase dejaría que lo viejo caiga después encima. Es la misma regla de las solicitudes. Para que no dependan de D1: `REVIEW_VOTES_D1_WRITE` vacía o quitada (no en `0`, que también significa que puede haber cola), solo con la cola de `votos` y `review_tells` vacías, y desplegar.

**Cuentas suspendidas.** No pueden reseñar un negocio ni a un profesional, ni corregir la reseña, con D1 o sin ella: lo hace cumplir la base (SQL 906 en negocios, 261 en profesionales). Con la variable en `1` el sitio lo revisa antes y contesta 403, con un mensaje claro. Sin ella nada cambia: en profesionales se ve el error general de siempre, y en negocios la persona puede reseñar hasta que se aplique la 906, que contesta 403. Corregir una reseña de profesional que el equipo retiró contesta también 403, con su propio mensaje, solo con la variable puesta. No impide eliminar la cuenta, ocultar la reseña ni responderla.

### Medido en local

Consultas por acción, copiando (antes) y con D1 primero (después):

| Acción | Supabase antes | Supabase después | D1 antes | D1 después |
|---|---|---|---|---|
| Reseñar un negocio | 9 | 10 | 5 | 8 |
| Corregirla | 6 | 7 | 5 | 8 |
| Reseñar a un profesional | 8 | 9 | 3 | 7 |
| Corregirla | 5 | 7 | 1 | 7 |
| "Me sirvió" en un negocio | 2 | 3 | 8 | 5 |
| Reacción en un negocio | 2 | 3 | 7 | 4 |

**No ahorra consultas a Supabase: agrega una, o dos al corregir la de un profesional.** Lo que se gana es que la reseña no se pierde si Supabase falla al guardarla. La que se agrega es la revisión de la cuenta, que estas rutas no hacían; deja de pedirse cuando la sesión ya viene confirmada. La otra es la de la cuenta suspendida, que se pide junto con el nombre, solo con la variable en `1`. Las demás son de cuentas, del tope diario y de avisos: bajan cuando se mude eso.

### Encender y regresar

1. Lo de la sección 5 encendido, y la 905 en Supabase, después de la 838 y la 904.
2. La `0044` y la `0045` en D1 (la primera necesita la `0026` y la `0027`; la segunda, nada), y desplegar. El orden entre las dos no importa.
3. `compare.mjs --areas=resenas,votos` en `0 differences`.
4. En `contratacr-datos-test`: `update copy_state set v='all' where area='votos' and k='scope'`. No necesita despliegue.

Regresar, de inmediato: el mismo `update` con `v='off'`. Lo que estaba en la cola se envía igual. La reversa de la 906 va en cualquier momento. La de la 905, con la cola de `votos` vacía, va antes que la de la 904 y la de la 838.

**Sin comprobar:** la 905 y la 906 en el Postgres alojado, la 0044 en la D1 real, tiempos reales, navegadores y teléfonos.

### Guardados y seguidores

- **Favoritos y listas propias:** ya van primero a D1 (`escrituras-d1.md`; `guardados-d1.md`, sección 7).
- **Listas compartidas, y vehículos y propiedades guardados:** siguen en Supabase (`guardados-d1.md`, sección 7). Guardar un anuncio exige saber que no es propio, y el vendedor no se copia a D1.
- **Seguidores:** no hay nada que mudar. `professional_follows` solo se cuenta; ninguna pantalla permite seguir.
