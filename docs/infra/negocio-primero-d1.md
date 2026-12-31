# Crear, corregir y reclamar un negocio, primero en D1

Fecha: 2026-12-30. Escrito y probado en local. **Nada aplicado ni encendido.** Sigue a `datos-de-contacto.md` (la base cifrada) y a `escrituras-d1.md` (el patrón de las demás áreas).

## 1. Qué hace

Estas escrituras llevan teléfono, correo o documentos, y eso no puede quedar en `contratacr-datos`. Por eso se guardan primero en la **base cifrada** (`contratacr-contacto`): la llamada entera, cerrada con `CONTACT_KEYS`.

1. Lo que las copias dicen que está claramente permitido se cierra y se guarda en `sealed_writes`.
2. En la misma solicitud se manda a Supabase, que decide con la misma función de siempre (`dir_first_apply`, 955). Si contesta, la persona recibe esa respuesta y la fila se borra.
3. Si Supabase no contesta en 6 segundos, la fila espera y la persona recibe la misma respuesta que siempre. Cada minuto se vuelve a mandar.
4. Si Supabase la rechaza después, la persona recibe un aviso en su campana, una sola vez y sin el dato de contacto.

Todo lo dudoso va a Supabase como siempre, y esa es la que contesta: un nombre parecido en el mismo cantón, un negocio ya reclamado, quien tiene tres reclamos o borradores en espera, o una revisión que no es la última.

| Parte | Variable | Interruptor (`contact_state`) | Qué cubre |
|---|---|---|---|
| Negocios | `BUSINESS_D1_WRITE` | `first:places` | "Crear mi negocio", "Agregar mi empresa", y el teléfono, la web, el correo y la dirección en "Mi negocio" |
| Reclamos | `CLAIMS_D1_WRITE` | `first:claims` | El reclamo que revisa el equipo: con cédula jurídica o con documentos |

El interruptor vale `0`, `compare` o `1`, y cuenta de inmediato. En `compare` guarda Supabase, como siempre, y se anota si D1 habría dicho lo mismo: `…_same`; `…_db_no`, D1 lo habría aceptado y Supabase no; `…_d1_no`, al revés, y eso habría ido a Supabase sin perder nada.

## 2. Reglas

- **Quién:** la persona de la sesión. Va dentro del cierre: una fila pasada a otra cuenta no abre. Supabase vuelve a revisar el permiso y que la cuenta siga abierta.
- **Repetir no duplica:** la fila es de la persona y su acción; en Supabase responde el recibo de siempre. Con la misma acción y otro contenido, se rechaza.
- **Orden:** lo que espera de un negocio **en la misma parte** se manda antes que otro cambio suyo: contacto de otro administrador, horario, servicios o código. Si otro lo está mandando, se espera unos segundos. Solo si Supabase no contesta se responde "intente de nuevo"; si contesta y no toma lo anterior, lo nuevo sigue por el camino de siempre. Lo que espera pide la revisión que conocía: nunca pisa algo más nuevo.
- **Quién lo ve:** solo quien lo guardó. Su negocio nuevo sale como borrador y su formulario con lo último. A los demás no les cambia nada.
- **Un reclamo no da nada:** sale "en revisión" solo a quien lo envió. De quién es el negocio lo decide el equipo en Supabase. Si dos personas reclaman el mismo, el primero va primero.
- **Cuenta eliminada:** lo que esperaba se borra con ella, también con todo apagado, y una solicitud atrasada ya no guarda (`p_until`, 20 segundos).
- **Fuera del cierre** solo queda quién, qué negocio y cuándo. Nunca un resumen del contenido, del que se podría sacar un teléfono. Los registros no llevan el detalle.

**No pasa por aquí:** el reclamo con código y todo código por mensaje o correo (hay que enviarlo en el momento), subir los documentos de un reclamo, una disputa, el reclamo de una marca, la descripción (ya es de `ficha`), y lo que decide el equipo.

**Límite:** hacen falta copias recientes (diez minutos). En una caída más larga de Supabase, o si antes falló un cambio de los que van por el camino de siempre, crear o corregir vuelve a decir "intente de nuevo"; lo ya aceptado sigue esperando.

## 3. Lo que no se puede guardar

Vale para las seis partes: negocios, reclamos, reservas, soporte, reseñas sin cuenta y correos.

- **Texto que ninguna base guarda:** se revisa en un solo lugar, antes de cerrar. La persona recibe la respuesta de un formulario inválido y no queda nada en espera.
- **Rechazo definitivo:** los errores de datos (SQLSTATE 22, 23 y 54, lo que rechaza una función y una petición mal formada, siempre con un código de la base o de su API). Se contesta en el momento, o se avisa después por el camino de siempre. No se reintenta.
- **Más tarde:** todo lo demás, también un 400, 413, 414 o 422 sin código, que no lo escribió la base. Se reintenta, de cada minuto a cada 15.
- **Tope:** cuenta solo si la base **contestó** y no la tomó, en su turno: 12 veces, o 6 horas seguidas con 3 o más. Que falte su función también cuenta, y una fila que ya no abre porque se retiró su llave. Mientras Supabase esté caído no cuenta nada, dure lo que dure. La regla está en `src/lib/contact/answered.ts`, y es la misma para los correos.
- **Apartada:** la que llega al tope no se manda ni frena a nadie, y no se borra. Quien la guardó la sigue viendo en espera, y se le avisa **una vez** que está detenida y que el equipo la revisa: en la campana; sin cuenta, por correo si lo dejó, y en su enlace o en la ficha. Si no se puede avisar, se repite.
- **El equipo** recibe un correo en soporte, uno por día aunque haya varias y sin datos de nadie. El número sale en el menú de Administración junto a "Salud operativa", en el resumen y en esa pantalla ("Guardado sin registrar"). En los registros, `[sealed] put aside`.
- **Repetir lo apartado:** si esta vez se guarda, la fila apartada se retira. El número de una fila de otra persona se rechaza sin decir nada de ella.
- **Por turnos:** cada vuelta toma hasta 5 de cada parte, con los correos de seguridad y las reservas primero, y se repite mientras la base conteste, hasta 25 segundos. Tres silencios seguidos terminan la ronda. Al leer lo propio, el primer silencio basta.
- **Tope de contactos sin cuenta:** 500 en espera. Los siguientes van como hoy, sin la cola.
- **Dos a la vez:** al guardar se exige, en la misma instrucción, que no haya entrado otra desde que se juzgó. Si entró, se juzga de nuevo.
- **Guardada sin respuesta de D1:** se busca antes de seguir por el camino de siempre, y una que llegue tarde ya no entra.

