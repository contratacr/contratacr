# Cuentas en Cloudflare: paso 9, conectado y ensayado en local

Fecha: 2026-12-28; puesto al día con el código el 2026-12-30. Paso 9 de `salida-de-supabase.md`. **Conectado de punta a punta en el código y apagado; nada aplicado:** no se creó ninguna base remota ni se tocó ninguna cuenta real.

**¿Las contraseñas actuales siguen funcionando? Sí.** Se trae el mismo hash y se revisa con la misma cuenta: nadie cambia la clave ni vuelve a entrar. Google, Apple y el segundo factor también siguen iguales. Comprobado en los ensayos locales, de ida y de regreso; falta comprobarlo en test.

**Lo vigente está en la sección 12**, y lo que le toca al dueño, en "Los pasos del dueño" de esa sección. Las secciones 2 (la sesión nueva), 4, 5, 6 y 7 son el plan del 25 de diciembre: donde digan otra cosa, vale la 12. La revisión previa (3) y las pruebas por forma de entrar (8) siguen igual.

## 1. Qué se probó y qué dio

`scripts/cuentas/ensayo.mjs` levanta en esta computadora el mismo servidor de cuentas que usa Supabase (GoTrue 2.199), con Postgres, PostgREST y D1 local, inventa unas 300 personas, las trae y compara cada respuesta con la del servidor de hoy.

| Qué | Resultado |
|---|---|
| Traer personas, claves, formas de entrar, segundo factor y sesiones | 0 diferencias en los dos sentidos, también después de cortar en cada paso y con cambios en medio |
| Correo y clave: bien, mal, bloqueada, sin confirmar, sin clave, inexistente | la misma respuesta en los 152 intentos |
| Clave guardada en cualquiera de las tres variantes de bcrypt | entra con la de siempre: **nadie la cambia** |
| Sesión abierta | sigue abierta, con su nivel y sin volver a entrar: **nadie tiene que entrar otra vez** (el plan anterior decía que sí) |
| Sesión cerrada, vencida, bloqueada o borrada | no sirve |
| Segundo factor | el mismo teléfono da el código que aceptan los dos |
| A quién pertenece una cuenta que llega por un proveedor | igual que hoy en siete casos, con un proveedor inventado |
| Reglas de Supabase con el pase del Worker (sección 5) | pasan las propias; las de otra cuenta y otra llave, no |
| Regresar a Supabase | la sesión anterior sigue sirviendo |

## 2. Dónde queda cada cosa

Base propia, `contratacr-cuentas(-test)`, aparte de `datos`: solo la conocerían los Workers que atienden sesiones. Tablas en `cloudflare/d1/cuentas/migrations/0001_accounts.sql` (no usa la numeración de `datos`).

| Dato | Cómo se guarda |
|---|---|
| Clave | el mismo hash bcrypt; se revisa con la misma cuenta |
| Secreto del segundo factor | cifrado con una llave que solo tiene el Worker, y atado a su fila |
| Llaves de sesión | nunca la llave: solo su HMAC |
| Google y Apple | proveedor y número de la persona, que es quien decide; el correo solo ayuda la primera vez |

Código en `src/lib/cuentas/`: `traer.ts` (traer y comparar), `llaves.ts`, `entrar.ts` (clave, segundo factor, sesión), `proveedor.ts`, `pase.ts`.

**La sesión nueva** es una sola llave al azar en una cookie que el navegador no puede leer por código. Se busca en D1 en cada pedido, así que cerrar o bloquear vale al instante. No se renueva cada hora, y dos pestañas no compiten.

## 3. Antes de empezar: revisar en el proyecto de test

`REVIEW_SQL` (en `traer.ts`) solo devuelve cantidades. Todas deben ser 0 o tener una decisión:

