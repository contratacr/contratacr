"use server";
import type { ReactNode } from "react";
import { loadDirectorySearch, type SearchPageParams } from "@/lib/directory/search-server";
import { encodeCursor, type SearchVertical } from "@/lib/directory/search-schemas";
import { placeCardExtras } from "@/lib/directory/card-extras";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import { PlaceCard } from "@/components/directory/place-card";
import { sectionRatingSort } from "@/lib/directory/place-verticals";
import { placeMapPoints } from "@/lib/directory/place-map-points";
import { activeSubcategory, pinVisual } from "@/lib/directory/place-subcategories";
import type { PlacesMapPoint } from "@/components/maps/places-map";
import { chainListId, chainOf, foldChains } from "@/lib/directory/chains";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import type { JoinedBranch } from "@/lib/directory/chain-store";
import { chainNode, ChainRow } from "@/components/directory/chain-line";

/**
 * The next page of a directory section for the infinite results list (owner 2026-11-26: 20 at a time while the person
 * scrolls). Same search, same order, same cards and same pins as the server page; only the cursor changes.
 * `openChains`: the chains whose card is already on the list and its number. Their branches of this page come back apart
 * (`joined`), to go under that card, and their pins carry its number.
 */
export async function morePlaces(section: string, values: Record<string, string>, locale: string, cursor: string, startRank: number, openChains: Record<string, number> = {}): Promise<{ items: ReactNode; next: string | null; count: number; points?: PlacesMapPoint[]; failed?: boolean; openChains?: Record<string, number>; joined?: JoinedBranch[] }> {
  if (!DIR_ENABLED) return { items: null, next: null, count: 0 };
  const sp: SearchPageParams = { ...values, cursor };
  const page = await loadDirectorySearch(section as SearchVertical, sp, { defaultSort: sectionRatingSort(section) ? "best_rated" : "relevance" });
  // Not the end of the list: the client asks again.
  if (!page.ok) return { items: null, next: cursor, count: 0, failed: true };
  const places = page.result.items.flatMap((it) => (it.kind === "place" ? [it] : []));
  const extras = await placeCardExtras(places.map((p) => p.slug));
  const next = page.result.nextCursor ? encodeCursor(page.result.nextCursor) : null;
  // From the browser: only whole numbers count.
  const open = new Map(Object.entries(openChains ?? {}).filter(([, n]) => Number.isSafeInteger(n) && n > 0));
  const { rows, joined } = foldChains(places, (p) => p, { q: page.values.q, brand: page.values.brand }, new Set(open.keys()));
  const base = rutaConIdioma(locale, `/${section}?${new URLSearchParams(values)}`), list = chainListId(section, values);
  const chains = rows.map((f) => chainNode(f, { counts: page.facets?.facets.options?.chains, complete: !next, href: base, list, locale, extras }));
  const items = rows.map(({ row: item, asked, branches }, n) => (
    <li key={item.key} className="ccr-search-card-slot min-w-0">
      <PlaceCard item={item} locale={locale} rank={startRank + n} extra={extras[item.slug] ?? null} chain={chains[n]} branch={asked || branches.length > 0} />
    </li>
  ));
  const rankOf = new Map([
    ...rows.flatMap(({ row, branches }, n) => [row, ...branches].map((p) => [p.slug, startRank + n] as const)),
    ...joined.map(({ key, place }) => [place.slug, open.get(key)!] as const),
  ]);
  // Their pins too (2026-11-27): the results map adds them without moving the camera (ccr:places-map-add).
  const points = placeMapPoints(places, locale, startRank, true, pinVisual(section, page.values, activeSubcategory(section, page.values)), extras).map((p) => ({ ...p, rank: rankOf.get(p.id) ?? p.rank }));
  return {
    items, next, count: rows.length, points,
    openChains: Object.fromEntries(rows.flatMap((f, n) => (chains[n] && f.chain ? [[f.chain.key, startRank + n] as const] : []))),
    joined: joined.map(({ key, place }) => ({ key, row: <ChainRow item={place} word={chainOf(place)!.word} extra={extras[place.slug] ?? null} locale={locale} /> })),
  };
}
