# Qué profesional tiene la aplicación, desde D1

Fecha: 2026-12-25. Área `alcance`. **Apagada por defecto**, y nada aplicado en test ni en producción. No entra en la unión del 2026-12-26.

## 1. Antes y después

Con sesión, cada botón para escribirle a un profesional necesita saber si va a Mensajes o a WhatsApp. El navegador lo vuelve a preguntar **cada minuto** mientras haya uno en pantalla (`use-profesional-con-app.ts`): resultados, ficha, empleos y promociones. Contado leyendo el código, no con tráfico real, y sin la sesión.

| | Antes | Después |
|---|---|---|
| Cada minuto con el botón en pantalla (`/api/direct-chat?conApp=`) | 3: el profesional, sus aplicaciones, los bloqueos | 0 |
| Una hora con esa pantalla visible | unas 170 | 0 |
| Abrir la ficha de un profesional o una promoción | 3 | 0 |
| Abrir o alargar una lista de profesionales, empleos o promociones | 2 | 0 |
| Un minuto sin cambios, por el área | 0 | 0: va en la pregunta única |
| Quien abre la aplicación por primera vez en el día, si es profesional | – | una nota, y una lectura corta en ese minuto |

## 2. Qué se copia

`app_reach`, una fila por profesional con la aplicación activa: su número y el **día** en que la abrió por última vez. Nunca la llave de los avisos, el aparato, la hora, la cuenta ni cuántos teléfonos tiene. Quien no la tiene no tiene fila. Los bloqueos salen de `chat`, que ya se copia.

| | |
|---|---|
| Variables | `REACH_D1_SYNC` copia, `REACH_D1_READ` lee; las dos necesitan `CHAT_D1_SYNC` |
| Interruptor en D1 | `copy_state`, `area='alcance'`, `k='scope'`: `off` o `all` |
| SQL | `850_reach_copies.sql`, después de la 848: es el área 32 y sin la 848 se detiene sin cambiar nada |
| D1 `datos` | `0034_reach.sql` |
| Lee | `src/lib/direct-chat/reach-copy.ts`, y nadie más |

La regla es la de siempre: abierta en los últimos 30 días. Como la copia sabe el día y no la hora, si alguno está justo en el día del límite contesta Supabase.

## 3. Permisos

- La persona sale siempre de la sesión. Un bloqueo solo se le dice a quien es el cliente de esa conversación.
- Al navegador solo llega un sí o un no, como antes.
- Es solo para pintar el botón. A dónde se envía una solicitud, también con el asistente, se decide en Supabase; y si alguien puede escribir, también.
- Quien bloquea o desbloquea lo ve en la siguiente pregunta: ese cambio detiene la copia de `chat` hasta que quede copiado. Si no se puede copiar, contesta Supabase.

## 4. Cambios

Instalar la aplicación, apagar los avisos o cambiar de dueño llega en un minuto. Si la nota falla, abrir la aplicación y registrarse siguen funcionando, y la comparación diaria lo corrige. Borrar una ficha sí se deshace con su nota, para que la copia no se quede con ella. Al borrar una cuenta su fila sale de las dos bases, en D1 en el minuto siguiente.

## 5. Encender y regresar

No antes de tener `chat` encendida y comparada.

1. Desplegar el código, la 850 y la 0034, en cualquier orden.
2. `REACH_D1_SYNC=1` y desplegar. Esperar `complete=1` en el área `alcance` y `node scripts/data-d1/compare.mjs --project=<ref> --areas=alcance,chat` con `0 differences`.
3. `REACH_D1_READ=1` y desplegar. Todavía contesta Supabase.
4. `update copy_state set v='all' where area='alcance' and k='scope';`

**Regresar, al instante y sin desplegar:** el mismo `update` con `v='off'`.

Para quitarlo del todo: las dos variables en `0`, desplegar y después `docs/infra/rollback/850_reach_copies.sql`, siempre antes que la de la 848. Si termina en `lock timeout` no cambió nada: repetirla.

Después de copiar producción a test (`union-2026-12-26.md`, sección 7), reponer también `('app_reach','alcance','{id}')` en `area_sync_tables` y `('alcance')` en `area_sync_state`.

## 6. Pruebas

`node --test tests/direct-chat/alcance-d1.test.mjs`, 16 pruebas, con las rutas de mensajes y bloqueos reales. Incluye D1 lenta y caída, copia atrasada, incompleta, detenida o de otra base, y dos Workers con variables distintas: en todas la respuesta es la misma y la da Supabase. Se cambiaron 24 condiciones una por una y falló una prueba en 23; la otra solo limita cuántas filas se leen y no cambia la respuesta.

**Sin comprobar:** la base y la D1 alojadas, el tráfico real, las pantallas en un navegador y la aplicación en un teléfono.
