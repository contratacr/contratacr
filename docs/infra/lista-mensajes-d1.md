# La lista de Mensajes, desde D1 y del momento

Fecha: 2026-12-26. Área `personas`. **Apagada por defecto**, y nada aplicado en test ni en producción. Usa la copia de `chat-d1.md`, la de `solicitudes-d1.md` y las notas de `sin-leer-d1.md`.

## 1. Qué quita

Una hora con Mensajes abierto (30 repasos de la lista), contada con la ruta real (`LIST_COUNT=1` en la prueba):

| | Hoy | Encendido |
|---|---|---|
| Con algo sin leer | 210 | 62 |
| Lo mismo, con las sesiones en D1 (`sesion-en-d1.md`), calculado | 180 | **2** |

Son dos por repaso (si la cuenta está abierta y si le falta el segundo paso) y dos al abrir la lista: los nombres y los WhatsApp publicados de esas personas, que no están en D1 (`datos-personales-en-d1.md`).

**Los nombres no se piden en cada repaso.** La lista llega con una marca: de quién es, qué conversaciones y personas tiene, y cuándo supo D1 del último cambio de cada una. No lleva nombres ni números. El navegador guarda los nombres en la memoria de la pestaña y en cada repaso manda la marca (`nombres=`); si sigue igual, el servidor contesta sin ellos y sin preguntarlos. Si alguien cambió, si entra o sale una conversación, o si contesta Supabase, vienen todos. Abrir o recargar Mensajes siempre los pide. Un app anterior no manda la marca y recibe todo, como antes. `src/lib/direct-chat/nombres-cliente.ts`.

**En D1:** una llamada por repaso, con ocho lecturas cortas. Vale para la lista abierta y la de archivadas. La de bloqueados sigue en Supabase: casi nadie la abre.

## 2. Qué se copia

`chat_people`, una fila por cuenta que tiene una conversación, con lo que la lista ya le muestra a la otra persona: foto y, si tiene ficha profesional, su número, dirección, nombre del negocio, si solo se muestra ese nombre; además el **día** en que abrió la aplicación. Nunca correo, cédula, teléfono de la cuenta, llave de avisos ni aparato. Quien no tiene conversaciones no tiene fila. Algo fuera de lo normal (más de 2 KB) no viaja: contesta Supabase.

| | |
|---|---|
| Variables | `PEOPLE_D1_SYNC` copia, `PEOPLE_D1_READ` lee; necesitan las de `chat` y `REQUESTS_D1_SYNC`, y `CHAT_UNREAD_D1=1` para las notas |
| Interruptor en D1 | `copy_state`, `area='personas'`, `k='scope'`: `off` o `all` |
| SQL | `853_chat_people_copies.sql`, después de la 848: es el área 33 |
| D1 `datos` | `0039_chat_people.sql` |
| Lee | `src/lib/direct-chat/lista-copia.ts`, y nadie más |

## 3. Qué es del momento

| Qué cambia | Cuándo se ve |
|---|---|
| Un mensaje, abrir, marcar, archivar, eliminar, bloquear, una conversación nueva, la tarjeta de una solicitud | **Al momento.** Se anota antes de escribir a quiénes les cambia, y hasta que la copia lo tenga les contesta Supabase |
| Foto o negocio cambiados desde la cuenta, el asistente o el panel | Al terminar de guardar |
| Nombre o WhatsApp cambiados desde el sitio | Al terminar de guardar. Si solo los cambia la base (consola, SQL): al abrir la lista, al momento; con la lista ya abierta, en un minuto, 3 como máximo |
| Lo que solo cambia la base: el estado de una solicitud, instalar la aplicación | En un minuto |

La conversación nueva no se anotaba: ahora se anota antes de crearla. La copia no se usa si alguna de las tres áreas tiene más de 3 minutos, está a medias, detenida o es de otra base, si falta alguien, o si D1 falla.

**Límite conocido:** en cada fila viaja también cuántos mensajes tiene sin leer la **otra** persona, igual que hoy. Ninguna pantalla lo muestra, y puede ir un minuto atrás.

## 4. Permisos

- La persona sale siempre de la sesión. Cada lectura de D1 parte de sus propias conversaciones.
- Cuenta cerrada o segundo paso pendiente: se revisa antes, como hoy.
- Quien pierde la conversación por un bloqueo deja de verla en la siguiente lectura.
- Con "mostrar solo el nombre del negocio", el nombre de la persona no llega al otro lado. Ese cambio no se guarda sin su nota.
- Al borrar una cuenta, su fila sale de las dos bases.

## 5. Encender, en test

1. Encendidas y comparadas: `chat`, `solicitudes`, y `CHAT_UNREAD_D1=1` (su `scope` puede quedar en `off`).
2. Desplegar el código, la 853 y la 0039, en cualquier orden.
3. `PEOPLE_D1_SYNC=1` y desplegar. Esperar `complete=1` en `personas` y `node scripts/data-d1/compare.mjs --project=<ref> --areas=chat,solicitudes,personas` con `0 differences`.
4. `PEOPLE_D1_READ=1` y desplegar. Todavía contesta Supabase.
5. A los 5 minutos: `update copy_state set v='all' where area='personas' and k='scope';`

**Regresar, al instante y sin desplegar:** el mismo `update` con `v='off'`.

Para quitarlo del todo: las dos variables en `0`, desplegar y después `docs/infra/rollback/853_chat_people_copies.sql`, antes que la de la 848. Si termina en `lock timeout` no cambió nada: repetirla.

Después de copiar producción a test (`union-2026-12-26.md`, sección 7), reponer también `('chat_people','personas','{id}')` en `area_sync_tables` y `('personas')` en `area_sync_state`.

## 6. Pruebas

`node --test tests/direct-chat/lista-mensajes-d1.test.mjs`: 12 pruebas con las rutas reales. Después de cada uno de 28 cambios, las dos listas de tres personas son las que da Supabase en ese instante. También lo apagado de cada manera, lo que solo cambia la base, doce mensajes a la vez leyendo entre medio, cada duda (copia vieja, a medias, detenida, de otra base, sin alguien, D1 caída), otra cuenta, cuenta cerrada y sin segundo paso, y deshacer la 853. Se quitaron 46 condiciones una por una: una prueba falla en 45, y la otra está repetida (se queda).

**Sin comprobar:** la base y la D1 alojadas, el tráfico real, navegadores y teléfonos.
