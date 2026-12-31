# Reservar una mesa, primero en D1

Fecha: 2026-12-30. Escrito y probado en local. **Nada aplicado ni encendido.** Usa la cola cifrada de `negocio-primero-d1.md`; aquí solo está lo que cambia.

## 1. Qué cubre

Variable `RESERVATIONS_D1_WRITE`, interruptor `first:reservations` (`0`, `compare` o `1`).

| | Qué pasa si Supabase no contesta |
|---|---|
| Reservar, con cuenta o sin ella | se guarda cifrada; la persona recibe su referencia y su enlace privado, que ya la muestra |
| Lo que decide el negocio: confirmar, rechazar, cancelar, llegó, no llegó, mesa lista | se guarda, y quien lo hizo lo ve así en su lista |

**Los avisos se dan cuando Supabase la tiene**, no antes: el del negocio, y el que se le manda a quien reservó. Si llega y no se puede avisar, no se da por terminada: se repite, sin reservar otra vez. Si otra persona la hizo llegar al reservar después, los avisos los da la tarea de cada minuto.

**Sin cuenta** no hay campana. Si Supabase la rechaza después, se le escribe al correo que dejó, y su enlace dice "Rechazada" hasta que termina ese día. Con cuenta, un aviso en la campana y lo mismo en el enlace. Si solo dejó teléfono, queda el enlace.

**Si pasa la hora de la mesa** y la base contesta sin tomarla, se da por no hecha y se avisa, también si estaba apartada. Una apartada dice en su enlace que está detenida y que no se tome como confirmada; mientras tanto no se puede cancelar.

## 2. Reglas propias

- **Campos:** se acepta aquí solo si la copia dice que hay lugar, con una hora más de la anticipación que pide el negocio. Las que esperan del mismo día y hora se restan de los campos: si todavía cabe, se acepta sin esperar a las otras; si no cabe, se mandan antes y decide Supabase. Así dos personas no reciben el mismo lugar, tampoco a la vez.
- **Alcance:** una reserva solo cuenta para su negocio, su día y su hora. No frena al dueño que guarda su contacto ni a quien reserva otra hora.
- **Topes:** con cuenta, los de siempre se miran en la copia, más lo que esa persona tiene en espera. Sin cuenta no se puede: la copia no dice de qué aparato es cada una. Los pone Supabase, y puede ser después.
- **Enlace privado:** la cola guarda su huella, la misma que guarda Supabase, nunca el enlace. Si el número de la reserva ya existe, decide Supabase y no se entrega ningún enlace. Cancelar por el enlace espera a que la reserva llegue.
- **Otra cuenta o aparato:** la fila es de quien la hizo. Quien repite el número de otro recibe un rechazo.
- **Cuenta eliminada:** lo que esperaba se borra; lo que ya llegó, como en `contactos-d1.md`, sección 7.

**No pasa por aquí:** la lista de espera (es de este momento: el negocio tiene que verla ya), cancelar por el enlace (no lleva datos, y la copia no conoce la huella a propósito), los ajustes de reservas (son de `ficha`, sin datos de contacto) y las decisiones desde Pro, donde el papel del empleado lo comprueba la función.

Lo que no se puede guardar y lo apartado: `negocio-primero-d1.md`, sección 3.

## 3. Encender en test

Necesita la base cifrada (`datos-de-contacto.md`) y las copias `resenas`, `ficha`, `contactos` y `avisos`. No necesita la 955.

**Antes que nada, `RATE_LIMIT_DO=on`** en ese ambiente (`docs/pro/rate-limits.md`, *Turn on*). Con los límites en Supabase, una caída responde 503 antes de llegar aquí. Sin eso, la publicación se detiene al poner la variable.

1. Publicar el código. No cambia nada.
2. Supabase: **960**.
3. La base cifrada: **0005**, después de la 0004 (las columnas de lo apartado llegan con la 0012; `npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc` aplica las que falten).
4. `RESERVATIONS_D1_WRITE=1` en `D1_SWITCHES`, y publicar.
5. `update contact_state set v='compare' where k='first:reservations'`, y `node scripts/cambio/uso-real-en-test.mjs --env=<archivo> --areas=reservas`. Crea su propio restaurante, lo publica mientras corre y lo retira. Reserva por teléfono: no sale ningún correo.
6. Con 10 iguales o más y ningún `reservations_db_no`: `v='1'`, y correrlo otra vez. Después, que no haya apartadas (`negocio-primero-d1.md`, sección 4).

Un `_db_no` puede salir de alguien sin cuenta que pasó el tope de tres; cualquier otro hay que mirarlo.

## 4. Volver

`update contact_state set v='0' where k='first:reservations'`, de inmediato. La variable pasa a `0`, no se quita, hasta que no quede ninguna fila de `reservations` en `sealed_writes`, incluidas las rechazadas que su enlace todavía muestra: sin ella, el enlace deja de abrir. Con la tabla vacía: `docs/infra/rollback/960_reservations_from_d1.sql` y `docs/infra/rollback/d1_contacto_0005_sealed_links.sql`.

## 5. Pruebas

`node --test tests/direct-chat/reservas-primero-d1.test.mjs` (13), con las rutas y el SQL reales en memoria: iguales con todo apagado, en `0`, comparando y encendido; sin respuesta y respuesta perdida; cortada antes de avisar; otra cuenta, otro aparato y sin sesión; los últimos campos; rechazo tardío con cuenta y sin ella; cancelar una que espera; volver con algo en espera; dos toques a la vez; cuenta eliminada; sin base, llave, 0005 ni 960. Texto inválido, rechazos, apartadas y dos personas a la vez: `cola-sin-trabas-d1.test.mjs`.

**Sin comprobar:** nada alojado; las pantallas en un teléfono; un correo de verdad.
