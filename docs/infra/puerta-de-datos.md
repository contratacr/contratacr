# Una sola puerta de datos: el camino para dejar Supabase

Decidido el 30 de diciembre de 2026. Reemplaza el orden de `salida-de-supabase.md`, sección 4, para lo que falta. Los conteos marcados (~) salen de una lectura automática.

La misma llamada de supabase-js la contesta Cloudflare, por área completa. D1 decide, y Supabase queda solo como espejo de filas para poder regresar. Mi negocio sigue en sus objetos. PGlite se descarta.

**Por qué es viable:** todos los clientes de Supabase ya pasan por `accountsFetch` (`src/lib/cuentas/puerta.ts`), que hoy atiende `/auth/v1`. Ahí mismo se puede atender `/rest/v1` sin reescribir las rutas.

Los conteos marcados (~) son míos, por lectura automática del código y del SQL. No ejecuté pruebas ni consulté bases alojadas.

## 1. Qué sirve de lo construido

| Pieza | Destino final | Solo puente |
|---|---|---|
| Copias D1 | 92 migraciones, lecturas y comparadores | `sync.ts`, `copy.ts` |
| Cola | llaves contra repetidos y reglas ya escritas | `first.ts`, `contact/first.ts`, entregas y SQL `*_from_d1` |
| Mi negocio | casi todo: 10 563 líneas; 105 rutas conectadas | `database-mixed.ts`; el pase, tras usarlo |
| Cuentas | casi todo | `espejo.ts`, 945 |
| Límites, mensajes, tiempo real, R2 | sí | doble escritura |

- **Faltan tablas:** fuera de Pro hay 18 completas en D1, 67 en parte y 108 sin copia (48 de ellas con filas).
- **Las 167 escrituras son menos de lo que parecen:** llaman a 58 funciones, unas 1 570 líneas SQL directas (~), más escrituras simples a tablas.
- **Con ayudantes y triggers**, el sitio suma unas 229 funciones que escriben y 5 100 líneas (~, incluye puente).

## 2 y 3. Comparación

| | A. Una por una | B. Puerta única | C. PGlite |
|---|---|---|---|
| Código | el mayor: puente y después versión final | mediano: motor y unas 5 100 líneas SQL por pasar | poco SQL, mucho almacenamiento propio |
| Dinero y permisos | dos autoridades | una; RLS se reescribe, negando por defecto | conserva SQL y RLS |
| Dos a la vez | cola y rechazo tardío | `batch` que falla y reintenta si cambió lo leído | una conexión |
| Worker | crece el principal | motor en Worker aparte; el principal solo suma la puerta | unos 16 MiB más |
| Costo mensual | 5 dólares y Supabase | unos 5 dólares, más R2 sobre lo incluido | no aplica |
| Comparar | por escritura | misma llamada en Postgres y D1: respuesta y filas | — |
| Regresar | vaciar cola | espejo al día y cambiar el mando | difícil |

**C no cabe.** El `pglite.wasm` instalado (0.5.10) exige como mínimo 2 048 páginas, o sea 128 MiB. Cloudflare da 128 MB por isolate, contando JavaScript y WebAssembly. Además, su documentación no ofrece almacenamiento para Durable Objects. Hay una versión de terceros recortada; no la verifiqué ni le confiaría dinero. PGlite sí sirve como juez en las pruebas.

**Qué se reutiliza de Mi negocio:**
- El patrón de `database.ts`: 293 funciones contestadas con la misma forma (~), y rechazo de lo desconocido.
- Los comparadores de `tests/pro-core`.
- La proporción: cerca de 1 MB de SQL terminó en 1,1 MB de TypeScript (~). El sitio tiene unos 0,4 MB de SQL que escribe.

**Lo difícil de B:**
- 68 funciones usan `for update` y 47 `advisory lock` (~). D1 no tiene transacciones abiertas. El motor lee, decide, y en un solo `batch` comprueba que lo leído sigue igual y escribe.
- 284 triggers fuera de Pro (~) pasan a código o a triggers SQLite.
- `batch` no abarca dos bases. El contacto cifrado se guarda primero, con el mismo id, y se limpia lo huérfano.
- El espejo no debe disparar triggers en Supabase. **Es lo primero que hay que probar;** si no se puede, cambia la forma de regresar.

**Límites oficiales verificados:**
- D1: 10 GB por base, una consulta a la vez, 100 parámetros, `batch` atómico.
- Objetos: 10 GB y unas 1 000 peticiones por segundo cada uno.
- Workers: 64 MiB sin comprimir y **sin límite comprimido**. Los 7200/4800/6900 KiB son topes propios, para el arranque.
- Incluido en D1: 25 000 millones de filas leídas, 50 millones escritas y 5 GB. La base medía 116 MB en octubre; el tráfico no se midió.

## 4. Etapas

| Etapa | Agente 1 | Agente 2 | Agente 3 |
|---|---|---|---|
| **0. Base** (M) | Motor: `src/lib/datos/`, Worker nuevo, puerta, espejo | Cuentas en test; R2 | Mi negocio: decidir las 36 rutas `stays` (pasar o cerrar) |
| **1. Áreas** (L) | Directorio, precios, reclamos, reservas, fotos | Solicitudes, empleos, promociones, cotizaciones, currículum, seguimientos | Terminar `stays`; pase en test |
| **2. Resto** (M) | Mensajes con negocios, anuncios | Perfil, verificación, soporte, privacidad | Correo, avisos, tareas programadas |
| **3. Equipo** (M) | Moderación y panel, solo | Pruebas de permisos | Restaurar respaldo |
| **4. Cierre** (S) | Ensayo completo | Teléfonos | Retirar el puente |

**Para no chocar:** cada área tiene su carpeta `src/lib/datos/<área>/`, su prueba y un rango propio de migraciones. Solo el agente 1 toca motor y puerta. `avisar()` se fija en la etapa 0, porque 21 funciones escriben `notifications` (~). La etapa 1 espera a la 0; la 3 va después, porque moderar toca casi todas las áreas.

**Una etapa termina cuando:**
- **0:** una función con dinero o cupo y dos personas a la vez da lo mismo en Postgres y D1; el espejo no dispara nada; cortar a la mitad no deja restos.
- **1 a 3:** cada llamada del área da igual respuesta y filas; otra cuenta, sin sesión, cuenta cerrada y sin segundo factor son rechazadas; errores puestos adrede se detectan; ninguna función de Supabase escribe ya esas tablas.
- **4:** ida y regreso con 0 diferencias, y el sitio funciona con Supabase bloqueado.

**Se enciende por separado en producción:**
1. Límites de uso, lecturas públicas (noches 1 a 4) y R2.
2. Cuentas.
3. Directorio.
4. Publicaciones y cotizaciones.
5. Mensajes, soporte y correo.
6. Mi negocio, negocio por negocio.
7. Equipo.

Cada área pasa completa: última copia, comparar, mandar. Se regresa vaciando el espejo y devolviendo el mando. La última noche solo se corta Supabase, que queda 14 días de respaldo.

**Del dueño:**

| Cuándo | Qué |
|---|---|
| Ya | Google, Apple, Resend y llave JWT de test (`cuentas-d1.md`, 12) |
| Durante la etapa 1 | Lo mismo en producción; aprobar la base cifrada de producción y su llave |
| Etapa 0 | Decir cuáles de las 36 rutas `stays` conserva |
| Antes de cada encendido | Su sí y probar en su teléfono |
| Al final | Fecha del corte y permiso para borrar Supabase |

## 5. Dejar de construir desde hoy

- Más caminos "primero en D1" que entregan a Supabase, y más SQL `*_from_d1`.
- Caminos para los 29 grupos por separado.
- Copias parciales nuevas: la siguiente ya lleva la fila completa, con el contacto cifrado.
- Las noches 11 a 15 como están: encienden el puente. **Excepciones:** los objetos de mensajes y la base cifrada, que sí quedan.
- Rutas `waits` de Pro fuera de la parte sencilla; sus datos se exportan a R2 antes de borrar.
- Cualquier plan de otro Postgres o Hyperdrive.

**Sin comprobar:** el espejo sin triggers en Supabase alojado, los tiempos reales y el tráfico de producción.

## 6. Cómo funciona (etapa 0, hecha en local el 30 de diciembre de 2026)

`accountsFetch` → `src/lib/datos/puerta.ts` → Worker del motor (`cloudflare-worker-datos.js`, enlace `DATOS`) → D1. Todo está apagado: sin `DATA_DOOR_D1=1` no hay ni una consulta de más. El flujo publica ese Worker solo en test y solo con esa variable.

| Estado en `datos_areas` | Leer | Escribir |
|---|---|---|
| `base` | Supabase; la puerta lo recuerda 10 segundos | Supabase |
| `yendo` | Supabase | nadie: 503 |
| `d1` | D1 | D1, y el espejo lleva la fila a Supabase |
| `volviendo` | D1 | nadie: 503 |

- **Dos a la vez:** cada lectura de una decisión se repite dentro del mismo `batch`. Si algo cambió, no se guarda nada y se decide otra vez, y lo que se pregunta a Supabase se vuelve a preguntar.
- **Contacto y códigos:** van primero a la base cifrada; en D1 queda una referencia. Lo que no llegó a usarse se borra al minuto.
- **Quién pide** (`quien.ts`): el sitio, nadie o una persona con la sesión comprobada, la cuenta abierta y su segundo factor. Si no se puede saber, 503.
- **Espejo** (987): con el área en D1, Supabase apaga los triggers de esas tablas y rechaza con 503 (`datos_cerrada`) a quien escriba por fuera. Al volver quedan como estaban. Cada pasada lleva un número de viaje: una que llega tarde ni abre ni cierra. Cada minuto se confirma que lo que está en `d1` siga cerrado.
- **Fila que Supabase no acepta** por lo que dice: en `d1` queda en `datos_espejo` con su `motivo` y se reintenta. Al regresar pasa entera a `datos_apartadas`, los demás no la esperan, y el área queda en `base` con un `aviso` que dice cuántas hay. Solo si Postgres contestó y va a contestar siempre igual: una caída, un candado, un permiso o una columna que falta se esperan.
- **Tablas compartidas:** un envío de recibos nuevos no apaga triggers. Con filas cambiadas o borradas sí: detiene a quien escribe en esa tabla unos 15 ms por cada 100 filas (medido en local).

**Las tres pruebas de riesgo** (`node scripts/datos/riesgo.mjs`): espejo sin triggers, 200 rondas de cupo con choques iguales a Postgres, y cortes entre las dos bases sin restos. Pasan en local.

- `session_replication_role` **no sirve por la API:** la documentación de Supabase permite cambiarlo al usuario `postgres`, pero una función llamada por PostgREST contestó "permission denied" en local. Por eso el espejo apaga triggers como dueño de las tablas, sin superusuario.
- **Sin comprobar en alojado:** la 987. Es lo primero que hay que mirar en test. Tiempo real sí ve las filas del espejo en `notifications`, `direct_conversations` y `direct_messages`: su área tiene que resolverlo.

**Tamaño y consultas:** el motor pesa 62,7 KiB (22,4 comprimido) en su propio Worker. Al principal se le suman unos 2,5 KiB comprimidos, que solo se cargan con la variable; medido con esbuild, no con la publicación.

| Petición | Consultas a D1 |
|---|---|
| Leer una tabla, con o sin embebidos | 1 (2 si abre algo cifrado) |
| Función que lee | 1 más las suyas |
| Escribir | 1, sus lecturas y 1 `batch`; 1 más por número automático y 1 más si cifra |
| Área en `base` | 1 cada 10 segundos por proceso del Worker |

