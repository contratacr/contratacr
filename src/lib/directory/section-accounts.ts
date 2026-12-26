import { searchProfessionals } from "@/lib/queries/professionals";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { getProvinceBySlugOrId, PROVINCES } from "@/lib/data/cr-geography";
import { outOfTime } from "@/lib/edge-cache/out-of-time";
import { perfilesBloqueadosPor } from "@/lib/queries/bloqueos";
import { markDegradedRender } from "@/lib/supabase/bounded-fetch";
import { readingPerson } from "@/lib/session/gateway";
import { createClient } from "@/lib/supabase/server";
import { confirmedLegacyLinks } from "./legacy-links-server";
import { DIRECTORY_READ_DEADLINE_MS } from "./read-deadline";
import { mainTradeFirst } from "./section-list";
import { withoutDuplicatePros } from "./section-merge";
import type { PlaceSearchItem } from "./search-schemas";
import { businessIdsForView } from "./service-business-sections";
import { servicesOfView, sharedServicesOfView } from "./group-tree";
import { normalizeText } from "./ranking";

/** The filters this block understands. With any other one on (open now, a price, a text, the visible map…) the account's
 * data cannot answer it, so the block is left out rather than shown against the filter. */
const KNOWN = new Set(["province", "canton", "kind", "cuisine", "soda", "sort", "lat", "lng", "page"]);

/**
 * Accounts that ARE this section's kind of business but registered with a professional profile (LEGACY_BUSINESS_CATEGORIES,
 * main category only, as the migration to places), plus the professionals of the services merged into this category
 * (category-tree.ts `services`: mechanics in Talleres mecánicos), whoever offers them. The section page shows them in the
 * one list of the category (section-list.ts, owner 2026-12-22). Accounts already turned into a
 * place are left out: the place is their page.
 */
export async function loadSectionAccounts(section: string, values: Record<string, string | undefined>): Promise<ProfessionalCardData[]> {
  // «Barberías» (/belleza?q=barber) is a category, not a typed text.
  const byName = sharedServicesOfView(section, values);
  if (Object.entries(values).some(([k, v]) => !!v && !KNOWN.has(k) && !(k === "q" && byName?.q === v.trim().toLowerCase()))) return [];
  // A category by name lists no business type of the old catalogue: that id does not say it.
  const business = byName ? [] : businessIdsForView(section, values), services = servicesOfView(section, values), shared = byName?.services ?? [];
  const ids = [...business, ...services, ...shared];
  if (!ids.length) return [];
  const province = values.province ? PROVINCES.find((p) => normalizeText(p.name) === normalizeText(values.province!)) ?? getProvinceBySlugOrId(values.province) : undefined;
  const canton = values.canton ? (province ? [province] : PROVINCES).flatMap((p) => p.cantons).find((c) => normalizeText(c.name) === normalizeText(values.canton!)) : undefined;
  // A place name that is not on the map of the country: nothing can be said to be in it.
  if ((values.province && !province) || (values.canton && !canton)) return [];
  const read = (async () => {
    const pros = await searchProfessionals({ categoryIds: ids, provinceId: province?.id, cantonId: canton?.id, sortBy: "rating" });
    const main = (p: ProfessionalCardData) => business.includes(canonicalServiceId(p.categoryId)) || business.includes(p.categoryId);
    const saysSo = (p: ProfessionalCardData) => !!byName && [p.categoryId, ...(p.professions ?? [])].some((id) => shared.includes(canonicalServiceId(id))) && normalizeText([p.fullName, p.businessName, p.bio, ...(p.workplaces ?? []).map((w) => w.name)].filter(Boolean).join(" ")).includes(byName.q);
    // A trade counts wherever the person lists it; a business type only as the main category.
    const own = !services.length && !byName ? pros.filter(main) : pros.filter((p) => main(p) || (p.professions ?? []).some((id) => services.includes(id)) || saysSo(p));
    const linked = await confirmedLegacyLinks(own.map((p) => p.id));
    return mainTradeFirst(own.filter((p) => !linked.has(p.id)), (p) => main(p) || services.includes(canonicalServiceId(p.categoryId)) || shared.includes(canonicalServiceId(p.categoryId)));
  })();
  // Too slow or failed: the page goes on without the block and is marked as degraded, so that copy is never cached.
  return Promise.race([
    read.catch((error) => {
      console.error("[section-accounts] could not load", section, error);
      markDegradedRender("section-accounts");
      return [] as ProfessionalCardData[];
    }),
    outOfTime<ProfessionalCardData[]>(read, [], DIRECTORY_READ_DEADLINE_MS, "section-accounts"),
  ]);
}

/** Minus the accounts that already are one of the places listed on the page (same phone, or same name and canton) and the
 * ones this person blocked. The session is read only when there is something to show. */
export async function accountsNotListed(accounts: readonly ProfessionalCardData[], places: readonly PlaceSearchItem[]): Promise<{ accounts: ProfessionalCardData[]; viewerId?: string }> {
  const own = withoutDuplicatePros(accounts, places);
  if (!own.length) return { accounts: [] };
  const viewer = await createClient().then((supabase) => readingPerson(supabase)).catch(() => null);
  const blocked = await perfilesBloqueadosPor(viewer?.id).catch(() => new Set<string>());
  return { accounts: own.filter((p) => !p.profileId || !blocked.has(p.profileId)), viewerId: viewer?.id };
}
