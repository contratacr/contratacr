# Las tareas programadas preguntan una sola vez

Fecha: 2026-12-25. Paso de la salida de Supabase que no mueve ningún dato: quita llamadas que se hacen aunque nadie use el sitio. **Apagado por defecto** (`CRON_ONE_QUESTION`), y nada aplicado en test ni en producción.

## 1. Por qué este paso

| | Llamadas a Supabase | Depende de |
|---|---|---|
| Las tareas programadas | 8 785 al día, todos los días, con todo encendido | nada: el reloj |
| La barra de una página con sesión, sin contar la sesión ni los avisos | 4 cada vez que se carga completa (`barra-d1.md`) | las visitas |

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

Cada respuesta son unos 90 bytes. Dentro de Postgres la pregunta no toma ninguna fila y usa los índices que ya existen, menos en una parte: buscar conversiones enviadas que todavía tienen datos recorre su tabla (con 200 000 filas en un Postgres 17 local, 60 ms cada 10 minutos). Avisos y correos, con 200 000 filas cada uno, 1 ms.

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
| Atrasarse | El trabajo corre en el mismo minuto en que se pregunta, como hoy. Si ese minuto le envía algo a Supabase (lo guardado primero en D1, los eventos de uso), las copias vuelven a preguntar |
| Que preguntar detenga lo demás | D1 tiene 3 segundos para cada paso y la pregunta 10. Pasado eso, todo corre como siempre |
| Repetirse | No cambia quién reserva: dos corridas a la vez siguen entregando una vez |
| Quedarse dormida después de una falla | No hay nada que "despertar": lo que falló sigue en su cola y el minuto siguiente vuelve a decir que sí |
| Avisos que escriben los recordatorios o el resumen en ese minuto | Cuando corren, la cola se vacía siempre |
| La base deja de anotar cambios porque nadie lee | Preguntar cuenta como leer. Sin lectura en dos días, contesta que hay trabajo y la copia se compara entera |
| Una copia llenándose, comparándose, en pausa o apagada | No se pregunta por ella: su tarea corre como siempre |
| La página de mantenimiento por caída | Si la pregunta falla, se prueba la base como antes. Que falle solo la pregunta no es una caída. Una base que tarda más de 10 segundos cuenta como caída, igual que antes: la página se cierra al tercer minuto |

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

*Comprobar:* `select k,v from cron_state` (`whole:minute` avanza cada 55 minutos); `fresh_at` de `copy_state`, `state` y `pro_state` avanza cada minuto; ningún aviso `[cron] not asked` seguido en los registros. En producción, además: un mensaje suena en el teléfono y un correo llega. El Worker de test no vacía la cola de avisos, y GitHub corre los correos y las conversiones contra producción.

**Regresar, al instante y sin desplegar:**

```sql
update cron_state set v='off' where k='scope';
```

Para quitarlo del todo: la variable en `0`, desplegar y `docs/infra/rollback/847_cron_one_question.sql`, antes que la de la 813.

## 6. Permisos

Solo el servidor (`service_role`) puede preguntar; con sesión o sin ella, la base lo rechaza. Las rutas piden su secreto antes de preguntar nada.

De 58 condiciones del SQL, el código y las rutas, quitadas una por una, una prueba falla en 55. Las otras 3 están repetidas: sin ellas el resultado es el mismo. Se quedan: las de estado son las que permiten usar los índices.

## 7. Pruebas

`node --test tests/direct-chat/tareas-con-una-pregunta.test.mjs`, 26 pruebas: apagado, encendido, regreso, fallas, dos corridas a la vez, permisos y reversa.

## 8. La limpieza de conversiones (849)

`expire_growth_conversion_payloads` y `claim_growth_conversions` (237) volvían a escribir **todas** las conversiones enviadas hace más de un día, aunque ya no tuvieran nada que borrar, dos veces cada 10 minutos. Con 133 000 en un Postgres 17 local, 1,3 segundos cada vez; con `849_conversions_cleaned_once.sql`, 15 ms.

No tiene interruptor: cambia al aplicarse. Solo agrega `and payload is not null`; lo que devuelven, los permisos y lo que se borra son los mismos. No depende de la 847. Regreso, en cualquier momento: `docs/infra/rollback/849_conversions_cleaned_once.sql`.

## 9. Lo que se puede dejar de preguntar (903)

Un segundo escalón, apagado, con el mismo interruptor de D1 y sin variables nuevas: la fila `more` de `cron_state`. El mismo día sin visitas, medido igual:

| | Con la pregunta única | Con `more` |
|---|---|---|
| La pregunta del minuto | 1 413 | 1 413 |
| Recordatorios de citas y resumen de Pro | 132 | 12 |
| Vaciar la cola de avisos | 139 | 27 |
| Avisos, segunda vía (GitHub) | 144 | 24 |
| Correos | 288 | 168 |
| Conversiones | 168 | 48 |
| Prueba de la base y copias | 124 | 124 |
| **Total al día** | **2 408** | **1 816 (−25 %)** |