| Cantidad | Si no es 0 |
|---|---|
| hash que no es bcrypt; secreto que no es base32 | el proyecto los guarda de otra forma: detenerse |
| sesión con llave de otro formato | esas personas se aceptan por el camino de respaldo (sección 4, punto 5) |
| tabla que no se puede cerrar | el 945 no se puede aplicar entero: detenerse |
| otro segundo factor, otro proveedor, sin correo, correo repetido | caso por caso |
| cuenta sin forma de entrar | entra pidiendo una clave nueva, como hoy |
| anónima, borrada a medias | no se traen |
| sin confirmar | se traen y nunca se borran: al confirmar conservan sus datos y se les pide una clave nueva |

En el panel de Supabase, y son del dueño:

1. **"Confirm email" encendido.** Apagado, el servidor de hoy une cuentas aunque el proveedor no confirme el correo. Visto en el ensayo. El código nuevo exige la confirmación siempre.
2. **Llave de firma propia.** Importar una ES256 y rotar (sección 5). La documentación lo permite; aquí se probó con PostgREST, no con un proyecto alojado.
3. **Google y Apple:** agregar la dirección de regreso del sitio, sin quitar la de Supabase. El número de persona de Apple depende del equipo de desarrollador: no cambiar de equipo durante la mudanza.

## 4. Orden

| # | Paso | Regreso |
|---|---|---|
| 1 | **La sesión se confirma en D1, con las cuentas todavía en Supabase.** El token se revisa en el Worker (ya escrito, `salida-de-supabase.md`, sección 7) y D1 dice si la sesión sigue abierta y la cuenta activa. Quita las 2 llamadas de cada página y la de cada acción, sin mover claves. **Escrito y apagado: `sesion-en-d1.md`** | variable |
| 2 | Entrar, registrarse, cerrar y recuperar por rutas del sitio: hoy el navegador habla directo con el servidor de cuentas en 20 pantallas, componentes y ayudas. Adentro siguen usando Supabase | revertir el código |
| 3 | Aplicar la base, traer y comparar en test cada noche, sin usarla | borrarla |
| 4 | Escribir lo que falta (sección 7) y encender para cuentas de prueba | la persona vuelve a Supabase |
| 5 | **La noche en test:** detener cambios de cuenta, traer, comparar, `leads` a `1`. Una sesión que no llegó a tiempo se cambia una vez preguntando a Supabase | sección 6 |
| 6 | 14 días con Supabase recibiendo todo, y la lista de la sección 8 completa | sección 6 |

Traer se puede repetir y cortar cuando sea. Con `leads` en `1` no escribe nada, ni a medias.

**Recomendado como siguiente porción: el paso 1.** Es el que baja llamadas y el de menos riesgo.

## 5. Mientras los datos sigan en Supabase

Las reglas de la base preguntan `auth.uid()` y el nivel de la sesión, y 15 migraciones atan tablas a `auth.users`. Por eso:

- **Una cuenta nueva tiene que existir también en Supabase** antes de su perfil. Su API la acepta con el mismo `id` y el mismo hash: probado.
- **El Worker firma un pase** de dos minutos por pedido, con los mismos datos que hoy. Nunca llega al navegador.
- **El segundo factor lo exige el Worker.** La regla de la base mira `auth.mfa_factors`: un factor que esté solo en D1 no lo ve, y dejaría pasar. Por eso no se firma un pase mientras falte el código, y el factor nuevo debe copiarse a Supabase en el mismo momento.
- **El tiempo real** debe estar ya en Durable Objects: el navegador se queda sin token de Supabase.

## 6. Regresar

El navegador conserva la cookie de Supabase durante los 14 días; la nueva tiene otro nombre. Volver es apagar la variable: cada persona sigue con su sesión anterior. Para que eso sea seguro, Supabase tiene que recibir:

| Cambio | Por dónde |
|---|---|
| Cuenta nueva | su API |
| Clave cambiada | **solo SQL.** La API contesta que sí y no guarda el hash: visto en el ensayo |
| Sesión cerrada | SQL; si no, al regresar reviviría una que la persona cerró |
| Segundo factor puesto o quitado, forma de entrar agregada | SQL |
| Bloqueo, correo | su API |

