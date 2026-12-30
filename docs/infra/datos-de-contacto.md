# Dónde van a vivir los datos de contacto

Fecha: 2026-12-27. **Decidido: opción A.** Construido, solo para test y apagado, el contacto de las solicitudes, los empleos, las promociones, las cuentas y las fichas profesionales; la base y la llave todavía no existen. Precios y límites leídos hoy en las páginas oficiales enlazadas.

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
| 2 | WhatsApp de empleos y promociones; teléfono y correo del perfil; teléfonos y correo de la ficha profesional. **Construido** (sección "Empleos, promociones, perfil y ficha"); falta encender | M |
| 3 | Cotizaciones, soporte, reservas y reseñas sin cuenta, con lo que el panel necesita buscar. **Cotizaciones: construido** (sección "Cotizaciones"). Reservas y soporte: su paso por la cola cifrada (`reservas-primero-d1.md`, `soporte-primero-d1.md`), y las reseñas sin cuenta también (`resenas-sin-cuenta-primero-d1.md`); falta lo que el panel busca | M |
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

## Empleos, promociones, perfil y ficha

Mismo diseño: Supabase manda, la copia llega cada minuto, se compara y cada clase tiene su propio interruptor. SQL `932`, tablas `0002`. Son cuatro clases: `job` (empleos), `offer` (promociones), `account` (teléfono y correo del perfil) y `professional` (WhatsApp, teléfono de llamadas y correo de la ficha).

### Quién ve hoy cada dato

La regla no cambia, encendido o apagado. Vale igual para una cuenta de cliente y una profesional, salvo donde dice.

| Dato | Quién lo recibe | Dónde | De dónde sale encendido |
|---|---|---|---|
| WhatsApp de un empleo o una promoción | **cualquiera que lo pida mientras la publicación esté abierta**, con cuenta o sin ella, de uno en uno y con tope por hora: publicada, sin pasar su último día y con la cuenta de su autor en regla. Se da solo junto a quien la publicó. No está escrito en la página: ahí solo va si hay número | botón de WhatsApp (`/api/contact/whatsapp-link`) | la misma fila que dice si sigue abierta |
| El mismo, para corregirlo | solo su dueño, cliente o profesional | Mis empleos, Mis promociones, sus formularios y la página de su promoción | la base cifrada; si un empleo no tiene número propio, Supabase |
| Teléfono del perfil de un cliente | el profesional que eligió, con la cuenta abierta y sin suspender | botón de WhatsApp de la propuesta aceptada | la base cifrada, y queda anotado |
| Teléfono y correo del perfil de quien se postula | el cliente que publicó ese empleo, mientras la persona no retire la postulación. El formulario lo avisa. Un empleador profesional no los recibe: usa Mensajes | Mis empleos | la base cifrada, y queda anotado |
| WhatsApp y correo de la ficha | cualquiera que los pida, si el profesional no está suspendido ni con la cuenta deshabilitada; con sesión, llegan con la ficha | botones de contacto, ficha, la conversación con ese profesional y la respuesta al elegirlo | con sesión, en la ficha: la base cifrada. Lo demás, la misma fila que ya se lee |
| Teléfono de llamadas de la ficha | si el profesional acepta llamadas, **es público: está escrito en la página** | ficha y `/api/contact/reveal` | sigue en la copia pública (`profesionales-d1.md`) |
| Todos | el equipo; y cada persona, los suyos | panel; Mi panel, formularios y lo que el asistente propone al publicar | Supabase |

**Correos y PDF:** ningún correo del sitio lleva estos números. Una hoja de vida o una cotización en PDF llevan lo que su dueño escribió en ella, que se guarda en ese documento. **Asistente:** solo usa los de la persona con sesión, para llenar su propio borrador.

**Cuando ya no se puede,** la respuesta lleva `unavailable` y el motivo en el idioma de la persona (`src/lib/contact/unavailable.ts`), y la pantalla lo muestra. Una conversación sigue abierta aunque el profesional quede suspendido o deshabilite su cuenta; solo deja de ofrecer su WhatsApp. Lo mismo la respuesta al elegirlo, su cotización y la página para seguir un trabajo; esta última necesita el **SQL 933** (suspendido) y el **935** (deshabilitada; incluye lo de la 933), que no dependen del 931 ni del 932. Tampoco se da el teléfono de un cliente que deshabilitó su cuenta a quien quiera responder su solicitud; el profesional ya elegido lo conserva. Al reactivar la cuenta, todo vuelve a entregarse.

### Qué se dejó como está, y por qué