## 7. Cómo se pasa un área

El ejemplo completo es `listas`. Solo se tocan los archivos de su área y las líneas que se dicen aquí. Si el motor no contesta algo que su área necesita, no lo rodee: se agrega al motor, con su llamada en `tests/datos/_llamadas.mjs`, y se avisa a los demás.

### Antes de escribir

1. `node scripts/datos/dependencias.mjs tabla1,tabla2`: funciones, triggers, llaves, vistas, políticas y archivos que tocan sus tablas. **Cada función y trigger que escribe se pasa o deja de escribirlas.** Si otra área las escribe, las dos pasan juntas.
2. Un embebido desde una tabla que sigue en Supabase no pasa por el motor: leería el espejo, que va unos segundos atrás. Decida si le basta.
3. Los `scripts/` que escriben esas tablas dejan de servir con el área en D1.

### Archivos

| Archivo | Qué lleva |
|---|---|
| `src/lib/datos/<área>/tablas.ts` | columnas, claves, valores por defecto, reglas, quién lee y escribe, y los triggers como `antes` y `despues` |
| `src/lib/datos/<área>/index.ts` | las funciones y `olvida` (qué pasa al borrar una cuenta) |
| `src/lib/datos/areas.ts` y `registro.ts` | una línea cada uno |
| `cloudflare/d1/datos/migrations/NNNN_….sql` | tablas `datos_<tabla>` completas, índices, `insert into datos_areas(area) values('<área>')` |
| `supabase/migrations/NNN_….sql` | al inicio de línea, `insert into public.datos_tablas(tabla,area) values(…);`, los triggers que deben seguir con el espejo (`siguen`: los que avisan a las copias o llevan un total de una tabla que sigue allá) y su reverso en `docs/infra/rollback/` |
| `tests/datos/areas/<área>.mjs` | `LLAMADAS`, `TABLAS`, `CAMBIOS`; si hace falta, `AJENAS` (filas de otras tablas) y `COPIAS` (migraciones de copias que lee, como `"0012"`) |
| `docs/infra/datos-personales-en-d1.md`, sección 4 | las columnas nuevas con texto |
| `docs/testing-notes.md` | qué probar a mano |

### Reglas

- **Permisos por columna:** `permisos` dice qué columnas puede leer, meter y cambiar cada rol. Lo que no está ahí se niega a `anon` y `authenticated`. Cópielo de las **migraciones**, no de la base local, que está más abierta: el comparador arma su Postgres con las migraciones y falla si difieren. Pruébelo con `select=*`, un filtro, un orden y un embebido sobre una columna escondida.
- **Permisos por fila:** `lee` y `escribe` son las políticas. Nunca `lee: true` para salir del paso. Cada función dice quién la llama en `pueden`.
  - `{columna: valor}`, y varias columnas a la vez. `$y` todas, `$o` alguna, `$no` lo contrario, `$es` compara, `$hay` existe una fila en otra tabla de D1.
  - Lo que lleva `$` va solo. `{owner_id: x, $o: […]}` es un error: se escribe `{$y: [{owner_id: x}, {$o: […]}]}`.
  - Un nulo no cumple nada, tampoco dentro de `$no`, como en Postgres.
  - `$hay` obedece la regla `lee` y los permisos de la otra tabla, como una política. `libre: true` los salta: solo si en Postgres es una función `security definer`.
- **Reglas que miran algo que sigue en Supabase:** la tabla declara `sabe` y lo recibe como `s`.
  - `misFichas`: las fichas de quien pide, **sin las retiradas**. Es la de las 23 políticas que nombran `professionals`: Postgres les aplica `moderation_visibility` también a su dueño.
  - `todasMisFichas`: con las retiradas. Ninguna política la usa hoy; solo lo que en Postgres es `security definer`, como la moderación al guardar y el borrado de cuenta.
  - `professional_slug_aliases` es distinta: mira si la ficha está bloqueada, no de quién es, y necesita su propio `sabe`. En `professional_follows` la regla va con `$no`.
- **Cuentas cerradas y bloqueadas:** las políticas de `professionals` no las esconden, y el motor tampoco. Cada pantalla pide `is_banned` y `profiles(is_disabled)` y las quita, como hoy. Un embebido que no se pudo leer llega en `null`: también se trata como escondido.
- **Valores:** todo lo que acepte D1 lo tiene que aceptar Postgres, o el espejo no podría mandarlo. Declare el tipo exacto: `texto(80)`, `numero(10,2)`, `corto`, `entero`, `grande`. Los `check` van en `revisa`.
- **Llave contra repetidos:** cada función que escribe recibe un `actionId` y guarda su recibo. El mismo pedido dos veces, también a la vez, contesta lo mismo. En una tabla compartida use `recibo()` de `directorio.ts` (o `c.deOtra`): si esa clave ya es de otra área, contesta "Action id reused" como la función SQL.
- **Preguntar a Supabase al decidir:** `antes` de una función, o `c.fuera` dentro de un trigger. Solo lectura, y se pregunta otra vez en cada repetición. Entre preguntar y guardar queda un instante sin cubrir: **un área que decide por una suspensión o por dinero no pasa hasta que esa tabla esté en D1**, donde se lee por `c` y se comprueba dentro del mismo `batch`.
- **Funciones que escriben:** todo por `c` (`una`, `filas`, `cuenta`, `lee`, `inserta`, `cambia`, `borra`). Nada de `fetch`, correos ni otra base: se pueden repetir. Primero lea y después escriba; el motor rechaza leer una tabla ya escrita en ese paso.
- **Candados:** `for update` y `advisory lock` no se traducen. Basta leer por `c` lo que protegían, incluido el conteo del cupo.
- **Avisos:** siempre `c.avisa({user_id,type,title,message,data,llave})`, nunca una fila en `notifications`. La puerta los entrega con `avisar()`, que da cada `llave` una sola vez. Es igual para todas las áreas.
- **Errores:** `new Falla(código, mensaje, {hint})`, con los de la función SQL. "Cambió, recargue" es `PT409`.
- **Cifrado:** teléfonos, correos, nombres de clientes, direcciones y códigos de enlaces van en `selladas`. Solo un código al azar puede ir en `huellas`; nunca un teléfono.
- **Tabla compartida:** si otras áreas la escriben, `compartida` y `parte` (SQL sobre `d`) en `datos_tablas`, y el mismo filtro en `parte` del motor. Si varias áreas guardan su parte en D1, cada una con su nombre y `alla` con el de Supabase. Números automáticos: `desde`, distinto por área, para que no choquen. Una fila de otra área con la misma clave no se pisa: queda apartada y se ve. Pruébelo. En `siguen` van las funciones de trigger que deben correr con el espejo; sin eso, cada envío apaga triggers y detiene a los demás.
- **Límites:** 100 parámetros, 1000 filas por respuesta, 1,9 MB por paso y 5000 filas al ordenar por texto.

### Qué rechaza el motor

Contesta 501 `DATOS1` y lo registra; nunca una lista vacía:

- `gt` o `lt` sobre texto; igualdad contra un JSON entero; `cd`, texto completo y expresiones regulares.
- Orden por texto dentro de un embebido; `Range` por cabecera que no empiece en 0.
- Conversiones (`::`), `...tabla`, sumas y promedios, CSV.
- `ilike` con varios pedazos en el medio, `_` en el medio o letras que no son del español.
- Filtrar u ordenar por algo cifrado, salvo igualdad de un código al azar.
- Embebidos con una tabla que no está en D1 ni en `fuera.ts` (`profiles`, `professionals`, `employer_profiles`, sin contacto y sin `*`). Los de `fuera.ts` se preguntan a Supabase en el momento.
- Filtros sobre una función que no declara `filas`, o llamarla con GET.
- Embebidos o pedazos de un json en lo que devuelve un borrado. Todo lo que no se sabe devolver se rechaza **antes** de guardar.
- Cambiar la clave de una fila; cambiar o borrar con orden o tope.

### Pruebas que la dan por terminada

1. `node scripts/datos/comparador.mjs <área> --graba`: **0 distintas**. También escribe `scripts/datos/permisos.json`, con lo que las migraciones dejan tocar a cada rol: la publicación lo compara con el Supabase de test. Hacen falta OrbStack y la base local, que solo se lee. `LLAMADAS` tiene cada llamada que hace el sitio, cada error, y los rechazos con `ana`, `luis`, `anon` y `eva` (sin segundo factor).
2. `CAMBIOS`: un error puesto adrede por cada permiso y cada tope, y las pruebas lo notan.
3. Con cupo o dinero: sus rondas en `tests/datos/<área>.test.mjs` y en `scripts/datos/riesgo.mjs`, como `cupos` en `_riesgo.mjs`. Ahí también las cuentas cerradas, si la función no es solo del sitio.
4. `node --test --test-concurrency=1 tests/datos/*.test.mjs`, `tests/direct-chat` y tsc.
5. Dos pasadas de la ida y dos envíos del espejo cruzados ya se prueban para todas en `revision.test.mjs`. Si su área agrega una tabla compartida o `siguen`, su prueba va ahí.
6. `dependencias.mjs` otra vez: ninguna función que quede en Supabase escribe esas tablas.

### Números de migración reservados

| | Agente 1 | Agente 2 | Agente 3 |
|---|---|---|---|
| D1 datos | 0080 a 0099 | 0100 a 0119 | 0120 a 0139 |
| Supabase | 988 a 991 | 992 a 995 | 996 a 999 |
| D1 contacto | ninguna: `datos_sellados` sirve a todas | igual | igual |

Son pocos en Supabase a propósito: las migraciones se ordenan como texto y `1000` iría antes que `987`. Mientras nadie la haya aplicado en un ambiente alojado, un agente suma sus áreas a la misma migración.

### El directorio: qué pasa junto

Salió de `dependencias.mjs`. `dir_place_actions` (recibos) la escriben unas 50 funciones de todas las áreas y `dir_moderation_log` toda la moderación: son compartidas y cada área guarda solo su parte.

| Área | Tablas propias | Qué la ata |
|---|---|---|
| `preguntas` | `dir_questions` `dir_answers` `dir_qa_flags` `dir_place_checkins` | Nada más. Quién administra el negocio y su rol se preguntan a Supabase |
| `resenas` | `dir_reviews` `dir_review_flags` `dir_review_helpful_votes` `dir_review_reply_history` | El promedio vive en `dir_places`, y lo sigue sumando `dir_reviews_aggregate` con el espejo. Las reseñas de invitado escriben `dir_place_contacts`; fotos y conversaciones apuntan a la reseña |
| `atributos` | `dir_place_attribute_answers` ("¿Sabe si este lugar…?") | Nada más. Lo que el negocio ya dice se pregunta a Supabase |
| `precios` | `price_…` (12 tablas) y `service_price_observations` | 11 funciones escriben. Las cargas de tiendas y precios oficiales pasan con ellas |
| `menu` | `pro_menu_…` (6 tablas) | Es de `pro_…`: lo escribe también Mi negocio. `apply_pro_menu_*` lee `dir_places` |
| reportes de datos equivocados | `dir_reports` | `dir_admin_report_resolve` escribe `dir_places`: **va con `negocios`** |
| `negocios` | `dir_places`, horario, descripción (ya en `vitrina`), fotos, reclamos, administradores e historial | `dir_place_mutate`, `dir_claim_place_set`, `dir_place_without_manager` y `dir_account_erase_drafts` escriben `dir_places`: **pasan juntas**. Al pasar, el promedio de las reseñas se suma en D1 |
| reservas y espera | por revisar | Contacto de clientes: cifrado |
| `anuncios` | vehículos y propiedades, con solicitudes, guardados, vistas, fotos y reportes de anuncio | Hecha, apagada (ver abajo) |