Falta escribir esa función (sería la 846) y su cola: `pending_writes` sirve de modelo. Quien se registró por Google o Apple después del cambio entra otra vez por el mismo botón.

## 7. Lo que faltaba escribir

**Ya está todo escrito (sección 12).** Se conserva como lista de lo que se cubrió.

- Las rutas y las pantallas, y el contador de intentos por correo y por IP antes de revisar la clave.
- Guardar lo que decide `proveedor.ts`: enlazar, crear, y tomar una cuenta que nadie confirmó, quitándole antes clave, sesiones, segundo factor y otras formas de entrar.
- Ida y vuelta con Google y Apple en el navegador, con su comprobación de estado.
- Códigos por correo: confirmar, recuperar, cambiar de correo y entrar para dejar una reseña. Los enviados antes de la noche dejan de servir y se piden otra vez.
- Lo que administra cuentas: panel, eliminación, verificación de identidad, correos del ciclo de vida, cuenta de demostración.
- La cola de regreso (sección 6). Quitar sesiones terminadas y vencidas.
- `bcryptjs` como dependencia: 9 kB comprimidos. Una revisión tarda de 100 a 150 ms en el motor local con la Mac ocupada. El plan gratis de Workers da 10 ms por pedido: hace falta el pagado.

## 8. Probar cada forma de entrar, en test

Con cuentas de prueba y antes del cambio, después y al regresar. Cada fila, en navegador de computadora y teléfono; las marcadas con (app), también en iPhone y Android.

| Forma | Qué tiene que pasar |
|---|---|
| Sesión abierta desde antes (app) | al recargar sigue adentro; con dos pestañas también |
| Correo y clave (app) | entra; clave mala, cuenta cerrada y correo sin confirmar dicen lo de hoy |
| Google y Apple, cuenta que ya los usaba (app) | entra a la misma cuenta. Apple, también con correo oculto |
| Google con el correo de una cuenta con clave | entra a esa misma cuenta, no crea otra |
| Agregar Google a una cuenta abierta (app) | queda en "Formas de entrar"; si es de otra cuenta, lo dice |
| Registro de cliente y de profesional | código por correo, perfil creado una vez |
| Segundo factor | pide código; el mismo código no sirve dos veces; ponerlo y quitarlo |
| Administración | sin segundo factor no entra a ninguna parte del panel |
| Olvidé mi clave; cambiar clave | sale de los demás aparatos y sigue en este |
| Cambiar correo | entra con el nuevo, no con el viejo |
| Código para una reseña | entra sin clave |
| Cerrar sesión, y cerrar todas | la otra pestaña y el otro aparato quedan afuera |
| Desactivar, reactivar y eliminar la cuenta | afuera en el momento, en todos los aparatos |
| Pro y demostración | la misma sesión en los tres Workers |

## 9. Permisos probados

`tests/direct-chat/cuentas-d1.test.mjs`, 15 pruebas. Quitando una por una 21 condiciones del código, 19 hacen fallar una prueba; las otras dos son una segunda barrera de algo que ya impide otra.

| Regla | Prueba |
|---|---|
| Otra cuenta no cierra, cambia ni pasa el segundo factor de nadie | "another account cannot…" |
| Bloqueada o eliminada: nadie, en todas las entradas y al instante | "a blocked or deleted account…" |
| Dos a la vez: un cambio de clave, un uso del código; entrar con la clave vieja no sobrevive al cambio | "two at once…" |
| Lo firmado por el proveedor: firma, para quién, vigencia e intento | "Google and Apple…" |
| Mientras manda Supabase nadie entra por D1; después, traer no pisa nada | "while Supabase leads…" |
| D1 caída: nadie entra y nada queda a medias | "with D1 down…" |

## 10. Repetir el ensayo

```
node scripts/cuentas/ensayo.mjs --bcrypt=node_modules/bcryptjs
node scripts/cuentas/ensayo-vivo.mjs
```

