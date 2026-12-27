# El menú de un negocio, guardado primero en D1

Fecha: 2026-12-26. Primera escritura de dueños del paso 2 de `salida-de-supabase.md`. **Apagado por defecto** (`PLACE_D1_WRITE`). El mecanismo es el de `escrituras-d1.md`; la copia, la de `ficha-d1.md`. Código: `src/lib/directory/menu-write.ts` y `src/lib/directory/d1/menu-first.ts`. SQL: la 909. D1: la `0047`.

## 1. Por qué el menú

Es el editor de Mi negocio que más guarda en una sola sentada: cada plato, sección, orden o publicación es un guardado, y después de cada uno la pantalla vuelve a leer el menú entero. Y no lleva datos de nadie.

**Lo que no puede ir primero a D1 sin llevar datos de contacto o de terceros, y se queda en Supabase:**

| Qué | Por qué |
|---|---|
| Reclamos | correo, teléfono, notas y pruebas de quien reclama |
| Reservas | nombre, teléfono y correo de quien reserva |
| Reseñas sin cuenta | datos de contacto de quien escribe (`votos-d1.md`, sección 6) |
| Contacto del negocio y botón "Pedir" | teléfono, correo, o un enlace de WhatsApp con el número |

Falta decidir dónde viven esos datos. Ofertas, eventos, descripción, respuestas a reseñas, horario y servicios ya siguen este mismo mecanismo: `lo-del-dueno-primero-d1.md`.

## 2. Qué entra y qué no

| Qué | Con la variable |
|---|---|
| `/api/negocio/menu` POST: precios y servicio, crear, editar, archivar y ordenar secciones y platos, publicar | **D1 primero** |
| `/api/negocio/menu` GET y la página del menú en Mi negocio | la copia; si no se le puede creer, Supabase, después de enviar lo pendiente de ese negocio |
| `/api/pro/menu` y su página, y el menú leído de una foto | Supabase, también después de enviar lo pendiente de ese negocio. Ahí hay permisos por rol e importaciones que D1 no conoce |
| Página pública del negocio y del menú | como antes: la copia, que ya tiene el cambio |

La cola es **por negocio**, no por persona: dos encargados del mismo menú van en orden. Quién hizo el cambio viaja aparte, y D1 lo recuerda un día.

## 3. Qué regla pone la base y dónde queda

| Regla (`pro_menu_mutate`, 280) | Con D1 primero |
|---|---|
| Encargado activo de un restaurante o café reclamado | la condición de cada cambio y de cada lectura en D1, y **otra vez en Supabase** al recibirlo (909), con la misma función de siempre |
| Una sección o un plato, solo del propio negocio | la condición, y otra vez en la 909 |
| Revisión: quien trae una vieja recibe "recargue" | la condición, en la misma transacción que escribe |
| Ordenar: exactamente lo que hay | la condición |
| 40 secciones, 300 platos, no archivar una sección con platos | se cuentan en D1; los dos topes, otra vez en Supabase |
| La misma acción pedida dos veces se hace una vez | `first_actions` en D1, un día |
| Lo archivado no vuelve y nada se borra | la condición, y otra vez en la 909 |
| Historial | una línea por sección o plato que llega. Varios cambios rápidos sobre lo mismo pueden llegar como uno; ordenar o publicar varios deja una línea por cada uno, no una por todos |

Lo que no está claramente permitido lo contesta la función de Supabase, con su error de siempre. Al recibir un cambio manda la revisión más alta.

**Un encargado que acaba de perder el negocio:** D1 lo sabe cuando la copia de `resenas` se pone al día, normalmente en el mismo minuto. Lo que alcance a guardar antes, Supabase lo rechaza y D1 vuelve a lo que tiene Supabase. Quien lo hizo recibe un aviso al volver a abrir Mi negocio (`lo-del-dueno-primero-d1.md`, sección 6).

## 4. Consultas a Supabase por acción

Medidas en la prueba, sin contar la revisión de la sesión y la cuenta, igual en todos los modos.

| Acción | Sin copia | Con la copia (hoy en test) | D1 primero |
|---|---|---|---|
| Guardar un cambio | 1 | 3 | 1, después de contestar |
| Volver a leer el menú, después de cada cambio | 1 | 1 | 0 |
| **Las dos, que siempre van juntas** | **2** | **4** | **1**, y la persona no la espera |

## 5. Encender

1. Lecturas de `ficha` encendidas y `compare.mjs --areas=resenas,ficha` en 0 diferencias.
2. La `0047` y la `0051` en D1 (necesitan la `0024` y la `0027`; sin la `0051` el menú se sigue guardando primero en Supabase) y desplegar este código, apagado, **en los tres Workers**; el orden entre los dos no importa.
3. **Al final** la 909 en Supabase (necesita la 843 y la 904). El código anterior, o una D1 sin la `0047`, dejaría de copiar `ficha` al ver las columnas nuevas; las páginas preguntarían a Supabase mientras tanto. `ficha` se compara entera una vez: esperar a que `complete` vuelva a `1` y repetir la comparación.
4. `PLACE_D1_WRITE=1` y desplegar. En uno o dos minutos `leads` de `ficha` es `1`. Necesita `PLACE_D1_SYNC`, `PLACE_D1_READ` y `REVIEWS_D1_SYNC` en `1`.

**Regresar:** `PLACE_D1_WRITE=0` (en `0`, sin borrarla hasta que la cola esté vacía) y desplegar. De inmediato, `update copy_state set v='apagada' where area='ficha' and k='schema'`: lo pendiente se envía igual. La reversa de la 909, con la variable en `0` y la cola de `ficha` vacía, antes que la de la 904 y la de la 812.

## 6. Pruebas

`node --test tests/direct-chat/menu-primero-d1.test.mjs`: 12 pruebas con las rutas y el SQL reales. 46 acciones, permitidas y no, dejan las mismas respuestas, el mismo menú y las mismas filas apagado, copiando y con D1 primero. También: clienta, otro profesional, encargada anterior, administradora y sin sesión no pueden leer ni cambiar nada, por ninguna de las dos rutas; permiso perdido a medio camino; Supabase caído; respuesta perdida; dos a la vez; los topes; apagar con cambios en camino; antes y después de la 909, y su reversa.

**Sin comprobar:** la 909 en el Postgres alojado, la D1 real, tiempos, el tamaño final de los Workers, navegadores y teléfonos.
