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

`REVIEW_VOTES_D1_WRITE=1` (apagada por defecto; exige `_SYNC` y `_READ`, y `REVIEWS_D1_SYNC`). El mecanismo es el de `escrituras-d1.md`; el código, `src/lib/directory/review-votes-write.ts`; el SQL, la 838; la migración de D1, la `0026`. Solo reseñas de **profesionales**: las de negocios siguen en Supabase, aunque la tabla de reacciones sea la misma.

**Los conteos no se guardan en ninguna parte.** Hay una fila por persona, y el número sale de contarlas. Muchas personas a la vez no se pisan: cada quien solo cambia su fila.

### Quién las escribe y lee

| Quién | Qué hace | Con la variable |
|---|---|---|
| `/api/reviews/votos` POST y `/api/review-reactions` POST con `kind=pro` (botones de la ficha; la app móvil abre el mismo sitio) | vota, reacciona, quita | **D1 primero** |
| Los mismos con GET | conteos y lo propio | la copia |
| `/api/lugar/[slug]/resenas/votos`, y reacciones con `kind=place` | reseñas de negocios | Supabase, como antes |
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
3. `REVIEW_VOTES_D1_WRITE=1` y desplegar. En uno o dos minutos `leads` de `votos` es `1`. El de `resenas` se queda en `0` siempre: solo protege lo que está en la cola.

Regresar: `REVIEW_VOTES_D1_WRITE=0` (en `0`, sin borrarla hasta que la cola esté vacía) y desplegar, con las demás en `1` hasta que la cola de `votos` esté vacía. De inmediato, `schema='apagada'` del área `votos` en D1; lo pendiente se envía igual. La reversa de la 838, con la cola vacía, antes que la de la 837 y la de la 833.
