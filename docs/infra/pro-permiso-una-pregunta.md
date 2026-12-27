# El permiso de Pro en una sola pregunta

Fecha: 2026-12-26. Porción 1 de `pro-en-supabase.md`. **Apagado por defecto**, y nada aplicado en test ni en producción. No entra en la unión del 2026-12-26. Una migración de Supabase (`851`), sin D1.

## 1. Qué cambia

Cada pedido a `/api/pro` confirma la sesión y después le hace a la base, una por una, las preguntas sobre la cuenta: el perfil (rol, cuenta cerrada, si ofrece servicios), si el negocio está suspendido, la membresía de Pro, otra vez el perfil para confirmar a alguien del equipo y, en las rutas de un módulo, si la edición lo incluye.

Encendido, esas preguntas son **una**: `pro_request_permission(cuenta, módulo)` contesta las mismas filas juntas. **La función no decide nada.** Cada regla la sigue decidiendo el mismo código de antes (`proApiAccess`, `proModuleAccess`, `proActor`, la comprobación del equipo), sobre esa respuesta. Por eso la decisión no puede cambiar: solo cambia de dónde salen los datos.

Lo que **no** cambia, a propósito:

| Qué | Por qué |
|---|---|
| La sesión | Pro pregunta siempre al servidor de cuentas (`sesion-en-d1.md`, sección 3) |
| El segundo factor del equipo | es de la sesión, no de la base: el factor verificado y que se pasó en esta sesión se leen del servidor de cuentas y del token firmado, igual que hoy |
| El rol en el negocio de otra persona y los permisos por sección | los decide `pro_team_route_authorize` en el middleware, antes de llegar a la ruta. Sigue siendo su propia pregunta |
| La puerta "solo equipo" del middleware (`PRO_ACCESS=admins`) | igual: contesta 404 antes de todo |
| Las páginas (`requirePro`) | no son `/api/pro` |
| El límite de uso | es la porción 2 |

**La cuenta sale siempre de la sesión verificada.** Ninguna ruta le pasa una cuenta a la pregunta: la pide la puerta, con la persona que confirmó el servidor de cuentas, o con el dueño que el middleware firmó para quien trabaja en su negocio (como hoy). Una prueba revisa las 288 rutas.

**No se guarda nada entre pedidos.** Cada pedido pregunta de nuevo.

## 2. Antes y después

Preguntas a la base por el permiso, en un pedido, medidas con las puertas reales (`PERMISSION_COUNT=1 node --test tests/direct-chat/pro-permiso-una-pregunta.test.mjs`). Las llamadas al servidor de cuentas (1, o 2 para el equipo) son las mismas antes y después.

| Puerta | Quién | Hoy | Encendido |
|---|---|---|---|
| `proApiAccess` (40 archivos de rutas) | dueño, o cualquiera que no sea del equipo | 3 | 1 |
| `proApiAccess` | equipo | 3 | 1 |
| `proModuleAccess` (rutas de un módulo) | cualquiera | 4 | 1 |
| `proActor` y su copia en cada ruta (215 archivos) | quien no es del equipo | 1 | 1 |
| `proActor` y su copia | equipo | 2 | 1 |

Y contado en el código, en los 500 métodos (`node scripts/pro/count-supabase.mjs --permission`, y con `--one-question`):

| | Hoy | Encendido |
|---|---|---|
| Preguntas del permiso escritas, de las que hace siempre a todas | 533 a 1 084 | 468 a 485 |
| Métodos que hacen 1 | 0 | 437 |
| Métodos que hacen de 1 a 2 | 364 | 17 |
| Métodos que hacen de 2 a 4 | 97 | 7 (exactamente 2) |
| Métodos sin ninguna pregunta del permiso a la base | 38 | 39 |

**Lo que esto quiere decir hoy:** en producción y en test solo entra el equipo. Para el equipo cada pedido baja de 3 a 1 en unas rutas y de 2 a 1 en las demás, más la pregunta del middleware, que se queda. El día que Pro se abra, un dueño baja de 3 a 1 en las rutas de `proApiAccess` y **no baja** en las de `proActor`, donde ya era 1.

`pro-en-supabase.md` decía "3 o 4 consultas en el permiso" y "quita 2 a 3 de cada 4 a 5". Esa cuenta sumaba las llamadas de sesión, que no se tocan. A la base eran de 1 a 4, y quedan en 1.

## 3. En el código

