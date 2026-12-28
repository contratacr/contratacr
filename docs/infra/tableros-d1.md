# Empleos, promociones y solicitudes en Cloudflare D1

Fecha: 2026-12-24. Parte del paso 7 de `salida-de-supabase.md`: solo la lectura pública. **Apagado por defecto.** Mismo diseño que `resenas-d1.md`; aquí solo está lo que cambia. Se enciende con `encender-d1-en-test.md`.

## 1. Qué entra

| | Ahora puede contestar la copia |
|---|---|
| Listas | `/empleos`, `/promociones`, `/solicitudes`, sus filtros y "ver más" (`/api/marketplace/results`), y las búsquedas del asistente |
| Ficha | un empleo sin sesión; una promoción y lo público de una solicitud, con o sin sesión |
| Compartir | título, descripción e imagen del enlace, con la dirección larga o la corta. También las solicitudes del mapa del sitio |

**Datos copiados** (área `tableros`): `board_jobs`, `board_offers` y `board_requests`. Cada fila es la publicación con lo que la página ya muestra de quien publica: nombre, foto, dirección de su perfil y si está verificado. El contacto es un sí o un no.

**Solo mientras está en su tablero.** Lo cerrado, pausado, retirado, vencido de un profesional suspendido o de una cuenta deshabilitada sale de la copia.

**Cuenta deshabilitada (SQL 934).** Sus empleos, promociones y solicitudes dejan de verse, sea profesional o cliente: listas, buscador del asistente, mapa del sitio e imagen del enlace. Es la regla que ya tenía su ficha en la búsqueda, y ahora también vale al abrir la ficha por enlace. La publicación no se cambia ni se borra: al reactivar la cuenta (con el botón o al iniciar sesión) vuelve en la misma acción. Un enlace viejo de un empleo, una promoción o una solicitud dice que ya no está disponible, sin el nombre de quien publicó y con `noindex`; la ficha del profesional, "Página no encontrada", como la de un suspendido. La imagen de un enlace ya compartido puede tardar una hora en cambiar.

La 934 solo necesita la 820. Sin ella, o con la copia apagada, decide el código (`autorNoDisponible`, en `src/lib/jobs/empleador.ts`) con las mismas consultas de antes; pero una copia encendida seguiría mostrando lo de esas cuentas, así que se aplica antes de encenderla, o cuanto antes si ya lo está. Un profesional que ya respondió una solicitud la sigue viendo, y el elegido sigue con el teléfono del cliente.

**No salen de Supabase:** teléfonos, WhatsApp, correos, un salario oculto, borradores, empleos por aprobar, solicitudes para un solo profesional, postulaciones, propuestas, las fotos y el presupuesto de una solicitud, notas del equipo y quién guardó qué.

**Siguen en Supabase, a propósito:** publicar, editar, postularse, los paneles, la ficha de un empleo con sesión (cuántos se postularon lo decide la base), el número y el salario oculto que ve el propio dueño, a quién bloqueó cada persona, las respuestas y propuestas dentro de una solicitud, los empleos y promociones del mapa del sitio y los de la ficha de un profesional.

**Cuándo se ve un cambio.** Lo que cambia el dueño o el equipo en el sitio, en la misma acción. Lo que cambia por otro lado (nombre o foto de la cuenta, su WhatsApp, un cambio directo en la base), en el minuto siguiente. El último día se revisa con el reloj de Costa Rica en cada lectura.

Las solicitudes y propuestas de cada persona (no públicas) tienen su propia área: `solicitudes-d1.md`. Sus empleos en cualquier estado y las postulaciones, también: `empleos-d1.md`.

Los filtros y el orden no cambiaron: los hace el mismo código de siempre sobre las filas, vengan de donde vengan. Una publicación que la copia no tiene se pregunta a Supabase, que decide. También una dirección corta que comparten dos publicaciones.

## 2. Piezas

Puerta: `src/lib/marketplace/d1/boards.ts`. Lecturas: `boards-copy.ts`. Tablas de D1: `cloudflare/d1/datos/migrations/0011_boards.sql`. SQL: `supabase/migrations/820_board_copies.sql` y `934_boards_closed_accounts.sql`; la 820, después de la 814 y la 775; no depende de la 815 a la 819. No cambia ninguna tabla ni agrega preguntas por minuto. Sin la 820 o la 0011, esta área no copia y contesta Supabase.

La imagen de un enlace se guarda para todos, así que su lectura no mira la marca de quien acaba de escribir (`shared` en `queryArea`).

## 3. Permisos

Pruebas en `tests/direct-chat/tableros-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Solo entra lo que cualquiera puede ver | las tres vistas de la 820 | "the lists of tables and columns are the same, and what is private never leaves the database" |
| El número y el salario oculto, solo a su dueño y desde Supabase | `boardForViewer` en `feed-server.ts` | "on: every list gives the same…" |
| A quien bloqueó a alguien no le salen sus publicaciones | `feed-server.ts`, `proyectos-publicos.ts` | la misma |
| Con sesión, la ficha de un empleo pregunta a la base | `jobs-page-content.tsx` | "on: every page, head and picture of a link is the same…" |
| Un vencido no se muestra aunque siga en la copia | `ends_on` en `boards-copy.ts` | "a last day ends by the clock…" |
| Lo que se retira deja de verse de inmediato | `writeArea` en `/api/offers`, `/api/jobs/posts`, `/api/projects`, propuestas y las rutas del panel | "what a person or the team changes in the site is seen at once" |
| Un solo archivo lee la copia, y toda escritura pasa por ella | | "only these files read the copy…" |
| Lo de una cuenta deshabilitada no se ve, y vuelve al reactivarla | vistas de la 934, `autorNoDisponible` | "a closed account, of a professional or of a client…" |
| Vistas y tablas | solo la llave de servicio | "the browser roles cannot read any of this…" |

## 4. Regresar

`BOARDS_D1_READ=0` y desplegar. De inmediato: `update copy_state set v='apagada' where area='tableros' and k='schema'` en D1; vuelve con `v='1'`. Apagado total: `BOARDS_D1_SYNC=0`. Reversa del SQL: `docs/infra/rollback/934_boards_closed_accounts.sql`, después `820_board_copies.sql` y después la de la 814.

## 5. Consumo

Con la copia, una lista sin sesión pasa de 2 o más consultas a Supabase a ninguna. Un minuto sin cambios no agrega preguntas. Filas leídas en una D1 local con unas 300 de cada una: una lista completa, 200 a 300; una ficha, 15. Las listas leen el tablero entero en cada visita, como hoy; si pasan de unos miles, conviene filtrar dentro de D1.

## 6. Pruebas

`node --test tests/direct-chat/tableros-d1.test.mjs` compara 33 filtros y órdenes, en cuatro miradas (visitante, dueño, cliente y quien bloqueó), y 30 direcciones, larga y corta, también de lo que no está en el tablero. `node scripts/data-d1/compare.mjs --bench` (2026-12-24: 0 diferencias). La comparación no cuenta como diferencia lo que venció hoy: sale en la revisión diaria.

**Sin comprobar:** la D1 real y sus tiempos; la 820 en el Postgres alojado; las pantallas en un navegador. En las pruebas, los permisos de una sesión se imitan.
