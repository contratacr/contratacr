# Fotos e íconos de secciones, grupos y servicios

Regla de Isaac (2026-11-27): una sección de negocios, una variante, un grupo de servicios o un servicio muestra **siempre la misma foto y el mismo ícono** en todo el app. Si el mismo nombre sale en Servicios y en Negocios (Belleza, Salud, Educación), también es la misma foto y el mismo ícono. Cambia el tamaño, nunca la imagen ni el dibujo.

## Una sola fuente

- `src/lib/visuals/section-visuals.ts` (datos y funciones, sin JSX):
  - Negocios: `sectionPhoto(id, ancho)`, `sectionIcon(id)`; `id` es una sección (`talleres`) o una variante fija (`cafes:bares`).
  - Verticales del directorio: `verticalSection(v)`, `sectionIconForVertical(v)`, `sectionPhotoForVertical(v, ancho)`. Siempre dan lo mismo que su sección.
  - Grupos de lugares de `/lugares`: `placeGroupIcon(id)`.
  - Servicios: `categoryPhoto(id, ancho)`, `categoryIcon(id)` (el ícono del grupo del servicio, como lo dibuja producción en `/servicios`), `serviceGroupPhoto(id, ancho)` y `serviceGroupIcon(id)`.
- `src/lib/visuals/section-icon.tsx`: `<SectionIcon id=… | vertical=… size=… active />`, `<CategoryIcon id=… | group=… />` e `<IconBadge icon=… />`. Es el ícono "mejorado" de producción, el de la fila redonda Profesionales · Negocios · Solicitudes · Promociones · Empleos (`components/landing/guia-de-la-app.tsx`): círculo con el degradado celeste suave `.ccr-caja-icono` (`globals.css`) y el dibujo de contorno azul marino #162543 (trazo 1.8). `active` es el estado elegido de esa fila: degradado azul de marca, dibujo blanco y brillo azul suave (los mismos valores de `CAJA_ACTIVA`). Tamaños: `sm` 32 px, `md` 36 px, `lg` 44 px y `xl` 56 px. El avatar de un negocio sin foto (`PlaceSectionAvatar`) también usa `SectionIcon`.
- Producción no cambia. Las fotos de servicios siguen en `src/lib/data/category-images.ts` y los íconos de grupos en `src/lib/data/category-group-visuals.ts`, sin tocar; el módulo los lee. Cuando un nombre se repite, las secciones de negocios (que solo existen en test) se ajustan a producción.
- Alias que quedan para los archivos que ya los importaban, y que delegan al módulo: `DIRECTORY_SECTION_ICONS` (`lib/directory/directory-groups.ts`, reexportado en `directory-nav.tsx`) y `placeVerticalIcon` (`place-photo-placeholder.tsx`). El código nuevo importa del módulo.
- Se borraron `src/lib/directory/section-photos.ts` y `src/lib/data/service-group-photos.ts`; su contenido pasó al módulo.
- Verificación: `node scripts/verify-section-visuals.mjs`. Falla si hay URLs de Unsplash fuera de los archivos de datos, un mapa propio de sección o vertical a ícono, una lectura directa de íconos de grupo fuera de los archivos de producción permitidos, o un nombre con dos fotos o dos íconos.

## Secciones de negocios y variantes