**`preguntas`, completa y apagada** (988 y `0080`): 118 llamadas, 0 distintas. En D1 los topes son exactos; en Postgres, varias denuncias a la vez, o varias preguntas al mismo negocio, pueden pasarse. Antes de pasarla:

- `QUESTIONS_D1_WRITE=0`, y esperar a que `pending_writes` no tenga nada de `preguntas`. Después `QUESTIONS_D1_READ=0`.
- `QUESTIONS_D1_SYNC=1` se queda: las colas del equipo leen esa copia, y el espejo la sigue avisando.
- Mientras `negocios` esté en Supabase, entre preguntar quién administra y guardar queda un instante: a quien le quitan el negocio justo entonces le puede quedar una respuesta como negocio. Con `negocios` en D1 ya no.

**"Estoy aquí" va con `preguntas`, apagado** (988 y `0094`, `preguntas/llegadas.ts`): `dir_place_checkin` y `_state` los contesta el motor. Comparador de `preguntas`: 160 llamadas, 0 distintas; ida y regreso, otra cuenta, sin sesión, dos a la vez y borrado de cuenta en `tests/datos/llegadas.test.mjs`.
- `0094` (D1) va junto con la 988: `permisos.json` ya nombra la tabla.
- Si la cuenta está cerrada, quién administra y las promociones que da la visita se preguntan a Supabase antes de guardar; con `vitrina` en D1 una promoción recién hecha aparece cuando la lleva el espejo.
- Se apaga el camino viejo igual que para las preguntas (`QUESTIONS_D1_WRITE` y su cola, y después `QUESTIONS_D1_READ`): `apply_dir_place_checkins` escribiría la tabla cerrada.

**`resenas`, completa y apagada** (988 y `0081`): 242 llamadas, 0 distintas. Los topes también son exactos en D1. El promedio de la ficha sale de las reseñas de D1, sin esperar la copia; en las listas de negocios llega con el espejo, como hoy. Antes de pasarla:

- `REVIEWS_D1_WRITE=0` y `REVIEW_VOTES_D1_WRITE=0`, y esperar a que no quede nada pendiente de `resenas`. Después `REVIEWS_D1_READ=0` y `REVIEW_VOTES_D1_READ=0`. `REVIEWS_D1_SYNC=1` se queda.
- **Es mejor esperar a que moderación esté en D1.** Si una cuenta tiene una restricción se pregunta a Supabase antes de guardar: a quien se la ponen en ese instante le puede entrar una reseña más. Lo mismo quien administra, hasta `negocios`.
- Quién puede votar o responder se muestra con la copia de administradores, que tiene hasta un minuto; al guardar se pregunta de nuevo.
- Las fotos, los mensajes a quien hizo la reseña y las estadísticas del dueño leen Supabase, que recibe la reseña por el espejo. Una foto mandada antes de que llegue responde que la reseña no existe.
- Con la tabla cerrada, `dir_legacy_business_migrate` y su regreso no corren (503): no mover negocios viejos con el área en `d1`.

**`atributos`, completa y apagada** (988 y `0082`): 63 llamadas, 0 distintas. El tope de 60 al día es exacto en D1. Antes de pasarla: sin nada pendiente de `negocio` en la cola vieja, y `BUSINESS_D1_SYNC=1` se queda, porque la ficha lee de esa copia lo que el negocio dice. Al borrar una cuenta sus respuestas siguen contando, pero con un código al azar; hoy Supabase les deja el de la cuenta.

**`vitrina`, completa y apagada** (996 y `0083`): ofertas, "Sobre el negocio" y eventos con su historia; 210 llamadas, 0 distintas. Los topes (5 ofertas, 10 eventos al día, 60 por delante) son exactos en D1. En Postgres, varias a la vez, las ofertas pueden pasar de 5 (`riesgo.mjs` vio 8). Antes de pasarla:

- Primero las migraciones `0083` (D1) y 996 (Supabase, después de 987 y 988): `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas.
- `PLACE_D1_WRITE=0`, y esperar a que no quede nada pendiente de `ficha` (eso apaga también el primer guardado del menú). `PLACE_D1_SYNC=1` se queda: la ficha lee de esa copia y el espejo la avisa. `REVIEWS_D1_SYNC=1` también: el motor lee los negocios de esa copia.
- Quién administra, el estado del negocio y el rol del equipo se preguntan a Supabase antes de guardar; queda un instante, como en `preguntas`, hasta que `negocios` esté en D1.
- Al borrar una cuenta, `dir_account_erase_drafts` quita el "Sobre el negocio" de sus borradores: el motor lo quita antes, con la regla de `dir_account_draft_places` (996). Si cambia una, cambie la otra.
- Las funciones `apply_dir_events`, `apply_dir_place_about` y `apply_dir_place_offers` de la cola vieja escriben estas tablas: con el área en `d1` se rechazan.
- Cambio en el motor para todas las áreas: `deOtra` busca el recibo en las demás partes con una sola lectura, para que guardar no sume una consulta por cada área nueva.
- El motor ahora deja que una función que solo lee pregunte a Supabase antes (`antes` con `lee`, `motor.ts` y `tipos.ts`): así las tres lecturas del dueño comprueban que administra.

**De los datos del negocio están `vitrina` y, en `negocios`, las fotos (ver abajo).** Falta el resto, y pasa junto: `dir_places`, horario, fotos, reclamos, encargados, historial y reportes de datos equivocados. Además de las funciones que escriben `dir_places` a mano, lo escriben por `dir_place_mutate` o `dir_claim_place_set` las importaciones (`dir_import_commit`, `dir_import_extras_commit`), el alta propia y la del panel, la corrección del dueño, la verificación de farmacias y teléfonos, y todos los reclamos.

### `negocios`: inventario y plan (30 de diciembre de 2026)

Sacado de la base local: cada función que escribe las once tablas, o que llama a otra que las escribe. `dependencias.mjs` solo marca las que escriben a mano; las importaciones y las altas escriben llamando a `dir_place_mutate`, `dir_claim_place_set` o `dir_claim_finish`. Son **42 funciones, unas 1 360 líneas de SQL**, más 62 triggers, 9 vistas y unas 200 funciones que leen.

Tablas: `dir_places`, `dir_place_hours`, `dir_place_history`, `dir_place_media`, `dir_place_media_flags`, `dir_place_claims`, `dir_place_claim_events`, `dir_claim_uploads`, `dir_claim_settings`, `dir_place_managers`, `dir_reports`.

| Grupo | Funciones que escriben | Escriben además |
|---|---|---|
| 1. Fotos | `dir_place_photo_add` `dir_place_photo_remove` `dir_place_photo_flag_create` `dir_admin_photo_moderate` `dir_account_erase_photos` `dir_account_erase_flags` (su parte) | recibos, bitácora, `dir_field_provenance` |
| 2. Reportes | `dir_report_create` `dir_listing_report_create` `dir_report_resolve` `dir_admin_report_resolve` `dir_records_end_with_account` (trigger de `profiles`) | resolver escribe el negocio: va con el 4 |
| 3. Reclamos y encargados | `dir_claim_open` `dir_claim_open_reviewed` `dir_claim_insert` `dir_claim_finish` `dir_claim_review` `dir_admin_claim_decide` `dir_claim_send_code` `dir_claim_verify_code` `dir_claim_withdraw` `dir_claim_expire_due` `dir_claim_upload_record` `dir_claim_place_set` `dir_place_manager_mutate` `dir_place_without_manager` `dir_claims_end_with_account` (trigger de `profiles`; toca además reseñas, preguntas y respuestas) | `dir_place_history`, `dir_places`: va con el 4. Destinos y códigos: cifrados |
| 4. Negocio, horario e historial | `dir_place_mutate` `dir_owner_place_update` `dir_owner_place_attributes_write` `apply_dir_place_facts` `dir_place_owner_create` `dir_place_self_signup` `dir_admin_place_create` `dir_owner_phone_verify` `dir_admin_pharmacy_verify` `dir_account_erase_drafts` `dir_reviews_aggregate` (trigger de `dir_reviews`) | `dir_field_provenance` (32 de las 42 la escriben), `dir_place_phone_checks`, `dir_place_legacy_links`, `dir_place_permits`, `dir_place_order_links` y su historial |
| 5. Importaciones y paso de negocios viejos | `dir_import_commit` `dir_import_extras_commit` `dir_import_reclassify` `dir_legacy_business_migrate` `dir_legacy_business_rollback` | tablas `dir_import_*`; el paso de negocios viejos, `professionals` |

**Fuera de las funciones:**
- El sitio cambia `dir_place_media` directo en `api/lugar/[slug]/fotos` (portada y logo). Nada del sitio escribe las otras diez a mano.
- Guiones que escriben `dir_place_media` directo: `scripts/directory/logos.mjs`, `commons-photos.mjs`, `openverse-photos.mjs`, `import-collected.mjs` y `scripts/storage/copy-place-photos-to-r2.mjs`. Los que escriben negocios llaman a `dir_import_commit` o `dir_place_mutate` (`load-prod-daily`, `import-collected`, `osm-*`, `health-cleanup`, `backfill-*`, `taxonomy-reclassify`, `migrate-legacy-businesses`). **Con el área en `d1` dejan de guardar (503): la carga diaria depende de ellos y hay que darles camino antes de pasar.**
- Lecturas: `dir_search`, `dir_place_public`, `dir_sync_*` y las demás que no se listen en `AREAS` siguen en Supabase, sobre el espejo.

**Lo que ata los grupos:**
- Las fotos no escriben `dir_places`, y ninguna función de los grupos 3 y 4 escribe fotos (solo el paso de negocios viejos). Por eso se pudieron hacer primero sin cambiar nada del resto.
- `dir_reviews_aggregate` escribe `dir_places`: `resenas` tiene que estar en `d1` antes que `dir_places` (hecho: ver abajo).
- `dir_places`, `dir_place_managers` y `dir_verticals` son hoy **copias** en el motor (`copias.ts`), y el registro no admite dos definiciones. Al registrar `dir_places` en `negocios` hay que resolver que las demás áreas lean la copia mientras `negocios` esté en `base` y la tabla de verdad cuando esté en `d1`.
- Registrar una tabla manda al motor **todas** sus lecturas por la API, también los embebidos: antes del grupo 4 hay que inventariar las formas en que el sitio pide `dir_places`.
- Una tabla de Supabase con llave a `dir_places` ve el negocio nuevo cuando llega el espejo.
- El paso de negocios viejos escribe `professionals`: se queda rechazado con el área en `d1`, como ya pasa con `resenas`.

**Hecho, apagado: el grupo 1** (997 y `0084`, `src/lib/datos/negocios`): 201 llamadas, 0 distintas; ida y regreso con las 987 y 997 reales, borrado de cuenta, y los rechazos de otra cuenta y de un visitante (`tests/datos/negocios.test.mjs`). `dir_place_photo_add`, `_remove`, `_flag_create`, `dir_admin_photo_moderate`, `_queue`, `dir_place_photos_public` y `dir_place_photo_object` las contesta el motor. Antes de aplicar o encender:
- Primero `0084` (D1) y 997 (Supabase): `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas.
- El lugar, quién administra, el equipo y la reseña de una foto se preguntan a Supabase antes de guardar; queda un instante, como en `preguntas`. Al pasar `dir_places` se leen en D1, dentro del mismo paso.
- `account_deletion_place_photos` y `account_deletion_storage_objects` leen Supabase: una foto subida segundos antes de borrar la cuenta, sin llegar aún por el espejo, dejaría sus archivos sin dueño.
- `REVIEWS_D1_SYNC=1` se queda, como con `vitrina`: el motor lee los negocios de esa copia. La llave de una foto a su negocio se mira ahí: a un negocio recién creado, que todavía no llegó a la copia, no se le puede subir una foto (23503). Se cierra al pasar `dir_places`.
- Los guiones que escriben `dir_place_media` a mano dejan de guardar con el área en `d1`.
- El origen de "media" que se guarda en D1 lleva números desde 4 000 000 000 000: en la atribución de fuentes gana al que Supabase anote después para ese mismo campo.