- **Citas y resumen de Pro.** En el minuto que les toca, la misma pregunta dice si hay algún recordatorio por dar o alguien con resumen a esa hora. Solo un "no" claro los salta, y entonces tampoco hace falta vaciar la cola de avisos por ellos.
- **Rondas de GitHub, cada 10 minutos.** El minuto deja escrito en D1 qué colas no tenían nada. Una ronda que llega menos de 90 segundos después no pregunta.
- **Lo que llega después de ese "no" no espera otra ronda.** La ronda saltada queda anotada y la hace el minuto que vea trabajo, una sola vez: hasta un minuto después (dos, si ese minuto era el de la hora completa). Si la pregunta falla, lo hace la ronda siguiente. Los avisos al teléfono los envía el minuto, como siempre.
- **La segunda vía sigue sirviendo.** Si el minuto se detiene, a los 90 segundos GitHub vuelve a hacer todo. Y cada hora corre completa, diga lo que diga el minuto. Lo peor que puede pasar: un error en la condición de los avisos se corrige en una hora, no en 10 minutos.

**Encender,** después de los pasos de la sección 5 y con este código desplegado: SQL `903_cron_question_calendar.sql` (necesita la 849 y la 857), y en la base `datos`:

```sql
insert into cron_state(k,v) values('more','all') on conflict(k) do update set v='all';
```

**Regresar, al instante:** `delete from cron_state where k='more'`. La reversa de la 903 va después de eso y antes que la de la 857.

**Lo que no se puede quitar todavía:** la pregunta de cada minuto (la sección 10 la baja a casi la mitad). Un aviso o un cambio puede nacer en Supabase sin pasar por el sitio (un disparador, GitHub, el SQL del proyecto), y nada fuera de la base sabe que nació. Preguntar cada 5 minutos ahorraría 1 130 al día, pero atrasaría avisos hasta 5 minutos y las copias dejarían de contar como recientes. Se va cuando esas escrituras vivan en D1.

## 10. Preguntar un minuto sí y otro no, cuando no pasa nada (2026-12-27)

Tercer escalón, apagado, sin variable nueva: la fila `quiet` de `cron_state` (D1 `0069`). El mismo día sin visitas, medido igual:

| | Con `more` | Con `quiet` |
|---|---|---|
| La pregunta del minuto | 1 413 | 767 |
| Lo demás | 403 | 403 |
| **Total al día** | **1 816** | **1 170 (−36 %)** |

**La señal que sí puede venir de D1** es que alguien envió algo al sitio. El Worker anota en D1 solo la hora, como mucho cada 20 segundos, con cualquier pedido que no sea de lectura. No cuentan las tareas de `/api/internal/`.

El minuto descansa solo si las dos últimas preguntas no encontraron nada, la última fue hace un minuto y sobre lo mismo, nadie ha enviado nada en 3 minutos y no le toca a una tarea del calendario ni a la ronda de la hora. **Nunca dos descansos seguidos.** Cualquier duda es preguntar.

| | |
|---|---|
| Lo que se escribe desde el sitio | se atiende en su minuto, como antes |
| Lo que nace en la base sin pasar por el sitio (GitHub, la consola, un reintento que vence) | puede esperar **un minuto más**. La ronda de GitHub vale 2 minutos y medio, no uno y medio |
| Las copias | siguen siendo recientes: 2 minutos como máximo, y el límite es 3 |
| Lo que espera en D1 (mensajes, avisos, visitas) | sale cada minuto, también en los que descansa |
| Caída de la base | un minuto que no preguntó no dice que esté arriba. La página se cierra a la tercera falla, hasta un minuto después que antes |

**Cuánto baja depende del movimiento:** con gente enviando cosas todo el día no descansa. El número es de un día sin nadie.

**Encender:** con `more` en `all`, aplicar la 0069 en `datos` y desplegar.

1. `update cron_state set v='compare' where k='quiet';` Pregunta cada minuto y cuenta en `rest:right` y `rest:late` si no preguntar habría estado bien.
2. Mirar `select k,v from cron_state where k like 'rest:%'`. `rest:late` es lo que habría esperado un minuto. Si es poco, `v='on'`.

**Regresar, al instante:** `update cron_state set v='off' where k='quiet';`, o `docs/infra/rollback/d1_0069_cron_quiet.sql`.

**Las 403 que quedan** (la sección 11 las baja a 192) son la ronda completa de cada hora (correos 168, base y copias 124, conversiones 48, avisos 51) y el calendario (12). Se dejaron a propósito: son lo que corrige un error en la pregunta. Hacerla cada 3 horas quitaría unas 260 más, y ese error tardaría 3 horas en corregirse.

**Las 767 no se pueden quitar** mientras algo nazca en Supabase sin pasar por el sitio.