Necesitan Docker, y el segundo, la base local. Cada uno crea y borra lo suyo (`cuentas-ensayo-*`, puertos 55990, 55992 y 55993; `cuentas-vivo-*`, 55970 y 55971). No tienen servidor de correo ni aceptan la dirección de otra base. Duran un par de minutos entre los dos.

## 11. Sin comprobar

- El proyecto alojado: su versión, sus ajustes, y si su consola deja leer el esquema `auth` completo.
- Google y Apple de verdad, navegadores y teléfonos.
- La D1 alojada, el tiempo de bcrypt en Cloudflare y el tamaño de los Workers.
- Sesiones con el formato nuevo de renovación de GoTrue: se cuentan, no se prueban.

## 12. Cómo quedó conectado (2026-12-28)

El Worker contesta las mismas direcciones y con las mismas respuestas que el servidor de cuentas de Supabase, pero desde D1. Por eso las pantallas, la cookie y las apps publicadas no cambian.

| Pieza | Dónde |
|---|---|
| **El único punto que decide** | `src/lib/cuentas/puerta.ts`: todo cliente de Supabase del repositorio se crea con `accountsFetch`. Una prueba falla si aparece uno sin ella |
| Lo que pide el navegador | `/api/cuentas/v1/*`. La administración de cuentas nunca se atiende desde afuera |
| Las cuentas | `servidor.ts` y, por tema, `fichas.ts` (sesión), `personas.ts`, `codigos.ts`, `factores.ts`, `ida.ts` (Google y Apple) |
| Tablas | `cloudflare/d1/cuentas/migrations/0001` y `0002` (numeración propia de esa base) |
| Copia de vuelta a Supabase | `espejo.ts`, `minuto.ts` y el SQL `945` |

### Qué hace

- **Sesión:** la misma cookie y el mismo tipo de token, de una hora. En D1 solo queda el HMAC de la llave de renovación. Dos pestañas a la vez siguen adentro; una llave vieja cierra la sesión.
- **Quien ya entró sigue adentro**, si Supabase ya firma con la llave ES256 que tendrá el Worker (abajo, "Los pasos del dueño", 5).
- **Mientras los datos sigan en Supabase**, cada cambio de cuenta se copia allá. Una cuenta nueva y un segundo factor nuevo no se dan por hechos hasta que Supabase los tiene; lo demás espera y se manda cada minuto. Una que falla espera cada vez más y no detiene a las otras; bloqueos y eliminaciones van primero, y desde el quinto intento sale en los registros con su número de cuenta.
- **Con D1 al mando, Supabase no acepta cambios de cuentas de nadie más:** ni altas, ni claves, correos, segundos factores o sesiones nuevas, ni por su API ni por SQL. Sí deja renovar una sesión abierta y terminar una eliminación pedida.
- **La clave de una cuenta sin confirmar** se conserva si confirma el mismo navegador que la escribió. Si es otro, se pide una nueva. Los datos escritos antes se conservan si la cuenta viene de Supabase o si ya tiene ficha, publicaciones, empleos, solicitudes o cualquier otra cosa suya. Una creada con D1 al mando y sin nada de eso empieza de nuevo, sin el nombre ni el teléfono de quien la empezó (el teléfono solo no cuenta), y nadie entra hasta que Supabase contesta cuál es el caso. Lo mismo si entra con Google o Apple. Registrarse otra vez con ese correo solo cambia los datos desde el navegador que lo empezó; desde otro llega el código y nada más.
- **Un navegador que ya entró** a una cuenta tiene sus propios topes, y lo que otros intenten no lo deja afuera. Con segundo factor, cuenta desde que pasó el código. Se reconoce con una cookie propia que no da acceso a nada (`ccr_navegador`).
- **Agregar Google o Apple** se completa cuando vuelve el navegador que lo pidió, con esa misma sesión.
- **Eliminar una cuenta:** primero se bloquea, después sale de D1 y al final de Supabase. Si algo falla, la solicitud queda pendiente y se reintenta.
- **Si D1 tarda** más de 2 segundos en decir quién manda, o 5 en lo demás, la respuesta es "no disponible": nadie entra, a nadie se le cierra la sesión y no se le pregunta a Supabase en su lugar.
- **Topes**, por navegador o red (IPv6 se cuenta por /64) y para todos juntos:

