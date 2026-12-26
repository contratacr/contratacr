# Mensajes abiertos sin ningún canal: un repaso de respaldo

Fecha: 2026-12-26. Es la decisión que quedó abierta en la sección 7 de `mensajes-relectura.md`. **Apagado por defecto**, y nada aplicado en test ni en producción. No entra en la unión del 2026-12-26. Sin SQL y sin tablas.

## 1. Qué pasaba

Mensajes abierto se entera de un mensaje nuevo por uno de dos canales: el del sitio (`tiempo-real-do.md`) o, si ese está apagado o falla, el de Supabase. Con el del sitio abierto hay además un repaso cada 2 minutos. **Con los dos caídos no había ningún reloj:** la lista y la conversación abiertas solo se volvían a leer al salir y volver a la pestaña, o cuando un canal lograba conectar. La persona veía la conversación quieta aunque le hubieran escrito.

## 2. Qué cambia

Mientras **ningún canal esté conectado** y **la pestaña esté visible**, Mensajes vuelve a leer la lista y la conversación abierta cada 30 segundos. Nada más:

- Se detiene en el momento en que un canal conecta. Conectar ya lee por su cuenta, como hoy.
- Con la pestaña oculta no lee. Al volver empieza de cero, porque volver ya lee de inmediato, como hoy.
- Con los canales bien no existe: no hay reloj ni una sola consulta más.
- Lee por las mismas rutas y con la misma lectura silenciosa de siempre. No se cambió ningún reloj ni ninguna señal de los que ya había.

"Ningún canal conectado" quiere decir: el canal de Supabase es el que está a cargo (el del sitio está apagado, o falló dos veces y cedió el turno) y todavía no se unió, o se cayó. Mientras el canal del sitio sigue intentando, antes de ceder el turno, vale su repaso de 2 minutos, como hoy.

## 3. En el código

| | |
|---|---|
| Variable | `CHAT_FALLBACK_POLL=1`, variable del ambiente en GitHub; llega al Worker con el enlace de la base `datos` (`data-d1-binding.mjs`), igual que `CHAT_LEAN_REREAD` |
| Marca en la página | con la variable en 1 el servidor escribe `<meta name="ccr-chat-repaso" content="1">` (`[locale]/layout.tsx`); sin la marca el navegador no arma nada |
| Reloj | `src/lib/direct-chat/repaso-de-respaldo.ts` |
| Uso | un efecto propio en `direct-chat-inbox.tsx`. El efecto que abre el canal de Supabase no se tocó: `direct-chat.spec.ts` lo ejecuta solo |

## 4. Cuántas consultas agrega

Solo en ese caso, por pestaña visible, sin contar la sesión (`FALLBACK_COUNT=1 node --test tests/direct-chat/mensajes-repaso-de-respaldo.test.mjs`). La conversación de la prueba tiene un mensaje con foto.

| | Como hoy | Con `mensajes-relectura.md` encendido |
|---|---|---|
| Un repaso sin nada nuevo | 15 | 10 |
| Un repaso en el que llegó un mensaje | 15 | 13 |
| Una hora con los dos canales caídos (120 repasos) | 1 800 | 1 200 |
| Pestaña oculta, o un canal conectado | 0 | 0 |

Es bastante más que una hora normal (300 con el canal del sitio), y por eso solo corre mientras no hay ningún canal. **Conviene encenderlo junto con `CHAT_LEAN_REREAD`:** sin la lectura corta, cada repaso reescribe la fila de la conversación aunque no haya nada nuevo, como cualquier lectura de hoy.

Dos pestañas visibles de la misma persona leen cada una por su cuenta: el doble.

## 5. Nada se duplica

| Regla | Prueba |
|---|---|
| Corre solo con los dos canales caídos y la pestaña visible; se detiene al conectar, al ocultar y al cerrar Mensajes; al volver empieza de cero | "it runs only while…" |
| Un mensaje nuevo aparece en el repaso siguiente, una sola vez; los repasos de después no cambian la pantalla, las marcas de leído ni la fila | "a new message is on screen…", como hoy y con la lectura corta |
| Varios mensajes sin leer llegan juntos y en orden; leer no crea avisos | "several messages…" |
| Dos pestañas: cada una lo muestra una vez y se marca una sola vez; la oculta no lee | "two tabs…" |
| Un repaso y la lectura de reconectar en el mismo instante no repiten el mensaje, y el reloj desaparece | "reconnecting…" |
| Otra cuenta sigue sin poder leer la conversación | "another account…" |
| Apagado salvo que la variable sea exactamente `1` | "off unless…" |

Los avisos (campana, teléfono, correo) nacen al **enviar** un mensaje, no al leerlo: un repaso no puede repetirlos. Con la lectura corta, un repaso sin nada nuevo no escribe ni le avisa nada a nadie.

## 6. Encender y regresar

1. Desplegar el código. Sin la variable no cambia nada.
2. `CHAT_FALLBACK_POLL=1` y desplegar.

**Regresar:** la variable en `0` y desplegar. No tiene interruptor sin despliegue: es un reloj del navegador y no guarda nada. Una pestaña que ya estaba abierta lo deja al recargar.

## 7. Sin comprobar

- La pantalla en un navegador y en la aplicación: se probó el reloj real con una pestaña y un reloj simulados, y las lecturas con las rutas reales; no el componente.
- Que el estado del canal de Supabase llegue siempre al componente como se espera (`CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`) en una red real.
- La base alojada y el tráfico real.
