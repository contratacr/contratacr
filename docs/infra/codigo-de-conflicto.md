# Un conflicto se contesta al instante

Fecha: 2026-12-25. Migración 842. **Nada aplicado todavía.**

## 1. Qué cambia

Cuando alguien guarda sobre una versión vieja, la función de la base responde "los datos cambiaron, recargue". Lo decía con el código `40001`, que PostgreSQL reserva para sus propias fallas de serialización: la API (PostgREST 14) lo toma por pasajero y repite la transacción en vez de contestar. PostgREST 16 ya no lo repite. Desde la 842 las funciones usan `PT409`, la forma documentada de responder un 409 desde una función, con el mismo mensaje, detalle y pista.

- Fuentes: [guía de Supabase](https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b), [códigos PT de PostgREST](https://docs.postgrest.org/en/v14/references/errors.html#raise-errors-with-http-status-codes), [cambios de la 16.0](https://github.com/PostgREST/postgrest/blob/main/CHANGELOG.md).
- Medido en local: solo se repite `40001`, también si se escribe `serialization_failure`. `40P01`, `55P03`, `57014`, `P0001` y `PT409` se contestan una vez.

## 2. La aplicación

`src/lib/supabase/conflict-code.ts`, dentro de `boundedSupabaseFetch`, por donde pasan los clientes de Supabase del servidor: un 409 con `PT409` llega a las rutas como `40001`, el código que ya comparan. Entiende los dos, sin variables. El navegador no llama directamente a ninguna de estas funciones, y la app instalada abre el mismo sitio.

En código nuevo del servidor se sigue comparando con `40001`. Un script con su propio cliente recibe `PT409`.

## 3. La migración

Recorre las funciones que existen en `public` (no las de extensiones), cambia el código y compara cada una con lo que era: dueño, permisos, seguridad, `search_path`, argumentos y comentario. Si una no coincide, o usa el código de una forma desconocida, no se aplica nada. Dice cuántas cambió; repetida, dice 0. No toca ni bloquea tablas.

## 4. Aplicar y regresar

1. Desplegar el código. Antes de la 842 todo sigue como estaba.
2. En producción, pasar primero la 842 a mano y después todas las pendientes, con ella incluida (`publicacion-2026-12-25.md`).

Al revés, con el código viejo y la 842, un conflicto se contesta rápido pero como "no disponible" en vez de "recargue".

- **Regresar la SQL:** `docs/infra/rollback/842_conflict_code.sql`. No necesita despliegue.
- **Regresar el código:** no hace falta regresar la SQL. Medido el 2026-12-25: el código viejo con la 842 contesta en milisegundos; sin ella, a los 5 s, también con error.
- **Regresar una migración anterior** (por ejemplo la 817) puede traer de vuelta funciones con el código viejo: aplicar la 842 otra vez.

## 5. Migraciones nuevas

Un conflicto es `errcode='PT409'`. `scripts/ci/verify-conflict-code.mjs` (Security checks) rechaza `40001` y `serialization_failure` desde la 843, también en `por-aplicar` y `rollback`. Al copiar una función de una migración vieja hay que cambiarle el código.

Prueba: `node --test tests/direct-chat/codigo-de-conflicto.test.mjs`.
