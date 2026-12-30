# Reservas y mensajes al negocio en Cloudflare D1

Fecha: 2026-12-24. Séptimo grupo del paso 2 de `salida-de-supabase.md`. **Apagado por defecto.** Mismo diseño que `resenas-d1.md`; aquí solo está lo que cambia. Se enciende con `encender-d1-en-test.md`.

## 1. Qué entra

| | Ahora puede contestar la copia | Escribe |
|---|---|---|
| Globo de mensajes sin leer con negocios | cada página con sesión y `GET /api/mis-mensajes?conteo=1` | todas las de abajo |
| Conversaciones con negocios | `GET /api/mis-mensajes` (cliente y bandeja única), `GET /api/negocio/mensajes` | escribir, responder, escribir a quien dejó una reseña y abrir una conversación |
| A quién más pedir cotización | `GET /api/lugar/[slug]/mensajes`, si también está encendido `BUSINESS_D1_READ` | — |
| Campos libres de un día | `GET /api/lugar/[slug]/reservas` | reservar y entrar a la lista de espera |
| Reservas de un día y ajustes, para el negocio | `GET /api/negocio/reservas`, `GET /api/pro/table-reservations` | decidir y cambiar ajustes, en las mismas rutas |
| Mis reservas | la página y `GET /api/mis-reservas` | cancelar, desde el enlace privado |

**Datos copiados** (área `contactos`): tres vistas. `dir_reservation_book`, las reservas sin nombre, teléfono, correo ni nota; `dir_reservation_revisions`, la revisión de los ajustes; `dir_place_inbox`, cada conversación con quién la tiene sin leer, **solo su último mensaje**.

**Quién escribió no está en D1** (`datos-personales-en-d1.md`): el día de un negocio que tiene reservas, y sus conversaciones, los contesta Supabase. El cliente, los campos libres y los conteos, D1.

**No salen de Supabase:** los demás mensajes, qué encargado escribió, el equipo de quien reserva sin cuenta y la huella de su enlace privado.

**Siguen en Supabase, a propósito:**
- Abrir una conversación: la marca como leída, así que es una escritura. Copiar todos los mensajes no ahorraría ninguna consulta.
- El enlace privado de una reserva (`/reserva/[token]`): su huella no se copia.
- Si queda campo al reservar, los topes y los permisos: deciden una escritura.
- Un empleado que entra por Pro: su papel lo comprueba la función SQL.
- A quién avisar en tiempo real, y a qué negocio pertenece la conversación de un aviso.
- `dir_place_contacts`: no se copia. Solo decide si se puede reseñar sin cuenta (`resenas-sin-cuenta-primero-d1.md`).

**Cuándo se ve un cambio.** Cada escritura espera a la copia, porque la otra persona recibe el aviso en ese momento y va a mirar.

Necesita `REVIEWS_D1_SYNC` y `PLACE_D1_SYNC` en `1`. Va en la base **privada**.

## 2. Piezas

Puerta: `src/lib/directory/d1/contacts.ts`. Lecturas: `contacts-copy.ts`. Tablas de D1: `cloudflare/d1/datos/migrations/0008_contacts.sql`. SQL: la 814, la misma de `colas-d1.md`. No agrega preguntas por minuto a Supabase. Sin la 814 o la 0008, esta área no copia y contesta Supabase; las demás siguen igual.

La 814 pone un disparador en `profiles`: solo actúa cuando cambia el nombre. Crearlo pide un candado breve sobre esa tabla y se rinde a los 5 segundos; si eso pasa, se vuelve a aplicar.

## 3. Permisos