Qué hacer con las apartadas (`d1c` está en la sección 4). La lista no muestra el contenido:

```
d1c "select actor,act,part,tries,answered,at from sealed_writes where parked=1"
# Corregida la causa, mandarla otra vez:
d1c "update sealed_writes set parked=0,warned=0,answered=0,since=0,next_at=0 where parked=1 and act='<act>'"
# Darla por rechazada: se le avisa a la persona como en cualquier rechazo.
d1c "update sealed_writes set parked=0,refused=1,since=unixepoch()*1000,next_at=0 where parked=1 and act='<act>'"
```

## 4. Encender en test

Necesita la base cifrada ya puesta (`datos-de-contacto.md`: base, llave y `CONTACT_D1=1`) y las copias `negocio`, `reclamos` y `avisos`.

**Antes que nada, `RATE_LIMIT_DO=on`** en ese ambiente (`docs/pro/rate-limits.md`, *Turn on*). Con los límites en Supabase, una caída responde 503 antes de llegar aquí. Sin eso, la publicación se detiene al poner la variable.

1. Publicar el código. No cambia nada.
2. Supabase: **955**. No enciende nada.
3. La base cifrada: **0004**, 0005 y la **0012** (las columnas `answered`, `since`, `parked` y `warned`) (`npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc`).
4. `BUSINESS_D1_WRITE=1` en `D1_SWITCHES`, y publicar. Con el interruptor en `0`, todo sigue igual.
   Para los reclamos, `CLAIMS_D1_WRITE=1`. Las dos partes son independientes; se recomienda encender primero la de negocios.
5. Comparar (con `first:claims` y `--areas=reclamos` para los reclamos):

```
d1c() { npx wrangler d1 execute contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc --command "$1"; }
d1c "update contact_state set v='compare' where k='first:places'"
node scripts/cambio/uso-real-en-test.mjs --env=<archivo> --areas=negocios
```

6. Con 10 iguales o más (8 en reclamos) y ningún `_db_no`: `d1c "update contact_state set v='1' where k='first:places'"`, y correr el guion otra vez.

`_d1_no` no impide encender: es lo que seguirá yendo a Supabase. Sube con una solicitud repetida, cuyo recibo solo está ahí, y con quien crea un negocio después de contestar "No es ninguno". Un `_db_no` sí: hay que mirarlo antes.

Qué espera: `d1c "select part,refused,count(*) n,min(at) desde,max(tries) intentos,sum(parked) apartadas from sealed_writes group by 1,2"`. Antes de encender otra parte, `apartadas` tiene que estar en 0.

## 5. Volver

- **De inmediato:** `update contact_state set v='0' where k like 'first:%'`. Lo siguiente va a Supabase, después de lo que esperaba de ese negocio; si Supabase contesta y no lo toma, sin esperarlo. Lo demás sale solo, cada minuto.
- **La variable** pasa a `0`, no se quita, hasta que `sealed_writes` esté vacía: con ella vacía, quien espera deja de ver lo suyo, aunque igual se manda.
- **No quitar `CONTACT_D1=1` ni `CONTACT_KEYS`** con filas en espera: solo están ahí.
- **SQL:** con la tabla vacía, `docs/infra/rollback/955_first_apply.sql` y `docs/infra/rollback/d1_contacto_0004_sealed_writes.sql`.

## 6. Producción

La base cifrada **no existe en producción**, y `contact-d1-binding.mjs` se niega fuera de test. Estas partes van en la noche 15 (`encender-en-produccion-por-noches.md`), después de crear esa base.

## 7. Pruebas

`node --test tests/direct-chat/negocio-primero-d1.test.mjs` (12): las rutas y el SQL reales en memoria. `node --test tests/direct-chat/reclamo-primero-d1.test.mjs` (9): lo mismo con los reclamos. Las mismas respuestas y las mismas filas con todo apagado, en `0`, comparando y encendido; otra cuenta no puede; repetir y dos toques a la vez; respuesta perdida; rechazo tardío; volver con algo en espera; cuenta eliminada; sin base, llave, tabla ni 955. La 955 se aplicó además en una copia de la base local.

`node --test tests/direct-chat/cola-sin-trabas-d1.test.mjs` (20): la sección 3 en cada parte, con la base sana, caída y contestando errores; dos personas a la vez; interruptor en `0`; apartadas y sus avisos; 600 contactos delante de una reserva y de un correo de seguridad. Soporte y correos la prueban en sus archivos. `limite-antes-de-la-cola.test.mjs` (2): el límite real antes de la cola, con Supabase caído.

**Sin comprobar:** nada alojado; las pantallas en un teléfono.
