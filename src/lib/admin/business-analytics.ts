import { readAdminRowsByIds, readAllAdminRows } from "@/lib/admin/read-all-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLACE_ACTIVITY_LABELS, PLACE_ACTIVITY_METRICS, type PlaceActivityMetric } from "@/lib/directory/place-activity";
import { readArea } from "@/lib/data-d1";
import { claimsSinceFromCopy } from "@/lib/directory/d1/claims";
import { placeSectionById } from "@/lib/directory/place-verticals";
import { placeActivitySummary } from "@/lib/counters/server";
import { periodWindow, type AnalyticsPeriod } from "@/lib/admin/periods";

// ── Analítica › Negocios (2026-12-21). ──
// Reads only EXISTING data of the business directory: the per-day aggregate counters of dir_place_activity_daily
// (migration 580: one count per device, place, metric and Costa Rica day; no person, device or IP stored with a count),
// the place states of dir_places, place reviews and claims. Nothing new is recorded. Best effort: any failure returns
// `available: false` so the panel says «no disponible» instead of showing zeros.

const DAY = 86400000;
/** Contact actions: a visitor decided to reach the business (views, menu views and messages are counted apart). */
export const BUSINESS_CONTACT_METRICS = ["call", "whatsapp", "website", "directions", "order", "reserve", "quote"] as const satisfies readonly PlaceActivityMetric[];

export type BusinessTopPlace = { slug: string; name: string; section: string; contacts: number; views: number };
export type BusinessAnalytics = {
  available: boolean;
  days: number;
  label?: string;
  totals: { metric: PlaceActivityMetric; label: string; now: number; prev: number }[];
  contacts: { now: number; prev: number };
  topPlaces: BusinessTopPlace[];
  bySection: { label: string; value: number }[];
  places: { published: number; claimed: number; pendingClaim: number; hidden: number; closed: number; draft: number };
  reviews: number;
  claims: number;
};

type ActivityRow = { place_id: string; day: string; metric: string; count: number };

/** Costa Rica calendar day (UTC−6 all year), the same day the SQL counters use. */
function crDay(ms: number) { return new Date(ms - 6 * 3600000).toISOString().slice(0, 10); }

function empty(days: number): BusinessAnalytics {
  return {
    available: false, days,
    totals: PLACE_ACTIVITY_METRICS.map(metric => ({ metric, label: PLACE_ACTIVITY_LABELS[metric].es, now: 0, prev: 0 })),
    contacts: { now: 0, prev: 0 }, topPlaces: [], bySection: [],
    places: { published: 0, claimed: 0, pendingClaim: 0, hidden: 0, closed: 0, draft: 0 }, reviews: 0, claims: 0,
  };
}

/** Whole days of Costa Rica (the counters are kept per day), against the same number of days before. `all` shows the last
 * 30 days to keep the read small; the label says so. */
