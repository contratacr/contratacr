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

`accountsFetch` → `src/lib/datos/puerta.ts` → Worker del motor (`cloudflare-worker-datos.js`, enlace `DATOS`) → D1. Todo está apagado: sin `DATA_DOOR_D1=1` no hay ni una consulta de más, y ningún flujo publica todavía ese Worker.

| Estado en `datos_areas` | Leer | Escribir |
|---|---|---|
| `base` | Supabase; la puerta lo recuerda 10 segundos | Supabase |
| `yendo` | Supabase | nadie: 503 |
| `d1` | D1 | D1, y el espejo lleva la fila a Supabase |
| `volviendo` | D1 | nadie: 503 |

- **Dos a la vez:** cada lectura de una decisión se repite dentro del mismo `batch`. Si algo cambió, no se guarda nada y se decide otra vez.
- **Contacto y códigos:** van primero a la base cifrada; en D1 queda una referencia. Lo que no llegó a usarse se borra al minuto.
- **Quién pide** (`quien.ts`): el sitio, nadie o una persona con la sesión comprobada, la cuenta abierta y su segundo factor. Si no se puede saber, 503.
- **Espejo** (987): con el área en D1, Supabase apaga los triggers de esas tablas y rechaza con 503 (`datos_cerrada`) a quien escriba por fuera. Al volver quedan como estaban.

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
| `supabase/migrations/NNN_….sql` | al inicio de línea, `insert into public.datos_tablas(tabla,area,compartida) values(…);` y su reverso en `docs/infra/rollback/` |
| `tests/datos/areas/<área>.mjs` | `LLAMADAS`, `TABLAS`, `CAMBIOS`; si hace falta, `AJENAS` (filas de otras tablas) y `COPIAS` (migraciones de copias que lee, como `"0012"`) |
| `docs/infra/datos-personales-en-d1.md`, sección 4 | las columnas nuevas con texto |
| `docs/testing-notes.md` | qué probar a mano |

### Reglas

- **Permisos:** sin `lee` ni `escribe`, nadie entra salvo el sitio. Cada función dice quién la llama en `pueden`. Copie lo que dicen las políticas y los `grant` de Postgres, no lo que parece razonable.
- **Funciones que escriben:** todo por `c` (`una`, `filas`, `cuenta`, `lee`, `inserta`, `cambia`, `borra`). Nada de `fetch`, correos ni otra base: se pueden repetir. Primero lea y después escriba; el motor rechaza leer una tabla ya escrita en ese paso.
- **Candados:** `for update` y `advisory lock` no se traducen. Basta leer por `c` lo que protegían, incluido el conteo del cupo.
- **Avisos:** siempre `c.avisa({user_id,type,title,message,data,llave})`, nunca una fila en `notifications`. La puerta los entrega con `avisar()`, que da cada `llave` una sola vez. Es igual para todas las áreas.
- **Errores:** `new Falla(código, mensaje, {hint})`, con los de la función SQL. "Cambió, recargue" es `PT409`.
- **Cifrado:** teléfonos, correos, nombres de clientes, direcciones y códigos de enlaces van en `selladas`. Solo un código al azar puede ir en `huellas`; nunca un teléfono.
- **Tabla compartida:** si otras áreas la escriben, `compartida` en Supabase y `parte` en el motor, con el filtro de sus filas.
- **Límites:** 100 parámetros, 1000 filas por respuesta, 1,9 MB por paso y 5000 filas al ordenar por texto.

### Qué rechaza el motor

Contesta 501 `DATOS1` y lo registra; nunca una lista vacía:

- `gt` o `lt` sobre texto; igualdad contra un JSON entero; `cd`, texto completo y expresiones regulares.
- Orden o tope dentro de un embebido; `Range` por cabecera que no empiece en 0.
- Conversiones (`::`), `...tabla`, sumas y promedios, CSV.
- `ilike` con varios pedazos en el medio, `_` en el medio o letras que no son del español.
- Filtrar u ordenar por algo cifrado, salvo igualdad de un código al azar.
- Embebidos con una tabla que no está en D1, como `profiles(…)`: se lee aparte o se espera a su área.
- Filtros sobre lo que devuelve una función, o llamarla con GET.
- Cambiar la clave de una fila; cambiar o borrar con orden o tope.

