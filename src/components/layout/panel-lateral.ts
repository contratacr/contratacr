/**
 * The look of a panel of its own (owner 2026-12-29): the administration panel and «Mi negocio» share it. On a computer, a navy
 * column with grouped sections; on a phone, a navy header with a rail of sections. Only classes: each panel keeps its own
 * data, permissions and navigation.
 */
export const PANEL_LATERAL = {
  /** The column of a computer. Each panel adds how it stays in place. */
  columna: "hidden lg:flex lg:w-60 lg:flex-col bg-[#0f172a] text-white",
  cabeza: "shrink-0 px-5 py-4",
  volver: "mt-3 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-white/60 transition-colors hover:bg-white/10 hover:text-white",
  lista: "flex-1 overflow-y-auto px-3 py-2",
  separador: "mt-4 border-t border-white/10 pt-3",
  grupo: "mb-1 px-3 text-[10px] font-semibold uppercase text-white/35",
  fila: "relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
  filaActiva: "bg-white/10 text-white",
  filaInactiva: "text-white/55 hover:bg-white/5 hover:text-white",
  marca: "absolute left-0 h-5 w-1 rounded-r bg-[#38bdf8]",
  iconoActivo: "text-[#38bdf8]",
  pie: "border-t border-white/10 p-3",
  /** The header of a phone and its rail of sections. */
  cabecera: "ccr-tope-seguro lg:hidden bg-[#0f172a] text-white",
  riel: "scrollbar-none flex gap-1 overflow-x-auto px-2",
  pestana: "relative flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors",
  pestanaActiva: "border-[#38bdf8] text-white",
  pestanaInactiva: "border-transparent text-white/60 hover:text-white",
  contenido: "mx-auto w-full max-w-[1320px] px-4 sm:px-6 lg:px-8 py-6",
} as const;

/** The rail of a phone brings the section that is open into view, without an animation. */
export function centrarEnElRiel(riel: HTMLElement | null, actual: HTMLElement | null | undefined) {
  if (!riel || !actual) return;
  riel.scrollTo({ left: Math.max(0, actual.offsetLeft - (riel.clientWidth - actual.offsetWidth) / 2), behavior: "instant" });
}