| | |
|---|---|
| Migración | `851_pro_permission_one_question.sql`: la función y su interruptor. Solo objetos nuevos; reversa en `docs/infra/rollback/` |
| Variable | `PRO_PERMISSION_ONE_QUESTION=1`, variable del ambiente en GitHub (llega al Worker con el enlace de la base `datos`, como `CHAT_LEAN_REREAD`) |
| Interruptor sin desplegar | `pro_permission_state`, `k='scope'`: `off` (como nace) o `all`. Apagado, la función contesta solo eso |
| Servidor | `src/lib/pro/permission.ts`; lo usan `api-access.ts`, `api-access-module.ts`, `route-common.ts` y las 57 rutas que traían su propia copia de `proActor` |
| Equipo | `getApiAdminKnown` en `src/lib/auth/admin-known.ts`: la misma comprobación, sin volver a leer el perfil que se acaba de leer. `admin.ts` no se tocó (una prueba lo carga solo); las preguntas sobre la sesión están copiadas palabra por palabra, y una prueba compara las dos |

**Ante cualquier duda, el camino de hoy.** La respuesta se usa solo si es exactamente la esperada y habla de la cuenta por la que se preguntó. Con la variable apagada, el interruptor apagado, la función ausente, un error, una respuesta que no es JSON, un campo de más o de menos, o un tipo que no es: se hacen las preguntas de siempre, y decide lo de siempre. La función solo la puede llamar el servidor (`service_role`); corre con los permisos de quien pregunta, no escribe nada y no usa `40001`.

Quien trabaja en el negocio de otra persona: se pregunta por el dueño, como hoy. Si ese dueño es del equipo, a la **persona** se la comprueba aparte y como siempre: nunca se toma del dueño.

## 4. Es la misma decisión

**Por puerta** (`pro-permiso-una-pregunta.test.mjs`, Postgres en memoria con el SQL real de la 851): 20 personas y nadie, por 10 formas de pedir, por los dos modos de acceso (`all` y `admins`): 420 comparaciones. Para cada una, la respuesta con la pregunta única es idéntica a la de hoy (mismo código, mismo texto, o la misma cuenta y el mismo "es del equipo"), y nada cambió en la base.

Personas: dueño; dueño con membresía que vence; quien ofrece servicios con cuenta de cliente; sin Pro; membresía apagada; vencida; cliente; cliente con membresía; cuenta cerrada; negocio suspendido; equipo; equipo sin pasar el segundo factor; equipo sin factor; equipo con factor sin verificar; equipo con la cuenta cerrada; equipo con negocio suspendido; equipo con membresía y sin segundo factor; alguien con segundo factor propio que no es del equipo; sesión sin perfil; sesión cerrada; nadie.

**Por ruta, con todas las migraciones** (`scripts/pro/verify-pro-permission-routes-local.mjs`, Postgres 15 local con las 502 migraciones reales y PostgREST): el middleware real y el manejador real de **los 500 métodos de las 288 rutas**, para 20 personas, en los dos modos. Son 20 000 comparaciones, cada una servida como hoy y con la pregunta única.

Personas: dueño; cada rol del equipo del negocio (administración, gerencia, miembro, solo lectura); ex miembro; invitado sin aceptar; miembro con la cuenta cerrada; cliente; cliente con una cita en el negocio; cuenta cerrada; negocio suspendido; sin Pro; membresía vencida; equipo del sitio; equipo del sitio sin segundo factor; otra empresa; otra empresa con la marca del primer negocio; miembro de un negocio suspendido; nadie.

| | |
|---|---|
| Comparaciones | 20 000 |
| **Diferencias** | **0** |
| Negadas por el permiso (401, 403, 404) | 13 208 |
| Negadas que escribieron algo solo con la pregunta única | 0 |
| Métodos en los que se llegó a hacer la pregunta única | 443 de 500 |
| De pagos / equipo / archivos / exportaciones | 77 / 10 / 43 / 16 |

Los 57 métodos restantes no llegaron a hacerla con un pedido sin datos, y contestan igual en las dos corridas. Son de tres clases: los que no preguntan por ninguna cuenta (enlaces públicos de licitación, orden de compra, pago, sitio y formulario; avisos firmados; bajas de correo; el regreso de una conexión); las tres rutas de `team-roles`, que resuelven la membresía por su cuenta y no se tocaron; y las que revisan lo que reciben antes que la cuenta (impresiones, cotizaciones privadas, presupuesto de un trabajo, anuncios del directorio), donde un pedido sin datos válidos contesta 400 a cualquiera. Las de esa última clase pasan por la misma puerta, que sí está comparada arriba; no se contó cuántas son de cada clase.

### Lo que se vio y no es de este cambio

Anotado aparte, porque pasa **igual hoy**:

