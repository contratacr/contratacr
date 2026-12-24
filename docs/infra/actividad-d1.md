# Actividad, envíos de correo y costos en D1

Fecha: 2026-12-24. Lo que faltaba del paso 5 de `salida-de-supabase.md`. **Apagado por defecto** y con el mismo mecanismo de `areas-d1.md`: Supabase sigue mandando, anota cada fila cambiada, el cron la copia cada minuto, se compara y solo entonces se lee de la copia. Regresar es igual que ahí (sección 6).

| Área | Tablas | Variables | Se lee de la copia |
|---|---|---|---|
| `actividad` | `interaction_events`, `app_journey_events`, `growth_conversion_events` | `ACTIVITY_D1_SYNC`, `ACTIVITY_D1_READ` | panel: contactos, ficha de una cuenta, resumen, informes, medición y Meta |
| `envios` | `email_deliveries`, `email_delivery_suppressions`, `email_cuota_diaria`, `admin_campaign_sends` | `SENDS_D1_SYNC`, `SENDS_D1_READ` | panel: correos fallidos en Salud, total del mes, vista de campañas |
| `costos` | `admin_cost_services`, `admin_cost_entries` | `COSTS_D1_SYNC`, `COSTS_D1_READ` | panel: costos y gasto en Meta |

SQL: `docs/infra/por-aplicar/822_activity_send_cost_copies.sql` (reversa en `docs/infra/rollback`). D1: `0013_activity_sends_costs.sql`.

**Nunca se copian** el texto (`payload`) ni el asunto de un correo, el testigo de un intento (`attempt_token`) ni lo que se manda a Meta.

## Qué se sigue leyendo de Supabase

- **Todo lo que decide un envío:** cupo del día, si ya se envió una campaña, avisos tras una experiencia o de una promoción, seguimiento por correo.
- **Funciones SQL**, que cruzan tablas que todavía no están copiadas: `get_account_activity`, `admin_activity_journey`, `admin_meta_delivery`, `get_admin_runtime_analytics`, `get_mobile_usage_accounts`, `has_used_mobile_app`. Se reescriben cuando pasen perfiles y lo demás.
- Lo que la copia no sabe contestar (filtros dentro de `metadata`, datos unidos de otra tabla, más de 1 000 filas sin límite): va solo a Supabase.

## La cola de correo no se escribe dos veces

`claim_email_delivery` y `claim_outreach_email` reservan el envío y el cupo en una sola transacción, con candados. Con dos sitios capaces de reservar, o si la reserva se confirma en uno y no en otro, un mensaje puede salir dos veces o quedar sin salir: **no se puede garantizar con escritura doble**. Lo mismo pasa con `claim_growth_conversions`. Por eso la copia solo se lee y **la cola se muda la noche del cambio**:

1. Mantenimiento encendido y desactivados los flujos `email-drain` y `lifecycle-emails`.
2. Esperar 5 minutos (la reserva dura 2). Lo que siga en `sending` pasa a `uncertain`, como hace hoy el drenaje: no se reenvía solo.
3. Última copia y comparación de `envios` con 0 diferencias.
4. Pasar el texto, el asunto y el testigo de las filas en `queued` y `retry` (la copia no los tiene), directamente de la base a D1, sin archivos intermedios.
5. Encender la reserva en D1 (todavía no está escrita) y recién entonces los flujos. Los avisos de Brevo que lleguen durante el corte se concilian después.

Los contadores y eventos nuevos siguen escribiéndose en Supabase; escribirlos directo en D1 es parte del mismo corte.

## Costo de encender

- Mientras `actividad` esté encendida, cada evento escribe además una nota corta en Supabase, que se borra al copiarla.
- La primera copia descarga las tablas enteras, una vez. `interaction_events` crece sin límite: revisar su tamaño antes (`supabase-io-budget.md`) y encenderla sola.
- `actividad` y `costos` se comparan fila por fila una vez por semana; `envios`, cada día.

## Pruebas

`node --test tests/direct-chat/actividad-d1.test.mjs`: la 822 sobre un Postgres en memoria con las columnas reales, D1 sobre SQLite, lecturas apagadas y encendidas, costos sin administrador y la reversa.

**Sin comprobar:** la 822 en el Postgres alojado, la D1 real, el tamaño y tiempo de la primera copia y las pantallas en un navegador.
