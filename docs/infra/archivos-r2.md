# Archivos en R2

Fecha: 2026-12-24. Paso 3 de `salida-de-supabase.md`: los archivos de Supabase Storage pasan a R2, por depósito y con regreso inmediato. **Apagado por defecto**: sin las variables de abajo todo sigue igual.

## 1. Inventario

Tamaños de test (9,7 MB en total). Los de producción no se han medido.

**Revisado contra el código el 2026-12-26:** los 19 depósitos que crean las migraciones y los logos están en esta lista; ninguna ruta sube, lee o borra por fuera de `fileBucket`, y los tres Workers llevan el enlace. Dos pruebas fallan si aparece un depósito sin anotar aquí o un camino nuevo que se la salte. Se completó una cosa: las fotos HEIC y HEIF de iPhone, que con la ruta propia se descargaban en vez de verse.

| Depósito | Test | Quién sube | Quién lee | Cómo se entrega hoy |
|---|---|---|---|---|
| `dir-logos` (el único público) | 7,6 MB, 922 | scripts de recolección | todos | dirección pública de Supabase, en cada visita |
| `direct-message-attachments` | 1,1 MB, 2 | las dos personas del chat | esas dos | dirección firmada, 1 hora |
| `support-attachments` | 1 KB, 1 | la persona del caso y soporte; documentos de verificación | la persona, soporte, identidad (solo verificación), visitante con su cookie | dirección firmada, 1 hora |
| `professional-cvs` (perfil y postulaciones) | vacío | el profesional, quien se postula | según visibilidad; el postulante y el empleador | ruta con permiso |
| `dir-claim-documents` | 125 B, 1 | quien reclama | administración con doble factor | ruta con permiso |
| `dir-listing-photos` | vacío | el vendedor | todos si está publicado; si no, el vendedor | ruta con permiso |
| Pro: `pro-work-files`, `pro-company-files` | 0,3 MB, 60 | equipo de la empresa | equipo y clientes según la obra | ruta con permiso |
| Pro: `pro-work-delivery`, `pro-team-task-files`, `pro-daily-log-files`, `pro-expense-receipts`, `pro-bid-portal-files`, `pro-catalog-images`, `pro-work-message-files`, `pro-sub-comment-files`, `pro-document-logos`, `pro-selection-catalog-images`, `pro-lead-files` | vacíos | igual | igual | ruta con permiso |

No entran: `dir-place-photos` (ya tiene su propio paso a R2, `photo_store`), `pro-demo-seed` (datos de demostración), `local-uploads` (solo desarrollo), fotos de perfil y portafolio y notas de voz (ya están en R2).

## 2. Diseño

| Pieza | Archivo |
|---|---|
| Capa única: `fileBucket(db, depósito)` con `upload`, `download` y `remove` | `src/lib/files/index.ts`, `mirror.ts` |
| Quién puede leer un adjunto de chat o de soporte | `src/lib/files/access.ts` |
| Rutas privadas | `/api/archivos/chat`, `/api/archivos/soporte`, `/api/support/guest/[id]/archivo` |
| Logos | `/logos-negocio/…`, `src/lib/files/logos.ts` |
| Copia y comparación | `scripts/storage/copy-files-to-r2.mjs` |
| Enlace al depósito en cada despliegue | `scripts/cloudflare/files-r2-binding.mjs` |

- **Subir:** primero Supabase, que sigue mandando; después la copia en R2. Si R2 falla, la subida vale igual y queda anotado `[files]` en los registros. Si se reemplaza un archivo y R2 falla, se borra la copia vieja.
- **Leer:** R2 con 6 segundos como máximo; si falta o falla, Supabase.
- **Borrar:** en los dos. Si R2 falla dos veces se borra en Supabase y se devuelve error. Al cerrar una cuenta es más estricto: no se toca Supabase hasta que R2 quede limpio, porque de ahí sale la lista para reintentar.
- **Privados:** el permiso se revisa en cada pedido, antes de responder 304. Una dirección copiada no le sirve a otra cuenta y deja de servir al borrar el mensaje. `private, no-cache`, `nosniff`, y solo imágenes, audio, video y PDF conocidos se abren en pantalla; lo demás se descarga. Con rangos para audio y video.
- **Logos:** el nombre es la huella del archivo, así que nunca cambia y se guarda 7 días en el borde. La dirección guardada en la base no se toca: se cambia al mostrarla.
- **Clave en R2:** `<host de Supabase>/<depósito>/<ruta>`.