- **Un pedido negado puede dejar una nota.** A alguien del equipo de un negocio a quien el middleware le autoriza una escritura por su rol, y a quien después la ruta le contesta 403, le queda escrito algo en ese pedido (el middleware anota la actividad del equipo al autorizar). Pasa en 28 métodos, para administración, gerencia o miembro. No se identificó tabla por tabla.
- **El aviso de firma electrónica** (`integrations/webhooks/esign`) escribe aunque conteste que no, para cualquiera.

Ninguna de las dos cambió, y la prueba falla si la pregunta única escribe donde hoy no se escribe.

## 5. Un cambio vale en el pedido siguiente

Prueba "nothing is remembered": con la pregunta encendida, se apaga la membresía, se borra, vence hace un segundo, se suspende el negocio, se cierra la cuenta, deja de ofrecer servicios, se le quita un módulo, se borra la cuenta, se le quita el rol del equipo, se le quita el segundo factor, se cierra la sesión. Cada cambio se ve **en el pedido siguiente**, y devolverlo también. Apagar el interruptor vale desde el pedido siguiente.

Sacar a alguien del equipo de un negocio lo decide el middleware, como hoy, también en el pedido siguiente: en la corrida por rutas el ex miembro y el invitado sin aceptar quedan como una cuenta cualquiera.

## 6. Cada condición tiene su prueba

Se quitaron una por una 62 condiciones: 22 del SQL, 22 de `permission.ts`, 6 de las puertas y 12 de la comprobación del equipo. **61 hacen fallar una prueba.** La que no, es una segunda barrera: la función busca la fila `scope`, y la tabla ya no admite otra. Una de las 61 (volver a preguntar por la sesión cuando la primera respuesta tarda) solo la detecta la comparación palabra por palabra con `admin.ts`, no una prueba de comportamiento.

La primera pasada dejó 15 sin detectar: una parte de la prueba corría con el interruptor apagado sin querer, y no probaba nada. Se corrigió, y se agregaron las comprobaciones que faltaban.

## 7. Encender y regresar

1. Desplegar el código. Sin la variable no cambia nada, y sin la función tampoco.
2. Aplicar la `851` (necesita 001, 068, 292 y 310). Si termina en "lock timeout" no aplicó nada: repetirla. Nace apagada.
3. `PRO_PERMISSION_ONE_QUESTION=1` y desplegar. Todavía contesta como hoy, con una pregunta más por pedido (la que dice "apagado").
4. `update public.pro_permission_state set v='all' where k='scope';`

**Regresar, al instante y sin desplegar:**

```sql
update public.pro_permission_state set v='off' where k='scope';
```

Vale desde el pedido siguiente. Para quitarlo del todo: la variable en `0`, desplegar, y `docs/infra/rollback/851_pro_permission_one_question.sql`. La reversa se puede correr en cualquier momento: sin la función cada pedido pregunta como antes.

No conviene dejar el paso 3 sin el 4 mucho tiempo: es un pedido más a la base por cada pedido a Pro.

## 8. Medido en cinco pantallas (2026-12-27)

`node scripts/pro/measure-pro-requests-local.mjs`, con el middleware y las rutas reales sobre una base local, y los parámetros que manda cada pantalla al abrir. No hay datos de uso de Pro: las cinco se eligieron por peso y por ser las del día a día. Cada número es una llamada a Supabase: al servidor de cuentas, por el permiso, y por los datos.

| Pantalla (pedidos al abrir) | Administrador del sitio: hoy | con la 851 | con la 927 | Dueño, hoy → 927 | Miembro, hoy → 927 |
|---|---:|---:|---:|---:|---:|
| Resumen de un trabajo (16) | 102 | 85 | **53** | 71 → 53 | 87 → 53 |
| Facturación (5) | 36 | 26 | **16** | 31 → 16 | 36 → 16 |
| Solicitudes (6) | 37 | 31 | **19** | 25 → 19 | 31 → 19 |
| Citas (6) | 42 | 32 | **20** | 34 → 20 | 40 → 20 |
| Tareas (5) | 30 | 25 | **15** | 20 → 15 | 25 → 15 |
| Dos cambios: una tarea y una nota | 12 | 10 | **6** | 8 → 6 | 10 → 6 |
| **Total** | **259** | **209** | **129** | 189 → 129 | 229 → 129 |

Hoy solo entran administradores: vale la primera parte. "Dueño" y "miembro" son con Pro abierto. Queda un pedido al servidor de cuentas, una pregunta por el permiso, y los datos. Una escritura suma el límite de uso (no contado aquí; su paso a Durable Objects está listo y apagado).

## 9. Todo lo del pedido en una sola pregunta (927)