| Clave | Nombre | Foto (id de Unsplash) | Ícono (lucide) |
|---|---|---|---|
| `restaurantes` | Restaurantes | `1621343607959-5d11ff0f1e39` | Utensils |
| `cafes` | Cafeterías y bares | `1595475038705-1af15f928681` | Coffee |
| `cafes:cafeterias` | Cafeterías | `1595475038705-1af15f928681` | Coffee |
| `cafes:bares` | Bares | `1681412330003-2ce8e52f4aa8` | Beer |
| `cafes:postres` | Panaderías y postres | — (solo ícono) | Croissant |
| `supermercados` | Supermercados | `1542838132-92c53300491e` | ShoppingCart |
| `pulperias` | Pulperías | `1698466632388-77a7495b89b5` | Store |
| `ferreterias` | Ferreterías | `1581783898377-1c85bf937427` | Hammer |
| `farmacias` | Farmacias | `1576602976047-174e57a47881` | Pill |
| `gasolineras` | Gasolineras | `1678903434882-d8bc7782b953` | Fuel |
| `talleres` | Talleres | `1771340012319-0b4fca008b54` | Wrench |
| `bancos` | Bancos y cajeros | `1758691737278-3af15b37af48` | Landmark |
| `hospedaje` | Hospedaje | `1566073771259-6a8506099945` | BedDouble |
| `hospedaje:hoteles` | Hoteles | `1566073771259-6a8506099945` | Hotel |
| `hospedaje:por-dias` | Casas y apartamentos por días | — (solo ícono) | House |
| `tours` | Tours | `1519046904884-53103b34b206` | Compass |
| `salud` | Salud | `1576765608535-5f04d1e3f289` | Heart |
| `gimnasios` | Gimnasios | `1758875569256-f37c438cac65` | Dumbbell |
| `veterinarias` | Veterinarias | `1700665537604-412e89a285c3` | PawPrint |
| `belleza` | Belleza | `1562322140-8baeececf3df` | Star |
| `parqueos` | Parqueos | `1506521781263-d8422e82f27a` | SquareParking |
| `lavacar` | Lavacar | `1704796141009-5ed5cc8ca5f3` | Droplets |
| `atracciones` | Atracciones | `1705351978871-2b3316c25e6d` | Mountain |
| `tiendas` | Tiendas | `1441984904996-e0b6ba687e04` | ShoppingBag |
| `centros-comerciales` | Centros comerciales | `1567958451986-2de427a4a0be` | Building2 |
| `mercados-y-carnicerias` | Mercados y carnicerías | `1757609907613-57c5ad21f12a` | Beef |
| `tramites` | Trámites | `1758518730162-09a142505bfd` | FileText |
| `educacion` | Educación | `1761208662734-fb46f1398551` | BookOpen |
| `transporte` | Transporte | `1557223562-6c77ef16210f` | Bus |

## Grupos de servicios

| Grupo | Nombre | Foto | Ícono |
|---|---|---|---|
| `hogar` | Hogar | `1615774925655-a0e97fc85c14` | Armchair |
| `construccion_ingenieria` | Construcción | `1788702306115-6e4bd698471d` | HardHat |
| `limpieza` | Limpieza | `1758272422155-d898efd14f81` | Sparkles |
| `salud` | Salud | `1576765608535-5f04d1e3f289` | Heart |
| `bienestar` | Bienestar | `1600334129128-685c5582fd35` | HeartHandshake |
| `belleza` | Belleza | `1562322140-8baeececf3df` | Star |
| `moda_y_cuidado_personal` | Moda | `1441984904996-e0b6ba687e04` | Shirt |
| `automotriz` | Vehículos | `1771340012319-0b4fca008b54` | Car |
| `tecnologia` | Tecnología | `1709102884400-b50ca1a12bc3` | Laptop |
| `profesional` | Empresas | `1554224155-6726b3ff858f` | Briefcase |
| `comercios` | Comercios | `1556911073-52527ac43761` | Store |
| `creatividad` | Creatividad | `1605719125065-3dd9e3f79057` | Palette |
| `eventos` | Eventos | `1633330977020-2bdfb8530cc2` | CalendarDays |
| `educacion` | Educación | `1761208662734-fb46f1398551` | BookOpen |
| `agricultura` | Agro | `1728706613021-e447801e1ea6` | Wheat |
| `turismo` | Turismo | `1519046904884-53103b34b206` | Map |
| `mascotas` | Mascotas | `1700665537604-412e89a285c3` | PawPrint |


Servicios: cada servicio usa su foto de `category-images.ts` (por ejemplo, Mecánica `1771340012319-0b4fca008b54`) y el ícono de su grupo (`categoryIcon`). Los servicios que repiten una sección de negocios (`SERVICE_MENU_HIDE`: restaurantes_comida, cafeterias, farmacias, gasolineras, supermercados_minisuper y ahora ferreterias) no salen en los menús con el directorio encendido. En `/servicios` de producción conservan el ícono de su grupo.

## Desviaciones encontradas y corregidas (2026-11-27)

