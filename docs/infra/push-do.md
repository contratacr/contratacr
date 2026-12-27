# La cola del push en Durable Objects

Fecha: 2026-12-25. Paso 5 del orden de `escrituras-d1.md`, sección 11, solo el push. **Apagado por defecto** (`PUSH_COLA_DO`): sin la variable la cola es la de Supabase, igual que siempre. Sin SQL. El correo no entra.

## 1. Quién es dueño de cada push

Supabase sigue **anotando** cada push junto con su aviso, en la misma transacción (167, 806). Así entran también los que nacen en SQL, sin tocar sus funciones. Lo que cambia de manos es **cada fila**, una por una:

1. El sitio la reserva, como siempre (`claim`): nadie más puede tomarla.
2. La **ofrece** al objeto de esa persona. El objeto la guarda y no la envía.
3. La **cierra** en Supabase, con `last_error = 'en_objeto'`.
4. Le **confirma** al objeto que ya es suya. Recién ahí la envía.

Solo cuenta el paso 3. Antes es de Supabase; después, del objeto. No hace falta anotar un dueño por persona (`leads`) ni una migración, y sirve aunque los tres Workers no se publiquen al mismo tiempo.

| Se corta | Qué pasa |
|---|---|
| En 2, el objeto no contesta en 5 segundos | Se le ofrece otra vez enseguida. Si tampoco contesta, la fila vuelve a la cola unos 30 segundos |
| Entre 2 y 3 | La reserva vence a los 5 minutos y vuelve a salir por donde toque. El objeto pregunta, ve que no es suya y la olvida |
| En 3, sin saber si se guardó | El objeto pregunta: si la fila está cerrada con `en_objeto`, la envía; si no, espera u olvida |
| Entre 3 y 4 | El objeto pregunta al minuto y la envía |

## 2. Estados

`ofrecido` → `pendiente` → `enviando` → `enviado`, `suprimido`, `fallido` o `dudoso`. Sin enviarse: `caducado`, `reemplazado`.

- **`enviando` se guarda antes** de pedirle al sitio que envíe. Si no llega respuesta, o el objeto se apaga a la mitad, queda `dudoso` y **no se reenvía**.
- **Por teléfono:** se repite solo al que seguro no le llegó (el proveedor contestó que no). El que ya sonó, o del que no se sabe, no se repite. Hasta 5 intentos: 30 s, 1, 2 y 4 minutos.
- **Error interno o silencio del proveedor:** cuenta como no saber. La cola de Supabase lo reintenta; esta no.
- **Más de 6 horas:** caduca.
- **Dos mensajes del mismo chat:** si el primero todavía espera, sale uno, con el último texto.
- **Mantenimiento o una versión anterior del sitio:** espera 10 minutos, sin gastar intentos.

**Justo antes de enviar** se vuelve a mirar: el aviso existe y es de esa persona, la cuenta no está desactivada, sigue siendo administrador si el aviso es del panel, el chat no se leyó, el mensaje no se eliminó y el teléfono sigue activo. Un profesional suspendido con su cuenta abierta sigue recibiendo, como hoy.

## 3. Piezas

| Pieza | Archivo |
|---|---|
| Objeto `ColaDePush`, en su propio Worker | `cloudflare-worker-push.js`, `wrangler.push.jsonc` |
| Pasar la cola a los objetos; revisar y enviar | `src/lib/push/cola.ts` |
| Llegar al objeto, y borrarlo con la cuenta | `src/lib/push/cola-enlace.ts` |
| Puerta por la que pide el objeto | `/api/internal/push/drain`, la que ya existe |
| Enlace al desplegar | `scripts/cloudflare/push-binding.mjs` |

**El objeto guarda** identificadores, estados y horas. Nunca el texto ni el token de un teléfono: el sitio los lee al enviar y contesta solo con el identificador del teléfono. **Los teléfonos registrados se quedan en Supabase** a propósito: un mismo teléfono pasa de una cuenta a otra, y con una copia en cada objeto podría sonar el de la persona anterior.

## 4. Permisos

- El Worker de la cola no tiene dirección pública. Solo lo llaman los tres del sitio, por su enlace.
- El objeto rechaza un push que no sea de su persona. Al enviar, el aviso se busca por su número **y** su persona.
- El objeto le pide al sitio con el secreto que ya usa la cola. Sin él, 401. Ninguna ruta pública recibe una persona o un aviso para enviar.
- Ni registros ni errores llevan tokens, textos o respuestas del proveedor.
- **Cuenta eliminada:** se borra su objeto. Lo que estuviera en curso no lo vuelve a crear. Si no contesta, se vacía solo en un día, y sin aviso ni cuenta no envía nada.
- Lo terminado se borra a las 24 horas; un objeto vacío deja de existir.