| Qué | Tope |
|---|---|
| Clave | 10 cada 15 min por red y cuenta; 200 cada 15 min por red; 100 por hora por cuenta |
| Correos | 1 por minuto, 5 por hora y 10 por día por red y correo; 60 por hora por red; 20 por día por correo |
| Entre todos, claves por hora | 3 000 para las primeras 10 de cada red, 3 000 para el resto y 3 000 aparte para las primeras 10 de cada cuenta en un navegador conocido o con la sesión abierta |
| Entre todos, correos por día | 800 para los primeros 5 de cada red, 700 para el resto y 500 aparte para los primeros 5 de cada cuenta en un navegador conocido |
| Código por correo | 10 intentos y una hora. Recuperar y cambiar de correo, solo por enlace |
| Segundo factor | 8 cada 5 min y 30 por hora |

- **Los topes entre todos van por partes:** quien no cabe en la suya pasa a la siguiente, así que quien pide mucho solo gasta la parte de los que piden mucho. Aquí una red IPv6 es un /48. Crear cuenta y cambiar la clave gastan del mismo total: 9 000 por hora es lo más que se revisa. El sitio no tiene verificación humana (tipo captcha); si se agrega una, va antes de estos topes.
- **Más estricto que hoy:** cambiar de correo se confirma desde los dos; un código de segundo factor sirve una vez; hay topes por cuenta además de por IP; Google y Apple exigen PKCE; quien toma una cuenta que nadie confirmó deja sin efecto la clave anterior.

### Los pasos del dueño

Son **cuatro ratos en páginas web y uno en la Mac**, una sola vez para test. Se pueden hacer cualquier día: **nada cambia en el sitio** hasta que se encienda después. Nadie debe pedirle que pegue una clave en un chat, un correo o un documento: cada una se copia de su página y va directo al llavero de la Mac.

Antes, un agente deja listas dos cosas: la base creada (paso 1 de abajo) y la línea del paso 5 con sus datos públicos ya puestos.

**1. Preparar (Mac).** Abrir Terminal en la carpeta del repositorio y pegar:

```
node scripts/cuentas/llaves.mjs crear
```

Tiene que decir `created: pepper, vault, sign`.

**2. Google** (console.cloud.google.com, *APIs y servicios*, *Credenciales*).

1. Abrir el cliente web que usa ContrataCR.
2. En "URIs de redireccionamiento autorizados", **agregar** `https://test.contratacr.com/api/cuentas/v1/callback`. No borrar las que ya están. Guardar.
3. Copiar el "Secreto del cliente". Si Google ya no lo muestra, crear otro con "Agregar secreto", sin borrar el anterior.
4. En Terminal: `pbpaste | node scripts/cuentas/llaves.mjs guardar google`. Dice `kept: google`.

**3. Apple** (developer.apple.com, *Certificates, Identifiers & Profiles*).

1. *Identifiers*, *Services IDs*, el de ContrataCR, *Sign in with Apple*, *Configure*. En *Domains and Subdomains*, agregar `test.contratacr.com` si no está. En *Return URLs*, **agregar** `https://test.contratacr.com/api/cuentas/v1/callback`, sin borrar la que está. Guardar.
2. Buscar el archivo `.p8` de la llave de "Sign in with Apple". Apple lo deja bajar una sola vez: si no aparece, en *Keys* crear una nueva con "Sign in with Apple", bajarla y anotar su *Key ID*. No borrar la anterior.
3. En Terminal, escribir `node scripts/cuentas/llaves.mjs guardar apple < ` (con el espacio al final), arrastrar el archivo a la ventana y Enter. Dice `kept: apple`.

**4. Resend** (resend.com, *API Keys*).