**Hecho, apagado: los documentos de reclamo, lo primero del grupo 3** (998 y `0085`): `dir_claim_uploads` y `dir_claim_upload_record` los contesta el motor, y borrar una cuenta los quita. Con las fotos, 268 llamadas, 0 distintas; topes con varios a la vez, ida y regreso con las 987, 997 y 998 reales. Pudo ir sola porque, además de `dir_claim_upload_record`, solo la escribe `dir_claims_end_with_account` (que también escribe encargados), y esa parte suya la hace el motor al borrar la cuenta, antes que Supabase. (Eso valió hasta registrar las tablas del negocio: ver abajo.) Antes de encender:
- `0085` y 998 van con `0084` y 997.
- `dir_claim_open_reviewed` y `dir_brand_claim_open` siguen en Supabase y leen los documentos en el espejo: si el envío se atrasa, el reclamo contesta "Unknown document" y se vuelve a enviar.
- Como con las fotos, un documento subido segundos antes de borrar la cuenta, sin llegar aún a Supabase, deja su archivo sin dueño.
- Que el reclamo no exista se mira en la tabla de reclamos del motor.

**Hecho, apagado: las cuatro tablas del negocio y los encargados** (999 y `0086`): `dir_places`, `dir_place_hours`, `dir_place_history` y `dir_place_managers` tienen sus columnas, reglas y triggers en el motor; `dir_place_manager_mutate` la contesta él, y borrar una cuenta le quita lo que administraba y deja sin reclamar lo que se queda sin nadie (`dir_place_without_manager`). Comparador de `negocios`: 401 llamadas, 0 distintas; ida y regreso con las 987, 997, 998 y 999 reales. Tipo nuevo del motor: `reloj` (la columna `time`).
- El motor pregunta en qué estado está `negocios` solo cuando el pedido puede llegar a `dir_places` o `dir_place_managers` (`cerca`, `registro.ts`): una consulta más en esos pedidos, ninguna en los demás.
- Con `DATA_DOOR_D1=1`, el sitio pide las cuatro tablas por la puerta: con `negocios` en `base` van a Supabase, como hoy.
- `negocios` se enciende entera: no se puede solo para fotos y documentos. La 999 exige aplicar antes la 998.
- **Quién administra, con el área en `d1` o `volviendo`,** se lee de la tabla del área: `administra`, `maneja` y `autoriza` (`directorio.ts`, `negocios/aqui.ts`). En una decisión es parte de lo leído, así que a quien se le quita el negocio entre decidir y guardar se le decide otra vez. Ya no se pregunta a Supabase por `dir_places` ni `dir_place_managers`; en `base` y `yendo` se sigue preguntando allá, nunca a la copia. El SQL a mano de las áreas usa la misma tabla (`c.busca`, `x.en`). `tests/datos/negocios-permisos.test.mjs`.
- Siguen mirando Supabase, que va tan atrás como el espejo: las funciones SQL de áreas que no están aquí y llaman a `dir_tool_authorize` o leen encargados,.
- **El promedio ya se suma en D1** (`promedio.ts`, D1 `0088`, 999): con las tablas del negocio aquí, cada reseña que se escribe, cambia, oculta o borra suma en el mismo paso, y la ficha vuelve a Supabase por el espejo. `dir_reviews_aggregate` sigue en `siguen`, pero no suma mientras `dir_places` está cerrada; al abrirse (regreso o viaje cancelado) Supabase vuelve a sumar todos los negocios con reseñas. Al llegar a `d1` se suman otra vez los que tienen reseñas. **Orden obligado, D1 lo rechaza al revés:** `negocios` solo sale de `base` con `resenas` en `d1`, y `resenas` solo regresa con `negocios` en `base`. `tests/datos/negocios-promedio.test.mjs`.
- En `dir_places`, `search_tsv` no está en D1 (solo lo usa la búsqueda, en Supabase): un `select=*` del sitio no lo trae.
- `dir_place_manager_mutate` no la llama hoy ninguna pantalla, y ni ella ni Postgres miran si la cuenta está suspendida: la pantalla que la use tiene que hacerlo.
- El historial no se deja cambiar, salvo al borrar una cuenta: quitarle los datos del lugar (`dir_erasure_guard`).

**Hecho, apagado: `dir_claim_place_set`** (`reclamoEnLugar`, `negocios/encargados.ts`): el estado del reclamo en el lugar, la verificación que solo sube, de dónde salió y la línea de la historia. Comparador de `negocios`: 420 llamadas, 0 distintas. Hoy no la llama ninguna pantalla: las funciones de reclamos, al pasar, la usan dentro de su mismo paso.

**Hecho, apagado: los reclamos** (999 y `0087`, `negocios/reclamos.ts`): `dir_place_claims` y `dir_place_claim_events` con sus reglas y triggers; `dir_claim_open`, `_open_reviewed`, `_send_code`, `_verify_code`, `_withdraw`, `_review`, `dir_admin_claim_decide`, `dir_claim_expire_due`, `dir_claim_read`, `_options` y `_queue` las contesta el motor, y borrar una cuenta retira sus reclamos abiertos y vacía lo que escribió. Correo, evidencia, nota y huella del código van cifrados, también en los recibos. Comparador de `negocios`: 624 llamadas, 0 distintas; ida y regreso con las 987, 997, 998 y 999 reales; topes con varios a la vez, otra cuenta, encargado revocado y cuenta cerrada. Antes de encender:
- `0087` (D1) va antes que la 999, con `0084` a `0086`.
- **Cuenta suspendida:** estas funciones son solo del sitio y, como en Postgres, no la miran. La miran las rutas (`suspendedBusiness`), las altas incluidas: "Crear mi negocio" y "Agregar mi empresa" (`api/negocio/solicitud`, que no la miraba hasta el 31 de diciembre); `tests/direct-chat/cuentas-sin-acceso.test.mjs` las recorre. `api/reclamos/[id]/buzon-prueba` no, y es solo de prueba.
- De dónde salió el correo, el teléfono o el sitio (`dir_field_provenance`, `dir_data_sources`) y si hay SMS (`dir_claim_settings`) se preguntan a Supabase: el primero va tan atrás como el espejo hasta que pase el grupo 4.
- `dir_claim_expire_due` cierra 100 por llamada; en Postgres, 500.
- `dir_claim_insert` y `dir_claim_finish` no se publican: las usan las demás por dentro. `dir_brand_claim_*` sigue en Supabase.

**Hecho, apagado: `dir_account_draft_places`** (`lugaresDeBorrador`, `negocios/aqui.ts`): con el área aquí, qué borradores pierden su "Sobre el negocio" al borrar la cuenta se lee de las tablas del motor; los perfiles se preguntan a Supabase. Sin `negocios`, `vitrina` lo sigue pidiendo allá. Comparador: 632 llamadas, 0 distintas.

**Hecho, apagado: `dir_place_mutate`** (`cambiaLugar`, `negocios/lugar.ts`): crear, cambiar, estado, horario y verificación, con el camino `lean` del importador. Comparador de `negocios`: 737 llamadas, 0 distintas. "Cambió, recargue" es `PT409`, como lo deja la 842.
- Con esto **toda** la procedencia (`dir_field_provenance`) es del área: viene a D1 entera y los reclamos la leen ahí, ya no en Supabase.
- El filtro de recibos suma los de esta función (`input.placeId` + `input.revision` + `result.verificationLevel`); `negocios.test.mjs` comprueba que no atrapa los de otra área ni los que se quedan.
- La fuente (`dir_data_sources`) y la categoría (`dir_verticals`) se preguntan a Supabase al decidir.
- La función no mira quién administra ni si la cuenta está suspendida, como en Postgres: solo la llama el sitio, y lo miran sus rutas.

**Hecho, apagado: `dir_account_erase_drafts`** (`negocios/borrador.ts`): en un segundo paso del borrado (`olvidaAlFinal`), cuando cada área ya hizo el suyo. La 999 cambia la función de Supabase para que quite lo que queda allá de esos borradores (enlaces de pedido, "Sobre el negocio"); su reversa la deja como la 819.

**Hecho, apagado: el código al teléfono y el permiso de farmacia** (999 y `0089`, `negocios/comprobaciones.ts`): `dir_owner_phone_send_code`, `_verify` y `dir_admin_pharmacy_verify`, con las tablas `dir_place_phone_checks` (huella del código cifrada) y `dir_place_permits`. Comparador de `negocios`: 916 llamadas, 0 distintas. La cola de farmacias sigue saliendo de su copia.

**Cifrado (decidido y hecho):** el teléfono y el correo de todos los negocios van cifrados en D1, también los publicados (un solo camino, sin recifrar al publicar u ocultar), y con ellos las dos copias de la historia (`before`, `after`). Por la puerta no se filtra ni ordena por ellos; `is null` sí. `dir_account_draft_places` mira en el código si el lugar fue público. El sitio web y la dirección siguen en claro.

**Hecho, apagado: las altas y lo que cambia el dueño** (`negocios/altas.ts` y `negocios/duenno.ts`): `dir_place_owner_create`, `dir_place_self_signup`, `dir_admin_place_create`, `dir_owner_place_update` y `dir_owner_place_attributes_write`, todo en un solo paso. Comparador de `negocios`: 861 llamadas, 0 distintas; otra cuenta, encargado revocado, visitante y cuenta cerrada en `negocios-permisos.test.mjs`. La bitácora del equipo de tipo `place` pasa con el área, cifrada como sus recibos.

**Hecho, apagado: el grupo 2, los reportes** (999 y `0090`, `negocios/reportes.ts`): `dir_report_create`, `dir_report_resolve` y `dir_admin_report_resolve` (arreglar, esconder, cerrar, quitar, cambiar de sección y rechazar, con su bitácora). `dir_reports` es compartida: solo los reportes de un negocio son del área; los de un anuncio siguen en Supabase, y el motor solo los pregunta (número repetido y tope de 5 al día por correo). La tabla no se cierra por ser compartida. Mensaje, correo y nota van cifrados. La cola del equipo sigue saliendo del espejo.

