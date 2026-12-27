# La ficha y el perfil propios: no volver a pedirlos si no cambiaron

Fecha: 2026-12-27. Área `propia`. **Apagada por defecto**, y nada aplicado en test ni en producción.

## 1. Por qué no se copiaron las columnas

La idea era leer de D1 lo que la persona ve de su ficha y su perfil en Mi panel, sin los datos de contacto o identidad, que no van a D1. **No se construyó: no baja.** Son 3 pedidos cada vez, con las sesiones en D1 (medido con las rutas reales): confirmar a la persona, la ficha y el perfil. Las dos filas llevan datos de los que no van, y el panel los necesita para pintar lo primero:

| Fila | Qué necesita el panel y no va a D1 |
|---|---|
| Perfil | nombre, teléfono y cédula: el encabezado, Datos básicos y si la identidad está completa |
| Ficha | WhatsApp, teléfono de llamadas, correo, dirección y redes: Mi perfil, qué falta por completar y Estadísticas |

Con la copia, las tres preguntas seguirían, más cortas: **de 3 a 3**. Juntar las dos lecturas en una función las dejaría en 2, pero eso no depende de D1. Pedir el contacto después haría parpadear el panel. Esta cuenta es leída en el código; la copia no se hizo.

**Columnas, una por una.** Quedarían fuera:

- `profiles` (33): `email`, `phone`, `cedula`, `full_name`, `date_of_birth`, `client_identity_status`, `client_identity_verified_at`, `client_identity_provider`, `disabled_reason`, `whatsapp_opt_in`, `whatsapp_opt_in_at`, y las de origen (`created_*` de ambiente, `acquisition_*`), que ninguna pantalla muestra.
- `professionals` (68): `whatsapp`, `call_phone`, `contact_email`, `address`, `formatted_address`, `lat`, `lng`, `workplaces`, `social_links`, `cv_profile`, `id_document_note`, `no_cr_id`, `verification_reason`, `banned_reason`, y las de origen. `bio`, `certifications` y `portfolio_items` son texto libre: pueden llevar un teléfono.
- Lo demás (oficios, servicios, zonas, precios, idiomas, fotos, calificación, horario, estados y fechas) sí podría ir; lo público ya tiene copia en `profesionales-d1.md`.

## 2. Qué se hizo

Mi panel vuelve a pedir las dos filas cada vez que se abre y cada vez que la persona vuelve a la pestaña, y casi siempre son las mismas. D1 guarda **una marca por cuenta** (`own_row_stamps`: la cuenta y 32 letras), que es otra después de cualquier cambio en las dos filas. Sale del número de la cuenta y de las dos transacciones que las escribieron: no dice nada de lo que contienen.

1. Al leer las filas, el servidor da también la marca. El navegador guarda las dos cosas en memoria.
2. La vez siguiente manda la marca. Si es la misma, el servidor contesta `{igual:true}` y se usa lo que ya estaba: no se le pregunta nada a Supabase.
3. Si no es la misma, o hay cualquier duda, se leen como hoy.

Pedidos a Supabase, con las rutas y la puerta de sesión reales (`SESSION_COUNT=1 node --test tests/direct-chat/sesion-en-d1.test.mjs`). Igual para cliente y profesional:

| Ficha y perfil propios | Hoy | Sesiones en D1 | Y esto encendido |
|---|---|---|---|
| La primera vez en el documento | 4 | 3 | 3 |
| Volver a la pestaña o abrir otra vez el panel, sin cambios | 4 | 3 | **0** |
| Después de un cambio | 4 | 3 | 3 |

Los 4 de hoy incluyen la revisión del segundo factor antes de la ruta. En D1 es 1 lectura más. Cada vez que alguien guarda su ficha o su perfil hay 1 pedido más, para copiar la marca. Recargar la página completa cuenta como primera vez: la marca no se guarda en el teléfono.

**Necesita `SESSIONS_D1_READ`.** Sin eso contesta Supabase, con los mismos pedidos de hoy.

| | |
|---|---|
| Variables | `OWN_ROWS_D1_SYNC` copia, `OWN_ROWS_D1_READ` lee |
| Interruptor en D1 | `copy_state`, `area='propia'`, `k='scope'`: `off`, `compare` o `all` |
| SQL | `918_own_row_stamps.sql`, después de la 808, la 813 y la 848 |
| D1 `datos` | `0061_own_rows.sql` |
| Código | `src/lib/session/own-stamp.ts`, que solo se carga con las dos variables, y `my-account.ts` en el navegador |

## 3. Permisos

- La persona sale siempre de la sesión. La marca de otra cuenta no sirve, y lleva el número de la cuenta: dos no coinciden aunque se escriban a la vez.
- "Igual" no da ningún dato, y solo lo recibe quien D1 confirmó en ese pedido con la cuenta abierta y el segundo factor. Cuenta cerrada, eliminada, bloqueada, del equipo o sin sesión: como hoy.
- Las filas las sigue dando solo Supabase, con la persona confirmada por el servidor de cuentas.
- El navegador usa lo guardado solo con la misma cuenta en la pantalla y en la sesión, y lo borra al guardar, al salir y sin sesión.

## 4. Cambios propios

Se ven en la lectura siguiente, también en otro aparato: quien guarda detiene la copia, escribe y copia la marca antes de contestar. Si no se puede copiar, queda detenida y contesta Supabase. La marca se lee **antes** que las filas: nunca son más viejas que ella.

Lo mismo al registrarse, agregar o verificar la cédula, pedir revisión, publicar una solicitud, cambiar el correo, el horario o los casos de éxito desde Pro, usar el asistente y cerrar la cuenta; y con lo que el equipo decide sobre la identidad. **Llega en 1 minuto, 3 como máximo:** una reseña nueva, un cambio de nombre de una categoría, una foto o una cuenta que retira el equipo y lo hecho por consola. Hoy eso se ve al volver a la pestaña. Una prueba falla si aparece otro lugar que escriba estas filas sin avisar.

Si la nota de un cambio falla en la base, crear la cuenta sigue funcionando; los demás cambios se deshacen con ella, como en `barra-d1.md`.

## 5. Encender y regresar

1. La 918 y la 0061, en cualquier orden, y desplegar.
2. `OWN_ROWS_D1_SYNC=1` y desplegar. Esperar `complete=1` en el área `propia`, y `node scripts/data-d1/compare.mjs --project=<ref> --areas=propia` con `0 differences`.
3. `OWN_ROWS_D1_READ=1` y desplegar. Sigue sin usarse.
4. `update copy_state set v='compare' where area='propia' and k='scope';` Contesta Supabase y se cuenta en `own_row_checks`, sin decir de quién: `igual` (habría acertado), `tarde` (la copia iba atrás) y `distinta` (seguía mal 2 segundos después).
5. Con días sin `distinta` y casi sin `tarde`, `v='all'`.

**Regresar, al instante y sin desplegar:** el mismo `update` con `v='off'`. Del todo: las dos variables en `0`, desplegar, `docs/infra/rollback/918_own_row_stamps.sql` y `d1_0061_own_rows.sql`.

## 6. Pruebas

`ficha-propia-d1.test.mjs` (la 918, la copia y las rutas), `sesion-en-d1.test.mjs` (la puerta real: otra cuenta, sin sesión, cerrada, eliminada, segundo factor y equipo) y `cuenta-sin-repetir.test.mjs` (el navegador).

**Sin comprobar:** la base y la D1 alojadas, cuántas veces al día se vuelve a la pestaña, el tamaño del Worker, navegadores y teléfonos.