Pruebas en `tests/direct-chat/contactos-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Sin sesión no se lee ni se escribe, y la copia no se abre; tampoco con la cuenta cerrada en las páginas del negocio | rutas | "nobody reads or writes a conversation or a reservation of others" |
| Conversaciones: solo el cliente de la sesión o un encargado activo de ese negocio reclamado | `threads`, `inboxFromCopy`, `unreadThreadsFromCopy` | la misma: otra persona, dueño de otro negocio, encargado inactivo y administrador |
| Reservas de un negocio: solo su encargado activo | `ownerDay` | la misma |
| Mis reservas: solo las de la persona de la sesión | `mine` | la misma |
| Campos libres: cuántos quedan, nunca quién los tiene | `availability` | "every screen is the same…" |
| Empleado en Pro | función SQL | "an employee of a business is checked by the database…" |
| Cuenta eliminada | la copia la olvida en la misma acción | "an account that is deleted…" |
| Vistas y tablas | solo la llave de servicio | "the browser roles cannot read any of this…" |

En `/api/mis-mensajes`, una cuenta cerrada o eliminada con la sesión todavía abierta recibe 403 al leer, escribir o abrir una conversación (`closedAccount`; misma prueba que las conversaciones). Cuesta una consulta corta a `profiles`; el globo, que corre en cada pantalla, solo la hace si hay algo sin leer.

## 4. Regresar

`CONTACTS_D1_READ=0` y desplegar. De inmediato: `update copy_state set v='apagada' where area='contactos' and k='schema'` en D1; vuelve con `v='1'`. Apagado total: `CONTACTS_D1_SYNC=0`; si no se va a volver a usar, vaciar las tres tablas, que llevan mensajes. La reversa de la 814 quita también las colas del panel.

## 5. Consumo (estimación)

| | Hoy en Supabase | Con la copia |
|---|---|---|
| Globo, por página con sesión | 2 consultas; 3 más una por negocio para un encargado | 0 |
| Bandeja única | de 3 a 5, más una por negocio | 0 |
| Escribir, reservar o abrir una conversación | 1 | unas 3 cortas |
| Un minuto sin cambios, las once áreas | | 1 pregunta, 2 bytes |

Filas leídas en una D1 local, con 200 conversaciones por persona y 200 reservas por negocio: globo, de 37 a 62; bandeja, 842; reservas de un día, 348; campos libres, 143; a quién más pedir cotización, 4 995. Por cada 100 000 páginas con sesión, unos 6 millones de filas, de 25 000 millones al mes incluidos en Workers Paid.

## 6. Pruebas

`node --test tests/direct-chat/contactos-d1.test.mjs` y `node scripts/data-d1/compare.mjs --bench` (2026-12-24: 0 diferencias; con `--spoil`, 1).

**Sin comprobar:** la D1 real y sus tiempos; la 814 en el Postgres alojado; las pantallas en un navegador; el aviso en tiempo real entre dos teléfonos.

## 7. Cuando una persona elimina su cuenta (815)

Antes, sus reservas y sus reportes quedaban como se escribieron. Con `supabase/migrations/815_records_end_with_the_account.sql` (después de la 814; reversa en `docs/infra/rollback`), al borrarse el perfil y en la misma transacción:

| | Se borra | Se conserva |
|---|---|---|
| Reservas y lista de espera (`dir_reservations`) | nombre ("Cuenta eliminada"), teléfono, correo, nota y enlace privado | día, hora, cantidad de personas, estado y referencia. Las futuras pasan a canceladas; un lugar de hoy en la lista de espera, a retirado |
| Recibos de esas reservas (`dir_place_actions`) | los mismos datos, que se guardaban repetidos | qué se pidió y qué se respondió |
| Reportes (`dir_reports`) | correo de contacto y cuenta; el texto, si ya está resuelto | el tipo, el estado y el texto de uno abierto, hasta que alguien lo lea |

El historial sigue sin poder cambiarse: la única excepción es ese borrado, y solo si la cuenta ya no existe. La copia en D1 lo recibe en la misma acción. No borra filas ni toca cuentas eliminadas antes. Al negocio no se le manda un aviso: ve la reserva cancelada en su lista.

Cuántos datos viejos hay (solo cuenta; no muestra a nadie):

```
select count(*) from dir_reservations r where r.customer_id is not null and r.name<>'Cuenta eliminada' and not exists(select 1 from profiles p where p.id=r.customer_id);
select status,count(*) from dir_reports r where r.reporter_id is not null and not exists(select 1 from profiles p where p.id=r.reporter_id) group by 1;
```

La reserva o el reporte hecho sin sesión no se puede ligar a una cuenta y queda igual. Prueba, con el proceso real de eliminación: `tests/direct-chat/registros-de-cuenta-eliminada.test.mjs`.
