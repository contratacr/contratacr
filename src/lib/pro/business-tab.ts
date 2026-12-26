/**
 * Sections of Mi panel that belong only to «Mi negocio». An account without access that writes one of these addresses gets its
 * normal Mi panel: the middleware takes the section out before anything is painted, and mi-panel.tsx does it when the access
 * answer arrives later. `pro_quotes` is the old address of «Cotizaciones», which every account may open.
 */
export function isBusinessTab(tab: string | null | undefined): boolean {
  return !!tab && (tab === "pro" || tab.startsWith("pro_")) && tab !== "pro_quotes";
}

/** Mi panel at a business section, with or without a language. The path without its query, or null when it is any other address. */
export function panelWithoutBusiness(pathname: string, search: URLSearchParams): string | null {
  const panel = /^((?:\/en)?\/dashboard\/profesional)\/?$/.exec(pathname);
  return panel && isBusinessTab(search.get("tab")) ? panel[1] : null;
}
