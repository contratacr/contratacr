// Results by campaign and ad for /admin/analitica. Caller already checked the administrator (getAdminUser).
import { createHash } from "node:crypto";
import { usableProfessional } from "@/lib/analytics/growth-contract";
import { readAllAdminRows, readAllRowsAfter } from "@/lib/admin/read-all-rows";
import { readArea } from "@/lib/data-d1";
import type { createAdminClient } from "@/lib/supabase/admin";
import { crDay, summarizeAds, type AdSummary, type Tag } from "./campaign-ads-summary";
import { periodWindow, type AnalyticsPeriod } from "./periods";

type Db = ReturnType<typeof createAdminClient>;
export type CampaignAds = AdSummary & {
  /** First day with an anonymous count. Null: none yet, or the count could not be read. */
  countedSince: string | null;
  counted: boolean;
};

const chunks = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / 100) }, (_, i) => list.slice(i * 100, i * 100 + 100));
function must<T>(result: { data: T[] | null; error: unknown }): T[] {
  if (result.error || !result.data) throw result.error ?? new Error("empty");
  return result.data;
}

export async function getCampaignAds(period: AnalyticsPeriod, db: Db): Promise<CampaignAds> {
  const range = periodWindow(period);
  const from = new Date(range.from).toISOString(), to = new Date(range.to).toISOString();

  // The anonymous count: without migration 965 the rest of the table is still shown.
  type Count = { day: string; source: string; campaign: string; content: string; arrivals: number };
  const counts = await readAllAdminRows((a, b) => db.from("arrival_counts").select("day, source, campaign, content, arrivals")
    .gte("day", crDay(range.from)).lte("day", crDay(range.to)).order("day").order("source").order("campaign").order("content").range(a, b));
  const first = counts.error ? null : await db.from("arrival_counts").select("day").order("day").limit(1);
  if (counts.error) console.warn("[campaign-ads] arrivals unavailable", counts.error);

  type Profile = { id: string; role: string | null; created_at: string; acquisition_source: string | null; acquisition_campaign: string | null; acquisition_content: string | null };
  const admins = must(await readAllRowsAfter((after, limit) => {
    const query = db.from("profiles").select("id").eq("role", "admin");
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (r) => r.id)) as { id: string }[];
  const adminIds = new Set(admins.map((a) => a.id));
  const adminHashes = new Set(admins.map((a) => createHash("sha256").update(a.id).digest("hex")));
  const profiles = (must(await readAllRowsAfter((after, limit) => {
    const query = db.from("profiles").select("id, role, created_at, acquisition_source, acquisition_campaign, acquisition_content").gte("created_at", from).lte("created_at", to);
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (r) => r.id)) as Profile[]).filter((p) => p.role && !adminIds.has(p.id));

  const pros = new Map<string, Record<string, unknown>>();
  const activity: { account: string; at: string }[] = [];
  for (const ids of chunks(profiles.map((p) => p.id))) {
    const found = await db.from("professionals").select("profile_id, services, whatsapp, provincia_id, coverage_country, coverage_provincias, coverage_areas, is_banned, oculto_del_buscador, verification_status, profiles(is_disabled)").in("profile_id", ids);
    for (const p of must(found) as unknown as Record<string, unknown>[]) pros.set(p.profile_id as string, p);
    const used = await readAllAdminRows((a, b) => db.from("app_usage_events").select("viewer_user_id, created_at").in("viewer_user_id", ids).order("event_key").range(a, b));
    for (const u of must(used) as { viewer_user_id: string; created_at: string }[]) activity.push({ account: u.viewer_user_id, at: u.created_at });
  }

  // Contacts to professionals with their ad: the receipt the server writes when it opens WhatsApp or shows the telephone.
  const receipts = must(await readAllAdminRows((a, b) => readArea("actividad", db).from("growth_conversion_events").select("event_id, actor_hash, attribution")
    .eq("action", "service_contact").eq("is_baseline", false).gte("created_at", from).lte("created_at", to).order("event_id").range(a, b))) as { actor_hash: string; attribution: Tag | null }[];
  const clicks = must(await readAllRowsAfter((after, limit) => {
    const query = readArea("actividad", db).from("interaction_events").select("id, viewer_user_id, metadata").eq("event_type", "campaign_click").gte("created_at", from).lte("created_at", to);
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  }, (r) => r.id)) as { viewer_user_id: string | null; metadata: { campana?: string; contenido?: string } | null }[];

  const summary = summarizeAds({
    arrivals: counts.error ? null : (counts.data as Count[]),
    accounts: profiles.map((p) => {
      const pro = pros.get(p.id);
      return { id: p.id, createdAt: p.created_at, pro: !!pro || p.role === "professional", published: !!pro && usableProfessional(pro),
        tag: { source: p.acquisition_source, campaign: p.acquisition_campaign, content: p.acquisition_content } };
    }),
    contacts: receipts.filter((r) => !adminHashes.has(r.actor_hash)).map((r) => ({ tag: r.attribution ?? {} })),
    visits: clicks.filter((c) => !c.viewer_user_id || !adminIds.has(c.viewer_user_id)).map((c) => ({ campaign: c.metadata?.campana, content: c.metadata?.contenido })),
    activity,
  });
  return { ...summary, counted: !counts.error, countedSince: (first?.data?.[0]?.day as string | undefined) ?? null };
}