Cada ambiente tiene su propio depósito **privado**, sin dominio público: `contratacr-archivos-test` y `contratacr-archivos`. No se usa el de fotos de lugares porque lo comparten test y producción.

## 3. Interruptores

| Nombre | Dónde | Qué hace |
|---|---|---|
| `FILES_R2=1` | dentro de `D1_SWITCHES`, al desplegar | enlaza como `ARCHIVOS` el depósito de ese ambiente. En test no caben más variables; `FILES_R2_BUCKET`, su variable propia, sigue sirviendo y gana |
| `FILES_R2_WRITE` | secreto de los tres Workers, inmediato | depósitos que se escriben y borran en los dos, separados por coma |
| `FILES_R2_READ` | secreto de los tres Workers, inmediato | depósitos que además se leen de R2 |

`todos` son los 19 depósitos, y un nombre con guion adelante lo deja fuera: `todos,-pro-lead-files`. Estar en `READ` incluye lo de `WRITE`. Si se lee un archivo que no llegó a R2, sale de Supabase y en los registros queda `[files] <depósito> read only in Supabase`, sin la ruta. Los tres Workers (principal, `-pro`, `-aux`) llevan siempre el mismo valor: si uno no lo tiene, lo que se borra desde él queda en R2.

## 4. Encender (primero test; producción, de noche)

Orden: `dir-logos`, `direct-message-attachments`, `support-attachments`, `professional-cvs`, `dir-claim-documents`, `dir-listing-photos`; Pro al final.

1. Crear el depósito: `npx wrangler r2 bucket create contratacr-archivos-test`. Tiene que existir antes del paso 2: con el interruptor puesto y sin depósito, el despliegue falla.
2. Agregar `FILES_R2=1` a `D1_SWITCHES` en el ambiente `test` de GitHub y desplegar. Cada Worker debe decir `files in R2: contratacr-archivos-test bound`. Todavía no cambia nada.
3. Escribir en los dos, en `contratacr-preview`, `contratacr-pro-preview` y `contratacr-aux-preview` (producción: `contratacr`, `contratacr-pro`, `contratacr-aux`): `npx wrangler secret put FILES_R2_WRITE --name <worker>`, con `todos` en test, o con la lista de depósitos.
4. Copiar lo que ya existe. En test no hace falta crear una llave: basta con `CLOUDFLARE_ACCOUNT_ID` y un `CLOUDFLARE_API_TOKEN` que pueda escribir en R2. En producción, una llave limitada a ese depósito (`R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_FILES_BUCKET`):
   `node scripts/storage/copy-files-to-r2.mjs --project=<ref> --buckets=todos --apply --delete-extra`
   Si se corta, el mismo comando sigue donde iba. En producción hay que agregar `--production`.
5. Comparar: el mismo comando sin `--apply` ni `--delete-extra`. Debe dar `missing`, `different`, `extra` y `errors` en 0. Con `--full` compara el SHA-256 de cada archivo, pero descarga todo dos veces.
6. Leer de R2: `npx wrangler secret put FILES_R2_READ --name <worker>` en los tres, con los depósitos ya comparados (`todos` si todos dieron 0).
7. Revisar: abrir una foto (también una HEIC, en iPhone), un PDF y una nota de voz en web y en la app, en Mensajes y en Soporte; con otra cuenta, abrir la dirección copiada de un adjunto: no debe abrir; borrar un mensaje; que en los registros no salga `[files]`.

