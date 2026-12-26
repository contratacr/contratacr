# Sanciones, para lo que D1 guarda primero

Fecha: 2026-12-26. Apagado: `SANCTIONS_D1_SYNC`, `SANCTIONS_D1_READ` y `scope`. SQL 856, D1 0042. Área `sanciones`.

## 1. Para qué

Una propuesta que D1 guarda primero (`solicitudes-d1.md`, sección 12) se decide sin preguntar a Supabase. Faltaba saber ahí mismo si la cuenta o la publicación tiene una sanción.

**Supabase sigue mandando.** Al recibir lo guardado vuelve a revisar todo; si la persona ya no puede, lo rechaza y sale de D1. Esta copia solo evita que se vea aceptado algo que no lo será.

## 2. Qué se copia

| Tabla en D1 | Trae | No trae |
|---|---|---|
| `sanctioned_accounts` | cuenta, hasta cuándo, si su perfil está suspendido | motivo, quién lo decidió, historial |
| `held_content` | tipo y número de lo que está oculto | motivo, contenido |
| `sanction_stops` | marcas de unos minutos (sección 3) | nada más |

Las fotos ocultas no se copian: ninguna acción que D1 guarda primero depende de ellas.

## 3. Que una sanción nunca tarde en verse

1. **Antes** de guardar la sanción, el sitio deja una marca en D1 sobre la persona o la publicación. Desde ese momento D1 no acepta nada suyo y todo va por el camino de siempre, donde decide la base.
2. Si D1 no confirma la marca, **la sanción no se guarda** y la pantalla dice "No se guardó la decisión. Intente de nuevo."
3. Después se pone la copia al día. La marca dura 10 minutos, más que lo que puede tardar la copia.
4. Quitar una sanción también deja marca: por unos minutos la persona usa el camino de siempre, que ya la deja.

| Dónde se da la sanción | Cuándo la ve D1 |
|---|---|
| Moderación, perfiles y reseñas del panel | de inmediato |
| A mano en la base, o por una tarea | 1 minuto; 3 como máximo: una copia más vieja no se usa |

La revisión va dentro de la misma transacción que guarda: no hay espacio entre mirar y guardar.

## 4. Permisos

Solo el servidor lee estas tablas, en Supabase y en D1. Ninguna ruta las devuelve. D1 únicamente dice "claramente libre"; ante cualquier otra cosa contesta la base, con la respuesta de hoy. Así nadie se entera por aquí de que otra persona tiene una sanción.

## 5. Encender, en test

1. SQL 856 (después de la 848) y D1 0042.
2. `SANCTIONS_D1_SYNC=1`, desplegar, esperar `complete`=1 y comparar: `node scripts/data-d1/compare.mjs --project=<ref de test> --areas=sanciones`, en `0 differences`.
3. `SANCTIONS_D1_READ=1` y desplegar. Sigue sin usarse.
4. En D1: `update copy_state set v='all' where area='sanciones' and k='scope'`.

Encenderla antes que `REQUESTS_D1_WRITE`.

## 6. Regresar

- **De inmediato:** el mismo `update` con `v='off'`. Con `READ` en 1 y `scope` en `off`, nada se guarda primero en D1: todo va por Supabase.
- **Del todo:** `_READ` y `_SYNC` en `0` y desplegar; después `docs/infra/rollback/856_sanction_copies.sql`. Con `_READ` en 0, las propuestas primero en D1 vuelven a decidir sin esta revisión, así que apagarlas también.

## 7. Sin comprobar

Bases alojadas, D1 remota y dos conexiones de verdad a la vez. Si D1 está caída no se puede sancionar desde el panel mientras la copia esté encendida; se puede en la base.