1. *Create API Key*, con permiso *Sending access*. Copiarla.
2. En Terminal: `pbpaste | node scripts/cuentas/llaves.mjs guardar resend`. Dice `kept: resend`.

**5. Supabase** (supabase.com, proyecto de **test**, *Settings*, *JWT Keys*), y al final la Mac.

1. En Terminal: `node scripts/cuentas/llaves.mjs firma | pbcopy`. No muestra nada: la llave quedó copiada.
2. En la página, crear una llave en espera (*standby*), tipo **ES256**, con la opción de **importar** una existente, y pegar.
3. Pulsar **Rotate keys**, para que la nueva sea la que firma. **No revocar** la anterior.
4. En Terminal, `pbcopy < /dev/null`, y después la línea que dejó lista el agente. Tiene que decir `ok` tres veces:

```
node scripts/cuentas/llaves.mjs poner --google=<id web> --ios=<id iOS> --apple=<services id> --key=<Key ID de Apple>
```

Avisar que terminó y a qué hora se rotó. Después solo falta **decir sí a la hora del cambio** y **probar en su teléfono**, con la tabla de la sección 8.

**Lo que ya no hace falta que haga:** pagar el plan de Workers (el sitio ya pasa del tamaño que acepta el gratis, así que tiene que ser el pagado; quien despliega lo confirma en el panel); revisar "Confirm email" (un agente lo lee sin entrar al panel, paso 2); y poner el secreto Worker por Worker (lo hace `poner`).

### Encender en test, completo

**Sin ejecutar todavía.** Desde la carpeta del repositorio. Nada de esto muestra una clave. **"Agente"** es lo que puede hacer un agente con permiso para test; los pasos del dueño crean o guardan claves. En los comandos, `C` es `-c cloudflare/d1/cuentas/wrangler.jsonc`:

```
C=(-c cloudflare/d1/cuentas/wrangler.jsonc)
estado() { npx wrangler d1 execute contratacr-cuentas-test --remote $C --command "select k,v from account_state order by k"; }
```

**1. Crear la base** (agente). Poner el id que devuelve el primer comando en `cloudflare/d1/cuentas/wrangler.jsonc`, en lugar del que empieza con ceros, y guardarlo con un commit. `estado` tiene que decir `complete` 0 y `leads` 0.

```
npx wrangler d1 create contratacr-cuentas-test
npx wrangler d1 migrations apply contratacr-cuentas-test --remote $C
estado
```

**2. Lo que se puede leer sin entrar a ningún panel** (agente). Las dos direcciones son públicas; la primera pide la llave `anon`, que también lo es.

```
curl -s https://<proyecto de test>.supabase.co/auth/v1/settings -H "apikey: <anon>"
curl -s https://<proyecto de test>.supabase.co/auth/v1/.well-known/jwks.json
```

- `mailer_autoconfirm` tiene que ser `false`: es "Confirm email" encendido. Si es `true`, detenerse y pedirle al dueño que lo encienda.
- `external` tiene que tener `google` y `apple` en `true`.
- Dejar escrita la línea de `poner`: los ids de Google (web y iOS) y el *services id* salen de la configuración pública de la app y del sitio. `--app` y `--team` ya vienen puestos.

**3. Los pasos del dueño** (arriba), los cinco.

**4. Comprobar la llave que firma** (agente). La segunda dirección del paso 2 tiene que mostrar la llave nueva, con el `kid` que dice `node scripts/cuentas/llaves.mjs revisar <opciones>` (no muestra valores). Si Supabase le puso otro, el dueño repite `poner` con `--kid=<ese>`. Entrar y recargar en test: todo sigue igual.

**5. Esperar.** El paso 9 va más de una hora después de rotar, cuando ya venció todo token firmado con la llave anterior. No revocarla hasta terminar.

**6. SQL y código** (agente). Acción "Supabase migrations" con `test`, primero con `dry_run` y leer la lista: tiene que estar la 945. Después sin `dry_run`. Si el proyecto no deja escribir las tablas de cuentas, la 945 se detiene sola y no cambia nada: no seguir. Luego agregar `ACCOUNTS_D1=1` al final de `D1_SWITCHES` (GitHub, *Environments* → `test`), sin quitar lo que ya dice, y desplegar. El registro dice `accounts in D1: bound` tres veces, una por Worker.

