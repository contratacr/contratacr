# Confirmar la sesión sin llamar a Supabase

Fecha: 2026-12-25. Paso 1 de `cuentas-d1.md`: **las cuentas siguen en Supabase** y nadie mueve claves. Apagado, y nada aplicado en test ni en producción.

## 1. Qué cambia

Hoy cada página y cada API pregunta a Supabase si la sesión sirve. Encendido, el Worker revisa la firma y el vencimiento del token con las llaves públicas (lo que ya hacía la sección 7 de `salida-de-supabase.md`) y le pregunta a D1 lo que un token no dice: si esa sesión sigue abierta, si la cuenta sigue activa, su rol y su segundo factor.

**D1 solo puede decir "sí".** Cualquier duda la decide Supabase, como hoy: apagado, copia vieja o incompleta, sesión que no conoce, cuenta cerrada o bloqueada, alguien del equipo, segundo factor sin pasar, D1 caída o lenta (800 ms, y luego 30 s sin intentarlo). Por eso una falla no deja entrar a nadie ni saca a nadie.

Llamadas a Supabase por visita con sesión (`SESSION_COUNT=1 node --test tests/direct-chat/sesion-en-d1.test.mjs`). Son las de confirmar quién es: cuentas, rol, cuenta cerrada y segundo factor. Los datos de cada página van aparte.

| Visita | Hoy | Encendido |
|---|---|---|
| Página pública, abierta | 3 | 0 |
| Mi panel, abierto | 3 | 0 |
| API corriente | 2 | 0 |
| API de mensajes | 3 | 0 |
| Pro, pagos y cuenta, abiertos | 3 | 3 |
| Cuenta y seguridad | 2 | 2 |

Siguen preguntando: el primer minuto después de entrar (la sesión todavía no está en la copia), la renovación del token cada hora, los últimos dos minutos de cada token y las rutas que necesitan el correo. Cada instancia descarga las llaves públicas cada 10 minutos.

## 2. Cuánto puede tardar en verse un cambio

| Cambio | Hecho en el sitio | Hecho por otro camino (consola, SQL, API de cuentas) |
|---|---|---|
| Cerrar o eliminar la cuenta | al instante, en todos los aparatos | 1 minuto; 3 como máximo |
| Bloquear una cuenta | no hay pantalla que lo haga | 1 minuto; 3 como máximo; **al instante** con la orden de la sección 5 |
| Quitar el rol de administración | **siempre al instante**: al equipo nunca le responde D1 | igual |
| Darlo | un minuto, y nadie entra al panel antes por eso | igual |
| Cerrar sesión, cambiar la clave, poner o quitar el segundo factor | al instante (sección 3) | 1 minuto; 3 como máximo |

Los 3 minutos son un tope, no una espera: si la copia no se confirmó en ese tiempo, deja de creerse y responde Supabase.

El nombre y la foto de la barra salen de la cookie de la propia persona. Un cambio hecho en otro aparato se ve cuando se renueva el token (hasta 1 hora). Nunca deciden nada.

## 3. Cómo se logra lo inmediato

Antes de cerrar o eliminar una cuenta, el servidor anota en D1 a esa persona (`session_stops`, 10 minutos). Desde ahí se pregunta por ella a Supabase en todos sus aparatos, hasta que la copia tenga el cambio. Si D1 no confirma la nota, la cuenta **no se cierra** y se pide intentar de nuevo: no queda a medias.

La salida, la clave (también con el enlace de recuperación) y el segundo factor los cambia el navegador directamente con Supabase. Antes de hacerlo avisa a `POST /api/auth/session-recheck`, que hace la misma nota y solo para quien la pide. El navegador sabe que debe avisar por una marca que lleva toda página, haya o no una persona al pintarla. Si ese aviso falla, el cambio se hace igual y se ve con la copia (1 minuto).

**Siempre con Supabase, encendido o no** (`isAlwaysLivePath`, y una prueba revisa que su código no use la puerta rápida): administración, Pro, cuenta y claves, registro y entrada, eliminación, identidad, reclamos, cotizaciones y propuestas con precio, privacidad, pagos e integraciones. En sus páginas también se pregunta el segundo factor. Las excepciones, que no deciden nada: el nombre y la foto de la barra, y si una visita se cuenta en las estadísticas.

El middleware solo acepta el "sí" de D1 si la cookie no está por renovarse. Si lo está, lo que cuenta es la sesión que sale de renovarla, y decide Supabase.

