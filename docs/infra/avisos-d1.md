# Avisos en Cloudflare D1

Fecha: 2026-12-24. Parte del paso 7 de `salida-de-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, `/api/notifications` hace las mismas consultas de antes con la sesión de la persona. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer.

## 1. Qué entra

| | |
|---|---|
| Área | `avisos`: la tabla `notifications`, en la base privada `contratacr-datos(-test)` |
| Variables | `NOTICES_D1_SYNC` copia, `NOTICES_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `supabase/migrations/823_notice_copies.sql` (después de la 808); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0014_notices.sql` |
| Lee de la copia | `/api/notifications` GET (`src/lib/notifications/copia.ts`) |
| Escribe | igual que antes, en Supabase. Marcar y borrar copian antes de responder; lo demás, en la corrida del minuto |

**No entra:** la cola de push (`notification_push_outbox`, `notification_push_deliveries`), `notification_once_receipts` ni `user_push_tokens`. El push sigue naciendo del trigger de Supabase al insertar el aviso, así que esta copia no puede perder ni repetir ninguno. Se mudan la noche del cambio, como la cola de correo (`actividad-d1.md`). El contador de no leídos que pinta el armazón de cada página sigue leyendo Supabase.

**Lo que solo escribe SQL** (mensajes, postulaciones, seguir, avisos del panel, Pro, limpieza diaria) también llega: lo anotan los triggers de la 823.

## 2. Que no se vea atrasado

La copia va normalmente hasta un minuto atrás (si la corrida falla, se acepta con hasta 10 minutos) y el canal avisa al instante. Por eso el navegador pide `fresco=1`, que contesta Supabase como siempre, durante los dos minutos que siguen a: abrir la página (quizá desde un push), una señal de cualquiera de los dos canales, un `notificationsChanged` y volver a mirarla (foco, visibilidad o volver a la app) (`src/lib/notifications/mis-avisos.ts`). La copia contesta el resto, que es el sondeo de una pestaña quieta. Una página abierta con la versión anterior no manda `fresco`: hasta recargar puede tardar un minuto más.

## 3. Permisos

La copia no tiene RLS. Con `NOTICES_D1_READ` encendida, antes de contestar (también con `fresco=1`) se comprueba en vivo lo que hoy pone la base:

| Regla | Prueba (`tests/direct-chat/avisos-d1.test.mjs`) |
|---|---|
| Cada quien ve, cuenta, marca y borra solo lo suyo; sin sesión, nada | "another account cannot…" (apagado y encendido) |
| Una cuenta cerrada no lee, marca ni borra | "a closed account reads nothing…" |
| Segundo factor para quien lo tiene y para todo administrador | "the notices of the panel…" |
| `admin_attention` solo para un administrador activo | la misma |

Si la copia está vieja, incompleta o falla, se contesta desde Supabase con los mismos filtros. Si no se puede comprobar la cuenta, se contesta 503 y la pantalla se queda como estaba.

**Con todo apagado sigue como antes:** una cuenta cerrada con la sesión todavía abierta puede leer, marcar y borrar sus propios avisos por esta ruta. Al encender la lectura recibe 401.

## 4. Cuenta eliminada

Sus avisos se borran en Supabase (cascada y migración 166, también los de otros que la nombran), los triggers lo anotan y `process.ts` copia antes de terminar (`refreshAreas()`). **Con el área apagada no se copia nada:** si se apaga y no se va a volver a usar, vaciar la tabla (`delete from notifications` en `contratacr-datos`).

## 5. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0014 y la 0030, y Supabase la 823 y la 845 (con las que ellas piden: `avisos-primero-d1.md`).
2. `NOTICES_D1_SYNC=1` en el ambiente de GitHub, desplegar. Esperar `complete = 1` del área `avisos`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=avisos` debe dar `0 differences`.
4. `NOTICES_D1_READ=1`, desplegar, revisar (`docs/testing-notes.md`).

## 6. Regresar

- Con despliegue: `NOTICES_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='avisos' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 823 **antes** que la de la 808.

No se mueve ningún dato: Supabase siempre está completo.

**Que D1 los guarde primero**, por persona y apagado: `avisos-primero-d1.md`. Desde ese cambio el área copia también rol y cuenta cerrada (`account_states`): necesita la 845 y la 0030, y sin ellas la copia se detiene y contesta Supabase.

## 7. Consumo y sin comprobar

Encendido, cada lectura y escritura todavía pregunta a Supabase por la cuenta y una fila de `profiles`: no baja la carga; prepara la mudanza. Cada marcar o borrar pide además los cambios pendientes y detiene la copia un instante para todos (contestan desde Supabase). Los avisos en masa suman una nota corta por fila.

**Sin comprobar:** la 823 en el Postgres alojado, la D1 real, el tamaño y tiempo de la primera copia, navegadores y teléfonos.