Supabase sigue mandando. Probar entrar, registrarse y cerrar sesión, y dejarlo unos días: las pestañas viejas hablan directo con Supabase.

**7. Revisar** (agente), en el editor SQL del proyecto de test. La consulta sale de `node -e 'import("./src/lib/cuentas/traer.ts").then(m=>console.log(m.REVIEW_SQL))'` y solo da cantidades (sección 3). Con todas resueltas, abrir las puertas; `guard` no se toca a mano:

```
update public.accounts_door set until='infinity' where k='apply';
update public.accounts_door set until=now()+interval '1 hour' where k='export';
```

**8. Traer sin cambiar nada** (agente). Esperar dos minutos y mirar `last`: `ok:true`, `different` vacío y las cantidades de cada tabla. `ask` ya no está.

```
npx wrangler d1 execute contratacr-cuentas-test --remote $C --command "insert or replace into account_state values('ask','bring')"
estado
```

**9. Pasar el mando** (agente, con el sí del dueño), a una hora sin gente y con la puerta `export` abierta (repetir su línea del paso 7 si pasó la hora):

```
npx wrangler d1 execute contratacr-cuentas-test --remote $C --command "insert or replace into account_state values('ask','lead')"
estado
```

A los dos minutos: `leads` 1, `guard` 1, `last` con `ok:true` y `leads:true`, y sin `settling`, `busy` ni `ask`. Con `ok:false`, sigue mandando Supabase y `last` dice por qué. Si sale bien, cerrar `export`: `update public.accounts_door set until='-infinity' where k='export';`

**10. Probar** (dueño y equipo): la tabla de la sección 8, en computadora, iPhone y Android, y las líneas de `docs/testing-notes.md`. Mirar los tres días siguientes:

| Qué | Bien |
|---|---|
| `select count(*) from person_changes where done<v` en D1 | 0, o baja en unos minutos |
| `select max(tries) from person_changes where done<v` | menos de 5 |
| Registros de los Workers, `[cuentas]` | sin `unavailable` ni `cannot be copied` seguidos |
| Tiempo de procesador al entrar con clave | cerca de 76 ms |

**11. Regresar**, en cualquier momento y sin desplegar:

| Caso | Qué se hace | Qué se revisa |
|---|---|---|
| Normal | en D1, `insert or replace into account_state values('ask','back')` | `leads` 0, `guard` 0 y `last` con `ok:true`. Entrar, registrarse y cambiar la clave, ya en Supabase |
| No termina: sigue en `leads` 1 | mirar `person_changes` con `done<v` y arreglar esas cuentas; `ask` queda puesto y se intenta cada minuto | lo mismo |
| Emergencia | en D1, `update account_state set v='0' where k='leads'` | al minuto siguiente `guard` 0. Lo que no se había copiado se pierde |
| D1 no contesta | quitar `ACCOUNTS_D1=1` de `D1_SWITCHES` y desplegar; en Supabase, `select public.accounts_guard(false);` | entrar y registrarse. Lo que no se había copiado se pierde. Antes de volver a poner el interruptor, dejar `leads` en 0 |
| Dejarlo apagado del todo | después de regresar: quitar `ACCOUNTS_D1=1`, desplegar, y si no se va a repetir, `docs/infra/rollback/945_accounts_from_d1.sql` | la llave de firma puede quedarse como está |

No se borran la base ni el llavero hasta estar seguros.

### Cómo funciona el cambio

`lead` hace todo el cambio en el siguiente minuto: trae, cierra las cuentas de Supabase, trae y compara otra vez, comprueba que siguen cerradas, pone a D1 al mando y vuelve a comparar. Hasta que esa última comparación da igual, D1 no atiende a nadie; si no da igual o no se puede hacer, Supabase vuelve a mandar solo y sin pérdida. El resultado queda en `last`, solo con cantidades: con `ok:false`, corregir y pedir `lead` otra vez.