**Hecho, apagado: el camino para los guiones que escriben** (`api/datos/rest/v1`, `scripts/datos/puerta-guiones.mjs`). Es **una puerta pública nueva**: el motor no tiene dirección, así que el guion le pide al sitio lo que le pediría a Supabase. Solo responde con `DATA_DOOR_D1=1` **y** `DATA_SCRIPTS_D1=1` en `D1_SWITCHES`, solo con la llave de servicio (en `apikey` y en `Authorization`, comparadas en tiempo constante) y solo para tablas y funciones de un área; todo lo demás es el mismo 404. `tests/datos/puerta-guiones.test.mjs`.
- El guion usa la puerta con `DATA_DOOR_URL=<dirección del sitio de esa base>` (en el entorno o en su `--env-file`). Sin esa variable no cambia nada. La llave tiene que ser la del mismo proyecto que el sitio.
- La usan `load-prod-daily` (la carga diaria), `import-collected`, `logos`, `commons-photos`, `openverse-photos`, `mapillary-streetview` y `copy-place-photos-to-r2`. Los archivos y lo que no es de un área siguen yendo directo a Supabase. Lo que solo se lee y no es de un área (`dir_field_provenance`, `dir_data_sources`, el tamaño) sale de Supabase, es decir, del espejo, unos segundos atrás.
- El control de tamaño de las cargas (`dir_import_size_usage`) mide Supabase, no D1.
- **Antes de la primera carga con el área en `d1`:** correrla en test con `--dry-run` y luego con pocas filas. Cada pedido tiene 10 segundos.
- `health-cleanup` y `taxonomy-reclassify` tienen `--api` (`scripts/directory/api-db.mjs`): lo mismo por la API y, con `DATA_DOOR_URL`, por la puerta. Toman `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del entorno (`node --env-file=…`), rechazan producción y piden `--remote-ok` fuera de local. Sin `--apply` solo dicen qué harían: por la puerta no hay transacción que deshacer. Lo que cambió entretanto se deja para la corrida siguiente. Sin `--api` siguen como antes (archivo SQL y `psql`).
- `osm-reclassify-cleanup` escribe por la puerta: `dir_import_reclassify` la contesta el motor. Manda 100 lugares por pedido (el motor no toma más).
- `backfill-contacts`, `backfill-menu-links`, `osm-filter-attributes`, `osm-import-sections` y `migrate-legacy-businesses` también tienen `--api` (mismas variables y `--remote-ok`; con `DATA_DOOR_URL`, por la puerta). `osm-import-sections --api` solo tiene el camino `lean`, manda 50 filas por lote (el motor no toma más) y no escribe nada en la simulación. Sin `--api` siguen con `psql`, y con el área en `d1` se rechazan: el paso `directory_data` del flujo de migraciones (`run-test-data.mjs`) los corre así, **no correrlo con `negocios` en `d1`.**
- `scripts/datos/cargas.mjs` los corre con `psql`, con `--api` y con `--api` por la puerta sobre las mismas filas inventadas y compara lo que queda en Supabase fila por fila.

**Hecho, apagado: `dir_import_reclassify`** (999, `0091`, `negocios/importar.ts`). Postgres toma 5000 filas por pedido; el motor, 100. La fuente y las categorías se preguntan a Supabase.

**Hecho, apagado: preparar y confirmar cargas** (989, `0092`, `negocios/importar.ts`): `dir_import_stage`/`_commit` y `dir_import_extras_stage`/`_commit`, con las tablas `dir_import_batches`, `_rows`, `_extra_batches` y `_extra_rows` (teléfono y correo cifrados). El motor contesta solo la llamada `lean` del importador, con 50 filas por lote. Comparador de `negocios`: 1178 llamadas, 0 distintas.

**Prueba de las cargas** (`node scripts/datos/cargas.mjs`, con OrbStack; todo local, con las migraciones reales): el rechazo de las funciones con el área fuera, la carga diaria de punta a punta por la puerta, repetida con el espejo atrasado y sin su archivo de estado, y los guiones con `psql`, con `--api` y por la puerta.

- El control de tamaño de la carga mide Supabase, que recibe las filas por el espejo: con el espejo atrasado mide de menos.
- El cargador termina con código 0 aunque un negocio falle (líneas con `!`): mire la salida.

**Sin el SQL de un área, su ida no sale:** si a `datos_tablas` le falta una tabla que el motor conoce, se abre lo que se cerró y el área queda en `base` con el aviso (antes quedaba abierta y el espejo rechazaba el área entera).

**No se trasladan:** `dir_legacy_business_migrate`/`_rollback`: escriben `professionals`, que no está en D1. Con el área en `d1` la base las rechaza (`datos_cerrada`) dentro de su transacción y no queda nada a medias. Para usarlas hay que regresar el área. `migrate-legacy-businesses --api` sirve con el área en `base`; su simulación lee también en `d1`.

**Comprobado: las consultas del sitio.** Las formas de `.from()` sobre las tablas del área (y de los guiones) están en `tests/datos/areas/negocios.mjs` (`CONSULTAS`), y el motor contesta como PostgREST. Las que parten de una tabla que no es de un área (`dir_place_street_view`, `price_observations`, `dir_field_provenance`) no pasan por el motor: salen del espejo, también lo que embeben.

**Listas y búsquedas de todo el directorio: del espejo** (`delEspejo`, `areas.ts`). Un `GET` o `HEAD` de `dir_places` que no dice cuáles (`id` o `slug`), o de `dir_place_media` sin `id`, `place_id` ni `uploader_id` (ni filtro por `attribution`: así preguntan los guiones si un archivo sigue en uso antes de borrarlo), va a Supabase aunque el área esté en `d1`: el motor leería todos los negocios en cada pedido (mapa del sitio, buscador, cerca de usted, cifras). Van unos segundos atrás. Lo demás y toda escritura, al motor.

**Antes de encender `negocios`:**
1. Aplicar `0084` a `0092` (D1) y 989, 997, 998 y 999 (Supabase).
2. `resenas` en `d1`.
3. **Apagadas y vacías las colas de "primero en D1" que escriben negocios:** `BUSINESS_D1_WRITE`, `CLAIMS_D1_WRITE` y `TEAM_D1_WRITE` (aplican con `dir_first_apply` en Supabase, que escribiría las tablas cerradas y se quedaría esperando), y la de `horarios` (`apply_dir_place_facts`, con `PLACE_D1_WRITE`).
4. Para que siga la carga diaria: `DATA_SCRIPTS_D1=1` y `DATA_DOOR_URL` en su archivo de entorno.

**Regreso:** el de siempre (`volviendo`); para cerrar solo la puerta de los guiones, quitar `DATA_SCRIPTS_D1=1` y publicar.

**Qué falta de los grupos 3 y 4:**
- Negocio, horario e historial: `apply_dir_place_facts` (914) no se traslada: solo aplica la cola vieja de `horarios` en Supabase. **Antes de encender, esa cola debe estar apagada y vacía**: con las tablas cerradas fallaría y se reintentaría sin fin.
- El obstáculo de `copias.ts` está resuelto en el motor (`registro.ts`, `tests/datos/copias.test.mjs`), todavía sin ninguna área que lo use: cuando `negocios` defina `dir_places` o `dir_place_managers`, con el área en `base` los embebidos, las llaves y las reglas de las otras áreas usan la copia; en `d1` y `volviendo`, la tabla del área. El SQL a mano de las áreas también. `dir_place_details` sigue siendo solo copia.
- Antes de encender, comprobar que el motor contesta cómo las pide el sitio. Las piden con `.from()` (35 archivos): `app/[locale]/dashboard/negocio/fotos/page.tsx`, `app/[locale]/negocios/[slug]/page.tsx`, `app/[locale]/negocios/[slug]/reclamar/page.tsx`, `app/api/admin/directorio/route.ts`, `app/api/lugar/[slug]/fotos/route.ts`, `app/api/lugar/[slug]/preguntas/route.ts`, `app/api/lugar/[slug]/reclamo/documentos/route.ts`, `app/api/lugar/[slug]/resenas/route.ts`, `app/api/lugar/[slug]/reservas/route.ts`, `app/api/mis-mensajes/route.ts`, `app/api/negocio/buscar/route.ts`, `app/api/negocio/crear/route.ts`, `app/api/negocio/respuestas/route.ts`, `app/api/negocio/solicitud/route.ts`, `app/api/pro/dir-listing-financing/route.ts`, `app/api/reservas/[token]/route.ts`, `app/sitemap-directorio/sitemap.ts`, `components/directory/admin-phone-report.tsx`, `components/search/businesses-block.tsx`, `lib/admin/business-analytics.ts`, `lib/directory/ask-businesses-server.ts`, `lib/directory/business-access.ts`, `lib/directory/card-extras.ts`, `lib/directory/legacy-links-server.ts`, `lib/directory/listing-photos-route.ts`, `lib/directory/near-places.ts`, `lib/directory/open-claims.ts`, `lib/directory/owner-notices.ts`, `lib/directory/place-photo-add.ts`, `lib/directory/place-request-notice.ts`, `lib/directory/place-request.ts`, `lib/directory/place-unread-count.ts`, `lib/directory/pro-place-route.ts`, `lib/integrations/instagram/target.ts`, `lib/realtime/emitir.ts`. Y solo embebidas (4 archivos): `app/[locale]/yo/page.tsx`, `app/api/lugar/[slug]/resenas/reporte/route.ts`, `app/api/vista-calle/[placeId]/route.ts`, `lib/directory/price-availability-server.ts`.

**Falta:** nada de los grupos 1 a 4. El 5 no se traslada (ver abajo qué pasa con él).

**Orden:** 1, 3 con 4 (no se separan: `dir_claim_place_set`), 2, 5. Los grupos 1 a 4 pasan juntos; el 5 se queda fuera, rechazado (ver arriba). Para lo que falta queda D1 `0090` a `0099`; en Supabase `999`, la 997 y la 998 mientras nadie las haya aplicado en un ambiente alojado (`1000` iría antes que `987`).

Al borrar una cuenta, `dir_claims_end_with_account` toca reseñas, preguntas y respuestas. Con la tabla cerrada, tocar una sola fila detendría el borrado: la 988 le hace saltar lo que ya está borrado, y el motor borra antes.

### `reservas`: mesas y lista de espera (31 de diciembre de 2026)

**Hecho, apagado** (989 y `0093`, `src/lib/datos/reservas`): `dir_reservation_settings` y su historial, `dir_reservations`, sus eventos y sus avisos, y los recibos de sus diez funciones. Comparador: 117 llamadas, 0 distintas; otra cuenta, visitante y sin segundo factor no leen ni cambian; ida y regreso con las 987 y 989 reales y borrado de cuenta (`tests/datos/reservas.test.mjs`).
- Cifrados: nombre, teléfono, correo, nota, enlace privado y los recibos enteros.
- La 989 cambia `dir_records_end_with_account` (815): con las reservas en D1 no las toca; lo hace el motor. Su reversa la deja como la 815. Los reportes siguen igual.
- El negocio y quién lo administra se preguntan a Supabase (o a `negocios`, si está en D1) antes de guardar; queda un instante, como en `preguntas`.
- **Antes de pasarla:** `0093` (D1) y 989 (Supabase; `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas). Apagar `RESERVATIONS_D1_WRITE` y esperar a que no quede ninguna fila de `reservations` en `sealed_writes` (la cola vieja aplicaría sobre tablas cerradas). Apagar `CONTACTS_D1_READ`: esa copia contesta campos, ajustes y el día del negocio yendo atrás de lo guardado aquí. `CONTACTS_D1_SYNC=1` y `REVIEWS_D1_SYNC=1` se quedan: de la copia `resenas` el motor lee la sección del lugar, y sin ella contesta 503.
- La ficha puede tardar hasta un minuto en mostrar un cambio de ajustes si `PLACE_D1_READ` está encendida; al reservar manda el motor.
- Los topes con varios pedidos a la vez están en `reservas.test.mjs`; no hay rondas en `riesgo.mjs`.
- Regreso: el de siempre (`volviendo`).
- La 989 es de `negocios` y ahora también de `reservas`. Cambiarla solo vale mientras nadie la haya aplicado en un ambiente alojado (la última corrida de migraciones, 29 de diciembre, es anterior a ella).

### `registros`: errores y registro de acciones (31 de diciembre de 2026)