La 851 juntó lo que pregunta la **ruta**. Faltaba lo que pregunta antes el **middleware**: si es del equipo del sitio, si le falta el segundo paso y su rol en el negocio de otra persona. Con la 927 (`pro_request_gate`) el middleware hace una pregunta por todo, y la ruta usa esa respuesta.

- **Se pregunta en cada pedido.** Nada se guarda de uno a otro: quitar a un miembro, deshabilitar una cuenta o vencer un permiso vale en el siguiente.
- **Decide el mismo código.** Cada comprobación recibe la respuesta en lugar de ir por ella. Las reglas en SQL son las funciones que ya había.
- **La identidad** se sigue confirmando en vivo con el servidor de cuentas, una vez por pedido y no dos.
- **De un paso al otro** la respuesta va en un encabezado que el middleware borra de todo pedido que entra. Va firmado, vale 10 segundos, sirve una vez y solo para la cuenta que la ruta confirmó.
- **La nota del equipo** (qué hizo cada miembro) se escribe igual que hoy. Si la respuesta se pierde en el camino, el pedido se rechaza con 503, como hoy cuando falla esa pregunta: volver a preguntar la escribiría dos veces.
- **Sin respuesta** (apagado, sin la función, con error), se pregunta como antes.

**Comprobado en local:** 288 rutas y 500 métodos, con 20 personas y los dos modos de acceso: 20 000 comparaciones con las respuestas de hoy, 0 diferencias, nada escrito al rechazar y las mismas notas. Entre ellas: dueño, los roles del equipo, miembro retirado, invitado, otra cuenta, cuentas deshabilitadas y suspendidas, y administrador sin el segundo paso. Además, `tests/direct-chat/pro-permiso-en-el-middleware.test.mjs`.

**Encender**

1. Desplegar el código. Sin la variable no cambia nada.
2. Aplicar la `927`, después de la `404` y la `851`. No enciende nada. Si termina en "lock timeout", repetirla.
3. `PRO_PERMISSION_ONE_QUESTION=1` y `PRO_PERMISSION_GATE=1`, y desplegar.
4. `update public.pro_permission_state set v='gate' where k='scope';`. `gate` incluye lo de `all`.

**Regresar, desde el pedido siguiente y sin desplegar:** `v='all'` deja solo la 851; `v='off'` apaga las dos. Después, `PRO_PERMISSION_GATE=0` y desplegar: con la variable en 1 y otro valor, cada pedido hace una pregunta de más. Para quitarlo del todo, `docs/infra/rollback/927_pro_request_gate.sql`, antes que la de la 851.

"Mi negocio" sigue visible solo para administradores: esto no toca quién entra.

**La cabecera del trabajo, una sola vez (2026-12-27).** La pedían la línea del título, el resumen, el paso siguiente, los pasos y la columna del lado: 3 veces en un trabajo con fechas y 5 en uno sin ellas. Ahora la comparten (`src/lib/pro/work-facts.ts`): 1 al abrir, 1 al volver a la pestaña y 1 después de guardar. Comparten solo un pedido que todavía no salió, así que nadie recibe algo anterior a su pregunta, y lo leído antes de guardar nunca tapa lo leído después. Mientras se vuelve a leer queda lo que hay en pantalla. Es código del navegador, sin interruptor. En la tabla de arriba, el Resumen baja 2 pedidos: de 53 llamadas a unas 47.

## 10. Sin comprobar

- El Supabase alojado: tiempos reales, y que la función y la tabla queden con los permisos esperados allí. Aquí se vio en Postgres 15 con PostgREST y en un Postgres en memoria.
- Cuánto tarda la pregunta única frente a las tres de hoy. Las de hoy salen dos a la vez; la nueva es una sola ida, pero no se midió el tiempo.
- El Worker compilado y que la variable llegue a los tres.
- La 927 alojada, y su tiempo frente a las preguntas que reemplaza.
- Un navegador: no se abrió ninguna pantalla de Pro. Se sirvieron las rutas con pedidos armados en la prueba.
- Los métodos que revisan lo que reciben antes que la cuenta (parte de los 57 de la sección 4), con datos válidos: pasan por la misma puerta, pero no se sirvieron hasta ella.
- El cliente vinculado, más allá de tener una cita en el negocio: no se armó un trabajo completo con su cliente.
- `tests/e2e/pro-server.spec.ts`, que arma la puerta con sus propios dobles: no se corrió Playwright. Sus mismas comprobaciones se repitieron en Node sobre el mismo paquete y pasan.
- Las rutas fuera de `/api/pro` que usan la misma puerta (`/api/quotes`, las herramientas del asistente): pasan por el mismo código, sin corrida propia.
