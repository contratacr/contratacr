import { headers } from "next/headers";
import type { ReactElement, ReactNode } from "react";
import { MarcoEstable } from "@/components/ui/marco-estable";
import { withinBudget } from "@/lib/search/paint-budget";

/**
 * NAMES FIRST (owner 2026-12-22: «inmediatamente salga el nombre de cada card»). The lists had a loading.tsx. In a page
 * that opens as a document that hid the results twice over: the grey frame went out first, then the whole data payload
 * (about 500 KB of it, before compression) and only at the very end the script that swaps the frame for the list, so the
 * names were in the browser long before they could be seen. The business sections, without a loading.tsx, painted theirs
 * with the first HTML.
 *
 * So a document waits up to PRIMERA_PINTURA_MS for its list and sends it as plain HTML: no frame at all. Only a slower
 * answer gets the frame, once, and the list after it.
 *
 * A navigation inside the app never gets the frame over a list that is already there: a change on the same screen
 * (filters, order, text) keeps its cards until the new ones arrive. From another screen, `alNavegar` says who draws the
 * wait: "marco" sends the frame at once; "esperar" when something else already shows it from the tap (SearchPendingScreen).
 *
 * Every answer goes inside MarcoEstable, so a filter after a slow opening keeps the same screen instead of building it again.
 */
export const PRIMERA_PINTURA_MS = 1000;

/** How this render was asked for: a document (new tab, reload, link from outside) or a step inside the app, and from where. */
export async function comoSePidio(): Promise<{ documento: boolean; desde: string | null }> {
  const h = await headers();
  const destino = h.get("sec-fetch-dest");
  let desde: string | null = null;
  try { desde = new URL(h.get("referer") ?? "").pathname.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/"; } catch { /* no referrer */ }
  return { documento: destino === null || destino !== "empty", desde };
}

async function Tarde({ contenido }: { contenido: Promise<ReactElement> }) {
  return await contenido;
}

export async function pintarConNombres(contenido: Promise<ReactElement>, marco: ReactNode, { alNavegar, mismaPantalla }: { alNavegar: "marco" | "esperar"; mismaPantalla: (ruta: string) => boolean }): Promise<ReactElement> {
  // Whatever happens below, the content is awaited; a failure before that is not an unhandled one.
  contenido.catch(() => undefined);
  const { documento, desde } = await comoSePidio();
  if (!documento && (alNavegar === "esperar" || (desde !== null && mismaPantalla(desde)))) return <MarcoEstable listo marco={null}>{await contenido}</MarcoEstable>;
  if (documento) {
    const listo = await withinBudget(contenido, new Promise<void>((resolve) => setTimeout(resolve, PRIMERA_PINTURA_MS)));
    if (listo.done) return <MarcoEstable listo marco={null}>{listo.value}</MarcoEstable>;
  }
  return <MarcoEstable listo={false} marco={marco}><Tarde contenido={contenido} /></MarcoEstable>;
}
