# Dónde van a vivir los datos de contacto

Fecha: 2026-12-27. Para decidir. Precios y límites leídos hoy en las páginas oficiales enlazadas.

## Recomendación

**Una caja aparte en Cloudflare, solo para teléfonos y correos, con lo de adentro en clave (opción A).** El sitio tiene una sola puerta para abrirla: pregunta quién es, si puede ver ese dato, y anota que lo vio. Quien se lleve la caja sin la llave no lee nada. No cuesta más de lo que ya se paga y permite dejar Supabase. Hasta la noche del cambio, Supabase sigue teniendo todo: volver es mover un interruptor.

**Tres cosas que hay que aceptar:**

1. **Cambia lo decidido el 26 de diciembre** (`publicaciones-primero-d1.md`, sección 9): que estos datos no irían a D1, ni en clave ni en una base aparte. Sin un sí a esto, no se construye nada más.
2. **La llave se guarda también fuera de Cloudflare.** Después de dejar Supabase, perderla es perder todos los contactos.
3. **Un dato borrado queda, en clave, en las copias de seguridad hasta 30 días.**

## Comparación

| | A. Base D1 aparte | B. El Postgres de Pro | C. Supabase hasta el final |
|---|---|---|---|
| Quién los lee | solo el sitio, por la puerta. El equipo de Cloudflare de la cuenta ve la base, en clave | el sitio y quien tenga la conexión. Postgres suma reglas propias por fila | el sitio y quien tenga la llave secreta |
| Se filtra una llave | la de leer bases: se ve quién tiene contacto, no cuál es. **La de publicar el sitio abre todo:** puede poner código que use la llave | la conexión lee todo, salvo que se guarde en clave igual que en A | la secreta lee todo, [sin pasar por las reglas](https://supabase.com/docs/guides/api/api-keys). Es lo de hoy |
| Registro de quién vio | lo escribe la puerta: sin nota no hay dato. Cloudflare solo registra [crear, borrar y restaurar](https://developers.cloudflare.com/d1/observability/audit-logs/) la base, no las lecturas | hay que hacerlo igual; en Supabase existe [PGAudit](https://supabase.com/docs/guides/database/extensions/pgaudit) | hoy se anota en la aplicación. El registro de la plataforma [pide el plan Team](https://supabase.com/docs/guides/security/platform-audit-logs) |
| Borrar la cuenta | se borra en el momento; en Time Travel queda [30 días, 7 en el plan gratis](https://developers.cloudflare.com/d1/reference/time-travel/) | en el momento; en Neon queda [6 horas gratis, hasta 7 días en Launch](https://neon.com/docs/introduction/plans) | en el momento. El plan gratis [no trae respaldo diario](https://supabase.com/docs/guides/platform/backups); los que se bajan aparte lo conservan |
| Al mes | **$0 más** | $0 en Neon Free, que [se detiene al llegar al tope](https://neon.com/docs/introduction/plans); al abrirlo, unos $5 a $25 | $0 en el plan gratis; [$25](https://supabase.com/pricing) en Pro |
| Trabajo | M | M a L: ese Postgres no existe todavía | S ahora; el mismo trabajo después, la última noche |
| Regreso | interruptor; Supabase sigue completo | igual | no hace falta |
| Deja salir de Supabase | sí | sí, pero contactar a alguien depende de un tercero más | **no** |

**Costo de A, en números.** Cien mil contactos ocupan 33 MB (medido en local). Lo incluido en el [plan pagado de Workers](https://developers.cloudflare.com/d1/platform/pricing/), que ya se usa, es 5 GB, 50 millones de filas escritas y 25 000 millones leídas al mes, compartido con las otras bases. **Cuántos contactos hay hoy no consta en el repositorio** y no se consultó ninguna base; aunque fueran cien mil, cabe.

**Por qué no B:** las cuentas ya están pensadas en D1 (`cuentas-d1.md`) y Pro puede quedarse apagado meses. Pondría lo más delicado en la pieza que más tarda, y la clave haría falta igual. **Por qué no C:** es quedarse como hoy; publicaciones, cotizaciones y soporte siguen detenidos. Es lo que pasa si no se decide.

## Lo que A no resuelve

- **Quien puede publicar el sitio puede leerlo todo**, en las tres opciones. Se cuida limitando esas llaves y quién publica.
- **Buscar por teléfono o correo en el panel.** En clave no se puede buscar una parte. Se puede buscar el dato exacto con una marca aparte, todavía sin hacer.
- **Restaurar la base a un día anterior** devuelve a quien se borró después. Al restaurar hay que quitar a quien ya no tiene cuenta, antes de encender.
- **El correo para entrar** va con las cuentas, no aquí.

## Cómo se haría

Cada paso se compara y se enciende por separado, y ninguno quita nada de Supabase.

| # | Paso | Tamaño |
|---|---|---|
| 1 | Crear la base y la llave en test, guardar la llave aparte, y conectar el contacto de una solicitud | S |
| 2 | WhatsApp de empleos y promociones; teléfono del perfil | M |
| 3 | Cotizaciones, soporte, reservas y reseñas sin cuenta, con lo que el panel necesita buscar | M |
| 4 | Con eso, publicar primero en D1 | M |

## La prueba

Solo código local, **sin base, sin llave y sin ninguna ruta que la use**: `src/lib/contact/door.ts` y `seal.ts`, y `cloudflare/d1/contacto/`. Es el contacto de una solicitud.

- **Quién puede** se pregunta en Supabase cada vez, con la regla de hoy: contra la ruta real contesta lo mismo en 144 estados de una solicitud y 5 cuentas.
- **Otra cuenta,** de cliente o de profesional, no guarda, lee ni borra. Tampoco una deshabilitada, eliminada o sin su segundo factor.
- **Se anota** quién, cuándo, de quién y si se dio, por 180 días. Si no se puede anotar, contesta Supabase.
- **Borrar la cuenta** quita contactos y notas, también con la puerta apagada; lo que llegue tarde no los trae de vuelta.
- **Regreso:** `update contact_state set v='off' where k='mode';`. Apagada, sin llave o con D1 caída, contesta Supabase como hoy.

Falta conectarla a publicar, eliminar y borrar la cuenta, comparar con Supabase, y la lectura del equipo. Prueba: `tests/direct-chat/contacto-d1.test.mjs` (9).

## Sin confirmar en la documentación oficial

- Si un permiso de Cloudflare se puede limitar a **una** base D1: la [lista de permisos](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) solo muestra leer o escribir D1. Se supone que abarca todas.
- Si el historial de Time Travel se puede acortar o borrar, y qué pasa con él al eliminar la base: la página no lo dice.
- Si Cloudflare conserva una llave ya reemplazada. Dice que su valor [no se ve](https://developers.cloudflare.com/workers/configuration/secrets/) después de guardarla.
- Cuánto tarda Supabase en quitar un dato borrado de sus propias copias en el plan gratis.
- Lo que exige la ley de Costa Rica sobre estos plazos: lo revisa un abogado.
