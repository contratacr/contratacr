# Mensajes abiertos: volver a leer sin lo que sobra

Fecha: 2026-12-25. Un punto de `lo-que-queda-en-supabase.md`. **Apagado por defecto**, y nada aplicado en test ni en producción. No entra en la unión del 2026-12-26. Sin SQL en Supabase; una migración de D1 (`0035`).

## 1. Por qué pide tanto

Con Mensajes abierto y una conversación a la vista, el navegador vuelve a leer **la lista y la conversación** cada vez que:

| Qué lo dispara | Cada cuánto | Dónde |
|---|---|---|
| El repaso de seguridad, con el canal del sitio abierto | 2 minutos | `use-mensajes-por-canal.ts`, `REPASO_MS` |
| Una señal del canal: mensaje, edición, lista | cada vez | ahí mismo |
| Volver a la pestaña o a la aplicación, o volver a conectar el canal | cada vez | ahí mismo y `direct-chat-inbox.tsx` |

El repaso es necesario tal cual: una señal se puede perder, y sin él un mensaje no aparecería hasta que la persona tocara algo. **No se cambió ni un reloj ni una señal.** Lo que sobraba estaba dentro de cada lectura de la conversación:

| Qué se repetía | Consultas | Por qué sobra |
|---|---|---|
| Tres escrituras: «visto», «recibido» y el contador en cero | 3 | sin mensajes nuevos no cambian ninguna fila. La del contador sí reescribe la fila de la conversación: eso despierta la copia de D1 y, con el canal de Supabase, les avisa a las dos personas, que vuelven a pedir su lista |
| Nombre y foto de la otra persona, solicitud o propuesta, y si tiene la aplicación | 2 a 4 | la lista, que se lee en el mismo momento, trae esa misma fila, y es la que se muestra |
| Archivos retenidos por el equipo | 1 por cada mensaje con archivo | es la misma pregunta: cabe en una |

Lo que se queda en cada lectura: si la cuenta está abierta, la conversación (es el permiso), los mensajes y las confirmaciones de lectura de las dos personas.

## 2. Antes y después

Contado con las rutas reales sobre las tablas reales (`REREAD_COUNT=1 node --test tests/direct-chat/mensajes-relectura.test.mjs`), sin la sesión. La conversación de la prueba tiene dos mensajes con foto, y la lista una conversación con algo sin leer.

| | Antes | Después |
|---|---|---|
| La conversación abierta, sin nada nuevo | 11 | 5 |
| La conversación abierta, llegó un mensaje | 11 | 8 |
| Abrir otra conversación que tiene algo sin leer | 9 | 8 |
| La lista | 5 | 5: no se tocó |
| Una hora abierta con el canal del sitio (30 repasos) | 480 | 300 |

Sin fotos y sin nada pendiente en la lista son 390 antes y 240 después. `lo-que-queda-en-supabase.md` decía 210 a 240: no contaba las tres escrituras ni la pregunta por la cuenta.

Con el canal de Supabase (el de siempre, y el respaldo cuando el canal del sitio no abre) no hay repaso: se lee al llegar un cambio, al volver y al conectar. Ahí el ahorro por lectura es el mismo, y además desaparece el eco: hoy cada lectura reescribe la fila de la conversación aunque no cambie nada.

## 3. Qué cambia en el código

| | |
|---|---|
| Variable | `CHAT_LEAN_REREAD=1`, variable del ambiente en GitHub; llega al Worker con el enlace de la base `datos` (`data-d1-binding.mjs`) |
| Interruptor en D1 | `chat_reread_state`, `k='scope'`: `off` o `all` (`0035_chat_reread.sql`) |
| Servidor | `src/lib/direct-chat/relectura.ts` y la lectura de una conversación en `src/app/api/direct-chat/route.ts` |
| Navegador | `src/lib/direct-chat/relectura-cliente.ts`, usado por `direct-chat-inbox.tsx` |