**Hecho, apagado** (990 y `0107`, `src/lib/datos/registros`): `client_errors` y `user_action_audit`. Comparador: 67 llamadas, 0 distintas; otra cuenta, visitante y sin segundo factor no leen ni escriben; ida y regreso con las 987, 990 y 196 reales y borrado de cuenta (`tests/datos/registros.test.mjs`).
- Cifrado: del error, la ruta, el mensaje, la pila y el navegador; de la acción, la ruta, la dirección de red, el navegador, la página anterior, lo que había, lo que quedó y lo demás.
- `user_action_audit` es compartida y no se cierra: D1 guarda solo lo del sitio (con `request_method`); los triggers y el borrado de cuenta siguen escribiendo en Supabase. **Toda lectura de esa tabla la contesta Supabase** (`SOLO_ESCRITURA`, `areas.ts`), unos segundos atrás; "convertir en empleo" además busca el empleo ya creado.
- Mientras el área va o vuelve (`yendo`, `volviendo`) un error o una acción no se anota: el pedido principal sigue igual.
- Borrar un perfil **sin** la eliminación de cuenta: con el área en `d1`, la llave de `client_errors` no puede soltar los errores (`datos_cerrada`). Los dos registros que se deshacen y `reconcile-profile-email` llaman antes a `antesDeBorrarPerfil` (`account-deletion/baja-de-perfil.ts`). Las limpiezas de cuentas de prueba (`tests/e2e/disposable-account.ts`, `scripts/`) no: con el área en `d1` fallan para una cuenta que tenga errores.
- Borrar una cuenta: antes que Supabase, los errores quedan sin cuenta y D1 quita de las acciones lo mismo que `finalize_account_deletion` (166). Qué líneas y qué columnas lo pregunta a Supabase (`datos_registros_de`, 990), porque también cuentan las de otra cuenta que la nombran por dentro, y aquí eso está cifrado. Solo se queda `request_method`. **Si cambia lo que el borrado hace con el registro, cambia también esa función**; la prueba las compara. Un error que esa cuenta mande justo entre medio detiene el borrado una vez y se quita al reintentar.
- `cleanup_operational_retention` borra acciones viejas solo en Supabase (hoy ningún trabajo la corre): al regresar, D1 las volvería a mandar. Si se agenda, tiene que borrar también en D1.
- Antes de pasarla: `0107` (D1) y 990 (Supabase). `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas. `EVENTS_D1_SYNC=1` puede quedar: el espejo avisa la copia.
- Regreso: el de siempre (`volviendo`).

### `favoritos`: lo que cada persona guarda (31 de diciembre de 2026)

**Hecho, apagado** (991 y `0108`, `src/lib/datos/favoritos`): `saved_items` (promociones, empleos, solicitudes) y `saved_professionals`. Comparador: 52 llamadas, 0 distintas; otra cuenta, visitante y sin segundo factor no leen ni cambian; ida y regreso con las 987 y 991 reales y borrado de cuenta (`tests/datos/favoritos.test.mjs`).
- La tarjeta guardada (`snapshot`) va cifrada: la escribe el navegador de su dueño.
- **Borrado de cuenta:** se van lo suyo y lo que otros guardaron de su ficha, sus empleos y sus promociones. `account_deletion_refs` (993) y `finalize_account_deletion` borran esos mismos empleos y promociones guardados antes y después; con la tabla cerrada la 991 les hace saltar esas filas y las quita el motor. El área va primera en `registro.ts`: pregunta qué publicó antes de que las otras lo quiten.
- El registro de acciones de los profesionales guardados sigue: lo anota el trigger cuando llega el espejo, sin decir quién lo hizo (queda la cuenta dueña). Al borrar una cuenta anota también lo que el motor quita; `finalize_account_deletion` limpia esas líneas enseguida (probado con su SQL).
- El motor no mira las llaves hacia lo que sigue en Supabase: que la ficha exista se pregunta al guardar un profesional. Cambio en el motor para todas las áreas: un `upsert` sobre una fila que quien pide no puede cambiar contesta el mensaje de Postgres ("USING expression"). Y antes, como Postgres, se revisa la fila propuesta: proponerla a nombre de otra persona contesta el mismo "no" la tenga ella o no.
- Antes de pasarla: `0108` (D1) y 991 (Supabase; `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas). Apagar `FAVORITES_D1_WRITE`, esperar a que no quede nada pendiente de `favoritos` en `pending_writes` (`favorites_apply` escribiría las tablas cerradas) y apagar `FAVORITES_D1_READ`: esa copia iría atrás de lo guardado aquí. `FAVORITES_D1_SYNC=1` se queda.
- Con el área en `d1`, los guiones que escriben estas tablas dejan de guardar (503).
- `professional_follows`, `dismissed_opportunities`, `user_blocks` y `privacy_choices` no entran: nadie escribe las dos primeras desde el sitio, y a las otras dos las escriben funciones de mensajes y del registro de cuentas.
- Regreso: el de siempre (`volviendo`).

### `instagram`: la conexión y lo traído (1 de enero de 2027)

**Hecho, apagado** (991 y `0109`, `src/lib/datos/instagram`): `instagram_connections` e `instagram_media_imports`. Comparador: 59 llamadas, 0 distintas; solo el sitio: otra cuenta, la propia con sesión, visitante y sin segundo factor reciben "permission denied"; ida y regreso con las 542, 987 y 991 reales y borrado de cuenta (`tests/datos/instagram.test.mjs`).
- Cifrados: la llave de Instagram y cuándo vence, el número y el nombre de la cuenta y el enlace de cada publicación.
- No quedaba número antes de `1000`: su SQL va en la 991, que nadie ha aplicado en un ambiente alojado. Aplicarla y regresarla es de las dos áreas juntas.
- Borrar un usuario **sin** la eliminación de cuenta (las limpiezas de pruebas): con el área en `d1`, la llave hacia `auth.users` no puede borrar en cascada una conexión (`datos_cerrada`).
- Antes de pasarla: `0109` (D1) y 991 (Supabase). `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas. No hay cola vieja que apagar.
- Regreso: el de siempre (`volviendo`).

### `costos`: lo que cuesta ContrataCR (1 de enero de 2027)

**Hecho, apagado** (991 y `0110`, `src/lib/datos/costos`): `admin_cost_services` y `admin_cost_entries`, que usan `api/admin/costs` y `api/admin/meta-growth`. Comparador: 51 llamadas, 0 distintas; solo el sitio: otra cuenta, la propia con sesión, visitante y sin segundo factor reciben "permission denied"; ida y regreso con las 178, 987 y 991 reales y borrado de cuenta (`tests/datos/costos.test.mjs`).
- Nada va cifrado: no hay datos de contacto ni de quién es alguien.
- Borrar una cuenta: lo que anotó queda sin decir quién, como hace la llave de Supabase.
- No quedaba número antes de `1000`: su SQL va en la 991, que nadie ha aplicado en un ambiente alojado. Aplicarla y regresarla es de las tres áreas juntas.
- Antes de pasarla: `0110` (D1) y 991 (Supabase; `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas). Apagar `COSTS_D1_READ`: el panel leería una copia que va atrás de lo guardado aquí. `COSTS_D1_SYNC=1` puede quedar.
- Regreso: el de siempre (`volviendo`).

### `horario`: el horario de atención (1 de enero de 2027)

**Hecho, apagado** (991 y `0111`, `src/lib/datos/horario`): `pro_appointment_schedules`, sus recibos y `pro_appointment_schedule_record`, que usan `api/horario-de-atencion`, `api/pro/appointment-schedule` y Mi negocio (que lo lee). Comparador: 69 llamadas, 0 distintas; solo el sitio: otra cuenta, la propia con sesión, visitante y sin segundo factor reciben "permission denied"; ida y regreso con las tablas de la 294 y las 630, 740, 987 y 991 reales y borrado de cuenta (`tests/datos/horario.test.mjs`).
- Nada va cifrado: son horas de atención, que ya son públicas.
- `professionals.work_hours` lo sigue escribiendo el trigger de Supabase cuando llega el espejo. Las dos rutas renuevan la caché **cuando Supabase ya tiene el horario** (`alLlegar` en `puerta.ts`, método `envia` del motor): con el área en `d1` esperan ese envío antes de contestar; si no sale, guardar no falla, renuevan igual y vuelven a renovar a los 3 y 13 segundos cuando llegue. Con Supabase caída más que eso, la llevan los minutos del espejo sin renovar: la caché vieja dura hasta que caduque o cambie otra cosa. Con la puerta apagada no cambia nada. Otra área cuya caché dependa de un trigger de Supabase usa lo mismo.
- **Las reservas de citas de Pro leen el espejo** (`pro_reserve_core`, `pro_appointment_mutate`): justo después de cambiar el horario, unos segundos, pueden aceptar una hora del anterior. Ninguna cobra.
- Si la persona tiene Pro se pregunta a Supabase antes de contestar la función.
- La función también lee; mientras el área va o vuelve, la agenda Pro contesta 503 al leer el horario por ella.
- Antes de pasarla: `0111` (D1) y 991 (Supabase; su SQL es ahora de cuatro áreas y va junto). `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas. No hay cola vieja que apagar.
- Regreso: el de siempre (`volviendo`).

### `precios`: precios de lugares, combustibles, tiendas y servicios (1 de enero de 2027)

**Hecho, apagado** (991 y `0112`, `src/lib/datos/precios`): `price_item_groups`, `price_items`, `price_catalog`, `price_offers_current`, `price_observations`, `price_actions`, `price_moderation_events`, `price_import_batches`, `price_import_rows`, `service_price_observations` y su parte de recibos y bitácora. Contesta las ocho funciones que escriben. Comparador: 98 llamadas, 0 distintas; solo el sitio: otra cuenta, la propia con sesión, visitante y sin segundo factor reciben "permission denied"; ida y regreso con las tablas y guardas de 276, 279, 761, 774 y 830 y las 987 y 991 reales, y borrado de cuenta (`tests/datos/precios.test.mjs`).
- **Solo las escrituras pasan.** Toda lectura de esas tablas, y las funciones que leen (`public_price_*`, `dir_search*`, la cola del equipo), las contesta Supabase con el espejo, unos segundos atrás. La decisión del equipo sobre un precio espera a que Supabase lo tenga antes de contestar.
- `price_stores` y `price_staleness_rules` solo cambian con una migración: no son del área, el motor las pregunta.
- Nada va cifrado: no hay contacto. Quién reportó queda como hoy, y al borrar la cuenta se cambia por una marca (830) antes de que Supabase borre.
- Topes por paso: 200 renglones en una importación oficial (Postgres: 5000) y 100 productos y 100 precios por tienda (2000). El cargador de tiendas parte solo con `DATA_DOOR_URL`. Con la puerta llena el catálogo de lo recién creado puede quedar para la corrida siguiente (lee el espejo).
- Los importadores de ARESEP y MEIC solo arman pedidos; no escriben. Los guiones `verify-*` de `scripts/pro` usan `psql` y con el área en `d1` se rechazan.
- Antes de pasarla: `0112` (D1) y 991 (Supabase; `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas). Apagar `PRICES_D1_READ` y `COMPARE_D1_READ` (esas copias irían atrás) y no tener pendientes en la cola del equipo (`TEAM_D1_WRITE=0`). Las `*_SYNC` pueden quedar.
- `negocios` no hace falta: mientras esté en `base`, el lugar se pregunta a Supabase al decidir.
- Regreso: el de siempre (`volviendo`).

### `buzon`: mensajes con negocios (1 de enero de 2027)