- **Lo que la página ya muestra no se cifra para leerlo.** Es el teléfono de llamadas de quien las acepta: ya sale de la copia pública.
- **Lo que cualquiera puede pedir no se anota.** Una nota por cada toque sería guardar más datos de la gente sin proteger nada. Se guarda en clave porque la lista completa no es pública: solo se da de uno en uno.
- **Donde el número viene en una fila que se lee igual,** se usa ese. Pedirlo aparte sumaría una lectura. Esas pantallas se mudan cuando se mude la fila.
- **El WhatsApp del perfil de empleador de un cliente** (`employer_profiles`) no se copia: solo llena su próximo formulario y suple a un empleo sin número. Pasa con las cuentas, igual que lo que cada quien lee de lo suyo.
- **La lista de Mensajes** sigue leyendo el WhatsApp de Supabase: el navegador lo conserva hasta que cambia, y un número con un minuto de atraso se quedaría ahí.
- **Una ficha sin cuenta** no se copia: no habría a quién borrársela.

### Cambios y borrado

Lo que se corrige llega en un minuto, venga de donde venga. **El número de una publicación, de una vez:** su dueño lo guarda en Supabase y enseguida en la base, para que su formulario no empiece con el anterior. Eliminar la publicación lo borra al momento, y eliminar la cuenta borra las cinco clases y sus notas, también con todo en `off`. Si eso falla, la eliminación se detiene y se repite.

### Pedidos a Supabase

Contados al correr las rutas reales, solo lo que toca estos datos:

| | Antes | Apagado | Encendido |
|---|---|---|---|
| WhatsApp de un empleo de un profesional | 1 | 1 | 1 (hay que ver si sigue abierto) |
| WhatsApp de un empleo de un cliente | 2 | **1** | 1 |
| WhatsApp de una promoción | 2 | **1** | 1 |
| Los números de Mis empleos y Mis promociones, o de un formulario | 1 | 1 | **0** (1 si un empleo no tiene número propio) |
| Contacto de quienes se postularon | 2 | 2 | **1** |
| Contacto de una ficha, con sesión | 1 | 1 | **0** |
| Teléfono del cliente que eligió | 1 | 1 | 1 |
| La copia de cada minuto | 1 | 1 | 1: la misma pregunta trae todas las clases |

La comparación diaria agrega una pregunta por cada 200 filas de cada clase. En Supabase, crear una cuenta, una ficha o una publicación, o cambiarle el contacto, escribe una fila corta más.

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

### Después, empleos, promociones, perfil y ficha

Con los pasos 1 a 5 hechos y la comparación de las solicitudes en 0. No hace falta otra base, otra llave ni otra variable.

1. **SQL 932**, después de la 931, y el código, como siempre. Nada cambia: las cuatro clases empiezan en `off`.
2. **Tablas 0002** en la base cifrada. Si la base se creó con este código, ya están: el comando lo dice.

```
npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc
```

3. **Comparar empleos y promociones.** No antes del SQL 932: la pregunta de cada minuto fallaría, también para las solicitudes, y contestaría Supabase.

```
npx wrangler d1 execute contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc --command "update contact_state set v='compare' where k in('mode:job','mode:offer')"
npx wrangler d1 execute contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc --command "select k,v from contact_state where k like 'done%' or k like 'trust%' or k like 'mode%' order by k"
```

   En `done:job` y `done:offer`, a los pocos minutos: `other`, `missing` y `extra` en 0, y `trust:` en 1. Corregir un número, publicar y eliminar, y mirar la comparación siguiente (cada diez minutos).

4. **Encender:** lo mismo con `v='on'`. Revisar Mis empleos, Mis promociones y el botón de WhatsApp.
5. Repetir 3 y 4 con `'mode:account'`, y al final con `'mode:professional'`. Con `account` encendido, al pedir el WhatsApp del cliente que eligió aparece una nota en `contact_reads`.

## Cotizaciones

Mismo diseño (2026-12-29): la clase `quote`, apagada. SQL `953`, tablas `0003`. Guarda el **teléfono y el correo del cliente** que el profesional escribió en su cotización. La cédula, el nombre y lo demás no van.

**Quién lo recibe desde aquí:** solo quien hizo la cotización, con la cuenta abierta y el segundo factor cumplido, en la lista de `/api/quotes`, y queda anotado. El cliente que la recibe, la página del enlace, el asistente y Pro siguen leyendo Supabase. El dueño de la fila cifrada es la cuenta del profesional.

**Contesta Supabase** con la clase en `off` o `compare`, la copia vieja o que no comparó bien, sin base o sin llave, o si esa cotización todavía no está. Lo que su dueño guarda o borra desde `/api/quotes` llega al momento; lo que cambie por otro camino, en un minuto (y en ese minuto la lista puede mostrar el dato anterior). Una cotización borrada sale de la copia.

Todavía no ahorra pedidos a Supabase ni suma ninguno: la lista lee la misma fila. Para que la lista pueda pasar a D1 (`cuenta-d1.md`) resuelve solo el teléfono y el correo: el nombre del cliente, la cédula y el texto libre la siguen dejando fuera (`datos-personales-en-d1.md`).

**Encender en test,** con los pasos de las solicitudes hechos:

