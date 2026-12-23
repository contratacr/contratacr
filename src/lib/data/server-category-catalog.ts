import "server-only";
import { cache } from "react";
import { getApprovedCatalog } from "@/lib/data/approved-catalog-cache";
import { getCustomCategories, setCategoryFeatureOverrides, setCustomCategories } from "@/lib/data/categories";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// React shares I/O only inside the current render/request. Never keep a pending
// promise in module state: Workers cannot await another request's I/O safely.
// R2 supplies cross-request caching; each new request sees admin publications.
// The root layout waits for this before the first byte of every page (instant load, 2026-11-29): an expired snapshot
// is served at once (approved-catalog-cache.ts), so the bound only matters on a cold miss; then the page renders with
// the last value or the built-in catalogue instead of waiting for the database.
const catalogForRequest = cache(() => withPromiseTimeout(getApprovedCatalog(), 1_500, "catálogo de servicios: tiempo agotado"));
let ultimoCatalogoEnTexto: string | null = null;

function install(raw: string) {
  const catalog = JSON.parse(raw) as Awaited<ReturnType<typeof getApprovedCatalog>>;
  setCategoryFeatureOverrides(catalog.categoryFlags);
  setCustomCategories(catalog.categories, catalog.groups);
}

export async function ensureServerCategoryCatalog(): Promise<void> {
  try {
    const catalog = await catalogForRequest();
    const raw = JSON.stringify(catalog);
    // The client and server receive the exact same catalogue. Avoid resetting
    // the registry when nothing changed; restore it after a development reload.
    if (raw !== ultimoCatalogoEnTexto || getCustomCategories().length === 0) install(raw);
    ultimoCatalogoEnTexto = raw;
  } catch (error) {
    console.warn("[categories] server catalogue not refreshed", error instanceof Error ? error.message : error);
    // Keep the last completed value on transient failure, never cache a partial
    // database result or leave every future request waiting on a failed promise.
    if (ultimoCatalogoEnTexto && getCustomCategories().length === 0) install(ultimoCatalogoEnTexto);
  }
}

/** Before a search: with only the built-in list (an isolate that has not read the catalogue yet) it finds fewer people and shows
 * service names uncorrected, and that answer was then kept for everybody. Free once the isolate has a catalogue. */
export async function catalogoAntesDeBuscar(): Promise<void> {
  if (ultimoCatalogoEnTexto !== null && getCustomCategories().length > 0) return;
  await ensureServerCategoryCatalog();
}

/** Same serialized registry for server prerender and client hydration. */
export async function catalogoParaElCliente(): Promise<string | null> {
  await ensureServerCategoryCatalog();
  return ultimoCatalogoEnTexto;
}
