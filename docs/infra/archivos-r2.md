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

**Revisado otra vez el 2026-12-30**, con lo que cambió desde entonces: soporte primero en D1, los archivos de Mi negocio por su objeto y las notas de voz.

- Siguen siendo los mismos 19 depósitos y ninguna ruta se salta `fileBucket`.
- **Soporte: había un hueco, corregido.** Un caso abierto mientras Supabase falla espera cifrado en D1. Con la lectura de R2 encendida, su dueño no podía abrir lo que acababa de adjuntar hasta que el caso llegara. Ahora lo abre solo quien lo subió; en cuanto el caso llega, decide el caso, como siempre (`access.ts`).
- **Mi negocio:** con la información en el objeto, los archivos siguen en los mismos depósitos y por la misma capa.
- **Notas de voz:** no entran en este paso. Siempre estuvieron solo en R2, en el depósito de fotos de lugares, y estos interruptores no las tocan.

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

## 4. Encender en test

Falta solo configuración: no lleva SQL ni D1 y no depende de las demás áreas. **"Agente"** es lo que puede hacer un agente con permiso para test; **"secreto"** es lo que guarda un secreto en un Worker o usa una llave, y necesita que el dueño lo haga o lo autorice. Los dos secretos solo llevan nombres de depósitos, no claves.

**Estado en test (31 de diciembre de 2026): preparado y apagado.** El paso 1 está hecho (`contratacr-archivos-test`, sin `r2.dev` ni dominio) y el 2 también (`FILES_R2=1` en `D1_SWITCHES`). Ningún Worker tiene `FILES_R2_WRITE` ni `FILES_R2_READ`, así que todo sigue en Supabase. Faltan del 3 al 7, que necesitan el sí del dueño. En el depósito hay una muestra de 5 logos (28 KB), subida y bajada con `wrangler`: mismo SHA-256 en los dos lados. No reemplaza el paso 5.

El paso 4 pide `SUPABASE_SERVICE_ROLE_KEY` de test y `CLOUDFLARE_API_TOKEN`. La primera está en el `.env.test` de test; el token solo está como secreto de GitHub, que no se puede leer: lo pone el dueño en la terminal, o una llave de R2 limitada a ese depósito. Para una muestra, `--buckets` sin `dir-logos` son unos 64 archivos (1,4 MB); con `READ` encendido, lo que no se copió sale de Supabase.

| # | Quién | Qué | Cómo se sabe que quedó |
|---|---|---|---|
| 1 | Agente | `npx wrangler r2 bucket create contratacr-archivos-test`, privado: sin `r2.dev` ni dominio | sale en `npx wrangler r2 bucket list` |
| 2 | Agente | agregar `FILES_R2=1` a `D1_SWITCHES` en el ambiente `test` de GitHub, sin quitar lo que ya dice, y desplegar. Va después del 1: sin depósito, el despliegue falla | `files in R2: contratacr-archivos-test bound`, tres veces. Todavía no cambia nada |
| 3 | Secreto | `FILES_R2_WRITE` = `todos` en los tres Workers (abajo) | un adjunto nuevo queda en los dos lados |
| 4 | Secreto | copiar lo que ya existe (abajo). Usa la llave de servicio de Supabase de test y un `CLOUDFLARE_API_TOKEN` que pueda escribir en R2; no hace falta crear una llave de R2 | `errors` 0 |
| 5 | Secreto | comparar: el mismo comando sin `--apply` ni `--delete-extra` | `missing`, `different`, `extra` y `errors` en 0 |
| 6 | Secreto | `FILES_R2_READ` = `todos` en los tres | un adjunto de chat abre en `/api/archivos/chat` |
| 7 | Agente | revisar (abajo) | en los registros no sale `[files]` |

```
for w in contratacr-preview contratacr-pro-preview contratacr-aux-preview; do printf todos | npx wrangler secret put FILES_R2_WRITE --name $w; done
node scripts/storage/copy-files-to-r2.mjs --project=<ref de test> --buckets=todos --apply --delete-extra
for w in contratacr-preview contratacr-pro-preview contratacr-aux-preview; do printf todos | npx wrangler secret put FILES_R2_READ --name $w; done
```

- Los tres Workers llevan siempre el mismo valor. Si la copia se corta, el mismo comando sigue donde iba. Con `--full` compara el SHA-256 de cada archivo, pero descarga todo dos veces.
- **Revisar:** abrir una foto (también una HEIC, en iPhone), un PDF y una nota de voz en web y en la app, en Mensajes y en Soporte; con otra cuenta, abrir la dirección copiada de un adjunto: no debe abrir; borrar un mensaje; en Mi negocio, subir y abrir un archivo de un trabajo.

**En producción, de noche:** el depósito es `contratacr-archivos` y los Workers `contratacr`, `contratacr-pro` y `contratacr-aux`. Se enciende por partes, con la lista de depósitos en lugar de `todos`: `dir-logos`, `direct-message-attachments`, `support-attachments`, `professional-cvs`, `dir-claim-documents`, `dir-listing-photos`; los de Mi negocio al final. La copia lleva `--production` y una llave nueva limitada a ese depósito (`R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_FILES_BUCKET`), que crea el dueño.

Los logos los suben scripts, no el sitio: después de cada carga hay que repetir los pasos 4 y 5 con `--buckets=dir-logos`. Mientras tanto los nuevos salen de Supabase.

Repetir la comparación cada semana mientras existan los dos lados. `extra` mayor que 0 es algo borrado que quedó en R2: se limpia con `--apply --delete-extra`.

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

**Repetido el 2026-12-30** con el código y el SQL de ese día (hasta la 980): 19 depósitos y 1.991 archivos copiados con las mismas huellas, 0 diferencias; leyendo de R2, 53 subidos, 226 vistos, 544 negados y 16 borrados con las dos cuentas, otra y sin sesión; y el regreso a Supabase. Ahora incluye las notas de voz: las oyen las dos personas del chat y nadie más. Es `scripts/cambio/ensayo.mjs`; si la base local ya tiene SQL aplicado a mano, se le dice con `--applied=936,937,938`.

**Sin comprobar:** con R2 de verdad, que el MD5 que R2 da al listar coincida con el de Supabase (en la muestra de 5 logos, el de Supabase es el MD5 de los bytes); las pantallas en un navegador y en la app; el tamaño final de los Workers. De Pro, las pantallas.