1. **SQL 953**, después de la 932, y el código. Nada cambia: la clase empieza en `off`.
2. **Tablas 0003**: `npx wrangler d1 migrations apply contratacr-contacto-test --remote -c cloudflare/d1/contacto/wrangler.jsonc`.
3. **Comparar:** `update contact_state set v='compare' where k='mode:quote'`. En `done:quote`, `other`, `missing` y `extra` en 0, y `trust:quote` en 1. No antes de la 953.
4. **Encender:** lo mismo con `v='on'`. Abrir Cotizaciones con una cuenta profesional: en `contact_reads` aparecen las notas.

**Regresar, de inmediato y sin desplegar:** `update contact_state set v='off' where k='mode:quote'`. Para quitar el SQL, con la clase en `off`, `docs/infra/rollback/953_contact_copies_quotes.sql` (antes que la de la 932). Para vaciar lo copiado: `delete from contacts where kind='quote'`.

Pruebas: `node --test tests/direct-chat/contacto-cotizaciones-d1.test.mjs` (8). **Sin comprobar:** nada alojado.

## Regresar

- **De inmediato, sin desplegar:** `update contact_state set v='off' where k='mode'`. Contesta Supabase, que nunca dejó de tener todo. Lo que cambie mientras tanto queda pendiente y se trae al volver.
- **Quitar `CONTACT_D1=1` no es el regreso.** Sin la base a mano, borrar una cuenta ya no llega a su copia. Si se quita, borrar antes la base: `npx wrangler d1 delete contratacr-contacto-test`.
- **Una sola clase:** lo mismo con `where k='mode:job'` (u `offer`, `account`, `professional`). Las demás siguen. Todas a la vez: `where k like 'mode%'`.
- **SQL:** primero `docs/infra/rollback/932_contact_copies_more.sql`, con las cuatro clases en `off`; las solicitudes siguen con la 931. Después `docs/infra/rollback/931_contact_copies.sql`, con `mode` en `off`.
- **Las tablas 0002 no se deshacen:** el código anterior trabaja con ellas. Para vaciar lo nuevo, con las cuatro en `off`: `delete from contacts where kind<>'request'`. Para volver a copiar después de vaciar, deshacer y aplicar la 932.

## Cambiar la llave

`CONTACT_KEYS` lleva una o varias, `nombre:llave`, separadas por un espacio. Todas abren y la última cierra; cada fila dice con cuál se cerró. Poner la nueva **después** de la vieja, y esperar una comparación (`done` cuenta las cerradas de nuevo en `resealed`) de cada clase encendida (`done:job` y las demás) hasta que `key_name` sea uno solo. Ahí se quita la vieja.

```
{ security find-generic-password -a contratacr-test -s CONTACT_KEYS -w | tr -d '\n'; printf ' k%s:%s' "$(date +%y%m%d)" "$(openssl rand -base64 32)"; } | { read -r k; printf 'add-generic-password -U -a contratacr-test -s CONTACT_KEYS -w "%s"\n' "$k"; } | security -i
```

Después, el paso 3 otra vez. Dos cambios el mismo día necesitan otro nombre. Si la llave se pierde mientras Supabase manda, se pone una nueva y la copia se rehace sola.

## Pruebas

`node --test tests/direct-chat/contacto-d1.test.mjs` (20): las rutas y el SQL reales, con la base en memoria. La regla se compara con la ruta en 144 estados de una solicitud y 5 cuentas, y la ruta apagada y encendida con 8 clases de cuenta. También: ningún teléfono ni correo en respuestas de rechazo, registros o errores; la base caída, sin llave o con otra; un cambio que llega a media copia; la comparación; la llave nueva; borrar la cuenta; deshacer y repetir la 931.

`node --test tests/direct-chat/contacto-mas-d1.test.mjs` (19): lo mismo para empleos, promociones, perfil y ficha, con ocho clases de cuenta (sin sesión, cliente, cliente que publica empleos, dos profesionales, uno suspendido, una deshabilitada y una borrada). También: cada clase se enciende sola, un número corregido mientras se copia, y deshacer y repetir la 932.

**Sin comprobar:** nada alojado. Los comandos de esta página no se han corrido.

## Sin confirmar en la documentación oficial

- Si un permiso de Cloudflare se puede limitar a **una** base D1: la [lista de permisos](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) solo muestra leer o escribir D1. Se supone que abarca todas.
- Si el historial de Time Travel se puede acortar o borrar, y qué pasa con él al eliminar la base: la página no lo dice.
- Si Cloudflare conserva una llave ya reemplazada. Dice que su valor [no se ve](https://developers.cloudflare.com/workers/configuration/secrets/) después de guardarla.
- Cuánto tarda Supabase en quitar un dato borrado de sus propias copias en el plan gratis.
- Lo que exige la ley de Costa Rica sobre estos plazos: lo revisa un abogado.
