# Direcciones antiguas y fichas que pasaron a negocio, en Cloudflare D1

Fecha: 2026-12-25. Lo pequeño y público que faltaba de la ficha profesional y el buscador. **Apagado por defecto** y sin nada aplicado. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer.

## 1. Qué entra

| | |
|---|---|
| Área | `enlaces`: cada dirección que un profesional tiene o tuvo (`profile_address_rows`) y qué fichas son ahora un negocio (`moved_profile_rows`). **Necesita `REVIEWS_D1_SYNC=1`**: ahí está la dirección del negocio |
| Variables | `LINKS_D1_SYNC` copia, `LINKS_D1_READ` lee (solo `1` enciende) |
| SQL | `docs/infra/por-aplicar/835_public_link_copies.sql` (después de la 809 y la 814); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0023_public_links.sql` |
| Lee de la copia | la ficha que no abre con su dirección actual, el paso de una ficha a su negocio, y el buscador y las secciones para no repetir a quien ya es un negocio. Código: `src/lib/professionals/enlaces-copia.ts` |
| Escribe | en Supabase, como antes. Al guardar el nombre de un negocio, registrarse o decidir el equipo, se copia antes de contestar; lo demás, en el minuto siguiente |

**Qué ahorra.** Una dirección que no es de nadie pasa de cuatro consultas a una; una antigua, de tres a dos antes de armar la ficha. El buscador de una sección de negocios ahorra una; una ficha que ya es negocio, dos. Con `PROFESSIONALS_D1_READ`, las direcciones antiguas de fichas visibles ya venían en esa copia: lo nuevo son las que no están ahí.

## 2. Qué no se copia

- La ficha anterior que se guarda junto al enlace, cómo se encontró y quién decidió. Los enlaces sin confirmar o deshechos, tampoco.
- Las direcciones de un perfil suspendido, igual que su política pública.
- `dir_place_street_view`: la vista de la calle está apagada en el código (`STREET_VIEW_ENABLED`), así que ninguna página la consulta.
- `dir_claim_options`: dice con qué puede alguien demostrar que un negocio es suyo. Decide un permiso y sale de datos de contacto. Se pide una vez, con sesión, al abrir "Reclamar este negocio".
- `dir_reservation_by_access`: es una llave.

## 3. Encender y regresar

1. Los pasos 1 a 4 de `encender-d1-en-test.md`, con `resenas` encendida, la 0023 y la 835.
2. `LINKS_D1_SYNC=1`, desplegar, esperar `complete = 1` del área `enlaces`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=enlaces` debe dar `0 differences`.
4. `LINKS_D1_READ=1`, desplegar, revisar (`docs/testing-notes.md`).

Regresar: `LINKS_D1_READ=0`. De inmediato, `update copy_state set v='apagada' where area='enlaces' and k='schema'` en D1. Quitar el SQL: las dos en `0` y desplegado, la reversa de la 835 **antes** que la de la 814.

Un nombre cambiado por SQL, y no por la aplicación, deja su dirección anterior sin abrir hasta un minuto, y hasta cinco si alguien la visita en ese minuto.

## 4. Medido y sin comprobar

Ensayo local (1 697 direcciones y 20 enlaces confirmados): 0 diferencias. Una dirección de nadie lee 25 filas de D1; 500 fichas de una sección, 1 063. Pruebas: `tests/direct-chat/enlaces-d1.test.mjs`.

**Sin comprobar:** la 835 en el Postgres alojado, la D1 real, cuántas visitas llegan con direcciones que no existen, navegadores y teléfonos.