- **Escrituras.** El servidor lee todos los mensajes de la conversación, también los que la persona ocultó para sí, y envía solo la escritura que cambiaría alguna fila. Los ocultos se quitan antes de contestar, y quién ocultó cada uno no sale del servidor.
- **La fila.** En una lectura silenciosa de una conversación que está en la lista en pantalla, el navegador agrega `fila=0` y el servidor no vuelve a buscar nombres ni avisos. Si esa conversación deja de estar en la lista (se archivó o la bloquearon desde otro aparato), el navegador la pide entera en ese momento. Abrir una conversación siempre la pide entera.
- **Archivos retenidos.** Una pregunta por conversación.

Apagado, el servidor ignora `fila=0` y contesta entero: el navegador nuevo funciona con un servidor anterior y al revés.

## 4. Permisos

Nada cambia en quién puede leer: la conversación se lee y se revisa **antes** de mirar el interruptor, que no decide ningún permiso. La lectura corta da menos datos, nunca más.

| Regla | Prueba |
|---|---|
| Otra cuenta no puede leer una conversación ajena: 404 sin leer mensajes, sin marcar nada y sin avisar a nadie, en las cuatro formas de pedirla (entera, `fila=0`, con la copia, y las dos juntas) | "another account cannot read…" |
| Sin sesión: 401 y ninguna consulta | la misma |
| Una conversación que no existe contesta igual que una ajena | la misma |
| Quién ocultó un mensaje no sale del servidor, y el mensaje oculto no vuelve | "the short read gives less, never more…" |
| Quien eliminó la conversación para sí no la recupera pidiéndola corta | la misma |
| Un archivo retenido deja de mostrarse | "a file is held back…" |
| Quien apagó las confirmaciones de lectura sigue sin marcar «visto» | "who turned read receipts off…" |

## 5. Nada se pierde, se duplica ni se atrasa

Cada historia corre dos veces, como hoy y encendido, y después de **cada paso** se compara lo que ve cada pestaña (lista, conversación y mensajes), lo que queda en la base y lo que se le avisa a cada persona. Tienen que ser iguales.

| Historia | Qué cubre |
|---|---|
| Dos personas escriben, editan y eliminan | el camino normal, con «visto» y «recibido» |
| El canal está caído | varios mensajes sin que nadie lea; la siguiente lectura los trae todos, una vez y en orden |
| Dos pestañas de la misma persona | una archiva la conversación que la otra tiene abierta |
| Dos aparatos, y un bloqueo desde el otro lado | marcar como no leído, y la conversación que sale de la lista |
| Un archivo retenido | deja de mostrarse y vuelve |

Además: después de cualquier lectura, la conversación en pantalla es exactamente lo que hay en la base menos lo que esa persona ocultó, sin repetidos; un mensaje que llegó está en pantalla en la lectura siguiente, igual que hoy; y con la copia de D1 encendida la lectura corta contesta los mismos mensajes. Son 21 pruebas. Se cambiaron 19 condiciones una por una, del servidor y del navegador, y las 19 hacen fallar una prueba.

## 6. Encender y regresar

1. Desplegar el código y aplicar la `0035` en la base `datos`, en cualquier orden. Sin la variable no cambia nada.
2. `CHAT_LEAN_REREAD=1` y desplegar. Todavía contesta como hoy.
3. `update chat_reread_state set v='all' where k='scope';`

**Regresar, al instante y sin desplegar:** `update chat_reread_state set v='off' where k='scope';`. Vale desde la lectura siguiente.

Cualquier duda es "apagado": sin la tabla, sin la base, o si D1 falla o tarda más de 0,3 s. La pregunta a D1 sale junto con la primera lectura, así que no agrega espera.

Para quitarlo del todo: la variable en `0`, desplegar, y `drop table chat_reread_state;`.

## 7. Lo que se vio y no se tocó

Con números, para decidir después. Ninguno es parte de este cambio.

