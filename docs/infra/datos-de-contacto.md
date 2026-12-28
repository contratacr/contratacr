# Dónde van a vivir los datos de contacto

Fecha: 2026-12-27. **Decidido: opción A.** Construido el contacto de las solicitudes, solo para test y apagado; la base y la llave todavía no existen. Precios y límites leídos hoy en las páginas oficiales enlazadas.

## Recomendación

**Una caja aparte en Cloudflare, solo para teléfonos y correos, con lo de adentro en clave (opción A).** El sitio tiene una sola puerta para abrirla: pregunta quién es, si puede ver ese dato, y anota que lo vio. Quien se lleve la caja sin la llave no lee nada. No cuesta más de lo que ya se paga y permite dejar Supabase. Hasta la noche del cambio, Supabase sigue teniendo todo: volver es mover un interruptor.

**Tres cosas que trae:**

1. **Cambia lo decidido el 26 de diciembre** (`publicaciones-primero-d1.md`, sección 9): que estos datos no irían a D1, ni en clave ni en una base aparte.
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

**Por qué no B:** las cuentas ya están pensadas en D1 (`cuentas-d1.md`) y Pro puede quedarse apagado meses. Pondría lo más delicado en la pieza que más tarda, y la clave haría falta igual. **Por qué no C:** es quedarse como hoy; publicaciones, cotizaciones y soporte siguen detenidos. 

## Lo que A no resuelve

- **Quien puede publicar el sitio puede leerlo todo**, en las tres opciones. Se cuida limitando esas llaves y quién publica.
- **Buscar por teléfono o correo en el panel.** En clave no se puede buscar una parte. Se puede buscar el dato exacto con una marca aparte, todavía sin hacer.
- **Restaurar la base a un día anterior** devuelve a quien se borró después. Al restaurar hay que quitar a quien ya no tiene cuenta, antes de encender.
- **El correo para entrar** va con las cuentas, no aquí.

## Cómo se haría

Cada paso se compara y se enciende por separado, y ninguno quita nada de Supabase.

| # | Paso | Tamaño |
|---|---|---|
| 1 | El contacto de una solicitud. **Construido**; falta crear la base y la llave en test, y encender | S |
| 2 | WhatsApp de empleos y promociones; teléfono del perfil | M |
| 3 | Cotizaciones, soporte, reservas y reseñas sin cuenta, con lo que el panel necesita buscar | M |
| 4 | Con eso, publicar primero en D1 | M |

## Lo construido: el contacto de una solicitud

`src/lib/contact/`: `door.ts` (la puerta), `copy.ts` (la copia de cada minuto) y `seal.ts` (la clave). SQL `931`, tablas en `cloudflare/d1/contacto/`. Solo el Worker principal tiene la base y la llave.

**Supabase manda.** Al publicar se guarda ahí y, enseguida, en la base cifrada. La 931 anota qué solicitudes cambiaron de contacto, solo su número, y cada minuto se traen. Así llega también lo que se corrige en el perfil, en el negocio o en el panel.

**Quién ve el teléfono de una solicitud.** La regla no cambia y la puerta la vuelve a aplicar:

| Quién | Lo ve |
|---|---|
| Profesional, solicitud abierta que admite mensajes | sí |
| Profesional elegido, en una solicitud con propuestas | sí |
| Profesional no elegido, o antes de elegir | no |
| El dueño, por esta puerta | no: es su propia solicitud |
| Cliente sin negocio, o visitante | no |
| Profesional suspendido; cuenta deshabilitada o eliminada | no |

Cada entrega queda anotada 180 días: quién, cuándo y de quién, nunca qué. Si no se puede anotar, contesta Supabase. Los rechazos los sigue dando la ruta, antes de llegar a la base.

**Contesta Supabase, sin que se note,** si la base o la llave fallan, si la copia lleva más de cinco minutos sin ponerse al día, si la última comparación encontró algo distinto, o si esa solicitud todavía no está. Un teléfono corregido puede tardar un minuto en llegar a la copia.

**Se borra** con la solicitud y con la cuenta. Si no se puede borrar, la eliminación de la cuenta se detiene y se repite. Vale también con `mode` en `off`.

**El panel del equipo** sigue leyendo de Supabase: busca por partes del teléfono y del correo.

**Pedidos a Supabase.** Pedir el teléfono baja de 4 a 3, encendido o apagado, porque el nombre y el teléfono del cliente ya van en una sola pregunta; si el teléfono está en el negocio, de 5 a 4, y a 3 encendido. A cambio, comparar o encender cuesta **una pregunta por minuto**, y ninguna en los minutos en que nadie escribió nada (`tareas-con-una-pregunta.md`, sección 10). Todavía no ahorra: su valor es poder salir de Supabase. Antes de producción conviene juntarla con la pregunta de cada minuto.

## Encender en test

Desde la carpeta del repositorio. Nada de esto muestra la llave.

