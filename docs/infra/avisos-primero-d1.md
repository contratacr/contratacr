# Avisos: primero en Cloudflare D1

Fecha: 2026-12-25. **Apagado por defecto** y sin nada aplicado. Con `NOTICES_D1_WRITE=1`, los avisos de las personas elegidas se crean, leen, cuentan, marcan y borran en D1, y Supabase los recibe después. Usa la copia de `avisos-d1.md`, la cola de `escrituras-d1.md` y la puerta de `puerta-de-avisos.md`.

## 1. Conviene, y cuánto quita

Consultas a la base de Supabase, contadas en el código. "Copia" es `NOTICES_D1_READ`.

| Qué | Cuándo | Hoy | Copia | Primero en D1 |
|---|---|---|---|---|
| Contador del armazón | toda página con sesión | 1 de unas 9 | 1 | **0** |
| Lista, contador, sin leer, último | cada 30 s sin canal; cada 1 a 2 min con canal; al abrir y al volver | 1 | 1 (la cuenta) | **0** |
| Marcar o borrar | cada vez | 1 | 3 | 1, sin que la persona lo espere |
| Crear desde `avisar()` | cada hecho | 1 | 1 | 1, igual |
| Aviso que escribe SQL | cada mensaje, lectura de chat, postulación | 0 | 0 | **+1**, si es para alguien elegido |

- **Lo que quita:** con la pestaña abierta y sin canal, 120 consultas por hora; con canal, de 30 a 60; y una por página. Por persona activa y día, entre 35 y 175 (estimado con sesiones de 20 a 60 minutos, sin datos reales).
- **Lo que suma:** una o dos por mensaje, para que el aviso llegue a D1 antes de la señal.
- **Lo que queda:** la sesión se confirma con Supabase en cada pedido, igual que hoy. Las cuentas son ya el mayor gasto de una página: ese es el siguiente eslabón.
- La copia sola no bajaba nada, porque preguntaba por la cuenta en cada lectura. Por eso el área copia también rol y cuenta cerrada (`account_states`).

**En D1**, medido en el motor local con 200 avisos propios entre 2 600 (`compare.mjs --bench`):

| Acción | Filas leídas | Filas escritas | Llamadas a Supabase |
|---|---|---|---|
| Contar o listar | 59 | 0 | 0 |
| Crear uno / cincuenta | 148 / 8 873 | 10 / 500 | 1 / 1 |
| Repetir uno | 115 | 0 | 0 |
| Marcar uno / setenta | 290 / 9 339 | 7 / 490 | 1 / 2 |
| Un minuto sin nada | 25 | 0 | 0 |

**Por qué D1 y no un objeto por persona**, como decía la sección 11 de `escrituras-d1.md`: el push ya tiene su objeto y su dueño por fila. Lo que falta aquí es una lista, un contador y una marca, y eso lo da una transacción de D1. Además ya existen la copia, la comparación, el borrado de cuenta y el regreso. No hace falta otro Worker.

## 2. Cómo funciona

- **Un dueño por persona.** Es una sola condición, evaluada en la misma transacción que lee o escribe: el área manda (`leads`) y su copia está completa y reciente; la persona está elegida, activa y no es del equipo. Quien tiene algo sin enviar sigue en D1 hasta que se envíe.
- **Un aviso es persona, `id` y hora.** Un chat tiene una sola fila y con cada mensaje cambia de hora (806). Lo que se hizo con el mensaje anterior no toca al nuevo.
- **"Leído" solo avanza**, y al borrar se borra esa versión. Solo se insertan en Supabase los avisos nacidos en D1: uno borrado allá no vuelve.
- **El contador** sale de las mismas filas que la lista. No hay un número aparte que se pueda desviar.
- **Push.** Sale de la fila de Supabase, como siempre (o directo al objeto de la persona, apagado: `push-directo.md`): un aviso, una fila en la cola, con la cola en objetos encendida o apagada. Si Supabase estuvo caída más de seis horas, el aviso entra en la campana y no suena.
- **Tiempo real.** Exige `TIEMPO_REAL_AVISOS=1`. La señal sale cuando D1 ya tiene el aviso.

### Los que nacen en SQL

Ninguna de las 11 funciones cambia. Escriben en Supabase con su propio `id`; el servidor, que ya sabe de casi todas, pide los cambios, los deja en D1 y entonces da la señal. Entran una vez porque el `id` es el mismo, y el push nace allá, una vez.

