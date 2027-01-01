import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MeasurementReport } from "@/lib/analytics/measurement-report";
import { getCampaignAds, type CampaignAds } from "./campaign-ads";
import { getAdminBusinessAnalytics, type BusinessAnalytics } from "./business-analytics";
import { getAdminMeasurement } from "./measurement";
import { getPublicationAnswers, NADA_LEIDO, type PublicationAnswers } from "./publication-answers";
import type { AnalyticsPeriod } from "./periods";
import { getAdminReports, unavailableReports, type AdminReports, type Remember } from "./reports";

// What /admin/analitica shows. The caller has already checked the administrator (getAdminUser): never call it before.
// One database client for the whole page, so its limit of requests at a time covers the three reports together.

// Kept in the isolate's memory, not in the shared data cache: that one answers with an old copy first and refreshes later
// (numbers of yesterday on the first visit of the day), and the blocks carry names of accounts. Only finished, complete
// blocks: a block that failed is read again on the next visit or retry, and the ones that worked are not.
const KEEP_MS = 5 * 60_000;
const kept = new Map<string, { at: number; value: unknown }>();
export const rememberBlock: Remember = async <T,>(key: string, load: () => Promise<T>, complete: (value: T) => boolean): Promise<T> => {
  const hit = kept.get(key), now = Date.now();
  if (hit && now - hit.at < KEEP_MS) return hit.value as T;
  const value = await load();
  if (complete(value)) kept.set(key, { at: now, value });
  else kept.delete(key);
  return value;
};
/** Tests only. */
export function forgetBlocks() { kept.clear(); }

export type AdminAnalyticsData = { reports: AdminReports; measurement: MeasurementReport; business: BusinessAnalytics | null; answers: PublicationAnswers; campaignAds: CampaignAds | null };

/** Never throws: a report that fails whole is a report with nothing available. */
export async function getAdminAnalytics(period: AnalyticsPeriod): Promise<AdminAnalyticsData> {
  const failed = (name: string, error: unknown) => console.error(`[analytics] ${name}`, error);
  const noMeasurement: MeasurementReport = { period, operations: null, consent: null, campaigns: null };
  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient({ reports: true });
  } catch (error) {
    failed("client", error);
    return { reports: unavailableReports(period), measurement: noMeasurement, business: null, answers: NADA_LEIDO, campaignAds: null };
  }
  const [reports, measurement, business, answers, campaignAds] = await Promise.all([
    getAdminReports("es", period, { db, remember: rememberBlock }).catch((error) => { failed("reports", error); return unavailableReports(period); }),
    rememberBlock(`measurement:${period}`, () => getAdminMeasurement(period, db), (m) => m.operations !== null && m.consent !== null && m.campaigns !== null)
      .catch((error) => { failed("measurement", error); return noMeasurement; }),
    rememberBlock(`business:${period}`, () => getAdminBusinessAnalytics(period, db), (b) => b.available)
      .catch((error) => { failed("business", error); return null; }),
    // Always the last four weeks: the period of the page does not change it.
    rememberBlock("answers", () => getPublicationAnswers(db), (a) => Object.values(a).every((parte) => parte !== null))
      .catch((error) => { failed("answers", error); return NADA_LEIDO; }),
    rememberBlock(`campaign-ads:${period}`, () => getCampaignAds(period, db), (c) => c.counted)
      .catch((error) => { failed("campaign ads", error); return null; }),
  ]);
  return { reports, measurement, business, answers, campaignAds };
}
