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

// TODO TÍTULO EMPIEZA EN EL MISMO PUNTO (dueño 2026-12-23): a 42 px del borde, donde empieza la marca junto al menú, con
// flecha o con ☰, en cada pantalla y dentro del menú. Al cambiar de sección el título no se mueve.
// LA EXCEPCIÓN son las páginas finales (dueño 2026-12-23, más tarde): la ficha de UN empleo, una promoción o una solicitud lleva la
// flecha a la izquierda y el título al centro (CABECERA_FILA_FINAL).
export const CABECERA_FILA_FICHA = "relative flex min-h-16 items-center justify-start pl-[42px] pr-14";
export const CABECERA_FILA_FINAL = "relative flex min-h-16 items-center justify-center px-14 text-center";
// El control absoluto de esas filas: el dibujo de 20 px queda a 16 px del borde, igual que el ☰.
export const CABECERA_BOTON_FICHA = "absolute left-1.5 top-1/2 -translate-y-1/2";

export const CABECERA_BOTON =
  "ccr-boton-tactil grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#162543] transition-colors hover:bg-[#eef5f9]";

export const CABECERA_TITULO = "min-w-0 break-words text-[19px] font-extrabold leading-6 text-[#162543]";

// El dibujo dentro del botón: 20 px. Con 24 o 28 la flecha pesaba más que el
// título al que acompaña.
export const CABECERA_GLIFO = "h-5 w-5";

// Las columnas de la cabecera «flecha · título · acciones»: el título empieza a 42 px del borde (con px-4 y el botón
// corrido -ml-2.5). Como objeto de estilo y no como clase: ver la nota en `focused-header.tsx`.
export const COLUMNAS_CABECERA = { gridTemplateColumns: "26px minmax(0, 1fr) auto" } as const;
