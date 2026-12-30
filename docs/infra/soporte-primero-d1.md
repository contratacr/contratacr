# Soporte: abrir un caso y escribir en él, primero en D1

Fecha: 2026-12-30. Escrito y probado en local. **Nada aplicado ni encendido.** Usa la cola cifrada de `negocio-primero-d1.md` y los avisos al llegar de `reservas-primero-d1.md`; aquí solo está lo que cambia.

## 1. Qué cubre

Variable `SUPPORT_D1_WRITE`, interruptor `first:support` (`0`, `compare` o `1`).

| | Qué pasa si Supabase no contesta |
|---|---|
| Abrir un caso, con cuenta o sin ella | se guarda cifrado y la persona ve lo mismo de siempre. Con cuenta, ya sale en su lista, sin número |
| Escribir en un caso propio, con archivos o sin ellos | se guarda y se ve en la conversación. También en un caso que todavía espera |
| Subir un archivo para el mensaje | si la base no dice de quién es el caso, lo dice la copia. El archivo va donde siempre |

**Cuando Supabase lo tiene:** el número del caso, el correo de "recibimos su caso" y el registro de quién lo hizo. El equipo lo ve desde ese momento, no antes.

## 2. Reglas propias

- **En orden:** varios mensajes del mismo caso esperan en fila. Uno no llega antes que el anterior, y escribir no hace esperar a la persona por el que acaba de fallar.
- **El mismo caso antes y después:** su identificador es la llave de su envío (961). Con el de un caso ajeno no se toca nada: Supabase lo rechaza.
- **De quién es:** lo dice `case_states`, y Supabase lo pregunta otra vez. El nombre y el correo de una cuenta son los de su perfil al llegar, no los escritos en el formulario.
- **"Se resolvió" y "sigue el problema"** (`estados-primero-d1.md`) van después de lo escrito. Si eso no se puede mandar, "inténtelo de nuevo".
- **Rechazado después:** con cuenta, un aviso en la campana. Sin cuenta, un correo a la dirección que dejó.
- **Cuenta cerrada o suspendida:** puede escribir a soporte, como hoy. **Eliminada:** lo que esperaba se borra.

**No pasa por aquí:** abrir un caso con archivos (solo viajan en el correo al equipo, que sale con la ruta), contestar desde el enlace privado sin cuenta, reabrir con texto, los casos de Pro y lo que hace el equipo.

## 3. Encender en test

Necesita la base cifrada (`datos-de-contacto.md`) y el área `estados`. No necesita 955 ni 960.

1. Publicar el código. No cambia nada.
2. Supabase: **961**.
3. La base cifrada: **0006**, después de 0004 y 0005 (`npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc` aplica las que falten).
4. `SUPPORT_D1_WRITE=1` en `D1_SWITCHES`, y publicar.
5. `update contact_state set v='compare' where k='first:support'`, y `node scripts/cambio/uso-real-en-test.mjs --env=<archivo> --areas=soporte`. Usa direcciones a las que no se manda nada. Si un caso no se pudiera guardar, la ruta escribe al buzón de soporte, como siempre.
6. Con 10 iguales o más y ningún `support_db_no`: `v='1'`, y correrlo otra vez.

Un `_db_no` puede salir de una llave repetida con otro texto; cualquier otro hay que mirarlo.

## 4. Volver

`update contact_state set v='0' where k='first:support'`, de inmediato. La variable pasa a `0`, no se quita, hasta que no quede ninguna fila de `support` en `sealed_writes`. Con la tabla vacía: `docs/infra/rollback/961_support_from_d1.sql` y `docs/infra/rollback/d1_contacto_0006_support_first.sql`.

## 5. Pruebas

`node --test tests/direct-chat/soporte-primero-d1.test.mjs` (12), con las rutas y el SQL reales en memoria: iguales con todo apagado, en `0`, comparando y encendido; sin respuesta, en orden, y respuesta perdida; con cuenta, sin ella y con archivos; otra cuenta, sin sesión y una fila pasada a otra persona; rechazo tardío; volver con algo en espera; dos toques; cuenta eliminada; sin base, llave, 0006 ni 961.

**Sin comprobar:** nada alojado; las pantallas en un teléfono; un correo de verdad.

## 6. Reseñas sin cuenta: se quedan como están, y por qué

Hoy se aceptan solo si ese aparato contactó antes al negocio, y eso lo sabe `dir_place_contacts`, que a propósito no se copia. D1 no puede decir que está claramente permitido, y la regla de todo este traspaso es no decir "guardado" sin saberlo. Además, quien la escribe no deja ninguna dirección: si Supabase la rechazara después, no habría cómo decírselo.

Hoy, si Supabase no contesta, la ruta lo dice y la persona conserva su texto. No se pierde nada.

**Recomendado:** mudarlas cuando se mude `dir_place_contacts`, en la misma noche. Para hacerlo antes haría falta copiar a la base cifrada, por negocio, la huella del aparato y la fecha del contacto, y que la página muestre "la estamos guardando" en lugar de darla por publicada. Son pocas reseñas y el cambio agrega una copia de quién contactó a quién; no lo vale.
