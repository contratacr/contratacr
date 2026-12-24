/**
 * Los controles de TODO visor de fotos a pantalla completa (dueño, 2026-12-24: la X y las flechas no se notaban sobre
 * una foto clara). Círculo oscuro SÓLIDO con el signo en blanco y un aro claro: sobre blanco se lee el círculo y sobre
 * negro, el aro. 44 px, y nunca debajo del reloj ni de las esquinas del teléfono.
 *
 * El visor es `ImagePreviewDialog`. Los que llevan algo propio (créditos, descarga, ficha del caso) usan estas clases.
 */
export const VISOR_BOTON =
  "grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/75 bg-[#0b1220] text-white shadow-[0_2px_10px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#26344d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]";
/** Sobre la foto, en la esquina de arriba. */
export const VISOR_CERRAR = `${VISOR_BOTON} absolute right-[calc(env(safe-area-inset-right)+12px)] top-[calc(env(safe-area-inset-top)+12px)] z-30`;
const FLECHA = `${VISOR_BOTON} absolute top-1/2 z-20 -translate-y-1/2`;
export const VISOR_ANTERIOR = `${FLECHA} left-[calc(env(safe-area-inset-left)+8px)]`;
export const VISOR_SIGUIENTE = `${FLECHA} right-[calc(env(safe-area-inset-right)+8px)]`;
/** «2/3». */
export const VISOR_CONTADOR = "rounded-full border border-white/75 bg-[#0b1220] px-3 py-1 text-[13px] font-extrabold tabular-nums text-white";
