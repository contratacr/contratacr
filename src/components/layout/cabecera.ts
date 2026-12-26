// La medida de TODA cabecera de pantalla, en un solo lugar.
//
// Había seis versiones de la misma barra: 56 px de alto en los tableros y 64 en
// el panel; el botón de la izquierda de 40 o de 44; su dibujo de 20, 24 o 28 px;
// y el título a 17, 18 o 21. Pasar de Empleos al panel movía el logo 12 px y
// cambiaba de tamaño la letra, en la misma esquina de la misma pantalla.
//
// La regla es una sola: la fila mide 64 px —lo que ya medía la barra principal,
// y lo que deja respirar un botón de 40 sin apretarlo—; el primer control es una
// caja de 40×40 que empieza a 16 px del borde, igual que el contenido de abajo;
// la marca, cuando está, queda pegada a él (globals.css, data-ccr-menu-burger); y todos los títulos van a 19 px, como la escala de la marca.
export const CABECERA_FILA = "flex min-h-16 items-center gap-2 px-4";

// DÓNDE VA EL TÍTULO (dueño 2026-12-24): a la IZQUIERDA solo junto a la marca, en las secciones principales (SectionBrand).
// Toda pantalla o ventana con flecha (o equis) lo lleva al CENTRO. Las conversaciones, con la foto o el dibujo de quien
// habla, siguen como en cualquier chat: foto y nombre a la izquierda.
export const CABECERA_FILA_FICHA = "relative flex min-h-16 items-center justify-center px-14 text-center";
// El control absoluto de esas filas: caja a 6 px, igual que el ☰; la punta de la flecha se ve a 19 px.
export const CABECERA_BOTON_FICHA = "absolute left-1.5 top-1/2 -translate-y-1/2";

export const CABECERA_BOTON =
  "ccr-boton-tactil grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#162543] transition-colors hover:bg-[#eef5f9]";

// UNA SOLA LÍNEA, SIEMPRE (dueño 2026-12-24): lo que no cabe termina en «...». El texto entero lo sigue leyendo el lector de
// pantalla. No se achica la letra ni se parte en renglones en ninguna cabecera.
// `ccr-letra-titulo`: the title's letters come inside the stylesheet (letra-de-titulo.css), so a first visit shows the
// same letter as the rest instead of the fallback one.
export const CABECERA_TITULO = "ccr-letra-titulo min-w-0 truncate text-[19px] font-extrabold leading-6 text-[#162543]";

// El dibujo dentro del botón: 24 px y trazo de 2,5 (dueño 2026-12-26). Con 20 px y trazo fino, personas de más de 50 años no
// notaban la flecha. Mismo color del título.
export const CABECERA_GLIFO = "h-6 w-6 stroke-[2.5]";

// Las columnas de la cabecera «flecha · título · acciones»: los lados se reparten por igual, así que el título queda al
// centro de la pantalla; si es largo, se corta antes de tocar las acciones o la flecha (cada lado guarda siempre los 44 px de su botón). Como objeto de estilo y no como clase: ver la
// nota en `focused-header.tsx`.
export const COLUMNAS_CABECERA = { gridTemplateColumns: "minmax(2.75rem, 1fr) minmax(0, auto) minmax(2.75rem, 1fr)" } as const;
