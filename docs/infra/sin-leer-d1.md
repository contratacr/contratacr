# Mensajes sin leer: el número sale de la copia, y sigue siendo del momento

Fecha: 2026-12-26. Un punto de `lo-que-queda-en-supabase.md`. **Apagado** (`CHAT_UNREAD_D1`) y nada aplicado. Usa la copia de `chat-d1.md`; no la cambia.

## 1. Qué quita

Consultas a la base por persona con una pestaña abierta, contadas al correr la ruta real (`UNREAD_COUNT=1` en la prueba). La sesión va aparte.

| | Hoy | Encendido |
|---|---|---|
| Contar los mensajes sin leer, 24 veces por hora | 24 | 0 |
| Marcar «recibido», cada vez que hay algo sin leer | 24 | solo cuando algo llegó y no estaba marcado |
| Una hora con algo sin leer | **48** | **0** |
| Primera pintura de una página con sesión | 1 | 0 |

El 24 es con el canal al momento; sin él son hasta 120 por hora, y también quedan en 0. **En D1:** una lectura por cuenta y, por cada mensaje, 4 filas escritas (la nota de dos personas, que entra y sale).

## 2. Cómo sigue siendo del momento

La copia por sí sola puede ir un minuto atrás. Por eso, **antes** de cambiar una conversación se anota en D1 a quién le va a cambiar el número (`chat_unread_marks`). Mientras haya nota, a esa persona le contesta Supabase; a las demás, D1.

| Cambio | Cuándo se quita la nota |
|---|---|
| Mandar un mensaje | al copiarlo, enseguida |
| Abrir una conversación, marcar como leída o sin leer | cuando empieza una copia un minuto después |
| Tarjeta de una solicitud, propuesta o postulación | igual |
| Archivar, borrar, bloquear, quitar un mensaje | no usa nota: `writeArea` ya aparta toda la copia mientras escribe |

La nota lleva una llave por cambio: el primero que termina no quita la del otro. La copia no se usa si tiene más de 3 minutos, está a medias, es de otra base o D1 falla: contesta Supabase, como hoy.

**Límites conocidos**
- Si D1 falla justo al anotar, el cambio se guarda igual y se copia enseguida; si tampoco se copia, el número puede ir hasta 3 minutos atrás.
- Lo que cambie sin pasar por el sitio (la consola) se ve en la corrida del minuto.
- Una ruta nueva que cambie conversaciones tiene que llamar a `avisarCambio`. Una prueba falla si aparece una sin hacerlo.

## 3. Permisos

La persona sale de la sesión, nunca del pedido. Otra cuenta, sin sesión, cuenta cerrada y segundo factor pendiente: iguales que hoy, con prueba. Cambiar una conversación ajena no anota nada. La copia no guarda datos nuevos: la nota es una persona, una llave y una hora, y se borra sola.

## 4. Encender, en test

1. `chat` encendida y comparada según `chat-d1.md`.
2. D1: `0037_chat_unread.sql`. Publicar el código. En cualquier orden; no lleva SQL de Supabase.
3. `CHAT_UNREAD_D1=1` y publicar. `scope` nace en `off`: ya se anota, y todavía contesta Supabase.
4. A los 5 minutos: `update chat_unread_state set v='all' where k='scope'`.
5. `select count(*) from chat_unread_marks` se mantiene bajo; las de más de un minuto antes de la última copia se borran con el siguiente cambio.

**Regresar al instante, sin publicar:** `update chat_unread_state set v='off' where k='scope'`. Después, si se quiere, la variable en `0`. Para volver a encender tras apagar la variable, primero `scope` en `off` y repetir desde el paso 3.

## 5. Comprobado y sin comprobar

`node --test tests/direct-chat/sin-leer-d1.test.mjs`: 14 pruebas con las rutas reales. Después de cada uno de 16 cambios (mandar, abrir, marcar, archivar, borrar, volver, quitar un mensaje, bloquear, tarjeta de una solicitud), el número de las tres personas es el que tiene la base en ese instante. Se quitaron 31 condiciones una por una: todas hacen fallar una prueba salvo una, que repite lo que ya exige otra. También con 12 envíos a la vez mientras se lee, D1 caída y una copia que no llega.

**Sin comprobar:** la base y la D1 alojadas, el efecto real, y navegadores y teléfonos. La postulación a un empleo no se corrió entera aquí: la prueba revisa en el código que anota antes de escribir.