| Qué | Consultas | Por qué no |
|---|---|---|
| La lista en cada repaso (**construido y apagado** el 2026-12-26: `lista-mensajes-d1.md`) | 4 a 5 cada 2 minutos | nombre, foto y estado de la solicitud pueden cambiar sin que cambie la conversación: dejar de pedirlos cambia lo que se ve |
| Con algo sin leer, la lista manda una escritura de «recibido» cada vez, aunque ya esté marcado | 1 | es un punto de `lo-que-queda-en-supabase.md` |
| Al leer un mensaje nuevo, el servidor le avisa a la misma persona que su lista cambió, y la pestaña que leyó la vuelve a pedir | 4 a 5 por mensaje recibido | el aviso es para sus otras pestañas y aparatos; la señal no dice de cuál salió |
| Al enviar, la pestaña que envió vuelve a pedir la lista | 4 a 5 por mensaje enviado | igual |
| **Con el canal del sitio y el de Supabase caídos a la vez, Mensajes abierto no tiene reloj.** El globo se confirma cada 30 s, pero la lista y la conversación abiertas solo se leen al volver a la pestaña o al reconectar | – | es así hoy y este cambio no lo mueve. **Construido y apagado** el 2026-12-26: `mensajes-repaso-de-respaldo.md` |
| Durante 45 minutos el navegador conserva la dirección de un adjunto que ya tenía, también si en ese rato el equipo lo retuvo | – | es así hoy |

## 8. Lo que se pide dos veces al abrir y al volver (2026-12-27)

Al abrir Mensajes con el canal del sitio, la conversación y la lista se piden, y se vuelven a pedir cuando el canal queda listo. La segunda vez tiene una razón: lo que salió **antes** de que el canal estuviera listo puede no traer un mensaje que llegó en medio, y de ese mensaje no hubo señal. Lo que salió **después** ya lo trae, y desde ahí todo mensaje se avisa: repetirlo sobra.

Había tres repeticiones que sobraban, y se quitaron (`use-mensajes-por-canal.ts`; la bandeja apunta cada lectura cuando sale):

1. El canal avisaba que estaba listo mientras la página pintaba la lista, y ese aviso se atendía después de pedir la conversación. Ahora se atiende primero.
2. La página recién cargada también dice "volví", y eso pedía otra vez la lista. Hasta que el canal abra por primera vez, solo se pide lo que falta o lo que falló.
3. Al volver después de 30 segundos, la página y el canal pedían cada uno la conversación. Ahora es una sola lectura.

Medido con la bandeja, el canal y la recuperación reales en un navegador, contra un servidor de prueba (`node scripts/direct-chat/medir-apertura-local.mjs`; con `--antes=<commit>`, la versión anterior):

| | Antes | Ahora |
|---|---:|---:|
| Computadora, el canal queda listo entre 80 ms antes y 80 ms después de pintar la lista: aperturas (de 17) que piden dos veces la conversación | 12 | 8 o 9 |
| Computadora, el canal abre después: veces que se pide la lista | 3 | 2 |
| Volver tras 31 s, sin nada nuevo: veces que se pide la conversación | 2 | 1 |
| Volver tras 31 s, con un mensaje al llegar | 3 | 1 |
| Perder la conexión y volver | 1 | 1 |

**Lo que se sigue repitiendo, a propósito.** La lista, una vez: sale antes de que el canal esté listo. La conversación, cuando el canal queda listo después de haberla pedido; en el teléfono, si se entra directo a una conversación, eso es lo normal. Una lectura que pudo contestar la copia (`copia=1`) o que falló no cuenta como hecha.

**Nada se pierde:** un mensaje puesto en 48 momentos distintos de la apertura (cada 0,1 s, con el canal antes, durante y después) quedó en pantalla las 48 veces, en computadora (Chromium) y en teléfono (WebKit, tamaño de iPhone); también el que llega sin conexión y el que llega al volver. No cambian los vistos ni el contador. El canal de Supabase, que entra cuando el del sitio falla, quedó como estaba.

No lleva interruptor: es código del navegador. Para regresar, revertir el commit.

## 9. Sin comprobar

- En un teléfono de verdad, en la aplicación instalada, y con los tiempos del sitio alojado: ahí se ve en la pestaña de red.

- La base y la D1 alojadas, y el tráfico real.
- El canal de Supabase: que la fila sin reescribir deje de avisar se deduce de cómo funciona, no se midió.
- La pantalla en un navegador y en la aplicación: las dos reglas del navegador se probaron con sus funciones reales y una pestaña simulada, no con el componente.
