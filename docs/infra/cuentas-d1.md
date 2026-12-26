# Cuentas en Cloudflare: plan del paso 9, ensayado en local

Fecha: 2026-12-25. Paso 9 de `salida-de-supabase.md`. **Nada conectado y nada aplicado:** ninguna ruta usa este código, ningún despliegue conoce la base, y no se tocó ninguna cuenta real. Es para test; producción se decide después.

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
| otro segundo factor, otro proveedor, sin correo, correo repetido | caso por caso |
| cuenta sin forma de entrar | entra pidiendo una clave nueva, como hoy |
| anónima, borrada a medias | no se traen |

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

## 7. Lo que falta escribir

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
npm install --prefix <carpeta aparte> bcryptjs@3 --ignore-scripts
node scripts/cuentas/ensayo.mjs --bcrypt=<carpeta aparte>/node_modules/bcryptjs
```

Necesita Docker. Crea y borra lo suyo (`cuentas-ensayo-*`, puertos 55990, 55992 y 55993). No tiene servidor de correo ni acepta la dirección de otra base. Dura unos dos minutos.

## 11. Sin comprobar

- El proyecto alojado: su versión, sus ajustes, y si su consola deja leer el esquema `auth` completo.
- Google y Apple de verdad, navegadores y teléfonos.
- La D1 alojada, el tiempo de bcrypt en Cloudflare y el tamaño de los Workers.
- Sesiones con el formato nuevo de renovación de GoTrue: se cuentan, no se prueban.
