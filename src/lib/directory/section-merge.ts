import { compareByRating } from "../search/ranking";
import { listingBand, normalizeText, rankDirectory, type DirectoryItem, type DirectoryQuery } from "./ranking";
import { toRankingItem, type PlaceSearchItem } from "./search-schemas";

// ONE LIST PER SECTION (owner 2026-12-07): a search for a business section ("veterinarias", or the old "Veterinaria"
// category) shows the section's places AND the providers of the old model that are that kind of business
// (LEGACY_BUSINESS_CATEGORIES), in one list, without duplicates and ranked by the same rule as the places
// (ranking.ts: chosen place first, then reviewed, then owner-managed or team-added, then the rest). Pure, no I/O.

/** The fields of an old-model provider card this module reads. */
export type LegacyProLike = {
  id: string;
  fullName?: string | null;
  businessName?: string | null;
  ratingAvg?: number | null;
  reviewCount?: number | null;
  verificationStatus?: string | null;
  provinceName?: string | null;
  cantonName?: string | null;
  lat?: number | null;
  lng?: number | null;
  whatsapp?: string | null;
  callPhone?: string | null;
  createdAt?: string | null;
};

export type SectionEntry<P extends LegacyProLike> =
  | { kind: "place"; key: string; item: PlaceSearchItem }
  | { kind: "pro"; key: string; pro: P };

/** Last 8 digits of a Costa Rican number (with or without +506, spaces or dashes); null when shorter. */
export function phoneKey(value: string | null | undefined): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-8) : null;
}

const proName = (pro: LegacyProLike) => (pro.businessName ?? "").trim() || (pro.fullName ?? "").trim();

function haversine(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The provider as ranking.ts sees it. Its own account keeps the profile (the old model had no unclaimed providers),
 * so it counts as owner-managed; reviews and rating are its own. Distance only when the search has a point.
 */
export function legacyProRankItem(pro: LegacyProLike, point?: { lat: number; lng: number } | null): DirectoryItem {
  const located = point && typeof pro.lat === "number" && typeof pro.lng === "number";
  return {
    id: `pro:${pro.id}`,
    kind: "place",
    name: proName(pro),
    adminArea1: pro.provinceName ?? null,
    adminArea2: pro.cantonName ?? null,
    ratingAvg: pro.ratingAvg ?? null,
    reviewCount: pro.reviewCount ?? 0,
    verificationStatus: pro.verificationStatus === "verified" ? "verified" : null,
    distanceKm: located ? Math.round(haversine(point.lat, point.lng, pro.lat as number, pro.lng as number) * 1000) / 1000 : null,
    createdAt: pro.createdAt ?? null,
    // Same scale as dir_search's dataScore: the card only knows the phone (WhatsApp or call).
    dataScore: phoneKey(pro.whatsapp) || phoneKey(pro.callPhone) ? 3 : 0,
    ownerManaged: true,
    teamAdded: false,
  };
}

/**
 * Providers that are not already one of the places: drops the ones linked to a place by the migration (`linked`, the
 * confirmed rows of dir_place_legacy_links) and the ones with the same phone, or the same name in the same canton, as a
 * place of the list. The place wins: it is the business profile.
 */
export function withoutDuplicatePros<P extends LegacyProLike>(pros: readonly P[], places: readonly PlaceSearchItem[], linked: ReadonlySet<string> = new Set()): P[] {
  const phones = new Set(places.map((p) => phoneKey(p.phone)).filter((k): k is string => !!k));
  const names = new Set(places.map((p) => `${normalizeText(p.name)}|${normalizeText(p.address.adminArea2)}`));
  return pros.filter((pro) => {
    if (linked.has(pro.id)) return false;
    if ([pro.whatsapp, pro.callPhone].some((v) => { const k = phoneKey(v); return !!k && phones.has(k); })) return false;
    return !names.has(`${normalizeText(proName(pro))}|${normalizeText(pro.cantonName)}`);
  });
}

/** Places and providers of one section in one ranked list (same comparator for both). */
export function mergeSectionEntries<P extends LegacyProLike>(
  places: readonly PlaceSearchItem[],
  pros: readonly P[],
  query: Pick<DirectoryQuery, "text" | "adminArea1" | "adminArea2" | "adminArea3" | "sort" | "now"> = {},
  point?: { lat: number; lng: number } | null,
): SectionEntry<P>[] {
  type Ranked = DirectoryItem & { entry: SectionEntry<P> };
  const items: Ranked[] = [
    ...places.map((item) => ({ ...toRankingItem(item), entry: { kind: "place" as const, key: item.key, item } })),
    ...pros.map((pro) => ({ ...legacyProRankItem(pro, point), entry: { kind: "pro" as const, key: `pro:${pro.id}`, pro } })),
  ];
  return rankDirectory(items, query).map((r) => r.item.entry);
}

/**
 * ONE list for a service search (owner 2026-12-26: «no hay negocios ni profesionales, es lo mismo todo»): reviewed first,
 * then the ones with an account (every professional has one; a business, once claimed), then the rest. The professionals
 * come in pages, so the businesses nobody manages are the end of the whole list (`tail`), and a reviewed or claimed one
 * takes its place among this page's professionals. `interleave` off (another order, or a late read): all of them last.
 * A business that is one of the professionals of the search (same phone, or same name in the same canton) is left out.
 */
export function mergeServiceBusinesses<P extends LegacyProLike>(page: readonly P[], all: readonly P[], places: readonly PlaceSearchItem[], interleave: boolean) {
  const phones = new Set(all.flatMap((p) => [phoneKey(p.whatsapp), phoneKey(p.callPhone)]).filter((k): k is string => !!k));
  const names = new Set(all.map((p) => `${normalizeText(proName(p))}|${normalizeText(p.cantonName)}`));
  const kept = places.filter((p) => !phones.has(phoneKey(p.phone) ?? "") && !names.has(`${normalizeText(p.name)}|${normalizeText(p.address.adminArea2)}`));
  const entries: ({ kind: "pro"; pro: P } | { kind: "biz"; item: PlaceSearchItem })[] = page.map((pro) => ({ kind: "pro" as const, pro }));
  const signals = (e: (typeof entries)[number]) => (e.kind === "pro" ? legacyProRankItem(e.pro) : toRankingItem(e.item));
  const tail: PlaceSearchItem[] = [];
  for (const item of kept) {
    const own = toRankingItem(item), band = listingBand(own);
    if (!interleave || band === 2) { tail.push(item); continue; }
    const at = entries.findIndex((e) => { const other = signals(e); return band < listingBand(other) || (band === listingBand(other) && compareByRating(own, other) < 0); });
    entries.splice(at < 0 ? entries.length : at, 0, { kind: "biz", item });
  }
  return { entries, tail, places: kept };
}