## 5. Encender (primero test; producción, de noche)

1. Publicar este código con la variable apagada. Tiene que estar en línea **antes**, porque el objeto le pide al sitio.
2. GitHub, *Settings* → *Environments* → `test` → *Environment variables*: `PUSH_COLA_DO=1`, o dentro de `D1_SWITCHES`, separada por espacios (la variable propia manda si existe). Desplegar. El paso "Push queue: deploy the Durable Object Worker" crea `contratacr-push-preview` (producción: `contratacr-push`), y cada Worker debe decir `push queue: … bound`. Si falla, avisa y todo sigue en Supabase.
3. Comprobar con un teléfono: un mensaje, un aviso, un sonido. En `notification_push_outbox`, la fila queda `delivered` con `en_objeto`.

Lo que se esté enviando en ese momento lo termina quien lo empezó. Una fila que un envío viejo dejó a medias hace más de 4 minutos queda `failed` con `dudoso`: no se repite.

Test no tiene la tarea de cada minuto: ahí la cola avanza con los mensajes y las postulaciones, como hoy.

## 6. Regresar

- Variable en `0` y desplegar. Lo que está en Supabase sale por Supabase; lo que ya es de un objeto lo termina ese objeto. Nada sale dos veces.
- **No borrar el Worker `contratacr-push` ni cambiar el secreto hasta pasadas 6 horas:** es lo que puede tardar lo último.
- De inmediato: Cloudflare → los tres Workers → *Deployments* → versión anterior → *Rollback*. Si esa versión es de antes de este código, lo que un objeto tuviera esperando un reintento caduca sin sonar. La campana no se toca.
- **Si cambia el secreto de la cola** con la variable encendida, hay que volver a desplegar el Worker del push (sale con cualquier cambio en sus archivos, o a mano).

## 7. Costo (precios de Cloudflare leídos el 2026-12-25; consumo calculado, no medido)

Incluido al mes en Workers Paid, para toda la cuenta: 1 millón de pedidos a objetos, 400 000 GB-s y 50 millones de filas escritas. Cuentan como pedido cada llamada y cada alarma. Los pedidos entre Workers por enlace no se cobran aparte; su tiempo de CPU sí.

| Por push a alguien con la app | |
|---|---|
| Pedidos | 3 (ofrecer, confirmar, alarma), y 1 de limpieza por persona y día |
| Despierto | lo que tarde el envío: con 0,5 a 2 s, de 0,06 a 0,25 GB-s. Lo máximo, 50 s: 6,3 GB-s |
| Filas escritas | unas 8 |

- **Alcanza para unos 250 000 push al mes sin costo extra;** lo primero que se acaba son los pedidos. Los comparten los límites de uso, los contadores y el tiempo real. Después, 0,15 USD por cada 250 000 push más.
- Quien no tiene un teléfono registrado no despierta ningún objeto.
- El objeto no deja relojes pendientes: con uno puesto no puede dormirse y se cobra la espera.
- **Supabase no baja con este paso:** una consulta más por ronda y una o dos más por push, por lo que se vuelve a mirar. Baja cuando los avisos vivan en el objeto.

## 8. Qué queda en Supabase, y sigue

La nota de cada push, los avisos, los teléfonos y las cuentas. El siguiente paso es que `avisar()` entregue directo al objeto, y los que nacen en SQL lleguen por la copia. Los estados y la forma de enviar ya no cambian. Un recibo por teléfono (`notification_push_deliveries`) no se escribe con la variable encendida; nadie lo lee para otra cosa.

**Hecho y apagado (2026-12-27):** los avisos que D1 guarda primero van directo al objeto, `push-directo.md`. Los que nacen en SQL siguen por la cola.

## 9. Pruebas

`node --test tests/direct-chat/push-do.test.mjs`: el objeto en workerd, la cola real (167, 201, 806, 807) en un Postgres en memoria y el proveedor simulado. Cubre encender y apagar con envíos en curso, cada corte de la sección 1, dos teléfonos, lo que se vuelve a mirar, permisos y cuenta eliminada.

**Sin comprobar:** Cloudflare y Supabase de verdad, varias conexiones a la vez en Postgres (la reserva es la función de siempre), teléfonos, el despliegue, el tiempo real despierto y el tamaño de los Workers compilados.
