# Avisos que faltaron

Fecha: 2026-12-26. La pantalla que publica avisa al momento. Esta ronda es la red por si algo falla: `/api/internal/avisos/que-faltaron`, a las 8, 12 y 16 (`avisos-que-faltaron.yml`).

| Qué mira (últimos 7 días, con más de 30 minutos) | Qué hace |
|---|---|
| Empleo publicado con profesionales de la categoría y ningún aviso | Avisa: campana, push y correo |
| Solicitud abierta con profesionales en la zona y ningún aviso | Avisa: campana, push y correo |
| Cotización pedida a un profesional, sin respuesta y sin correo | Manda el correo |
| La misma, dos días después y todavía sin respuesta | Un solo recordatorio |
| Postulación "Recibida" hace dos días y sin respuesta | Un correo por empleo |

Nada sale dos veces: cada aviso y cada correo lleva la publicación en su llave. Las bajas, las cuentas cerradas y el cupo del día se revisan como en cualquier otro correo. Si la ronda tuvo que mandar algo que no había salido, GitHub queda con una advertencia para buscar la causa.

Después corre la ronda de Solicitudes, Empleos y Promociones, si alguna de sus reglas está encendida: `reglas-de-publicaciones.md`.
