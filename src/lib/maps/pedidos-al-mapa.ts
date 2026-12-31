// «Buscar en esta zona» and «locate me» are painted with the map's box, before the map exists (owner 2026-12-31: on a
// phone they showed up long after the list). A tap that arrives early is kept here and the map answers it as soon as it
// is ready: also a tap made before React is listening (the inline script below, root layout).

export type PedidoAlMapa = "zona" | "ubicacion";

/** The results map could not be shown: the layout takes its two buttons away. */
export const MAPA_NO_DISPONIBLE = "ccr:map-unavailable";
/** A kept «search this area» is running now: the button shows it. */
export const BUSCANDO_EN_LA_ZONA = "ccr:search-area-busy";

const VIGENCIA_MS = 30_000;
type Pedidos = Partial<Record<PedidoAlMapa, { en: string; a: number; atendido?: boolean }>>;
type Ventana = Window & { __ccrMapa?: Pedidos };

// The screen, not the whole address: «Más cercanos» can add the position to it while the map is still loading.
const aqui = () => window.location.pathname;

export function pedirAlMapa(pedido: PedidoAlMapa): void {
  const w = window as Ventana;
  (w.__ccrMapa ||= {})[pedido] = { en: aqui(), a: Date.now() };
}

/** Asked for here a moment ago, answered or not: nothing the page does on its own goes over it. */
export function loPidio(pedido: PedidoAlMapa): boolean {
  const p = (window as Ventana).__ccrMapa?.[pedido];
  return !!p && p.en === aqui() && Date.now() - p.a < VIGENCIA_MS;
}

/** Is it still waiting for the map? */
export function hayPedido(pedido: PedidoAlMapa): boolean {
  return loPidio(pedido) && !(window as Ventana).__ccrMapa?.[pedido]?.atendido;
}

/** The map answers it: true once, and it is no longer waiting. */
export function tomarPedido(pedido: PedidoAlMapa): boolean {
  const vale = hayPedido(pedido);
  const p = (window as Ventana).__ccrMapa?.[pedido];
  if (p) p.atendido = true;
  return vale;
}

export const EARLY_MAP_TAP_SCRIPT = `(function(w,d){d.addEventListener("click",function(e){var t=e.target&&e.target.closest&&e.target.closest("[data-search-this-area],[data-locate-me]");if(!t)return;(w.__ccrMapa=w.__ccrMapa||{})[t.hasAttribute("data-locate-me")?"ubicacion":"zona"]={en:w.location.pathname,a:Date.now()}},true)})(window,document)`;
