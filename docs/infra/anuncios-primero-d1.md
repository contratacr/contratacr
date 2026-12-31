# Los anuncios propios del vendedor, primero en D1

Fecha: 2026-12-30. Escrito y probado en local. **Nada aplicado ni encendido.** Usa la cola cifrada de `negocio-primero-d1.md`; aquí solo está lo que cambia. Lo público de los anuncios se lee de D1 aparte: `anuncios-d1.md`.

## 1. Qué cubre

Variable `LISTINGS_D1_WRITE`, interruptor `first:listings` (`0`, `compare` o `1`). Vehículos e inmuebles, desde Mi negocio.

| | Qué pasa si Supabase no contesta |
|---|---|
| Crear, corregir, publicar, pausar (reservado o borrador), renovar, vendido o alquilado, archivar (es el "borrar") | se guarda cifrado y el vendedor lo ve hecho |
| Agregar, ordenar y quitar fotos | el archivo se guarda en su depósito como siempre; lo que espera es la fila que lo nombra |

Solo el vendedor ve lo que espera, también la foto. Quien administra el mismo negocio y el público ven lo que tiene Supabase, hasta que llega.

**Lo que no cubre.** Con Supabase caído **del todo**, la ruta sigue diciendo que no: la sesión, el papel y el segundo paso de Mi negocio se preguntan a las cuentas, y la lista del inventario también se lee allá. Sirve cuando lo que falla, tarda o se corta es guardar. Que aguante todo depende de `cuentas-d1.md`. No pasan por aquí asignar agente (va después de lo que espera), el financiamiento, las solicitudes de interesados ni guardar un anuncio.

## 2. Reglas propias

- **Quién puede** se revisa tres veces: en la ruta, en la copia y otra vez en la función 985, que mira de nuevo que la cuenta esté abierta, que el negocio tenga el módulo y que la persona todavía lo administre. Un rechazo es definitivo y se avisa una vez.
- **La copia** (`inventario`, 0076) dice de quién es cada anuncio, en qué estado y versión, cuántas fotos tiene y los límites. **Nunca** título, descripción, precio, lugar, placa, VIN, plano, folio ni contacto. Usa las variables de `anuncios` y no hace nada hasta que su migración esté en D1.
- **Límites:** los de siempre (2 activos por sección para un particular, 5 publicados sin verificar, 4 fotos para publicar, 30 por anuncio). Lo que esa persona tiene en espera cuenta. En la duda decide Supabase.
- **Moderación:** no cambia. Un anuncio en revisión no se publica aquí. El precio muy distinto y la foto de otro vendedor los detecta Supabase cuando llega: el anuncio puede pasar a revisión un momento después de contestar.
- **Orden:** un cambio espera al anterior del mismo anuncio, porque comparten versión. Las fotos que se agregan esperan una junto a la otra.
- **En dólares,** pasar a dólares un anuncio ya publicado lo decide Supabase, que tiene el tipo de cambio.
- **Archivos:** si una foto se rechaza después, se borra su archivo. Al eliminar una cuenta, los de las fotos que esperaban se borran antes que la fila.

Las fotos ahora se suben a `/api/negocio/anuncios?fotos=1`, en el Worker principal, que es el único con la base cifrada. `/api/pro/dir-listing-photos` queda para las pantallas ya abiertas, y nunca usa la cola.

## 3. Encender en test

Necesita la base cifrada (`datos-de-contacto.md`), las copias `anuncios`, `negocio` y `avisos`, y `RATE_LIMIT_DO=on`.

1. Publicar el código. Solo cambia la dirección de las fotos.
2. Supabase: **985**, después de la 842. No necesita de la 955 a la 980.
3. D1 de datos: **0076**. Desde ahí se copia `inventario`; esperar a que esté completa.
4. La base cifrada: **0009**.
5. `LISTINGS_D1_WRITE=1` en `D1_SWITCHES`, y publicar.
6. `update contact_state set v='compare' where k='first:listings'` y usar el inventario. Con 10 iguales o más y ningún `listings_db_no`: `v='1'`.

`uso-real-en-test.mjs` conoce el interruptor, pero todavía no crea anuncios solo: ese recorrido se hace a mano.

## 4. Volver

`update contact_state set v='0' where k='first:listings'`, de inmediato. La variable pasa a `0`, no se quita, hasta que no quede ninguna fila de `listings` en `sealed_writes`. Con la tabla vacía, en este orden: `docs/infra/rollback/d1_contacto_0009_listings_first.sql`, `d1_0076_listing_states.sql` y `985_listings_from_d1.sql`.

## 5. Pruebas

`node --test tests/direct-chat/anuncios-primero-d1.test.mjs` (13), con las rutas y el SQL reales en memoria: iguales con todo apagado, en `0`, comparando y encendido; otra cuenta, sin sesión, quien ya no administra el negocio, sin módulo y cuenta cerrada; llave repetida; dos a la vez; sin respuesta, con error y a medias; rechazo tardío, apartado, volver, límites, cuenta eliminada y archivos.

**Sin comprobar:** nada alojado.