## 4. Qué se copia

Área `sesiones`, con las reglas de `areas-d1.md`. Dos tablas: `session_accounts` (id, rol y cuatro "sí o no": cerrada, bloqueada, con segundo factor, registro terminado) y `session_rows` (id de la sesión y de la persona). Sin correo, teléfono, claves, llaves de sesión, dirección ni aparato. La renovación de un token no escribe nada. Una sesión con fin fijo no se copia: se pregunta siempre.

**Si falla una nota de la 846:** entrar y crear la cuenta siguen igual, y por esa sesión se pregunta a Supabase. Lo que cierra algo (salir, bloquear, eliminar) se deshace con su nota, para que nunca quede sin verse. Cada nota espera 2 segundos como máximo.

Es el área número 30, el máximo que admite `area_sync_pending`. La siguiente necesita subir ese límite.

## 5. Encender y regresar

Encender, en test:

El orden completo, con el resto de la rama: `union-2026-12-26.md`.

1. Desplegar este código. Sin variables no cambia nada.
2. Aplicar la 846 en Supabase (necesita 813, 814 y 843) y la 0031 en la base `datos`. Si el proyecto no deja vigilar las tablas de cuentas, la 846 se detiene sola y no cambia nada: entonces este paso no se puede hacer. Si termina en "lock timeout" no aplicó nada: repetirla.
3. Comprobar que la llave **actual** de "JWT Keys" es ES256. Con la heredada (HS256) nada falla y nada se ahorra: habría que rotarla.
4. `SESSIONS_D1_SYNC=1` en los tres Workers. Esperar `complete=1` y comparar: `node scripts/data-d1/compare.mjs --project=<ref> --areas=sesiones` debe dar 0 diferencias.
5. `SESSIONS_D1_READ=1` en los tres Workers, y al final:

```sql
update copy_state set v='all' where area='sesiones' and k='scope';
```

**Regresar, al instante y sin desplegar** (base `datos`). Nadie tiene que volver a entrar:

```sql
update copy_state set v='off' where area='sesiones' and k='scope';
```

**Bloquear una cuenta desde la consola, sin esperar el minuto:** primero esto en `datos`, después el bloqueo en Supabase.

```sql
insert into session_stops(user_id,until) values('<id>',(unixepoch()+600)*1000) on conflict(user_id) do update set until=excluded.until;
```

Para quitarlo del todo: las dos variables en `0`, desplegar, y `docs/infra/rollback/846_sessions_in_d1.sql`.

`SESSION_LOCAL_VERIFY` no hace falta. Con las sesiones en D1, las lecturas que esa variable dejaba hasta 1 hora sin ver un cierre pasan a la regla de esta página.

La base `datos` no debe tener réplicas de lectura para esta pregunta: una réplica atrasada no vería la nota de la sección 3.

## 6. Permisos probados

`tests/direct-chat/sesion-en-d1.test.mjs`: middleware, puerta y rutas reales, el SQL real, y un servidor de cuentas y llaves inventados.

| Regla | Prueba |
|---|---|
| Token inventado, alterado, vencido, de otro proyecto, de otra llave, sin firma o con otro algoritmo: nunca responde D1 | "a token that is not perfect…" |
| La sesión, la cuenta y el token deben ser de la misma persona | "another account cannot…" |
| Sesión cerrada, cuenta cerrada, bloqueada o eliminada | tres pruebas |
| Quien deja de ser del equipo, al instante | "the team is always asked about…" |
| Segundo factor pendiente | "a second factor that is missing…" |
| Dos pestañas renuevan a la vez y las dos siguen | "two tabs…" |
| Encender y apagar con sesiones abiertas | "on and off…" |
| D1 caída, lenta o ausente; Supabase caída; las dos | tres pruebas |
| La nota va antes del cambio, y sin ella no se cierra | "the mark comes before…" |

Son 31 pruebas. Antes de la revisión del mismo día, quitando una por una 49 condiciones del código, del SQL y de la tabla, 47 hacen fallar una prueba; las otras dos son una segunda barrera de algo que ya impide otra (el interruptor se revisa en tres lugares, y una llave con otro algoritmo no sirve para verificar).

Además, con el Postgres de Supabase y su servidor de cuentas de verdad (GoTrue 2.199) en esta computadora: la 846 entra con el rol `postgres`, sin ser superusuario; entrar, cambiar la clave (cierra las demás sesiones), poner un segundo factor y bloquear dejan su nota, renovar el token no deja ninguna, y la reversa la quita entera.

