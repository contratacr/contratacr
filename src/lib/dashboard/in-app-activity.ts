import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { lectorDeSolicitudes } from "@/lib/projects/copia";

/**
 * What happened inside ContrataCR for one professional (owner 2026-12-24): requests, messages and proposals are in the app now,
 * so visits and WhatsApp taps alone no longer tell the story. Only counts of rows that exist; nothing here says a job was done.
 * Four small reads by professional, no new tables or functions. `null` when they could not be read: the panel hides the group.
 */
export type InAppActivity = { requests: number; conversations: number; proposalsSent: number; proposalsAccepted: number; reviews: number };

const since = (days: number) => (days === 0 ? "1970-01-01T00:00:00Z" : new Date(Date.now() - days * 86_400_000).toISOString());

export type OwnProfessional = { id: string; review_count?: number | null };
/** The professional profile of this account, or null when it has none; undefined: it could not be read. */
export async function ownProfessional(userId: string): Promise<OwnProfessional | null | undefined> {
  const { data, error } = await createAdminClient().from("professionals").select("id, review_count").eq("profile_id", userId).maybeSingle();
  return error ? undefined : data as OwnProfessional | null;
}

/** `userId` comes from the verified session, never from the browser's request. `known`: its profile, when the caller already read it. */
export async function inAppActivity(userId: string, days: number, known?: OwnProfessional | null): Promise<InAppActivity | null> {
  try {
    const db = createAdminClient();
    const from = since(days);
    const pro = known === undefined ? await ownProfessional(userId) : known;
    if (!pro) return null;
    const id = String(pro.id), copia = lectorDeSolicitudes();
    const [requests, conversations, proposals] = await Promise.all([
      // «Solicitar cotización» from the profile: sent to this professional alone.
      copia.from("projects").select("id", { count: "exact", head: true }).eq("target_professional_id", id).gte("created_at", from),
      db.from("direct_conversations").select("id", { count: "exact", head: true }).eq("professional_id", id).gte("created_at", from),
      copia.from("proposals").select("status").eq("professional_id", id).is("withdrawn_at", null).gte("created_at", from).limit(1000),
    ]);
    if (requests.error || conversations.error || proposals.error) return null;
    const sent = (proposals.data ?? []) as { status: string }[];
    return {
      requests: requests.count ?? 0,
      conversations: conversations.count ?? 0,
      proposalsSent: sent.length,
      proposalsAccepted: sent.filter((p) => p.status === "accepted").length,
      reviews: Number(pro.review_count ?? 0) || 0,
    };
  } catch (error) {
    console.error("[dashboard/activity] in-app counts", error);
    return null;
  }
}

/** Proposals received by each of the person's own requests. `null`: could not be read. */
export async function proposalsByRequest(projectIds: string[], days: number): Promise<Record<string, number> | null> {
  if (projectIds.length === 0) return {};
  try {
    const { data, error } = await lectorDeSolicitudes().from("proposals").select("project_id")
      .in("project_id", projectIds.slice(0, 100)).is("withdrawn_at", null).gte("created_at", since(days)).limit(1000);
    if (error) return null;
    const counts: Record<string, number> = {};
    for (const row of (data ?? []) as { project_id: string }[]) counts[row.project_id] = (counts[row.project_id] ?? 0) + 1;
    return counts;
  } catch {
    return null;
  }
}
