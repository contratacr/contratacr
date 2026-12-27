# Eventos de uso: primero en D1, a Supabase en grupo

Fecha: 2026-12-25. Paso de `escrituras-d1.md`, sección 11. **Apagado por defecto** (`USAGE_EVENTS_D1_WRITE`). Nada aplicado todavía.

## 1. Cómo funciona

- Con la variable en `1`, una visita, un contacto o un recorrido (`interaction_events`, `app_journey_events`) entra en `event_queue`, en D1: **una fila por pedido**, aunque traiga 20 eventos. Cada minuto el cron manda a Supabase grupos de hasta 500 (`usage_events_apply`, 841) y borra lo enviado.
- **Supabase sigue siendo donde se lee y se cuenta.** Estadísticas, el panel, los correos y la copia `actividad` no cambian: ven el evento uno o dos minutos después, con la hora en que ocurrió.
- **No se pierde:** una fila sale solo cuando Supabase contestó por todo el grupo. Si D1 no la recibe en 1,5 s, va directo a Supabase, como hoy.
- **No cuenta dos veces:** el identificador se crea antes de guardar y Supabase conserva el primero. Un grupo repetido, o un evento que llegó por los dos caminos, es uno.
- **Mismas reglas:** consentimiento, administradores y actividad propia se miran antes de entrar, y los disparadores de Supabase (241, 246, 251) vuelven a decidir al llegar. Un evento que la base no acepta queda fuera solo él.
- **Sin el candado de las copias** (8080001). El cron tiene uno propio en D1, para que solo haya un envío a la vez.
- **Cuenta eliminada:** sale de la cola lo que esperaba y se espera lo que va en camino, antes de borrar. Lo que se cuele no entra: esa cuenta ya no existe en Supabase.

## 2. Distinto de lo propuesto en `escrituras-d1.md`

Ahí la fila del evento en las tablas de la copia era la cola, y la copia de Supabase se apagaba. Se cambió por lo medido: cuesta el triple por interacción, obliga a traer el historial antes, y para regresar habría que mandar de vuelta. Una cola aparte deja todo lo demás igual. No es un área: siguen siendo 29.

## 3. Medido

`node scripts/data-d1/events-cost.mjs`, D1 local (workerd), 2 000 eventos de cada tipo. Filas escritas por evento:

| | Tablas de la copia | Cola (entrar y salir) |
|---|---|---|
| Interacción | 6,25 | 2 |
| Recorrido, 1 / 5 / 20 por pedido | 2 | 2 / 0,4 / 0,1 |

Volumen: producción tenía 27 004 interacciones y 49 008 recorridos (`directory-lean.md`). Como no consta desde cuándo, se supone el peor caso: que todo entró en 30 días (900 y 1 634 al día) y que cada recorrido va en su propio pedido. El candado del cron suma hasta 2 filas por minuto.

| Filas escritas | Al día | Del gratis (100 000 al día) | Al mes | De pago (50 millones al mes) |
|---|---|---|---|---|
| Cola, volumen de hoy | 7 950 | 8 % | 0,24 millones | 0,5 % |
| Cola, 10 veces más | 53 600 | 54 % | 1,6 millones | 3 % |
| Copia `actividad`, si está encendida, volumen de hoy | 8 900 | 9 % | 0,27 millones | 0,5 % |
| Las dos, 10 veces más | 142 500 | **no cabe** | 4,3 millones | 9 % |

- Cabe hoy en los dos planes. Los documentos de esta carpeta usan los límites de pago, y `supabase-io-budget.md`, los gratuitos: confirmar cuál tiene la cuenta. Los límites son **de toda la cuenta**: falta sumar lo demás que ya escribe en D1. En el gratis, al llegar al tope D1 deja de contestar: los eventos irían directo a Supabase y las copias dejarían de usarse hasta el día siguiente.
- Supabase, en un Postgres 17 local: un grupo de 500 tarda 14 ms (24 ms si trae uno malo). Diez grupos mandados 4 veces a la vez: 5 000 filas, ninguna repetida.
- **Lo que se gana:** hasta 1 440 llamadas al día para guardar, sin importar cuántos eventos entren. Con el volumen de hoy es poco; sirve en las horas cargadas y cuando Supabase no contesta. **No quita** las lecturas de cada evento (sesión, rol, dueño del perfil, tope de pedidos); la del dueño del perfil y el rol se quitan con `visitas-en-grupo.md`.

Límites leídos el 2026-12-25: https://developers.cloudflare.com/d1/platform/pricing/ y https://developers.cloudflare.com/d1/platform/limits/

## 4. Encender