1. Talleres tenía su propia foto (`1487754180451`) y el servicio Mecánica otra (`1625047509248`). Ahora Talleres usa la de Mecánica.
2. Belleza, Salud y Educación tenían dos íconos y dos fotos según la pestaña. En Servicios se veían Star, Heart y BookOpen (producción); en Negocios, Scissors, Stethoscope y GraduationCap, con otras fotos (clínica y graduación). Ahora Negocios usa el ícono de producción y la misma foto que el grupo (peluquería, enfermería y tutorías).
3. `placeVerticalIcon` tenía su propio mapa: Restaurantes con UtensilsCrossed (en lugar de Utensils), Tours con MapPinned (en lugar de Compass), Belleza con Scissors y Salud con Stethoscope. Ese mapa alimenta HeroTile (respaldo de `/categorias`, sucursales, avatar de `/marca`) y el avatar de la ficha del negocio. Ahora sale de la sección.
4. "Lo más buscado" (`servicios-por-seccion.tsx`, rama de negocios): las fichas de negocios eran un degradado con ícono (HeroTile) y no la foto de la sección que se ve en "Categorías más buscadas" y en `/categorias`. Ahora muestran la foto de la sección. Hoy ese bloque no se muestra en la portada con el directorio encendido; la rama queda corregida por si vuelve.
5. `serviceGroupPhoto` daba otra foto a Turismo y Moda en `/categorias`, porque recibía la lista de servicios del grupo, que en la portada no llega. Ahora es una sola foto por grupo.
6. "Más categorías" (`more-categories.tsx`) tenía sus propios dibujos: Hotel para Hoteles y Hammer para Hogar (producción usa Armchair), además de un dibujo propio por servicio (Calculator, Zap, Scissors, Flower2, Sparkles). Ahora los lugares usan la sección o variante y los servicios el ícono de su grupo.
7. `/solicitudes` (`projects-hub.tsx`) dibujaba cada oficio con su propio ícono: Plomeros con Droplets, el mismo de Lavacar; Mudanzas con Truck; Electricistas con Plug. Ahora usa `categoryIcon`, y "Mantenimiento del hogar" usa el ícono de Hogar, igual que en "Más categorías". Las tarjetas de ideas del carrusel ("Renueve su cocina", "Mejore la fachada"…) son ilustraciones de la idea, no de la categoría, y conservan su dibujo.
8. `app-home.tsx` y `search-entry.tsx` (pantallas del app sin uso por ahora) tenían íconos propios: Plomeros Droplets, Mudanzas Truck, Limpieza Sparkles y Utensils suelto. Ahora usan el módulo.
9. `/precios` dibujaba Pill, ShoppingCart y Fuel sueltos. Ahora usa `sectionIcon("farmacias" | "supermercados" | "gasolineras")`.
10. Hoja de búsqueda, sugerencias, cajón "Negocios", "Más categorías", `/solicitudes` y el avatar del negocio sin foto pintaban el ícono con tres tintes planos (#eaf7fd, #EBF5FB, #eef8fc) y un dibujo celeste, con esquinas redondeadas o en círculo, o sin fondo. Ahora todos usan `SectionIcon`/`CategoryIcon`/`IconBadge` con el círculo mejorado de producción. "Busque en su provincia" y `/precios` conservan el dibujo suelto dentro de su chip o botón, pero el dibujo sale del módulo.
11. Ferreterías: el servicio "Ferreterías" (Store, grupo Comercios) y la sección "Ferreterías" (Hammer) tenían el mismo nombre. El servicio ya no sale en los menús con el directorio encendido, igual que farmacias y gasolineras.

## Lo que se dejó igual, y por qué

- Hero de computadora (`landing-hero.tsx`): son las fotos de campaña de producción (liniero, fontanero, carpintería), no fichas de categoría. Con el directorio encendido, su titular por categoría solo se muestra en teléfono, y ahí el hero es `HomeHeroSlides`, que ya usa `categoryPhoto` y `sectionPhoto`.
- `ServiceImage`, `category-group-picker`, `projects-board` y el menú de escritorio del navbar leen los datos de producción directamente, así que el resultado ya es el mismo. Se dejan así para no tocar producción.
- La gama de colores del degradado de HeroTile (`biz-ui.tsx`, `HUES`) no es foto ni ícono. El dibujo dentro del degradado sí sale del módulo.
- Ícono de "arreglar" en la búsqueda del app (Wrench): es una acción del asistente, no la sección Talleres.
- Fichas con foto real del negocio ("Mejor calificados", similares, resultados): solo fotos reales del negocio; sin foto, la tarjeta es de texto (regla del 2026-11-27). No se usan fotos de sección como relleno.
- Imágenes OG: ninguna usa foto ni ícono de sección.
