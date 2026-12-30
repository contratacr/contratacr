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
