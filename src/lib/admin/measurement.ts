import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { privacyChoiceVersion } from "@/lib/privacy/legal-version";
import { readAllAdminRows, readAllRowsAfter, readAdminRowsByIds } from "./read-all-rows";
import { summarizeContactCampaigns, summarizeConsentReceipts, summarizeOperationalContacts, type MeasurementReport } from "@/lib/analytics/measurement-report";
import { readArea } from "@/lib/data-d1";
import { periodWindow, type AnalyticsPeriod } from "@/lib/admin/periods";

/** Called only after the existing MFA admin gate. No message content, contact details,
 * ad payloads, or account identifiers are returned to the browser. Missing data stays null. */
export async function getAdminMeasurement(period: AnalyticsPeriod, client?: ReturnType<typeof createAdminClient>): Promise<MeasurementReport> {
  const result: MeasurementReport = { period, operations: null, consent: null, campaigns: null };
  const db = client ?? createAdminClient({ reports: true }), now = Date.now();
  const range = periodWindow(period, now), since = range.from;
  const date = new Date(since).toISOString(), until = new Date(range.to).toISOString();
  const { data: profiles, error } = await readAllAdminRows((from, to) => db.from("profiles").select("id,role").eq("role", "admin").order("id").range(from, to), { wave: 1 }).catch(() => ({ data: null, error: true }));
  if (error) return result; // Cannot reliably exclude staff.
  const excluded = new Set((profiles ?? []).filter(p => p.role === "admin").map(p => p.id));
  const excludedHashes = new Set([...excluded].map(id => createHash("sha256").update(id).digest("hex")));
  await Promise.all([
    (async () => {
      try {
        const messages = await readAllRowsAfter((after, limit) => {
          const query = db.from("direct_messages").select("id,conversation_id,sender_id,created_at").gte("created_at", date).lte("created_at", until);
          return (after ? query.gt("id", after) : query).order("id").limit(limit);
        }, (row) => row.id);
        if (messages.error) return;
        const conversations = await readAdminRowsByIds((messages.data ?? []).map(m => m.conversation_id), (ids, from, to) => db.from("direct_conversations").select("id,client_id,professional_profile_id,project_id").in("id", ids).order("id").range(from, to));
        if (conversations.error) return;
        result.operations = summarizeOperationalContacts(conversations.data ?? [], messages.data ?? [], excluded, since, range.to);
      } catch { /* Unknown is not zero. */ }
    })(),
    (async () => {
      try {
        const rows = await readAllRowsAfter((after, limit) => {
          const query = db.from("privacy_choices").select("id,user_id,purpose,accepted,version,recorded_at").in("purpose", ["analytics", "advertising"]).gte("recorded_at", new Date(now - 180 * 86400000).toISOString()).lte("recorded_at", until);
          return (after ? query.gt("id", after) : query).order("id").limit(limit);
        }, (row) => row.id);
        if (!rows.error) result.consent = summarizeConsentReceipts(rows.data ?? [], excluded, now, privacyChoiceVersion("analytics"));
      } catch { /* Unknown is not zero. */ }
    })(),
    (async () => {
      try {
        const rows = await readAllRowsAfter((after, limit) => {
          const query = readArea("actividad", db).from("growth_conversion_events").select("event_id,action,actor_hash,created_at,attribution,status,delivery_mode").eq("is_baseline", false).eq("action", "service_contact").gte("created_at", date).lte("created_at", until);
          return (after ? query.gt("event_id", after) : query).order("event_id").limit(limit);
        }, (row) => row.event_id);
        if (!rows.error) result.campaigns = summarizeContactCampaigns(rows.data ?? [], excludedHashes, since, range.to);
      } catch { /* Unknown is not zero. */ }
    })(),
  ]);
  return result;
}
