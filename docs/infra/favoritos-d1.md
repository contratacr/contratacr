# Lo que cada persona guarda, en Cloudflare D1

Fecha: 2026-12-25. Es el primero de `lo-que-queda-en-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, todo se consulta como antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer.

## 1. Qué entra

| | |
|---|---|
| Área | `favoritos`: promociones, empleos y solicitudes (`saved_item_rows`) y profesionales (`saved_professional_rows`), en la base privada `contratacr-datos(-test)`. Las listas de negocios son otra área, `guardados` |
| Variables | `FAVORITES_D1_SYNC` copia, `FAVORITES_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `supabase/migrations/831_favorite_copies.sql` (después de la 814); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0019_favorites.sql` |
| Lee de la copia | el armazón de **cada página con sesión** (2 consultas menos a Supabase) y `/api/saved` GET: botones, Favoritos y Mi panel (`src/lib/saved/copia.ts`) |
| Escribe | en Supabase primero, como antes; `/api/saved` y el asistente copian antes de contestar. Con `FAVORITES_D1_WRITE`, apagada, D1 guarda primero: `escrituras-d1.md` |

El nombre y los datos de hoy de los profesionales guardados salen de la copia de profesionales cuando `PROFESSIONALS_D1_READ` está en 1; por quien no está ahí (ya no es público) se pregunta a Supabase.

**Sigue en Supabase:** la pregunta del asistente "¿ya lo tiene guardado?", porque decide lo que ofrece hacer.

Cada fila lleva la tarjeta como estaba al guardarla. Las que escribe el sitio no tienen teléfono ni correo. La escribe el navegador de su dueño, así que una de más de 16 KB no se copia: esa lista completa la contesta Supabase.

## 2. Permisos

La copia no tiene RLS. Con la lectura encendida se comprueba en vivo, antes de contestar:

| Regla | Prueba (`tests/direct-chat/favoritos-d1.test.mjs`) |
|---|---|
| Cada quien ve, agrega y quita solo lo suyo; sin sesión, nada | "another account cannot…" (apagado y encendido) |
| Una cuenta cerrada no lee ni cambia nada, y el armazón no le pone guardados | "a closed account…", "the switches travel…" |
| Segundo factor para quien lo tiene y para todo administrador | "a closed account…" |

Si la copia está vieja, incompleta, lenta o falla, contesta Supabase con los mismos filtros. Si no se puede comprobar la cuenta, `/api/saved` contesta 503 y la pantalla se queda como estaba.

**Con todo apagado sigue como antes:** `/api/saved` no pregunta si la cuenta está cerrada. Al encender la lectura contesta 401.

**Cuenta eliminada:** sus guardados, y los de otros que apuntan a lo que publicó, se borran en Supabase; los triggers lo anotan y `process.ts` copia antes de terminar. Con el área apagada no se copia nada: si no se va a volver a usar, vaciar las dos tablas en `contratacr-datos`.

## 3. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0019 y Supabase la 831.
2. `FAVORITES_D1_SYNC=1` en el ambiente de GitHub, desplegar. Esperar `complete = 1` del área `favoritos`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=favoritos` debe dar `0 differences`.
4. `FAVORITES_D1_READ=1`, desplegar, revisar (`docs/testing-notes.md`).

## 4. Regresar

- Con despliegue: `FAVORITES_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='favoritos' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 831 **antes** que la de la 814.

No se mueve ningún dato: Supabase siempre está completo.

## 5. Medido y sin comprobar

Ensayo local (`compare.mjs --bench`, 1 200 guardados y 600 profesionales): 0 diferencias. Los botones de una página leen 57 filas de D1; las listas de una persona, 43 y 26.

El armazón pide 2 consultas menos y no agrega ninguna. `/api/saved` cambia sus lecturas por la revisión de la cuenta. Guardar o quitar agrega esa revisión y la pregunta por los cambios pendientes, y detiene la copia un instante para todos (contesta Supabase).

**Sin comprobar:** la 831 en el Postgres alojado, la D1 real, el tiempo de la primera copia, el ahorro real por página, navegadores y teléfonos.
