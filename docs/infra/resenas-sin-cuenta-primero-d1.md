# Reseñas sin cuenta, primero en D1

Fecha: 2026-12-30. Escrito y probado en local. **Nada aplicado ni encendido.** Usa la cola cifrada de `negocio-primero-d1.md` y los avisos al llegar de `reservas-primero-d1.md`; aquí solo está lo que cambia. Reemplaza la decisión anterior de dejarlas para el final (`soporte-primero-d1.md`, sección 6).

## 1. Qué cubre

Variable `GUEST_REVIEWS_D1_WRITE`, interruptor `first:guests` (`0`, `compare` o `1`).

| | Qué pasa si Supabase no contesta |
|---|---|
| Contactar a un negocio desde su ficha, sin cuenta (`dir_place_contacts`) | se guarda cifrado y llega después. A nadie se le dice nada, como hoy |
| Reseñar sin cuenta un negocio ya contactado | se guarda cifrada. La ficha le dice a esa persona "Su reseña quedó guardada. La publicaremos en unos minutos" |

**Cuando Supabase la tiene:** se publica, cambia el promedio y se avisa al negocio. Antes, nadie más la ve.

## 2. Cómo se sabe que ese aparato contactó antes

**Lo comprueba Supabase antes de aceptar, en el momento del contacto, no al reseñar.** Al registrarlo, Supabase dice cuándo fue y si ese aparato ya reseñó ahí. El sitio firma esa respuesta y la guarda en una cookie del mismo aparato que la página no puede leer. Al reseñar, D1 acepta solo con esa prueba.

- **No se copia quién contactó a quién.** La prueba la tiene únicamente el aparato, y vale para ese negocio, ese contacto y ese aparato.
- **Sin prueba decide Supabase, como hoy:** contactos de antes de encender, los de más de 88 días y los que todavía esperan. Si no contesta, "intente de nuevo", y el texto sigue en la caja.
- **Una por aparato y negocio:** el número de la reseña sale de los dos, con la llave del servidor. Así la copia de reseñas dice si ya existe, sin saber de quién es.
- **El negocio** tiene que estar público y recibir reseñas según la copia.

Lo que no se puede guardar y lo apartado: `negocio-primero-d1.md`, sección 3.

## 3. Cómo se avisa un rechazo tardío

Casi no puede pasar: queda el caso de que el negocio deje de estar publicado en esos minutos. Quien escribe no deja correo ni teléfono, y pedírselo solo para esto no vale la pena. **Se le dice en la misma ficha, en el mismo aparato, durante 30 días:** "No pudimos publicar su reseña", con lo que escribió para que no lo pierda. Si no vuelve a esa ficha, o borra las cookies, no se entera. Si quedó apartada, la ficha dice que está guardada y que el equipo la revisa.

Otro aparato no ve nada. La cookie que la página sí lee (`ccr_dir_espera_…`) solo dice que hay algo que preguntar.

## 4. Un cambio aunque el interruptor esté en `0`

Con la variable puesta, repetir el mismo envío devuelve la misma reseña. Hoy responde "Revise los datos", porque cada intento lleva otro número. Sin la variable, todo es idéntico a hoy.

## 5. Encender en test

Necesita la base cifrada (`datos-de-contacto.md`) y las copias `resenas`, `ficha` y `negocio`. No necesita 955, 960 ni 961.

**Antes que nada, `RATE_LIMIT_DO=on`** en ese ambiente (`docs/pro/rate-limits.md`, *Turn on*). Con los límites en Supabase, una caída responde 503 antes de llegar aquí. Sin eso, la publicación se detiene al poner la variable.

1. Publicar el código. No cambia nada.
2. Supabase: **980**.
3. La base cifrada: **0008**, después de las anteriores (`npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc` aplica las que falten).
4. `GUEST_REVIEWS_D1_WRITE=1` en `D1_SWITCHES`, y publicar.
5. `update contact_state set v='compare' where k='first:guests'`, y `node scripts/cambio/uso-real-en-test.mjs --env=<archivo> --areas=resenas`. Crea su propio restaurante, lo publica mientras corre y lo retira.
6. Con 10 iguales o más y ningún `guests_db_no`: `v='1'`, y correrlo otra vez. Después, que no haya apartadas (`negocio-primero-d1.md`, sección 4).

`guests_d1_no` no lo detiene: son los que no tienen prueba. Un `_db_no` puede salir de un aparato que pasó de 30 contactos en un día; cualquier otro hay que mirarlo.

## 6. Volver

`update contact_state set v='0' where k='first:guests'`, de inmediato. La variable pasa a `0`, no se quita, hasta que no quede ninguna fila de `guests` en `sealed_writes`, incluidas las rechazadas que la ficha todavía muestra. Con la tabla vacía: `docs/infra/rollback/980_guest_reviews_from_d1.sql` y `docs/infra/rollback/d1_contacto_0008_guest_reviews.sql`.

Si se quita la variable y meses después se vuelve a poner, una prueba de antes puede no saber de una reseña hecha en medio: se diría guardada y se rechazaría después. Vencen a los 88 días.

## 7. Pruebas

`node --test tests/direct-chat/resenas-sin-cuenta-primero-d1.test.mjs` (11), con las rutas y el SQL reales en memoria: iguales con todo apagado, en `0`, comparando y encendido; sin respuesta y respuesta perdida; cortada antes de avisar; el contacto que espera; otro aparato, otro negocio, contacto viejo y prueba alterada; una por aparato; rechazo tardío; volver con algo en espera; dos toques a la vez; con cuenta, sin cambios; sin base, llave, 0008 ni 980. Texto inválido, rechazos y apartadas: `cola-sin-trabas-d1.test.mjs`.

**Sin comprobar:** nada alojado; el aviso de la ficha en un teléfono.
