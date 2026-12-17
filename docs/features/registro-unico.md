# Un solo registro (2026-12-16)

Decisión del dueño: un solo registro, en palabras de la persona.

- **/registro** (y la bienvenida de la app y /onboarding): «Ofrezco servicios» o «Busco servicios». No hay segunda pregunta ni etiquetas «Profesional» / «Cliente».
- **Busco servicios** → `/registro/cliente`, sin cambios (sin subtítulo desde el 2026-12-16).
- **Ofrezco servicios** → `/registro/profesional`, el mismo registro de producción. El campo opcional «Nombre comercial o de su negocio» (`BusinessNameSearch`, `src/components/auth/business-name-search.tsx`) busca en el directorio cuando está encendido:
  - `GET /api/negocio/buscar?q=…&limit=5&fotos=1&provincia=<id>&canton=<id>`: 3+ letras, 300 ms de espera, máximo 5 resultados con nombre, dirección, `claimable` y foto (logo, o una foto del dueño o de usuarios; nunca fotos con crédito sin su crédito). Una sola consulta de fotos para todos.
  - Elegir un negocio guarda su slug; al crear la cuenta se va a `/negocios/<slug>/reclamar`, el reclamo de siempre con sus verificaciones (sin dueño por coincidencia de teléfono). Elegirlo no reclama nada.
  - Sin coincidencia: el texto queda como `professionals.business_name`, como siempre.
- **Rutas viejas**: `/registro/empresa` redirige en el servidor a `/registro/profesional?negocio=1` (conserva `redirect`), y `/registro?paso=profesional` hace lo mismo en el cliente. `?negocio=1` enfoca el campo del negocio.
- Lo de Pro / Mi negocio no cambia (solo administradores).