1. Supabase: 841.
2. D1: `0028_event_queue.sql`.
3. Publicar el código. Los pasos 1 a 3 pueden ir en cualquier orden: apagado no se usa.
4. `USAGE_EVENTS_D1_WRITE=1` y publicar. El cron comprueba la 841 y pone `ready` en `1`; hasta entonces todo va a Supabase.
5. Mirar: `select k,v from event_state` y `select count(*),min(at) from event_queue`. La cola debe vaciarse cada minuto.

## 5. Regresar

- **De inmediato, sin publicar:** en D1, `update event_state set v='off' where k='ready'`. Lo nuevo va a Supabase y lo que esperaba sale en el siguiente minuto. El cron no lo vuelve a encender; para eso, `v='0'`.
- **Con la variable:** en `0` (no borrarla mientras la cola tenga algo) y publicar.
- **Quitar todo:** con `event_queue` vacía, `docs/infra/rollback/841_usage_events_in_groups.sql`. La tabla de D1 puede quedarse.
- No cambiar el Worker por uno anterior a esta función con la cola llena: nadie la enviaría hasta volver.

## 6. Qué cambia para quien mira

- El panel y Estadísticas van uno o dos minutos atrás, más otro minuto si se leen de su copia.
- Si alguien pasa a administrador con eventos en la cola, no se guardan en el archivo privado de excluidos: simplemente no entran.
- `record_app_usage` entra aparte, con su propia variable: sección 8. `growth_conversion_events` no cambia.

## 7. Pruebas

`node --test tests/direct-chat/eventos-en-grupo.test.mjs`: la 841 con las reglas reales de las tablas en un Postgres en memoria, la tabla real de D1 en SQLite y las dos rutas, apagado y encendido.

**Sin comprobar:** la 841 en la base alojada, la D1 real, cuántos eventos entran en la hora más cargada, lo que ya gasta la cuenta en D1 y las pantallas en un navegador.

## 8. Las pantallas vistas (`record_app_usage`)

Fecha: 2026-12-26. Un punto de `lo-que-queda-en-supabase.md`. **Apagado** (`USAGE_SCREENS_D1_WRITE`) y nada aplicado.

Cada cambio de pantalla de quien aceptó las estadísticas hacía un pedido a Supabase, y otro para saber el rol si tenía sesión. Encendido, la pantalla espera en `screen_queue` (D1) y sale en grupo cada minuto, de a 500, con el mismo envío de los eventos.

| Por pantalla vista | Antes | Encendido |
|---|---|---|
| Sin sesión | 1 | 0 |
| Con sesión | 2, sin contar la sesión | 0 con las sesiones en D1; 1 sin ellas |
| Todas juntas | una por pantalla | como mucho 1 grupo por minuto cada 500 |

- **Mismos números.** La 852 llama a `record_app_usage` tal cual está, así que sus reglas no se copian en ningún lado; después pone la hora de la visita en las filas que se agregaron. Una prueba compara las filas de las dos formas.
- **No cuenta dos veces:** sesión, pantalla, entrada y primer uso ya llevan llave propia.
- **El equipo no se cuenta.** Cuando alguien del equipo entra, sale de la cola lo que vio antes como visitante en esa sesión. Si justo iba en camino, se quita al llegar. Lo que salió de la cola no queda en el archivo privado de excluidos.
- **Cola aparte,** no la de los eventos: un Worker anterior no sabría enviar una pantalla y dejaría todo detenido.
- **Cuenta eliminada:** sale de la cola junto con sus eventos.
- **D1:** 2 filas escritas por pantalla (entra y sale). Falta sumarlo a la cuenta de la sección 3: el volumen de pantallas no se consultó.

**Encender**, con los eventos ya encendidos y `ready` en `1`:

1. Supabase: 852. D1: `0036_screen_queue.sql`. Publicar el código. En cualquier orden.
2. `USAGE_SCREENS_D1_WRITE=1` y publicar. En uno o dos minutos, `select v from event_state where k='screens'` es `1`.
3. `select count(*),min(at) from screen_queue` debe volver a cero cada minuto.

**Regresar al instante, sin publicar:** `update event_state set v='off' where k='screens'`. Lo que esperaba sale en el minuto siguiente. Apagar los eventos (`ready` en `off`) apaga también las pantallas. Con la variable: en `0`, sin borrarla mientras quede algo en la cola. La reversa de la 852, con la cola vacía.

`node --test tests/direct-chat/pantallas-en-grupo.test.mjs`: 12 pruebas. Se cambiaron 28 condiciones una por una y todas hacen fallar una prueba. **Sin comprobar:** la base y la D1 alojadas, el volumen real y el panel en un navegador.
