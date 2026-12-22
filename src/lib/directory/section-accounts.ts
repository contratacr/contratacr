import { searchProfessionals } from "@/lib/queries/professionals";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { getProvinceBySlugOrId, PROVINCES } from "@/lib/data/cr-geography";
import { confirmedLegacyLinks } from "./legacy-links-server";
import { DIRECTORY_READ_DEADLINE_MS } from "./read-deadline";
import { withoutDuplicatePros } from "./section-merge";
import type { PlaceSearchItem } from "./search-schemas";
import { businessIdsForView } from "./service-business-sections";
import { normalizeText } from "./ranking";

/** The filters this block understands. With any other one on (open now, a price, a text, the visible map…) the account's
 * data cannot answer it, so the block is left out rather than shown against the filter. */
const KNOWN = new Set(["province", "canton", "kind", "cuisine", "soda", "sort", "lat", "lng", "page"]);

/**
 * Accounts that ARE this section's kind of business but registered with a professional profile (LEGACY_BUSINESS_CATEGORIES,
 * main category only, as the migration to places). No service division lists them, so the section page shows them in a
 * block of their own (owner 2026-12-21: never one list with the places, never dropped). Accounts already turned into a
 * place are left out: the place is their page.
 */
export async function loadSectionAccounts(section: string, values: Record<string, string | undefined>): Promise<ProfessionalCardData[]> {
  if (Object.entries(values).some(([k, v]) => !!v && !KNOWN.has(k))) return [];
  const ids = businessIdsForView(section, values);
  if (!ids.length) return [];
  const province = values.province ? PROVINCES.find((p) => normalizeText(p.name) === normalizeText(values.province!)) ?? getProvinceBySlugOrId(values.province) : undefined;
  const canton = values.canton ? (province ? [province] : PROVINCES).flatMap((p) => p.cantons).find((c) => normalizeText(c.name) === normalizeText(values.canton!)) : undefined;
  // A place name that is not on the map of the country: nothing can be said to be in it.
  if ((values.province && !province) || (values.canton && !canton)) return [];
  const read = (async () => {
    const pros = await searchProfessionals({ categoryIds: ids, provinceId: province?.id, cantonId: canton?.id, sortBy: "rating" });
    const own = pros.filter((p) => ids.includes(canonicalServiceId(p.categoryId)) || ids.includes(p.categoryId));
    const linked = await confirmedLegacyLinks(own.map((p) => p.id));
    return own.filter((p) => !linked.has(p.id));
  })();
  return Promise.race([
    read.catch((error) => { console.error("[section-accounts] could not load", section, error); return [] as ProfessionalCardData[]; }),
    new Promise<ProfessionalCardData[]>((resolve) => setTimeout(() => resolve([]), DIRECTORY_READ_DEADLINE_MS)),
  ]);
}

/** Minus the accounts that already are one of the places listed on the page (same phone, or same name and canton). */
export const accountsNotListed = (accounts: readonly ProfessionalCardData[], places: readonly PlaceSearchItem[]) => withoutDuplicatePros(accounts, places);