export async function getAdminBusinessAnalytics(period: AnalyticsPeriod, client?: ReturnType<typeof createAdminClient>): Promise<BusinessAnalytics> {
  const shown = period === "all" ? "30" : period, { days, label } = periodWindow(shown);
  try {
    const db = client ?? createAdminClient({ reports: true });
    const now = Date.now();
    const range = periodWindow(shown, now);
    const from = crDay(range.from), to = crDay(range.to), prevFrom = crDay(range.prevFrom), prevTo = crDay(range.from - DAY);
    const sinceIso = new Date(range.from).toISOString(), untilIso = new Date(range.to).toISOString();
    // Only «Ayer» ends before now: the others have no upper bound.
    const endIso = shown === "yesterday" ? untilIso : "9999-12-31T00:00:00Z";
    const places = () => readArea("resenas", db).from("dir_places").select("id", { count: "exact", head: true });

    const [activity, published, claimed, pendingClaim, hidden, closed, draft, reviews, claims] = await Promise.all([
      placeActivitySummary(prevFrom).then(copied => copied ? { data: copied, error: null }
        : readAllAdminRows<ActivityRow>((a, b) => db.from("dir_place_activity_daily").select("place_id, day, metric, count").gte("day", prevFrom)
          .order("day").order("place_id").order("metric").range(a, b), { wave: 1 })),
      places().eq("status", "published"),
      places().eq("claim_status", "claimed"),
      places().in("claim_status", ["claim_pending", "disputed"]),
      places().eq("status", "hidden"),
      places().eq("status", "closed_permanently"),
      places().eq("status", "draft"),
      readArea("resenas", db).from("dir_reviews").select("id", { count: "exact", head: true }).eq("moderation_status", "published").gte("created_at", sinceIso).lte("created_at", endIso),
      (async () => {
        const copied = await claimsSinceFromCopy(sinceIso);
        // The copy only counts «since»: what came after the end of the period is taken out.
        const after = copied !== null && shown === "yesterday" ? await claimsSinceFromCopy(untilIso) : 0;
        if (copied !== null && after !== null) return { count: copied - after, error: null };
        const query = db.from("dir_place_claims").select("id", { count: "exact", head: true }).gte("created_at", sinceIso);
        return await (shown === "yesterday" ? query.lte("created_at", untilIso) : query);
      })(),
    ]);
    if (activity.error) throw activity.error;
    for (const r of [published, claimed, pendingClaim, hidden, closed, draft, reviews, claims]) if (r.error) throw r.error;

    const contactSet = new Set<string>(BUSINESS_CONTACT_METRICS);
    const nowTotals = new Map<string, number>(), prevTotals = new Map<string, number>();
    const perPlace = new Map<string, { contacts: number; views: number }>();
    for (const row of activity.data ?? []) {
      const current = row.day >= from && row.day <= to;
      if (!current && row.day > prevTo) continue;
      const bucket = current ? nowTotals : prevTotals;
      bucket.set(row.metric, (bucket.get(row.metric) ?? 0) + row.count);
      if (!current) continue;
      const entry = perPlace.get(row.place_id) ?? { contacts: 0, views: 0 };
      if (contactSet.has(row.metric)) entry.contacts += row.count;
      if (row.metric === "view") entry.views += row.count;
      perPlace.set(row.place_id, entry);
    }
    const sum = (m: Map<string, number>) => BUSINESS_CONTACT_METRICS.reduce((acc, k) => acc + (m.get(k) ?? 0), 0);

    // Names and sections only for the places with activity in the period (paged IN batches).
    const ids = [...perPlace.keys()];
    const placeRows = ids.length
      ? await readAdminRowsByIds<{ id: string; slug: string; name: string; vertical_id: string }>(ids, (batch, a, b) =>
        readArea("resenas", db).from("dir_places").select("id, slug, name, vertical_id").in("id", batch).order("id").range(a, b))
      : { data: [], error: null };
    if (placeRows.error) throw placeRows.error;
    const byId = new Map((placeRows.data ?? []).map(p => [p.id, p]));
    const sectionName = (vertical: string) => placeSectionById(vertical)?.nameEs ?? vertical;

    const bySectionMap = new Map<string, number>();
    for (const [id, v] of perPlace) {
      const place = byId.get(id);
      if (!place || v.contacts === 0) continue;
      const label = sectionName(place.vertical_id);
      bySectionMap.set(label, (bySectionMap.get(label) ?? 0) + v.contacts);
    }
    const topPlaces = [...perPlace.entries()]
      .filter(([id, v]) => byId.has(id) && (v.contacts > 0 || v.views > 0))
      .sort((a, b) => b[1].contacts - a[1].contacts || b[1].views - a[1].views)
      .slice(0, 10)
      .map(([id, v]) => { const p = byId.get(id)!; return { slug: p.slug, name: p.name, section: sectionName(p.vertical_id), contacts: v.contacts, views: v.views }; });

    return {
      available: true, days, label,
      totals: PLACE_ACTIVITY_METRICS.map(metric => ({ metric, label: PLACE_ACTIVITY_LABELS[metric].es, now: nowTotals.get(metric) ?? 0, prev: prevTotals.get(metric) ?? 0 })),
      contacts: { now: sum(nowTotals), prev: sum(prevTotals) },
      topPlaces,
      bySection: [...bySectionMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value })),
      places: {
        published: published.count ?? 0, claimed: claimed.count ?? 0, pendingClaim: pendingClaim.count ?? 0,
        hidden: hidden.count ?? 0, closed: closed.count ?? 0, draft: draft.count ?? 0,
      },
      reviews: reviews.count ?? 0,
      claims: claims.count ?? 0,
    };
  } catch (err) {
    console.error("[getAdminBusinessAnalytics]", err);
    return empty(days);
  }
}