Trabaja un solo minuto a la vez: `busy` en `account_state` dice quién y hasta cuándo (2 minutos, y se renueva en cada paso). Lo que quedó sin copiar de una vez anterior no cuenta: al traer, D1 queda como Supabase. Otro que llegue contesta `busy` y no toca nada; si uno se corta, el siguiente sigue cuando vence. No se escribe a mano. Dura segundos, y mientras tanto no se puede entrar ni registrarse; mejor a una hora sin gente.

**Regresar:** `insert or replace into account_state values('ask','back')`. En el siguiente minuto, cuando Supabase tiene todo, abre sus cuentas y le devuelve el mando; un navegador abierto tarda hasta 30 segundos.

**De emergencia**, sin esperar la cola: `update account_state set v='0' where k='leads'`. Las sesiones se renuevan enseguida; entrar y registrarse, cuando el minuto siguiente abra Supabase. Lo que no se había copiado se pierde.

### Cuánto procesador pide una clave

Medido en workerd local, bcrypt de costo 10: **76 ms** por revisión.

| Plan de Workers | Límite por pedido | ¿Cabe? |
|---|---|---|
| Gratis | 10 ms | no, faltaría casi 8 veces |
| Pagado (5 dólares) | 30 s | sí |

Solo lo piden entrar con clave, registrarse y cambiar la clave. Renovar o leer la sesión no.

### Pruebas

| Prueba | Qué cubre |
|---|---|
| `tests/direct-chat/cuentas-vivas.test.mjs` (47) | cada forma de entrar y de salir, los intentos que deben fallar, separación entre cuentas, topes, D1 caída, y que los registros no lleven claves, códigos, tokens ni correos |
| `scripts/cuentas/ensayo-vivo.mjs` | copia de la base local con sus reglas reales, el servidor de cuentas de Supabase y D1: ida, lo que Supabase rechaza mientras tanto, clave, segundo factor, Google y Apple simulados, código por correo, recuperar la clave, eliminar una cuenta, regreso e ida otra vez |
| `tests/direct-chat/cuentas-llaves.test.mjs` (2) | guardar y poner las claves, con un llavero y un `wrangler` de mentira: nada se imprime, nada se envía a medias |

**Corrido completo el 2026-12-30** con el código de ese día. `ensayo.mjs`: 313 personas inventadas, 0 diferencias, y la misma respuesta que el servidor de hoy en 152 intentos de entrar. `ensayo-vivo.mjs`: las cuentas de la base local, ida, regreso e ida otra vez; todo pasó. Se corrigió el propio ensayo, que se detenía si la base local ya tenía la 945.

### Lo que sigue en Supabase o tiene límite

- El 945 y la copia, hasta que los datos salgan. Las funciones SQL y los guiones de mantenimiento que leen `auth.*` (`verify-native-social-linking`, `seed-cuentas-manuales`, demostración de Pro).
- Los códigos pedidos antes del cambio dejan de servir: se piden otra vez.
- Mientras manda D1, los guiones que crean o cambian cuentas directo en Supabase fallan.
- Una pestaña de antes del cambio que siga abierta renueva en Supabase; al recargar puede tener que entrar otra vez. Por eso el paso 6 espera unos días.
- En un navegador nuevo, mientras alguien intenta muchas claves o pide muchos correos de una cuenta, su dueño puede tener que esperar.
- Si se vacía la base de D1, vaciar también `public.accounts_from_d1`.
- Sin llave de Resend en `ACCOUNTS_KEYS` no enciende: el otro servicio guarda una copia de lo que envía.
- Si D1 no contesta, nadie entra ni sale: las pantallas dicen que se intente otra vez.

### Sin comprobar

Google y Apple de verdad, navegadores y teléfonos, la D1 y el procesador alojados, importar la llave en el proyecto alojado, y correos reales.