## 11. La ronda de cada hora, contestada desde D1 (2026-12-27)

Cuarto escalón, apagado, sin variable ni SQL nuevo en Supabase: la fila `hour` de `cron_state` (D1 `0072`). El mismo día sin visitas, medido con las rutas reales y con las copias `envios` y `actividad` encendidas:

| | Con `quiet` | Con `hour` |
|---|---|---|
| La pregunta del minuto | 767 | 774 |
| Correos | 168 | 28 |
| Conversiones | 48 | 8 |
| Avisos, segunda vía (GitHub) | 24 | 1 |
| Ronda completa del minuto: prueba de la base, copias y avisos | 152 | 152 |
| Citas y resumen de Pro | 12 | 4 |
| **Total al día** | **1 171** | **967 (−17 %)** |

La pregunta y el calendario cambian unas pocas entre las dos corridas por el minuto en que empieza cada una, no por `hour`.

La ronda de cada hora existe para corregir una pregunta que dice "nada" y se equivoca. Aquí la corrige otra cosa, que no es la pregunta: **las filas de la cola, en su copia.** Se deja de hacer la ronda solo si se cumple todo:

- **Correos y conversiones:** el último minuto no encontró nada; la copia está completa, es de esta base, tiene menos de 3 minutos y no está detenida ni comparándose; **no queda ninguna fila sin terminar**, aunque todavía no le toque, y la última ronda completa fue hace menos de 6 horas. En conversiones, tampoco puede haber una enviada que haya cumplido un día desde esa ronda: hay que borrar sus datos, y la copia no dice si ya se hizo.
- **Avisos, segunda vía:** el último minuto no encontró nada y el minuto ya hizo su ronda completa en la última hora, que envía lo que espera sin preguntar.
- **Cualquier duda es la ronda completa,** como antes.

| | |
|---|---|
| Un aviso, un correo o una conversión | sale en el mismo minuto que hoy. Lo que llega después de mirar queda anotado y lo hace el minuto siguiente, una vez |
| La pregunta se equivoca | la copia tiene la fila, y sale en su hora, como hoy |
| Se equivocan **las dos a la vez**, la pregunta y la copia | puede tardar hasta 6 horas, no una. Es lo único que empeora |
| Dos veces | D1 no entrega nada: solo dice si hace falta la ronda. La cola se sigue tomando en Supabase |

**Donde GitHub manda las rondas a otra dirección** (en test van a producción), encenderlo allí no cambia correos ni conversiones: para probarlo hay que llamar las tres rutas a mano, con su secreto.

**Encender:** con `more` en `all`, `quiet` en `on` y las áreas `envios` y `actividad` copiándose (`SENDS_D1_SYNC` y `ACTIVITY_D1_SYNC` en `1`, `complete` en `1`), desplegar y aplicar la 0072 en `datos`. En cualquier orden.

1. `update cron_state set v='compare' where k='hour';` Todas las rondas siguen completas. Cuando D1 habría dicho que no hacía falta, se pregunta también a Supabase, una consulta más, y se cuenta en `hour:right` y `hour:wrong`.
2. La primera ronda de correos y la de conversiones no cuentan: anotan cuándo fue la última completa. Después de un día: `select k,v from cron_state where k like 'hour%' or k like 'full:%';`
3. `hour:wrong` es trabajo que D1 no vio. Uno suelto puede ser algo que llegó entre el minuto y la ronda; con `on` lo haría el minuto siguiente. Si se repite, no encender. Si no, `v='on'`.

**Regresar, desde la ronda siguiente:** `update cron_state set v='off' where k='hour';`, o `docs/infra/rollback/d1_0072_cron_hour.sql`. Nada queda esperando.

### Lo que sigue preguntando, y por qué

| Tarea | Al día | Por qué no se quita |
|---|---|---|
| La pregunta del minuto | 767 | algo puede nacer en Supabase sin pasar por el sitio (un disparador, GitHub, la consola). Preguntar menos atrasa avisos y deja viejas las copias |
| La ronda completa del minuto | 152 | es lo que corrige la pregunta en los avisos y las copias, y `hour` se apoya en ella. La cola de avisos no tiene copia |
| Citas y resumen de Pro | 12 | las tablas de Pro no están en D1 |
| Correos y conversiones | 36 | una ronda completa cada 6 horas, diga lo que diga la copia |

Los trabajos de una vez al día de GitHub (respaldo, avisos que faltaron, reseñas, tamaño de la base) y la limpieza dentro de la base no entran en la cuenta y no cambian.

## 12. Sin comprobar

La base y la D1 alojadas, el tiempo real de la pregunta, y cuánto se atrasa GitHub. El Worker compilado entero, sin separar por rutas, creció 3,1 KiB comprimido con la sección 10 y la 23 de `mensajes-do.md` (de 12 359,9 a 12 362,9), y el de mensajes 0,3; el de cada parte, contra su límite, lo mide el despliegue.
