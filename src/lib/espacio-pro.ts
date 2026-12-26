/**
 * The Pro space keeps its own model of the history (lib/pro/navigation.ts and the editors' traversal guards: they re-push
 * entries to ask before leaving a dirty editor, and count their own sentinels). A shared window opened there must not add
 * entries of lib/cerrar-con-atras.ts on its own; a caller that wants one there still asks for it explicitly.
 * It lives at /pro-preview, in every /dashboard route except Mi panel (/dashboard/pro, the client's project and received
 * quotes, the business panel…) and, inside Mi panel, in the Pro tabs (`pro…` and the appointments workspace).
 */
const RUTA_PRO = /^\/(?:(?:es|en)\/)?(?:dashboard\/(?!profesional(?:\/|$))[^/]|pro-preview(?:\/|$))/;

export function esEspacioPro(pathname: string, search: string): boolean {
  if (RUTA_PRO.test(pathname)) return true;
  const tab = new URLSearchParams(search).get("tab") ?? "";
  return tab === "pro" || tab.startsWith("pro_") || tab === "appointments";
}

export function enEspacioPro(): boolean {
  return typeof window !== "undefined" && esEspacioPro(window.location.pathname, window.location.search);
}
