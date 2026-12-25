# Las tareas programadas preguntan una sola vez

Fecha: 2026-12-25. Paso de la salida de Supabase que no mueve ningún dato: quita llamadas que se hacen aunque nadie use el sitio. **Apagado por defecto** (`CRON_ONE_QUESTION`), y nada aplicado en test ni en producción.

## 1. Por qué este paso

| | Llamadas a Supabase | Depende de |
|---|---|---|
| Las tareas programadas | 8 785 al día, todos los días, con todo encendido | nada: el reloj |
| La barra de una página con sesión, sin contar la sesión ni los avisos | 4 cada vez que se carga completa: la foto (dos veces), el nombre del negocio y los mensajes sin leer | las visitas |

Harían falta unas 2 200 cargas completas al día con sesión para igualar a las tareas. Las cargas reales no se han medido.

## 2. Antes y después

Un día entero sin visitas, minuto por minuto, con el Worker, las rutas y el SQL reales sobre un Postgres en memoria (`COUNT=1 node --test tests/direct-chat/tareas-con-una-pregunta.test.mjs`). Las tareas de cada 10 minutos, si GitHub las corriera puntuales.

| Tarea | Cada | Antes | Después |
|---|---|---|---|
| ¿Responde la base? (`provincias`) | minuto | 1 440 | 27 |
| Cola de avisos al teléfono | minuto | 1 440 | 139 |
| Copia de profesionales | minuto | 1 441 | 29 |
| Copia del directorio | minuto | 1 441 | 29 |
| Copia de las demás áreas | minuto | 1 451 | 39 |
| **La pregunta única** (`cron_pending`) | minuto | 0 | 1 413 |
| Correos | 10 min | 1 008 | 288 |
| Conversiones | 10 min | 288 | 168 |
| Avisos al teléfono, segunda vía (GitHub) | 10 min | 144 | 144 |
| Recordatorios de citas y resumen de Pro | 5 min, de 8 a 5; y 1 h | 132 | 132 |
| **Total al día** | | **8 785** | **2 408 (−73 %)** |

Cada parte de "minuto" cuenta solo donde está encendida: test no vacía la cola de avisos, y una copia apagada no pregunta. Con una sola encendida además de la prueba de la base, ya se ahorra la mitad de lo de cada minuto.

Cada respuesta son unos 90 bytes. Dentro de Postgres la pregunta usa los índices que ya existen y no toma ninguna fila.

## 3. Cómo funciona

1. Al empezar el minuto, el Worker le pregunta a Supabase **dónde hay trabajo**. La respuesta es sí o no por tarea, y qué áreas cambiaron. Nunca una fila, una persona o un texto.
2. Corre solo lo que dijo que sí, con sus funciones de siempre: quién toma cada aviso o correo se sigue decidiendo ahí. Una copia sin cambios queda marcada al día a la hora de la pregunta.
3. Que la base conteste sirve también de prueba de que está arriba.

Las rutas de correos y conversiones hacen su propia pregunta al llegar, después de revisar su secreto.

**Solo un "no" claro salta una tarea.** Todo lo demás corre como siempre: apagado, D1 o Supabase sin contestar, una respuesta rara, la 847 sin aplicar.

## 4. Que nada se pierda, se atrase o se repita

| Riesgo | Qué lo impide |
|---|---|
| Decir "no" habiendo trabajo | Cada condición es tan amplia como la de la función que hace el trabajo; lo que vence en los próximos 10 segundos cuenta como vencido. Se probó con 270 filas al azar: siempre que la función real tocó algo, la pregunta había dicho que sí |
| Un error en esa condición | Cada hora todo corre completo sin preguntar, y la segunda vía de los avisos (cada 10 minutos) nunca pregunta |
| Atrasarse | El trabajo corre en el mismo minuto en que se pregunta, como hoy |
| Repetirse | No cambia quién reserva: dos corridas a la vez siguen entregando una vez |
| Quedarse dormida después de una falla | No hay nada que "despertar": lo que falló sigue en su cola y el minuto siguiente vuelve a decir que sí |
| Avisos que escriben los recordatorios o el resumen en ese minuto | Cuando corren, la cola se vacía siempre |
| La base deja de anotar cambios porque nadie lee | Preguntar cuenta como leer. Sin lectura en dos días, contesta que hay trabajo y la copia se compara entera |
| Una copia llenándose, comparándose, en pausa o apagada | No se pregunta por ella: su tarea corre como siempre |
| La página de mantenimiento por caída | Si la pregunta falla, se prueba la base como antes. Que falle solo la pregunta no es una caída |

## 5. Encender y regresar

No necesita la sesión en D1 ni los avisos primero en D1. Sí la 813 y, para cada copia encendida, su SQL.

1. Desplegar este código. Sin la variable no cambia nada.
2. Supabase: `847_cron_one_question.sql`. Una función nueva; no toca ninguna tabla.
3. D1 `datos`: `0032_cron.sql`.
4. En el ambiente de GitHub, `CRON_ONE_QUESTION=1`, y desplegar. Todavía no cambia nada.
5. En la base `datos`:

```sql
update cron_state set v='all' where k='scope';
```

*Comprobar:* `select k,v from cron_state` (`whole:minute` avanza cada 55 minutos); `fresh_at` de `copy_state`, `state` y `pro_state` avanza cada minuto; ningún aviso `[cron] not asked` en los registros; un mensaje suena en el teléfono y un correo llega.

**Regresar, al instante y sin desplegar:**

```sql
update cron_state set v='off' where k='scope';
```

Para quitarlo del todo: la variable en `0`, desplegar y `docs/infra/rollback/847_cron_one_question.sql`, antes que la de la 813.

## 6. Permisos

Solo el servidor (`service_role`) puede preguntar; con sesión o sin ella, la base lo rechaza. Las rutas piden su secreto antes de preguntar nada.

De 58 condiciones del SQL, el código y las rutas, quitadas una por una, una prueba falla en 55. Las otras 3 están repetidas: sin ellas, la siguiente línea da el mismo resultado.

## 7. Pruebas

`node --test tests/direct-chat/tareas-con-una-pregunta.test.mjs`, 18 pruebas: apagado, encendido, regreso, fallas, dos corridas a la vez, permisos y reversa.

## 8. Lo que se encontró y no se cambió

`expire_growth_conversion_payloads` y `claim_growth_conversions` (237) vuelven a escribir **todas** las conversiones enviadas hace más de un día, aunque ya no tengan nada que borrar, dos veces cada 10 minutos. Con esto encendido y sin trabajo pasa a dos veces por hora. Se corrige del todo agregando `and payload is not null` en las dos; como no tiene interruptor, queda para decidir.

## 9. Sin comprobar

La base y la D1 alojadas, el tiempo real de la pregunta, cuánto se atrasa GitHub, y el tamaño del Worker compilado.