### Pruebas que la dan por terminada

1. `node scripts/datos/comparador.mjs <área> --graba`: **0 distintas**. Hacen falta OrbStack y la base local, que solo se lee. `LLAMADAS` tiene cada llamada que hace el sitio, cada error, y los rechazos con `ana`, `luis`, `anon` y `eva` (sin segundo factor).
2. `CAMBIOS`: un error puesto adrede por cada permiso y cada tope, y las pruebas lo notan.
3. Con cupo o dinero: sus rondas en `tests/datos/<área>.test.mjs` y en `scripts/datos/riesgo.mjs`, como `cupos` en `_riesgo.mjs`. Ahí también las cuentas cerradas, si la función no es solo del sitio.
4. `node --test --test-concurrency=1 tests/datos/*.test.mjs`, `tests/direct-chat` y tsc.
5. `dependencias.mjs` otra vez: ninguna función que quede en Supabase escribe esas tablas.

### Números de migración reservados

| | Agente 1 | Agente 2 | Agente 3 |
|---|---|---|---|
| D1 datos | 0080 a 0099 | 0100 a 0119 | 0120 a 0139 |
| Supabase | 988 a 991 | 992 a 995 | 996 a 999 |
| D1 contacto | ninguna: `datos_sellados` sirve a todas | igual | igual |

Son pocos en Supabase a propósito: las migraciones se ordenan como texto y `1000` iría antes que `987`. Mientras nadie la haya aplicado en un ambiente alojado, un agente suma sus áreas a la misma migración.

### Encender y regresar

Lo hace quien coordina, primero en test:

1. Aplicar 987 y las del área; publicar el Worker del motor con `DATOS_D1`, `CONTACTO_D1`, `SUPABASE_SERVICE_ROLE_KEY`, `CONTACT_KEYS` y `NEXT_PUBLIC_SUPABASE_URL`. **Falta ese paso en el flujo**, que además debe poner `DATOS_WORKER`.
2. `DATA_DOOR_D1=1` en `D1_SWITCHES`. Sin el Worker publicado, la publicación se detiene.
3. Apagar el camino viejo del área y esperar su cola vacía. Para `listas`: `SAVED_D1_READ`, `SAVED_D1_WRITE` y `SAVED_D1_SYNC`, y 0 filas en `pending_writes` con `area='guardados'`. El espejo no alimenta esas copias.
4. Ir: `update datos_areas set estado='yendo',desde=0,paso=null,aviso=null where area='<área>' and estado='base'`. En uno o dos minutos, más si hay muchas filas, queda en `d1`. Si algo no cuadra, no pasa y lo dice en `aviso`.
5. Regresar: lo mismo con `volviendo`, desde `d1`. Manda lo pendiente, abre Supabase y queda en `base`. No se copia nada, porque el espejo está al día. **Necesita que Supabase conteste.**
6. Arrepentirse a mitad de la ida (`yendo`): `update datos_areas set paso='cancela' where area='<área>' and estado='yendo'`. Nunca se escribe `d1` ni `base` a mano: D1 lo rechaza.

### Quién no pasa por la puerta

`tests/datos/puerta.test.mjs` tiene la lista y falla si aparece uno nuevo:

- **El navegador:** no pide filas por su cuenta: solo usa la sesión y tiempo real.
- **Archivos que arman la dirección a mano:** 15, en `src/` y ninguno toca un área pasada. Son las tareas de copia y contadores, el permiso de Mi negocio, la vigilancia de caídas y el middleware (categorías y perfiles). El área que pase `profiles`, `categories` o `provincias` los tiene que cambiar; la prueba lo exige.
- **Scripts, tareas de base de datos y el panel de Supabase:** la 987 los rechaza al escribir.