**Hecho, apagado** (999 y `0113`, `src/lib/datos/buzon`): `dir_place_threads` y `dir_place_thread_messages`; contesta `dir_place_message_send`, `_reply`, `_to_reviewer`, `dir_place_thread_read` y `dir_place_threads_list`. Comparador: 93 llamadas, 0 distintas; solo el sitio: otra cuenta, la propia con sesión, visitante y sin segundo factor reciben el rechazo; ida y regreso con las 581, 806, 840, 987 y 999 reales borrado de cuenta y los topes con varios a la vez (`tests/datos/buzon.test.mjs`); no hay rondas en `riesgo.mjs`.
- Cifrados: el asunto y el texto.
- **Los avisos los sigue dando Postgres** cuando el mensaje llega por el espejo (`dir_place_mirror_notice`, 999): la misma función de siempre, uno por conversación, con su push. `c.avisa` no sirve aquí: da cada aviso una sola vez y no puede reemplazarlo. Quien ya abrió la conversación antes de que llegue no recibe aviso. Las rutas esperan el envío (`alLlegar`). Cuando los avisos tengan área, esto pasa con ellos.
- Se preguntan a Supabase al decidir: el lugar y quién lo administra (o a `negocios`, si está en D1), los candidatos de una cotización (`dir_place_quote_candidates`), el nombre del cliente y, mientras `resenas` no esté en D1, la reseña (con el espejo, si está yendo o volviendo).
- `dir_place_inbox` y las funciones `dir_place_thread_side` y `_notify` siguen en Supabase, sobre el espejo.
- Borrar un perfil **sin** la eliminación de cuenta (limpiezas de pruebas): con el área en `d1`, la cascada a `dir_place_threads` da `datos_cerrada`.
- Antes de pasarla: `0113` (D1) y 999 (Supabase; `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas). Apagar `CONTACTS_D1_READ`: esa copia iría atrás de lo guardado aquí. No hay cola vieja que apagar.
- Regreso: el de siempre (`volviendo`).

### `anuncios`: vehículos y propiedades (1 de enero de 2027)

**Hecho, apagado** (999 y `0095`, `src/lib/datos/anuncios`): las 14 tablas `dir_listing*` (sin las vistas) y la parte de `dir_reports` que es de un anuncio; 19 funciones. Comparador: 137 llamadas, 0 distintas; ida y regreso con las tablas de 310, 590 y 599 y la parte de 999, otra cuenta, sin sesión, lo privado solo cifrado y borrado de cuenta (`tests/datos/anuncios.test.mjs`). No hay rondas en `riesgo.mjs`.
- Cifrados: placa, VIN, plano, folio, coordenadas exactas, quién pregunta y lo que escribe, el historial y los recibos.
- Las listas públicas (`public_vehicle_listings`, `public_property_listings`) y las copias `LISTINGS_D1_READ`/`SYNC` siguen saliendo de Supabase, que recibe el espejo. Lo pedido por código o id (`dir_listing_public`, inventario, solicitudes) sale de D1.
- Se preguntan a Supabase: marcas y modelos, tipo de cambio (`dir_fx_usd_crc`), equipo y rol (`pro_role_of`), y el lugar y quién lo administra (o a `negocios`, si está en D1).
- Borrar la cuenta: al pedirlo, el sitio llama `dir_account_close_listings` por la puerta; luego el motor quita a la persona. Las funciones de Supabase que lo hacían no tocan tablas cerradas (999).
- `dir_listing_expire_due` atiende 100 por llamada (en Postgres 500).
- Resolver en Supabase un reporte de anuncio no llega a D1; hoy el sitio no llama `dir_listing_report_create`, `_moderate`, `_review_queue`, `_expire_due` ni `_fx_refresh`.
- Antes de pasarla: apagar `LISTINGS_D1_WRITE` y dejar vaciar su cola; aplicar `0095` (D1) y 999 (Supabase; `permisos.json` ya nombra sus tablas). Con `DATA_DOOR_D1=1` la vista de un anuncio no usa la cola de visitas, y las que esperaban no se cuentan.
- Regreso: el de siempre (`volviendo`).

### `resenas_pro`: reseñas de profesionales, por etapas (1 de enero de 2027)

**Hecho, apagado** (993, `0114` a `0118`, `src/lib/datos/resenas_pro`): `reviews`, `review_photos` y `review_helpful_votes` con los permisos de 170, 261, 780 y 781 (el navegador solo lee: las reseñas las escribe el servidor), y `review_helpful_vote`, `review_helpful_state`, `review_photo_add`, `_remove`, `_public`, `_own`, `_object`, `_decide` y `account_deletion_review_photos`. `review_reactions` tiene su área (`reacciones`, abajo). Comparador: 97 llamadas, 0 distintas (`review_photo_decide` va aparte, en `moderacion-resenas`). Ida y regreso: `tests/datos/resenas-pro-viaje.test.mjs`. Pruebas de «otra cuenta no puede»: `tests/datos/resenas-pro.test.mjs`.

Las etapas:

- **Etapa 2, moderación: hecha** (2 de enero de 2027). Para guardar, los retiros y las sanciones son las marcas de `moderacion` (D1 `0115`: también `review`); para leer, los retiros se siguen preguntando a Supabase. Ocultar y restaurar una reseña pasa por `decidir` (las dos rutas del equipo), y una foto por `decidirFoto` y `review_photo_decide`, con su línea de historial en Supabase (`review_photo_note`, 993). Pruebas: `tests/datos/moderacion-resenas.test.mjs`. Por eso `moderacion` tiene que estar en `d1` antes que `resenas_pro`.
- **Etapa 3, cascadas: hecha** (2 de enero de 2027). Borrar una solicitud o un contacto de WhatsApp en el motor le quita a la reseña `project_id` o `whatsapp_contact_id` en el mismo paso (`cuelgan` de esas dos tablas; solo con `resenas_pro` en `d1` o `volviendo`), y el espejo lo lleva a Supabase. Como en Postgres, una reseña retirada o de una cuenta restringida no se cambia y el borrado se rechaza; el de cuenta no. D1 `0116`: `solicitudes`, `seguimientos` y `moderacion` van antes y vuelven después. Pruebas: `tests/datos/resenas-pro-cascadas.test.mjs`. Cita, profesional y perfil no se borran en el motor: con las reseñas cerradas, borrarlos fuera de la eliminación de cuenta da `datos_cerrada` (las limpiezas de pruebas), y en la eliminación de cuenta los cubre la etapa 4. La nota del profesional (`on_review_change`) y los demás triggers de `reviews` tienen que quedar en `siguen` (etapa 5).
- **Etapa 4, borrado de cuenta: hecha** (2 de enero de 2027). `olvida` hace en el motor, antes que Supabase, lo que harían sus llaves: se van las reseñas de la cuenta y las de su perfil profesional con fotos y votos, y sus fotos y votos en reseñas ajenas; una reseña ajena suelta `booking_id` (citas de la cuenta) y `moderated_by`. El espejo espera por esas tablas. `account_deletion_review_photos` lo contesta el área, así los archivos de una foto que el espejo no ha llevado también se borran. La marca de una reseña retirada **se queda**: nada borra `moderation_holds` al borrar una cuenta, y `moderation_marks_different` sigue en 0. `review_photos.moderated_by` no tiene llave y se queda, como hoy. D1 `0117` (índices). Pruebas: `tests/datos/resenas-pro-cuenta.test.mjs`, con la 987 real cerrando las tablas.
- **Etapa 5, encender: hecha** (2 de enero de 2027). El tope de 60 votos cuenta aquí los de la otra área cuando ella está en D1. D1 `0118` quita los dos triggers de la `0114` y pone la fila en `base`. La 993 suma sus tres tablas a `datos_tablas` (siguen la nota del perfil y las copias); su reversa las quita. La reseña nueva o corregida renueva la ficha cuando Supabase ya la tiene (`alLlegar`).
- **Colas viejas:** con el área fuera de `base`, `review_helpful_vote` y la reseña de profesional no entran a la cola de `REVIEW_VOTES_D1_WRITE` (`fueraDeSupabase`). Lo que ya esperaba en ella no lo vigila nadie: **antes** de pasarla, apagar `REVIEW_VOTES_D1_WRITE` y `REVIEW_VOTES_D1_READ` (la copia `votos` iría atrás de lo guardado aquí y contestaría `review_helpful_state`; `REVIEW_VOTES_D1_SYNC=1` puede quedar) y comprobar que `pending_writes` no tiene nada de `votos` sobre `pro_review_votes` ni `pro_review_states`. Lo de negocios sigue en la cola y `review_marks_today` cuenta en Supabase, unos segundos atrás.
- Antes de pasarla: `moderacion`, `solicitudes` y `seguimientos` en `d1`; `0118` (D1) y 993 (Supabase; `permisos.json` ya nombra sus tablas, así que con `DATA_DOOR_D1=1` la siguiente publicación del motor se detiene sin ellas).
- Con el área en `d1` el espejo no dispara `audit_reviews_row_change`: queda la línea que escribe la ruta al crear o corregir (`review.create`, `review.edit`) y `moderation_actions` para el equipo; un borrado fuera de esas rutas no deja línea.
- Con el área en `d1`, la nota del profesional la cambia el espejo, unos segundos después. Cuando el equipo oculta o restaura una reseña, la ficha en caché no espera ese envío.
- Regreso: el de siempre (`volviendo`), antes que `solicitudes`, `seguimientos` y `moderacion`.

### `reacciones`: «Gracias», «Me encanta» y «Uy» en las reseñas (2 de enero de 2027)

**Hecho, apagado** (993, D1 `0119`, `src/lib/datos/reacciones`): `review_reactions`, `review_react` y `review_reaction_counts` (720), en reseñas de negocios y de profesionales. Comparador: 44 llamadas, 0 distintas. Pruebas de «otra cuenta no puede»: `tests/datos/reacciones.test.mjs`.

- Antes de pasarla: `resenas` y `resenas_pro` en `d1` (D1 lo exige), y `0119` (D1) y 993 (Supabase) aplicadas.
- Su cola vieja (838 y 905) es la de los votos: antes, apagar `REVIEW_VOTES_D1_WRITE` y `REVIEW_VOTES_D1_READ` y comprobar que `pending_writes` no tiene nada de `votos` sobre `review_reactions`. Fuera de `base`, la reacción ya no entra a la cola y los conteos no se leen de las copias.
- `review_marks_today` sigue en Supabase y solo lo usa esa cola.
- Regreso: el de siempre (`volviendo`), antes que `resenas` y `resenas_pro`.

### Avisos y mensajes: por qué no tienen área todavía

(Los mensajes con negocios ya la tienen: `buzon`, arriba.)

Con el área en `d1`, el espejo cierra la tabla a todo lo demás. `notifications` la escriben triggers y funciones de Postgres (mensajes, mensajes con negocios, postulaciones, equipo, soporte, verificación y Pro), y el push nace de su trigger: esos avisos fallarían, y con ellos el mensaje o la postulación que los causa. Una parte solo del sitio, como `user_action_audit`, no sirve: las lecturas seguirían en Supabase. Primero pasan los mensajes y lo demás que avisa desde SQL (`puerta-de-avisos.md`, sección 3), dando sus avisos con `c.avisa`.

**"Sugerir un servicio" no se traslada todavía.** `request_service_clarification` escribe en una sola operación `service_suggestion_requests` y los casos de soporte, y la sugerencia escribe el catálogo (`categories`), que lee todo el sitio. Va con el catálogo y con soporte.

### Tamaño

`tests/datos/tamano.test.mjs` hace todas las llamadas de las áreas con 100 000 negocios, 300 000 reseñas, 100 000 preguntas, respuestas, votos, listas y fotos, y un negocio con 3 000 reseñas y 800 preguntas. Falla si una sola recorre una tabla. Con `TABLA=40` escribe lo que lee cada una. Sentencias (van juntas en pocas idas) y filas leídas:

| Pantalla | Sentencias | Filas |
|---|---|---|
| Reseñas de un negocio normal | 3 | 32 a 65 |
| Reseñas del negocio de 3 000 | 3 | 3 004; por estrellas, 3 770; "más útiles", 17 927 |
| Preguntas de un negocio normal | 4 | 69 |
| Preguntas del negocio de 800 | 4 | 1 094 |
| Fotos de un negocio con 800; cola de pendientes, con 300 | 3; 3 | 819; 940 |
| Mis listas; una lista con enlace | 4; 8 | 47; 56 |
| Hacer una reseña; votar; denunciar | 22; 17; 18 | 27; 27; 28 |
| Cola de denuncias, con 300 abiertas | 4 | 1 669 reseñas, 1 970 preguntas |

El promedio y "más útiles" leen todas las reseñas de ese negocio, no más. Si alguno llega a miles, conviene guardar la suma al pasar `negocios`.

### Encender `negocios` en test

Después de "Encender `listas`", pasos 1, 4 y 6 (base cifrada, llave y puerta) y con este código ya publicado en test. `D` es el mismo de abajo; `C` es la base cifrada:

```
D="npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command"
C="npx wrangler d1 execute contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc --command"
```

1. Tablas, **antes** de publicar con la puerta: `permisos.json` nombra las de todas las áreas y la publicación se detiene si falta una. En `only` van **solo las pendientes**: con un número ya aplicado el flujo se detiene (`Not pending here`). La lista la da antes `gh workflow run supabase-migrations.yml --ref test -f target=test -f dry_run=true`; quite de la de abajo las que no salgan.

```
npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc
npx wrangler d1 migrations apply contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc
gh workflow run supabase-migrations.yml --ref test -f target=test -f only=987,988,989,990,991,992,993,994,995,996,997,998,999 -f dry_run=true
gh workflow run supabase-migrations.yml --ref test -f target=test -f only=987,988,989,990,991,992,993,994,995,996,997,998,999 -f dry_run=false
```

2. En `D1_SWITCHES` (conservando lo demás): `REVIEWS_D1_WRITE=0 REVIEW_VOTES_D1_WRITE=0 BUSINESS_D1_WRITE=0 CLAIMS_D1_WRITE=0 TEAM_D1_WRITE=0 PLACE_D1_WRITE=0`, con `REVIEWS_D1_SYNC=1` y `PLACE_D1_SYNC=1`. Una variable que ya esté aparte se cambia donde está. Publicar.
3. Esperar a que las dos cuentas den 0 (`apartadas` incluidas):

```
$=D "select area,count(*) n from pending_writes where area in('resenas','negocio','horarios','reclamos','colas','ficha') group by 1"
$=C "select part,refused,count(*) n,sum(parked) apartadas from sealed_writes group by 1,2"
```

4. En `D1_SWITCHES`: `REVIEWS_D1_READ=0 REVIEW_VOTES_D1_READ=0 DATA_DOOR_D1=1 DATA_SCRIPTS_D1=1`. Publicar.
5. Primero `resenas`, y esperar a `d1`:

```
$=D "update datos_areas set estado='yendo',desde=0,paso=null,aviso=null where area='resenas' and estado='base'"
$=D "select area,estado,paso,aviso from datos_areas where area in('resenas','negocios')"
```

6. Después `negocios`, igual (D1 rechaza el orden contrario):

```
$=D "update datos_areas set estado='yendo',desde=0,paso=null,aviso=null where area='negocios' and estado='base'"
```

7. Mirar: `por_enviar` y `apartadas` en 0 (paso 8 de `listas`) y las casillas de "Negocios por la puerta de datos" en `docs/testing-notes.md`. La carga diaria, primero con `--dry-run` y luego con `--n 5`, con `DATA_DOOR_URL=https://test.contratacr.com` en su archivo de entorno.

Regresar: primero `negocios` hasta `base` y después `resenas` ("Regresar", abajo, cambiando el área).

### Encender `listas` en test

Lo hace quien coordina. Desde la carpeta del repositorio, en la rama `test`. Cada paso termina antes del siguiente.

```
D="npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command"
```

1. **Base cifrada.** Si `cloudflare/d1/contacto/wrangler.jsonc` todavía tiene el id que empieza con ceros: `datos-de-contacto.md`, pasos 1 y 2 de "Encender", y un commit con el id.
2. **Tablas de D1**, en las dos bases:

```
npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc
npx wrangler d1 migrations apply contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc
```

3. **Supabase:** primero el ensayo, después de verdad. Con más áreas, sus números van en `only`, separados por coma.

```
gh workflow run supabase-migrations.yml --ref test -f target=test -f only=987 -f dry_run=true
gh workflow run supabase-migrations.yml --ref test -f target=test -f only=987 -f dry_run=false
```

4. **La llave**, en el Worker del motor. Si pregunta si crea el Worker, sí:

```
security find-generic-password -a contratacr-test -s CONTACT_KEYS -w | npx wrangler secret put CONTACT_KEYS --name contratacr-datos-motor-preview
```

5. **Apagar el camino viejo** y publicar. En `D1_SWITCHES` van `SAVED_D1_WRITE=0 SAVED_D1_READ=1 SAVED_D1_SYNC=1` hasta que la cola quede en 0; después `SAVED_D1_READ=0 SAVED_D1_SYNC=0`. `REVIEWS_D1_SYNC=1` se queda: el motor lee los negocios de esa copia. `gh variable set` reemplaza todo el valor: copie lo que ya dice y cambie solo eso.

```
gh variable get D1_SWITCHES --env test
gh variable set D1_SWITCHES --env test -b "<lo que decía, con ese cambio>"
gh workflow run cloudflare-compatibility.yml --ref test -f mode=deploy-preview -f target_environment=test -f worker_name=contratacr-preview
$=D "select count(*) n from pending_writes where area='guardados'"
```

6. **Encender la puerta:** lo mismo, agregando `DATA_DOOR_D1=1`. El registro dice `data engine: … bound` y tres veces `data door: … bound`. Si falta la base cifrada, una migración, la llave, o un permiso no es el de las migraciones, se detiene, dice cuál, y lo publicado sigue igual. Hasta aquí nada cambia: `listas` está en `base`.
7. **Ir:**

```
$=D "update datos_areas set estado='yendo',desde=0,paso=null,aviso=null where area='listas' and estado='base'"
$=D "select area,estado,paso,aviso from datos_areas"
```

   En uno o dos minutos queda en `d1`. Mientras tanto las listas se leen y no se guardan (503). Si algo no cuadra no pasa, y `aviso` lo dice.
8. **Mirar:** crear, cambiar y compartir una lista; borrar una cuenta de prueba. Los dos números tienen que volver a 0:

```
$=D "select (select count(*) from datos_espejo) por_enviar,(select count(*) from datos_apartadas) apartadas"
```

**Arrepentirse a mitad de la ida:**

```
$=D "update datos_areas set paso='cancela' where area='listas' and estado='yendo'"
```

### Regresar

1. Desde `d1`:

```
$=D "update datos_areas set estado='volviendo',desde=0,paso=null,aviso=null where area='listas' and estado='d1'"
$=D "select area,estado,paso,aviso from datos_areas"
```

   Manda lo pendiente, compara fila por fila, manda otra vez lo distinto y lo que falte, abre Supabase y queda en `base`. Si `aviso` dice que hay apartadas, véalas antes de seguir ("Si algo sale mal").
2. Esperar `base`. **Nunca antes:** con el área en `d1`, quitar la variable deja al sitio escribiendo en tablas cerradas (503).
3. Quitar `DATA_DOOR_D1=1` de `D1_SWITCHES` y publicar como en el paso 5. Si se quiere, volver a poner las de `SAVED_D1`.

`d1` y `base` los pone solo el viaje. **No los escriba a mano:** D1 rechaza `base` a `d1` y `d1` a `base`, pero acepta `yendo` a `d1` y `volviendo` a `base`, y ahí se perderían filas.

### Si algo sale mal

- **Supabase no contesta en `volviendo`:** el área se lee y no se guarda, y sigue sola cuando Supabase vuelva. Si va a tardar, se puede dejar otra vez en `d1`: `update datos_areas set estado='d1',paso=null where area='listas' and estado='volviendo'`. Al volver Supabase, el minuto la cierra si había quedado abierta.
- **Al traer otra vez las filas** (D1 restaurada) con `resenas` y `negocios` en `d1`: primero `resenas` hasta `d1` y después `negocios`. La receta mete la fila a mano y no pasa por el orden de la `0088`; al revés, las estrellas se sumarían con reseñas a medias.
- **Fila que Supabase no acepta**, con el área en `d1`: `select tabla,clave,motivo,intentos from datos_espejo where motivo is not null`. `23505` es un valor único que ya está, `23503` falta la fila de la que depende, `DATO3` la clave es de otra área, `DATO6` la fila no cumple `parte`. Se corrige la fila en D1, o la que estorba en Supabase, y sale sola en el minuto siguiente.
- **Sacar una fila apartada**, ya en `base`: `select tabla,clave,motivo,fila,refs from datos_apartadas`. Lo cifrado aparece en `null` o como referencia. Se arregla en Supabase lo que haga falta y se borra con `delete from datos_apartadas where tabla='…' and clave='…'`; lo cifrado se borra solo. Si la persona borra su cuenta, se va con ella.
- **RESTAURAR D1 A UN MOMENTO ANTERIOR: DESPUÉS HAY QUE TRAER OTRA VEZ LAS FILAS DE SUPABASE. NO SE REGRESA CON UNA D1 RESTAURADA:** Supabase quedaría como la copia vieja y se borraría lo creado después. Las dos líneas, seguidas, y la segunda por cada área que estaba en `d1`:

```
npx wrangler d1 time-travel restore contratacr-datos-test --timestamp=<momento> -c cloudflare/d1/datos/wrangler.jsonc
$=D "delete from datos_espejo; delete from datos_areas where area='listas'; insert into datos_areas(area,estado) values('listas','yendo')"
```

   - Supabase tiene lo último que mandó el espejo; lo que no se había mandado se pierde. Entre las dos líneas, D1 dice lo de antes. La restauración afecta a toda la base, también a las copias.
   - Los números no se tocan a mano: al traer las filas, o con el primer cambio, el motor sube `datos_numeros` por encima del mayor de `datos_versiones`, y ninguno se repite.
   - Si alguien olvida la segunda línea, `volviendo` se niega: el área vuelve a `d1`, `restaurada` queda en 1 y `aviso` lo dice. Se arregla con esa misma línea; ahí las filas de `datos_espejo` son cambios sin mandar: espere a que la cuenta esté en 0 antes de borrarla.

### Quién no pasa por la puerta

`tests/datos/puerta.test.mjs` tiene la lista y falla si aparece uno nuevo:

- **El navegador:** no pide filas por su cuenta: solo usa la sesión y tiempo real.
- **La puerta de los guiones** (`api/datos/rest/v1`): arma la dirección, pero la pide con `accountsFetch`, así que sí pasa por la puerta.
- **Archivos que arman la dirección a mano:** 15, en `src/` y ninguno toca un área pasada. Son las tareas de copia y contadores, el permiso de Mi negocio, la vigilancia de caídas y el middleware (categorías y perfiles). El área que pase `profiles`, `categories` o `provincias` los tiene que cambiar; la prueba lo exige.
- **Scripts, tareas de base de datos y el panel de Supabase:** la 987 los rechaza al escribir.
