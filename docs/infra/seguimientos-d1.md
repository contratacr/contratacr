# Contactos por confirmar, en Cloudflare D1

Fecha: 2026-12-25. Es el cuarto de `lo-que-queda-en-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, todo se consulta como antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer.

## 1. Qué entra

| | |
|---|---|
| Área | `seguimientos`: a quién contactó cada persona y si se le pregunta cómo le fue (`contact_followup_rows`), en la base privada `contratacr-datos(-test)` |
| Variables | `FOLLOWUPS_D1_SYNC` copia, `FOLLOWUPS_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `docs/infra/por-aplicar/832_contact_followup_copies.sql` (después de la 814); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0020_followups.sql` |
| Lee de la copia | la pregunta "¿Llegó a contratarlo?" (`/api/contact/follow-up` GET, a lo sumo cada minuto por navegador) y los contactos de Mis contactos (`/api/client/connections`), en `src/lib/contact/seguimientos-copia.ts` |
| Escribe | en Supabase primero, como antes. Contestar la pregunta y dejar una reseña copian antes de contestar; un contacto nuevo se copia después, para no atrasar WhatsApp: su pregunta sale en tres días |

**No se copia:** ningún teléfono (la tabla no tiene), cuándo contestó, ni el nombre y el servicio de una pregunta ya cerrada. La huella del navegador solo va mientras el contacto no tiene cuenta.

**Sigue en Supabase, a propósito:** todo lo que decide una escritura o un envío: a quién pertenece la pregunta que se contesta, la reseña sin cuenta, las reglas de quien no responde (`no-response-server.ts`), el resumen semanal, los correos y los reportes del equipo.

**Una escritura menos:** al entrar, los contactos de ese navegador pasan a la cuenta. Antes se intentaba en cada pregunta; con la copia, solo si hay algo que pasar.

## 2. Permisos

La copia no tiene RLS. Con la lectura encendida se comprueba en vivo, antes de contestar:

| Regla | Prueba (`tests/direct-chat/seguimientos-d1.test.mjs`) |
|---|---|
| Cada cuenta ve y contesta solo lo suyo | "another account…" (apagado y encendido) |
| Un visitante, solo lo de su cookie y mientras no tenga cuenta | "another account…", "what a visitor contacted…" |
| Una cuenta cerrada no lee ni contesta; falta el segundo factor, tampoco lee | "a closed account…" |
| Cuenta eliminada: sus contactos, y los de otros con ella, salen de la copia | "an account that is deleted…" |

Si la copia está vieja, incompleta, lenta o falla, contesta Supabase con los mismos filtros. Si no se puede comprobar la cuenta, la ruta contesta 503 y esa visita no pregunta.

**Con todo apagado sigue como antes:** estas rutas no preguntan si la cuenta está cerrada.

## 3. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0020 y Supabase la 832.
2. `FOLLOWUPS_D1_SYNC=1` en el ambiente de GitHub, desplegar. Esperar `complete = 1` del área `seguimientos`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=seguimientos` debe dar `0 differences`.
4. `FOLLOWUPS_D1_READ=1`, desplegar, revisar (`docs/testing-notes.md`).

## 4. Regresar

- Con despliegue: `FOLLOWUPS_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='seguimientos' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 832 **antes** que la de la 814.

No se mueve ningún dato: Supabase siempre está completo.

## 5. Medido y sin comprobar

Ensayo local (`compare.mjs --bench`, 1 160 contactos): 0 diferencias. La pregunta de una cuenta lee 46 filas de D1, la de un visitante 31 y Mis contactos 40.

**Sin comprobar:** la 832 en el Postgres alojado, la D1 real, el tiempo de la primera copia, cuántas consultas ahorra de verdad, navegadores y teléfonos.
