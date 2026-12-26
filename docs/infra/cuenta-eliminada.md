# Lo que queda de una cuenta eliminada: anuncios, reportes, fotos y borradores (819)

Fecha: 2026-12-24. Completa la 811 (listas), la 815 (`contactos-d1.md`, sección 7) y la 817 (`reclamos-d1.md`, sección 7). SQL: `supabase/migrations/819_what_is_left_of_an_account.sql`, después de la 817. No enciende nada y no depende de las copias.

## 1. Qué pasa

| | Se borra o se cierra | Se conserva |
|---|---|---|
| Sus vehículos e inmuebles | Dejan de ser públicos al pedir la eliminación y salen de la copia. Con la cuenta se borran título, descripción, ubicación exacta, barrio, distrito, placa, VIN, plano y folio, también en el historial y los recibos | marca, modelo, año, precio, provincia, cantón y estado |
| Las fotos de esos anuncios | los archivos | la fila, retirada |
| Solicitudes de compradores que envió, y las que recibió | nombre, teléfono, correo y texto; quedan cerradas | qué se pidió y cuándo |
| Sus reportes de reseñas, preguntas y fotos | la cuenta; el texto, si ya se resolvió. El de uno abierto, cuando el equipo lo resuelva (también los de la 815) | el motivo y el estado |
| Fotos que subió a un negocio como visitante | dejan de verse; se borran el archivo y el texto | la fila, retirada |
| Fotos que subió como encargado | nada | la foto, que no muestra quién la subió |
| Negocio que creó, nunca publicado y sin otra persona encargada ni reclamando | queda retirado, sin nombre, dirección, contacto, horario ni descripción, también en historial y recibos | la sección, la provincia y el cantón |
| Precios que reportó (830) | quién los reportó | el precio y su estado |
| Motivos que escribió el equipo | nada: ninguna columna aparte lleva el nombre o el correo de la persona | el motivo |

**Un anuncio de un negocio con otra persona encargada también se cierra.** El modelo tiene un solo vendedor por anuncio, solo esa persona lo administra y ve sus datos privados, y no hay forma de pasarlo. El negocio sigue con quien queda, que puede publicar el suyo.

## 2. No detiene una eliminación

Cada parte corre aparte. Si una falla, se deshace solo esa, la cuenta se elimina igual y queda anotada en `dir_account_leftovers` (cuenta, parte y código del error, sin datos personales). Se vuelve a intentar al terminar esa misma eliminación y en las siguientes. Debe estar vacía:

```
select part,code,at from dir_account_leftovers;
select dir_account_erase_leftovers();
```

Los archivos van antes que la cuenta, como siempre: si no se pueden borrar, la cuenta queda cerrada y el equipo reintenta. Para entonces los anuncios ya no son públicos.

No borra filas ni toca cuentas eliminadas antes. El historial sigue sin poder cambiarse: solo acepta ese borrado, y solo si la cuenta ya no existe (`dir_erasure_guard`).

## 3. Aplicar y regresar

1. Publicar el código. Sin la 819 funciona igual que antes.
2. Pasar el archivo a `supabase/migrations` y aplicarlo. Al revés, una foto de visitante guardada en R2 quedaría retirada pero con su archivo.

Regreso: `docs/infra/rollback/819_what_is_left_of_an_account.sql`, **antes** que el de la 817. Lo ya borrado no vuelve.

Cuántos datos viejos hay (solo cuenta; no muestra a nadie):

```
select status,count(*) from dir_listings l where title<>'Cuenta eliminada' and not exists(select 1 from profiles p where p.id=l.seller_profile_id) group by 1;
select status,count(*) from dir_place_media m where origin='user' and status<>'removed' and not exists(select 1 from profiles p where p.id=m.uploader_id) group by 1;
```

## 4. Permisos y pruebas

Las tablas y funciones nuevas solo las usa la llave de servicio, y las que borran, solo el propio proceso: se niegan si la cuenta existe. `node --test tests/direct-chat/resto-de-cuenta-eliminada.test.mjs` usa el proceso real de eliminación sobre un Postgres local en memoria: cuenta con todo, con nada, con un negocio compartido, la última persona de un negocio, una parte que falla, reintento, reversa y aplicar dos veces.

**Sin comprobar:** el Postgres alojado, el borrado real en R2 y las pantallas en un navegador.

## 5. Lo que quedaba en Pro (892)

Fecha: 2026-12-26. SQL: `supabase/migrations/892_pro_ends_with_the_account.sql`. No depende de la 819 ni de las copias, y no enciende nada.

De las 614 tablas de Pro, 580 ya se borraban con la cuenta. Las otras 34 no tenían llave hacia ella:

| Tablas | Qué pasa desde la 892 |
|---|---|
| 22: recibos e historiales de Resumen, avisos, contratos, horas, cronómetro, archivos del trabajo, etiquetas, papelera, marca de documentos, productos, subcontratistas y edición; los estados y plantillas propios (`pro_owner_extras`), y hasta dónde se leyó una conversación | Se borran con la cuenta, como el resto de Pro |
| 6 del menú (`pro_menu_*`) | Se quedan: son del negocio, que sigue con quien lo administre. Guardan el identificador de quien hizo el cambio, sin nombre |
| `pro_audit` | Se queda. Ya soltaba a la persona (`actor` y `subject` pasan a nulo); conserva la acción y el motivo que escribió el equipo |
| `pro_billing_switch_events`, `pro_billing_switches` | Se quedan: decisiones del equipo sobre el cobro, con el identificador de quien las tomó |
| `pro_integration_webhook_rejections`, `pro_identity_quota`, `pro_work_journal_migrations` | Se quedan: no nombran a ninguna cuenta; la segunda vence sola |

**Alguien del equipo de otro negocio.** Si elimina su cuenta, ahora también se va lo que era solo suyo allí: su orden de Resumen, sus ajustes de avisos y sus vistas guardadas de tareas. Lo que es registro de la empresa (horas, cronómetro, comentarios y mensajes, con el nombre con que se escribieron) se queda con la empresa. Si ese nombre también debe quitarse es una decisión pendiente del dueño.

Los historiales siguen sin poder cambiarse a mano. Dos reglas que rechazaban todo borrado (`pro_edition_actions` y `pro_work_file_comparison_events`) aceptan ahora solo el de una cuenta que ya no existe.

Al aplicarla borra las filas que quedaron de cuentas ya eliminadas y dice cuántas eran, por tabla. Regreso: `docs/infra/rollback/892_pro_ends_with_the_account.sql`; lo borrado no vuelve.

Prueba: `node --test tests/direct-chat/pro-termina-con-la-cuenta.test.mjs`. Además se corrió el proceso real de eliminación (`finalize_account_deletion`) sobre una base local con todas las migraciones. **Sin comprobar:** cuántas filas huérfanas hay en las bases alojadas.
