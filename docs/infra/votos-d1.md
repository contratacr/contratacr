# Votos y reacciones de las reseñas de profesionales, en Cloudflare D1

Fecha: 2026-12-25. Parte del octavo de `lo-que-queda-en-supabase.md`. **Apagado por defecto** y sin nada aplicado. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer.

## 1. Qué entra

| | |
|---|---|
| Área | `votos`: de quién es y si se ve cada reseña (`pro_review_states`) y quién la encuentra útil (`pro_review_votes`), en la base privada `contratacr-datos(-test)`. Las reacciones ya se copian en `resenas`: **necesita `REVIEWS_D1_SYNC=1`** |
| Variables | `REVIEW_VOTES_D1_SYNC` copia, `REVIEW_VOTES_D1_READ` lee (solo `1` enciende) |
| SQL | `docs/infra/por-aplicar/833_professional_review_vote_copies.sql` (después de la 809 y la 814); reversa en `docs/infra/rollback` |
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

**Sin comprobar:** la 833 en el Postgres alojado, la D1 real, tiempos y ahorro reales, navegadores y teléfonos.