Los logos los suben scripts, no el sitio: después de cada carga hay que repetir el paso 4 con `dir-logos`. Mientras tanto los nuevos salen de Supabase.

Repetir la comparación cada semana mientras existan los dos lados. `extra` mayor que 0 es algo borrado que quedó en R2: se limpia con `--apply --delete-extra`.

**Lo que falta para encenderlo en test es solo de configuración:** crear el depósito (paso 1), el interruptor (2), los secretos (3 y 6) y correr la copia (4 y 5). No lleva SQL ni D1, y no depende de las demás áreas. Pro, después de sus pruebas con otra cuenta (sección 7).

## 5. Regresar

- **De inmediato, sin perder nada:** quitar el depósito de `FILES_R2_READ` en los tres Workers (uno solo: `todos,-<depósito>`; todos: borrar el secreto) y **dejarlo en `FILES_R2_WRITE`**. Se vuelve a leer de Supabase, que nunca dejó de estar completo. Las páginas ya abiertas siguen funcionando: sus direcciones propias también leen de Supabase.
- **Apagado total:** quitarlo también de `FILES_R2_WRITE` (vacío: `npx wrangler secret delete FILES_R2_WRITE --name <worker>`). Desde ahí lo que se borre queda en R2: correr `--apply --delete-extra` o vaciar el depósito. Para volver a encender, repetir desde el paso 3.
- **Quitar el enlace:** quitar `FILES_R2=1` (o `FILES_R2_BUCKET`) y desplegar, siempre después de vaciar los dos secretos. Si se quita antes, las lecturas siguen por Supabase pero los borrados dan error.

## 6. Qué confirmar antes

- El depósito es privado (sin `r2.dev` ni dominio propio) y la llave del script solo entra a ese.
- Los tres Workers tienen el enlace y el mismo valor en los secretos.
- El tamaño de los tres Workers sigue dentro del presupuesto (lo revisa el despliegue).
- El tamaño de producción por depósito, y que quepa en lo gratis de R2 (10 GB entre todos los depósitos de la cuenta).
- En la app: abrir y descargar un adjunto de chat y de soporte.

## 7. Pruebas

`node --test tests/direct-chat/archivos-r2.test.mjs`, con base, Storage y R2 en memoria: subir, leer y borrar en los dos, fallas de R2, cierre de cuenta, rangos, tipos peligrosos y "otra cuenta no puede leer" en chat, soporte, CV, postulaciones, reclamos y fotos de anuncios.

Ensayo del 2026-12-24 con los archivos de test y una carpeta en lugar de R2: 64 archivos (1,4 MB) de 7 depósitos, detenido a medias y retomado, 0 diferencias por SHA-256. De `dir-logos` solo se leyó la lista: los 922 nombres son huellas y los 922 traen MD5.

**Ensayo completo del 2026-12-27**, dentro de `node scripts/cambio/ensayo.mjs`, con el mismo programa de almacén que usa Supabase, un R2 local y las rutas de verdad:

- **Copiar y comparar:** 19 depósitos y 1 791 archivos, con la copia cortada a los 40 y seguida. Mismas huellas SHA-256. Un archivo cambiado, uno perdido y uno de más, puestos a propósito, salieron en el comparador y el mismo comando los corrigió.
- **Quien contrata y el profesional:** suben un PDF y una foto a su chat, los ven antes de enviarlos y después, y los borran. En R2 y en Supabase quedan los mismos bytes, y al borrar no queda en ninguno. También Soporte, y los documentos de un reclamo; el CV, solo el profesional: subir, cambiar, ocultar y borrar. Un logo y la foto de un anuncio, sin cuenta.
- **Se niega:** a otra cuenta, a una cerrada y sin sesión, subir, ver o borrar lo ajeno; a la otra persona del chat, ver lo que aún no se envía y borrar lo que no es suyo; a las cuentas corrientes, abrir un documento de reclamo; la foto de un anuncio en borrador.
- **De dónde sale:** con la lectura encendida, ningún archivo se pidió a Supabase. Sin su copia, o con R2 caído, sale de Supabase con los mismos bytes.
- **Regresar:** las mismas pruebas leyendo de Supabase y escribiendo en los dos, 0 diferencias. Con todo apagado, lo que se sube no llega a R2 y el comparador lo cuenta: para volver a encender hay que copiar otra vez.

