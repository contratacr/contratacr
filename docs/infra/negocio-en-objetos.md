# Administrar mi negocio en objetos de Cloudflare

Fecha: 2026-12-28. **Apagado y sin conectar:** ninguna ruta lo llama, ningún flujo lo despliega y no hay nada creado en Cloudflare.

## 1. Qué es

Un Durable Object con SQLite por negocio, en un Worker propio (`cloudflare-worker-negocio.js`, `wrangler.negocio.jsonc`) sin dirección pública: solo lo alcanza el enlace `NEGOCIO`. El código está en `src/lib/pro/core/`.

| Archivo | Qué hace |
|---|---|
| `core.ts` | La única entrada de una persona, `ask`: quién es, qué puede, si ya se hizo, hacerlo |
| `permissions.ts` | La matriz de roles, igual a `pro_team_route_authorize` |
| `commands.ts`, `team.ts` | Los comandos. Cada uno dice con qué ruta de hoy se juzga; sin eso no compila |
| `migrations.ts`, `store.ts` | Tablas por versiones y acceso a ellas |
| `session.ts`, `session-today.ts` | Quién pregunta. **Lo único que se cambia cuando se muden las cuentas** es `session-today.ts` |
| `client.ts` | Cómo llega una ruta, con el interruptor `PRO_NEGOCIO_DO` |

## 2. Reglas

- **Un comando es todo o nada** (`transactionSync`), con una sola hora para todo. La única pausa es antes de leer.
- **La llave (`id`) evita repetir:** la misma persona con la misma llave recibe la misma respuesta con `replayed`; con otros datos, `22023`. El permiso se revisa antes que la llave: quien salió del equipo no recupera una respuesta vieja.
- **El permiso se decide adentro, en cada pedido.** Las cuentas (suspendida, cerrada, Pro vigente) llegan leídas para ese pedido y valen un minuto; el equipo está en el objeto. Falta un dato: no pasa.
- **Solo la persona dueña abre un negocio.** Preguntar por uno que no existe no deja nada.
- **Dinero en céntimos enteros.** Las tablas rechazan decimales, aplicar más de lo pagado o de lo cobrado, y cambiar un monto escrito.
- **Una versión de tablas publicada no se cambia;** la siguiente solo agrega, para poder volver a un Worker anterior.
- **El registro** dice comando, resultado y filas leídas y escritas. Ni persona, ni negocio, ni texto.
- **`outbox`:** lo que el índice de afuera tiene que saber (quién trabaja aquí, qué códigos esperan) se escribe con el cambio y se entrega después.
- **Cuenta eliminada:** `accountDeleted`. Si es la dueña, se borra todo y por una hora un pedido viejo no lo vuelve a abrir.

## 3. Pruebas

`node --test tests/pro-core/*.test.mjs`. Sin red: Postgres en memoria con las migraciones reales y el Worker real en `workerd`.

- `base.test.mjs`: versiones, repetidos, simultáneos, cortados a la mitad, reloj, registro, borrado, interruptor.
- `equipo.test.mjs`: las mismas secuencias a los dos lados; después de cada comando compara respuesta, error y filas. Al final, errores puestos adrede que el comparador tiene que notar.
- `permisos.test.mjs`: todas las rutas de `/api/pro` por método y por tipo de persona, contra `pro_team_route_authorize`; y cada comando pedido por quien no puede. Un comando nuevo entra solo.

Para otra porción: un archivo como `_equipo.mjs` con la función de hoy de cada comando y las filas de los dos lados.

## 4. Diferencias con la base

Queridas, y descritas en el comparador:

| | Base | Objeto |
|---|---|---|
| Quién hizo un cambio de equipo, si administra otra persona | anota a la dueña | anota a esa persona |
| Nota de actividad de quien trabaja en un negocio ajeno | también si el cambio falló o era repetido, y no en roles propios ni permisos por módulo | solo si algo cambió, y en todos |
| Pro vencido | la dueña todavía cambia roles o quita gente | nada, hasta que vuelva a estar vigente |
| Texto de la invitación | comillas angulares y "empresa" | comillas rectas y "negocio" |
| Orden por nombre | el de la base | alfabético en español |
| Llave de un cambio | una por módulo | una por persona para todo |

Pendiente: al salir alguien, la base también cancela invitaciones hechas al correo de su cuenta si es distinto del correo con que entró. El objeto solo conoce ese otro correo cuando la persona sale por sí misma. Los permisos por proyecto (929) llegan con los proyectos.

## 5. Lo que falta para encenderlo

Nada de esto está hecho:

1. **Flujo de despliegue:** publicar este Worker antes que los otros y poner el enlace `NEGOCIO` y `PRO_NEGOCIO_DO=1` en main, Pro y aux, con un script como `messages-binding.mjs`.
2. **`src/middleware.ts`** (por `workspace-gate.ts` y `request-gate.ts`): con el interruptor, preguntar `team.authorize` al objeto en vez de `pro_team_route_authorize`.
3. **Índice en D1:** persona a negocios y código de invitación a negocio, llenado desde `outbox`. Sin él no se sabe a qué objeto llevar un código.
4. **Eliminar cuenta:** llamar `accountDeleted` en su negocio y en cada uno donde trabaja.
5. **Rutas:** cada una llama `askCore` cuando está encendido. Sin respuesta dice que no se pudo; no regresa a Supabase.