1. **Crear la base** y poner su id en `cloudflare/d1/contacto/wrangler.jsonc`, en lugar del que empieza con ceros. Guardar ese cambio con un commit.

```
npx wrangler d1 create contratacr-contacto-test
npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc
```

2. **Crear la llave** en el llavero de la Mac, que queda como la copia fuera de Cloudflare. La última línea tiene que decir `1`.

```
printf 'add-generic-password -a contratacr-test -s CONTACT_KEYS -w "%s"\n' "k$(date +%y%m%d):$(openssl rand -base64 32)" | security -i
security find-generic-password -a contratacr-test -s CONTACT_KEYS -w | grep -cE '^[a-z0-9]{1,16}:[A-Za-z0-9+/]{43}=$'
```

3. **Ponerla en el Worker principal de test**, solo en ese:

```
security find-generic-password -a contratacr-test -s CONTACT_KEYS -w | npx wrangler secret put CONTACT_KEYS --name contratacr-preview
```

4. **SQL 931 y código** a test, como siempre. Con las tablas de D1 ya creadas (paso 1), agregar `CONTACT_D1=1` al final de `D1_SWITCHES`, sin quitar lo que ya dice, y desplegar. El registro del despliegue dice `contacts in D1: bound`. Hasta aquí nada cambia: `mode` está en `off`.

5. **Comparar:**

```
npx wrangler d1 execute contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc --command "update contact_state set v='compare' where k='mode'"
npx wrangler d1 execute contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc --command "select k,v from contact_state where k<>'lease'; select key_name,count(*) n from contacts group by key_name"
```

   A los dos minutos, `done` trae cuántos: `other`, `missing` y `extra` tienen que estar en 0 y `trust` en 1. Se repite cada diez minutos. Publicar, corregir el teléfono, borrar una solicitud y borrar una cuenta de prueba, y mirar otra comparación.

6. **Encender:** lo mismo con `v='on'`. Pedir el WhatsApp de una solicitud con una cuenta profesional; en `contact_reads` aparece una nota. Ya encendido compara una vez al día.

## Regresar

- **De inmediato, sin desplegar:** `update contact_state set v='off' where k='mode'`. Contesta Supabase, que nunca dejó de tener todo. Lo que cambie mientras tanto queda pendiente y se trae al volver.
- **Quitar `CONTACT_D1=1` no es el regreso.** Sin la base a mano, borrar una cuenta ya no llega a su copia. Si se quita, borrar antes la base: `npx wrangler d1 delete contratacr-contacto-test`.
- **SQL:** `docs/infra/rollback/931_contact_copies.sql`, con `mode` en `off`.

## Cambiar la llave

`CONTACT_KEYS` lleva una o varias, `nombre:llave`, separadas por un espacio. Todas abren y la última cierra; cada fila dice con cuál se cerró. Poner la nueva **después** de la vieja, y esperar una comparación (`done` cuenta las cerradas de nuevo en `resealed`) hasta que `key_name` sea uno solo. Ahí se quita la vieja.

```
{ security find-generic-password -a contratacr-test -s CONTACT_KEYS -w | tr -d '\n'; printf ' k%s:%s' "$(date +%y%m%d)" "$(openssl rand -base64 32)"; } | { read -r k; printf 'add-generic-password -U -a contratacr-test -s CONTACT_KEYS -w "%s"\n' "$k"; } | security -i
```

Después, el paso 3 otra vez. Dos cambios el mismo día necesitan otro nombre. Si la llave se pierde mientras Supabase manda, se pone una nueva y la copia se rehace sola.

## Pruebas

`node --test tests/direct-chat/contacto-d1.test.mjs` (20): las rutas y el SQL reales, con la base en memoria. La regla se compara con la ruta en 144 estados de una solicitud y 5 cuentas, y la ruta apagada y encendida con 8 clases de cuenta. También: ningún teléfono ni correo en respuestas de rechazo, registros o errores; la base caída, sin llave o con otra; un cambio que llega a media copia; la comparación; la llave nueva; borrar la cuenta; deshacer y repetir la 931.

**Sin comprobar:** nada alojado. Los comandos de esta página no se han corrido.

## Sin confirmar en la documentación oficial

- Si un permiso de Cloudflare se puede limitar a **una** base D1: la [lista de permisos](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) solo muestra leer o escribir D1. Se supone que abarca todas.
- Si el historial de Time Travel se puede acortar o borrar, y qué pasa con él al eliminar la base: la página no lo dice.
- Si Cloudflare conserva una llave ya reemplazada. Dice que su valor [no se ve](https://developers.cloudflare.com/workers/configuration/secrets/) después de guardarla.
- Cuánto tarda Supabase en quitar un dato borrado de sus propias copias en el plan gratis.
- Lo que exige la ley de Costa Rica sobre estos plazos: lo revisa un abogado.