Con seis conexiones registrando cuentas sin parar (Postgres 17 de Supabase, local), aplicar y regresar cinco veces: 0 registros fallidos, y el más lento tardó 0,34 s. Una vez se rindió sin aplicar nada. La primera versión de la 846 se trababa con los registros y perdía algunos; por eso ahora suelta las tablas a los 0,3 s y vuelve a intentar.

## 7. Sin comprobar

- La D1 y el Supabase alojados: el permiso para vigilar las tablas de cuentas, la llave que firma hoy y los tiempos reales.
- El middleware compilado y el tamaño de los Workers.
- Navegadores, teléfonos y las aplicaciones.

## 8. Las últimas rutas que preguntaban por su cuenta (2026-12-27)

**Apagado** (`SESSION_DOORS_D1`, y `doors` en D1) y nada aplicado. Necesita la sección 5 encendida. No mueve ni copia ningún dato.

Estas rutas le preguntaban a Supabase quién es la persona aunque las sesiones ya estuvieran en D1. Ahora usan la misma puerta (`personAtDoor`, `src/lib/session/gateway.ts`). Pedidos a Supabase solo para saber quién es, con las rutas reales (`SESSION_COUNT=1` en la prueba):

| Acción con sesión | Hoy | Encendido |
|---|---|---|
| Cada tanda de 20 al bajar en la búsqueda | 1 | 0 |
| Estadísticas de Mi panel, cada vez y cada período | 1 | 0 |
| Escribir a soporte desde el formulario | 2 | 0; 1 si al perfil le falta el nombre o el correo |
| Sugerir un servicio | 1 | 0 |
| Con el asistente: guardar un documento, publicar un empleo como profesional, cambiar la descripción o el nombre del negocio | 1 por paso | 0 |

Sin sesión, igual que hoy. En D1 es 1 lectura por pregunta. Lo que se repite de verdad es la búsqueda; lo demás pesa poco. No se midió el tráfico.

### Cómo decide

1. **D1 solo puede decir que sí,** con las reglas de la sección 1. Una cuenta cerrada o bloqueada, el equipo, un segundo factor pendiente, una sesión ajena o que no conoce, D1 vieja, lenta o caída: contesta Supabase, como hoy.
2. **Solo dice quién es.** El nombre y el correo de un caso de soporte salen del perfil; si faltan, de la cuenta en Supabase. Nunca de D1.
3. **"No se pudo preguntar" no es "nadie":** cada ruta contesta el mismo error que hoy.
4. El segundo factor lo sigue revisando antes el middleware en toda `/api`.
5. Con Supabase caída, la búsqueda sigue; quien la persona bloqueó no se puede leer y sale en la lista, como ya pasa en la primera página de `buscar`.

**Siguen en vivo a propósito:** las elecciones de privacidad, el regreso de inicio de sesión, y el currículum y la carta que el asistente llena con el correo de la cuenta.

### Encender y regresar

1. Aplicar la 0063 en `contratacr-datos-test` (deja `doors` en `off`) y desplegar con `SESSION_DOORS_D1=1` (variable de GitHub; viaja dentro de `DATOS_D1_INTERRUPTORES`).
2. Comparar: `update copy_state set v='compare' where area='sesiones' and k='doors'`. Contesta Supabase y en `message_shadow` se cuentan `puerta_igual` y `dif_puerta` (D1 dice que sí y Supabase que no, también 2 segundos después), sin decir de quién. Un no de D1 no se cuenta. Una sesión cerrada **fuera del sitio** puede dar una diferencia hasta que la copia la tenga (sección 2): eso es lo esperado.
3. Con días sin `dif_puerta`, `v='on'`.

**Regresar:** `v='off'`, desde el siguiente pedido y sin desplegar. También `SESSION_DOORS_D1=0`, o `docs/infra/rollback/d1_0063_session_doors.sql`. Apagar `scope` (sección 5) apaga también esto. Nada queda esperando.

Prueba: `node --test tests/direct-chat/sesion-en-d1.test.mjs`, las que empiezan por "the last doors", "support", "comparing" y "the privacy choices": otra cuenta, sesión de otro, token alterado, equipo, cerrada, bloqueada, eliminada, sin segundo factor, y D1 y Supabase caídas. **Sin comprobar:** la D1 alojada y cuánto tarda, navegadores y teléfonos.
