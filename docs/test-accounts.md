# Cuentas fijas de test

Base de test: Supabase `oqheayqqprpciqdvdaqo` (https://test.contratacr.com). Aquí no hay contraseñas ni secretos: solo dónde vive cada una.

Revisado el 2026-12-09 contra la lista de usuarios de test (todas las cuentas de esta tabla existen).

## Por rol

| Rol | Correo | Para qué sirve | Dónde está la contraseña |
|---|---|---|---|
| Cliente (regresión) | `e2e.client@contratacr.test` | Pareja de regresión, empresa inventada **Estudio Delta** (`scripts/actores-de-regresion.json`). La usan las pruebas e2e y `npm run seed:test:full` / `seed:test:verify`. | La tiene Isaac. En las pruebas: `E2E_TEST_PASSWORD` (o `REGRESSION_TEST_PASSWORD`, secreto de GitHub en `sync-production-to-test.yml`). |
| Profesional / Pro | `e2e.pro@contratacr.test` | Pareja de regresión, profesional inventado **Redes Bahía**. **Tiene membresía Pro activa en test (desde 2026-12-10).** Las pruebas que necesitan un profesional sin Pro la pausan y la restauran (`regressionProfessionalWithoutPro` en `tests/e2e/seed.ts`). | La tiene Isaac. En las pruebas: `E2E_TEST_PASSWORD` (o `REGRESSION_TEST_PASSWORD`). |
| Solo cliente (manual) | `cliente.pruebas@contratacr.test` | Cuenta con la que Isaac prueba a mano el app como alguien que solo contrata (panel, proyectos, favoritos, reseñas). La crea `scripts/seed-cuenta-cliente.js`. | Variable `CLIENTE_TEST_PASSWORD` al correr el script. |
| Publicidad (manual) | `publicidad@contratacr.test` | Cuenta manual para probar anuncios. La crea `scripts/ensure-advertising-test-account.js`. | Secreto de GitHub `ADVERTISING_TEST_PASSWORD`. |
| Pro demo (dueño) | `demo-pro@contratacr.test` | Empresa ficticia **Sánchez Monge Construcción y Remodelación** con todas las secciones Pro (`scripts/pro/demo/seed-pro-demo.mjs`, `docs/pro/demo-en-test.md`). | Secreto de GitHub `PRO_DEMO_TEST_PASSWORD`; copia local en `/Users/contratacr/dl/secrets/pro-demo-test.env`. |
| Pro demo (equipo) | `daniela.araya.demo@`, `pablo.jimenez.demo@`, `esteban.vargas.demo@`, `valeria.mora.demo@`, `kevin.chaves.demo@contratacr.test` | Miembros del equipo de la demo: Gerencia, Administración, Supervisor, Diseño, Solo lectura. | `/Users/contratacr/dl/secrets/pro-demo-test.env`. |
| Pro demo (clienta) | `gabriela.rojas.demo@contratacr.test` | Clienta vinculada a los proyectos p1 y p11 de la demo; la usa `tests/visual/pro-visual-review.spec.ts`. | `/Users/contratacr/dl/secrets/pro-demo-test.env`. |
| Negocio (dueño de un lugar) | — | **No hay cuenta fija.** | — |
| Administrador | — | **No hay cuenta fija.** Las pruebas de admin (`admin-smoke`, `account-mfa`, etc.) crean una cuenta temporal y la borran al terminar. `e2e.admin@` y `e2e.video@` son retiradas (`scripts/cleanup-legacy-regression-fixtures.js`) y ya no existen. | — |

## Cuentas temporales de las pruebas

Las pruebas crean cuentas con nombre generado (por ejemplo `provider-navbar-<13 dígitos>-<8 hex>@contratacr.test`) y deben borrarlas al final. Si una corrida se corta, quedan restos. El 2026-12-09 se borraron 9 restos con ese patrón; ninguna prueba usa un correo fijo con esa forma.

## Regla: test no copia datos personales de producción

Test nunca copia datos personales de producción. Lo único que llega de producción es el espejo anonimizado: cuentas `prod+<id>@mirror.contratacr.test` (`scripts/sync/prepare-test-mirror.sql`), sin sesiones, tokens, factores MFA, identidades ni contraseñas. Las cuentas fijas de arriba son inventadas y usan el dominio reservado `@contratacr.test`, que nunca recibe correo.