**Pro** (`scripts/cambio/_archivos_pro.mjs`, dentro del mismo ensayo), por las rutas de verdad y pasando por la puerta del middleware (`workspace-gate.ts`), leyendo de R2, sin su copia, con R2 caído y de regreso en Supabase:

| | Dueño | Administrador | Miembro | Solo lectura | Cliente del trabajo | Retirado, otra empresa, sin sesión |
|---|---|---|---|---|---|---|
| Biblioteca | sube, ve y borra | sube y ve en la carpeta que se le compartió; al quitársela, nada | nada sin compartir | ve la compartida | nada | nada |
| Archivos de un trabajo | sube, ve y borra | sube, ve y manda a la papelera | igual | ve | ve lo publicado para él | nada |
| Mensajes de un trabajo | envía y ve | igual | igual | ve | envía y ve | nada |
| Comprobantes | sube, ve y quita | igual | ve | ve | nada | nada |
| Archivos de una solicitud | sube, ve y borra | igual | igual | ve | nada | nada |
| Foto de un artículo | pone, cambia, ve y quita | igual | ve | ve | nada | nada |

- "Retirado" es quien trabajaba ahí y fue quitado con la opción de siempre, con la empresa todavía elegida en su navegador. "Otra empresa" también se prueba con esa elección puesta a mano.
- Un intento negado no deja ningún archivo en ninguno de los dos lados.
- Con la cuenta cerrada, la persona no abre ni sube; con la del dueño cerrada, nadie de la empresa.
- Quitar un comprobante lo archiva, no lo borra: la empresa lo sigue abriendo con su dirección.
- En las rutas que guardan el archivo antes que su registro, se prueba también que la base diga que no al final: el archivo se quita. Si la respuesta se pierde, se queda, y la misma acción repetida lo termina (`src/lib/files/leftover.ts`).

Los otros siete depósitos (`scripts/cambio/_archivos_pro_mas.mjs`), igual:

| | Dueño y administrador | Miembro | Solo lectura | Otra parte |
|---|---|---|---|---|
| Bitácora | suben y ven | igual | ve | el cliente ve lo que se publica para él |
| Archivos de una tarea | suben, ven y mandan a la papelera lo suyo; el dueño, todo | igual | ve | entra quien tiene invitación a ese trabajo |
| Logo de los documentos | cambian y ven; el dueño lo quita | cambia y ve | ve | nada |
| Fotos de la entrega | el dueño sube; los dos ven | sube y ve | ve | el cliente las ve al publicarse |
| Opciones de una selección | agregan y ven | ve | ve | el cliente ve las publicadas |
| Adjuntos de un subcontratista | suben y ven | ve | ve | el subcontratista sube y ve por su lado, hasta que se le quita el acceso |
| Licitaciones | ven | ve | ve | cada invitado sube, ve y quita lo suyo con su enlace |

- Retirado, otra empresa y sin sesión: nada. Quien es retirado pierde también las invitaciones a trabajos sueltos de esa empresa, y deja de abrir los archivos de sus tareas (migración 929).
- Bitácora, entregas y adjuntos de subcontratistas no tienen ruta para borrar. En tareas y licitaciones, quitar oculta el archivo y lo conserva.

Logos, casos de soporte, CV y la foto del anuncio son inventados, porque la base local no los tiene.

**Sin comprobar:** R2 de verdad (no existe el depósito), en particular que su MD5 coincida con el de Supabase; las pantallas en un navegador y en la app; el tamaño final de los Workers. De Pro, las pantallas.