Los recordatorios y cuotas de Pro no pasan por una ruta: llegan en la corrida del minuto. **Pasarlas ahora por `avisar()` no conviene:** se guardan en la misma transacción que el mensaje o la postulación, y separarlas permitiría un mensaje sin aviso. Las primeras serán las de mensajes, cuando los mensajes manden desde su objeto.

Los avisos de una vez en la vida (236) entran primero en Supabase, que guarda su recibo.

## 3. Permisos

| Regla | Prueba (`tests/direct-chat/avisos-primero-d1.test.mjs`) |
|---|---|
| Otra cuenta no lee, cuenta, marca ni borra, ni nombrando el `id` o el caso | "another account cannot…", en siete estados: apagado, copia, todos, solo una, solo la otra, regresando y D1 caída |
| Sin sesión, nada | la misma |
| Cuenta cerrada: nada | "a closed account…" |
| Segundo factor de quien lo tiene | la misma |
| Los del panel, solo para un administrador activo | la misma. El equipo siempre va por Supabase |
| Las funciones nuevas de SQL, solo para el servidor | "only the server may call…" |

Una cuenta que se cierra deja D1 en el momento; si el cierre no pasó por el sitio, en la corrida del minuto.

## 4. Si algo falla

| Se cae | Qué ve la persona |
|---|---|
| Supabase | Sus avisos, y puede marcarlos. Se envía al volver |
| D1 | Sus avisos, desde Supabase. Lo que marque ahí llega a D1 al volver |
| D1 guardó y no contestó | El aviso va también a Supabase con el mismo `id` y hora: queda uno y suena una vez |
| Copia atrasada más de 10 minutos | Supabase contesta |
| Lo pendiente no se puede enviar | 503: la pantalla se queda como estaba |

**Límite conocido:** un aviso nacido en D1 que todavía no llegó a Supabase no se ve mientras D1 esté caída, y aparece al volver.

**Cuenta eliminada:** se quitan sus avisos, lo pendiente, su estado y su lugar en `notice_people`, antes y después de borrar.

## 5. Encender, en test

1. `avisos` ya encendida según `avisos-d1.md`, con 837 y 843 en Supabase, 0024 en D1 y `TIEMPO_REAL_AVISOS=1`.
2. Desplegar el código sin la variable. Enseguida aplicar 845 en Supabase y 0030 en la base `datos`. **Entre el despliegue y las dos, la copia de avisos se detiene y contesta Supabase.**
3. Esperar `complete=1` y `node scripts/data-d1/compare.mjs --project=<ref> --areas=avisos` con `0 differences`.
4. `NOTICES_D1_WRITE=1` y desplegar. En uno o dos minutos `leads` es `1`. Todavía no hay nadie en D1: `scope` nace en `off`.
5. En D1, una persona: `insert into notice_people values('<id>',1)` y `update copy_state set v='chosen' where area='avisos' and k='scope'`.
6. Revisar (`docs/testing-notes.md`) y comparar otra vez. Después, `v='all'`.

## 6. Regresar

| Qué | Cómo | Cuándo |
|---|---|---|
| Una persona | `first=0` en `notice_people` | al momento, enviado lo pendiente |
| Todas | `scope` en `off` | igual, sin desplegar |
| El código | `NOTICES_D1_WRITE=0`, con `_SYNC` y `_READ` en `1` hasta que `pending_writes` no tenga nada de `avisos` | con despliegue |
| El SQL | la reversa de la 845, antes que las de 843, 837 y 823 | después de lo anterior |

`update copy_state set v='apagada' where area='avisos' and k='schema'` apaga también la lectura. Es para una emergencia: lo pendiente espera a que vuelva.

## 7. Comprobado y sin comprobar

**Comprobado aquí:** las mismas respuestas apagado, con copia y primero en D1; cortes antes y después de cada paso; encender y apagar 24 veces con escrituras en curso, con 0 diferencias; reversa de la 845 dos veces. En un Postgres 17 local, 14 conexiones durante 25 segundos (25 000 transacciones de mensajes, marcas, avisos y lecturas): sin bloqueos mutuos, un aviso por conversación y un push por aviso. Con esa presión, cuatro envíos vencieron esperando turno; la cola los repite.

**Sin comprobar:** la D1 y el Postgres alojados, cuántas consultas baja de verdad, el tamaño del Worker compilado, navegadores y teléfonos.
