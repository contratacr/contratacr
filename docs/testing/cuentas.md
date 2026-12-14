# Cuentas de prueba: cuál usar para qué

Solo el entorno de prueba (test.contratacr.com, proyecto Supabase `oqheayqqprpciqdvdaqo`). Ninguna de estas cuentas existe en producción.

## 1. Cuentas para probar a mano

Use estas para revisar el sitio usted mismo. Cada una tiene un solo papel y datos realistas de ese papel. Las contraseñas están únicamente en su archivo privado `~/contratacr-archivo/cuentas-de-prueba.md` (permisos 600, fuera del repositorio).

| Cuenta | Correo | Para qué sirve |
| --- | --- | --- |
| Cliente de prueba | `cliente.manual@contratacr.test` | Ver el sitio como alguien que solo contrata: tres solicitudes (una dirigida al profesional de prueba, con propuesta y cotización), un trabajo terminado con reseña, un favorito, una conversación y una reseña en el restaurante del dueño de prueba. |
| Profesional de prueba | `profesional.manual@contratacr.test` | Electricista individual en Heredia («Electricidad Quesada»): perfil público, tres servicios con precio, zona de trabajo, fotos y casos. Recibió la solicitud del cliente de prueba, le respondió con propuesta y cotización y tiene su reseña. |
| Dueño de negocio de prueba | `negocio.manual@contratacr.test` | Dueña de UN restaurante del directorio de prueba (reclamo aprobado por el administrador). Tiene las herramientas del negocio en Mi panel, el menú con precios, las fotos del lugar y la respuesta a la reseña del cliente. |
| Admin ContrataCR | `admin.manual@contratacr.test` | Administrador. Su «Administrar mi negocio» es la demostración con la empresa ContrataCR (datos de ejemplo en todas las secciones de Pro). Como toda cuenta de administrador, la primera vez le pide activar la verificación en dos pasos (TOTP) con una app de autenticación; sin eso el sitio no le deja usar la cuenta. |

Las cuatro cuentas están conectadas entre sí, así que lo que hace una se ve en la otra (solicitud, propuesta, mensajes, reseñas).

### Crearlas o reponerlas

```sh
eval "$(grep -E '^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=' /Users/contratacr/Desktop/contratacr/contratacr-test/.env.test)"
export NEXT_PUBLIC_SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY
node scripts/seed-cuentas-manuales.mjs                    # crea lo que falte y repone los datos
node scripts/seed-cuentas-manuales.mjs --reset-password   # además, contraseñas nuevas (cierra las sesiones abiertas)
node scripts/seed-cuentas-manuales.mjs --sin-pro-demo     # más rápido: sin volver a sembrar Pro del administrador (ese paso tarda unos 20-25 minutos)
```

- Se puede repetir cuantas veces haga falta: deja los mismos datos y las cuentas que ya existen conservan su contraseña.
- Se niega a correr contra cualquier proyecto que no sea el de prueba.
- Al terminar, entra con cada contraseña por la API de Supabase y le dice si funcionó. No entre con la cuenta del administrador mientras corre el sembrado Pro.
- **Después de cada «Sync production data to test»** vuelva a correrlo. La sincronización reemplaza todas las cuentas de test por las de producción, así que estas cuatro desaparecen. El script las vuelve a crear con contraseñas nuevas y actualiza el archivo privado.

## 2. Cuentas del CI: no las use a mano

Son de las pruebas automáticas. Tienen que quedar siempre iguales: si usted cambia algo en ellas (un mensaje, un favorito, una reseña), una prueba puede fallar sin que el sitio tenga ningún error.

- Estudio Delta (`e2e.client@contratacr.test`) y Redes Bahía (`e2e.pro@contratacr.test`): `scripts/actores-de-regresion.json`, `scripts/seed-regression-*.js`, `tests/e2e/seed.ts`.
- `cliente.pruebas@contratacr.test` (`scripts/seed-cuenta-cliente.js`): ahora la usan pruebas e2e y la regresión móvil. Fíjese en el correo: se parece a `cliente.manual@`, pero no es la misma cuenta.
- `publicidad@contratacr.test`, `e2e.*@contratacr.test` y las cuentas desechables que crean las pruebas.
- `demo-pro@contratacr.test` y su equipo (`*.demo@contratacr.test`): la demostración pública de Pro (`scripts/pro/demo/seed-pro-demo.mjs`).
- El equipo ficticio de la empresa ContrataCR (`*.ccr<código>@contratacr.test`) lo crea el sembrado Pro del administrador. Nadie entra con esas cuentas.
