/**
 * Sections of Mi panel that belong only to «Mi negocio». An account without access that writes one of these addresses gets its
 * normal Mi panel: the middleware takes the section out before anything is painted, and mi-panel.tsx does it when the access
 * answer arrives later. `pro_quotes` is the old address of «Cotizaciones», which every account may open.
 */
export function isBusinessTab(tab: string | null | undefined): boolean {
  return !!tab && (tab === "pro" || tab.startsWith("pro_")) && tab !== "pro_quotes";
}

/** The address of a business section in its own panel (/dashboard/pro, owner 2026-12-29), from its old address in Mi panel; null when it is any other address.
 * `inside`: asked from that panel, where «Cotizaciones» is the business's own section and not the one of Mi panel. */
export function businessAddress(href: string, inside = false): string | null {
  const match = /^(\/(?:en|es))?\/dashboard\/profesional\/?\?([^#]*)$/.exec(href);
  if (!match) return null;
  const params = new URLSearchParams(match[2]);
  if (inside && params.get("tab") === "quotes") params.set("tab", "pro_estimates");
  if (!isBusinessTab(params.get("tab"))) return null;
  params.delete("mode");
  return `${match[1] ?? ""}/dashboard/pro?${params}`;
}
/** The assistant asks the open panel of «Mi negocio» to show a section without loading the page again (cancelled = it did). */
export const OPEN_IN_BUSINESS = "ccr:abrir-en-mi-negocio";

/** Mi panel at a business section, with or without a language. The path without its query, or null when it is any other address. */
export function panelWithoutBusiness(pathname: string, search: URLSearchParams): string | null {
  const panel = /^((?:\/en)?\/dashboard\/profesional)\/?$/.exec(pathname);
  return panel && isBusinessTab(search.get("tab")) ? panel[1] : null;
}
