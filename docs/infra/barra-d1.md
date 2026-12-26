# La foto y el negocio de la barra, desde D1

Fecha: 2026-12-25. Área `barra`. **Apagada por defecto**, y nada aplicado en test ni en producción.

## 1. Antes y después

Lo que una página con sesión todavía le pregunta a Supabase cada vez que se carga completa, con la sesión, los avisos, los favoritos y los mensajes de negocios ya en D1. Contado leyendo el código (`src/app/[locale]/layout.tsx`, `src/hooks/use-auth.ts`, `landing-navbar.tsx`), no con tráfico real.

| Consulta | Dónde | Antes | Después |
|---|---|---|---|
| Foto de la cuenta | armazón | 1 | 0 |
| Nombre del negocio | armazón | 1 | 0 |
| Foto de la cuenta, otra vez | navegador, `/api/me/profile?campos=avatar` | 1 | 0 con la sesión en D1; si no, 1 |
| Mensajes directos sin leer | armazón | 1 | 1, a propósito: tiene que ser del momento (`chat-d1.md`) |
| **Total por carga completa** | | **4** | **1** (2 sin la sesión en D1) |
| Ficha propia, resumida | barra, cada 5 minutos por pestaña, `/api/me/professional?campos=resumen` | 1 | 0 con la sesión en D1; si no, 1 |

Desde el 2026-12-26 la barra pide el rol y el negocio en una sola pregunta, sin cédula ni teléfono, y no repite lo que trajo la página: `cuenta-sin-repetir.md`. Aparte, y sin cambio: el conteo de mensajes que el navegador repite con la pestaña visible, y la medición de uso de quien la aceptó.

## 2. Qué se copia

`bar_accounts`, una fila por cuenta: foto, y si tiene ficha profesional, su número, el nombre del negocio y si está verificada. Nunca el nombre de la persona, correo, teléfono ni cédula. Una foto o un nombre fuera de lo normal (más de 2 KB o 1 KB) no viaja: por esa cuenta contesta Supabase.

| | |
|---|---|
| Variables | `BAR_D1_SYNC` copia, `BAR_D1_READ` lee |
| Interruptor en D1 | `copy_state`, `area='barra'`, `k='scope'`: `off` o `all` |
| SQL | `848_bar_copies.sql`, después de la 808 y la 813 |
| D1 `datos` | `0033_bar.sql` |
| Lee | `src/lib/session/bar-copy.ts`, y nadie más |

Es el área 31. La 848 sube de 30 a 60 el máximo de `area_sync_pending`: **no encender `BAR_D1_SYNC` sin la 848**, porque con 31 áreas la pregunta de cada minuto se rechazaría y todas las copias dejarían de actualizarse (contestaría Supabase).

## 3. Permisos

- La cuenta sale siempre de la sesión, nunca del pedido.
- La copia no revisa permisos, así que solo se le pregunta por una cuenta que en ese mismo pedido se confirmó abierta y sin segundo paso pendiente. Cuenta cerrada, equipo, segundo paso o cualquier duda: Supabase, como hoy.
- Es solo para mostrar. Ningún permiso se decide con ella.
- Se quitaron 20 condiciones una por una (SQL, rutas, armazón) y una prueba falla en cada una.

## 4. Cambios

Quien cambia su foto o el nombre de su negocio lo ve al momento: la copia se actualiza antes de contestar, y si no se puede, contesta Supabase. Registrarse como profesional, la edición del equipo, el cambio de nombre con el asistente y el resultado de verificar la cédula, igual. Lo demás llega en un minuto.

Si la nota de un cambio falla, registrarse sigue funcionando (una cuenta que la copia no conoce se pregunta en Supabase); los demás cambios se deshacen con ella.

## 5. Encender y regresar

1. Desplegar el código, la 848 y la 0033, en cualquier orden.
2. `BAR_D1_SYNC=1` y desplegar. Esperar `complete=1` en el área `barra` y `node scripts/data-d1/compare.mjs --project=<ref> --areas=barra` con `0 differences`.
3. `BAR_D1_READ=1` y desplegar. Todavía contesta Supabase.
4. `update copy_state set v='all' where area='barra' and k='scope';`

**Regresar, al instante y sin desplegar:** el mismo `update` con `v='off'`.

Para quitarlo del todo: las dos variables en `0`, desplegar y después `docs/infra/rollback/848_bar_copies.sql`. Con mucho uso puede rendirse a los 20 segundos con `lock timeout`: no cambió nada, repetirla.

## 6. Pruebas

`node --test tests/direct-chat/barra-d1.test.mjs`, 12 pruebas.

**Sin comprobar:** la base y la D1 alojadas, el tráfico real y las pantallas en un navegador.
