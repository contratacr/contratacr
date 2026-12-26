import { isSelfInteraction } from "./self-interaction";
import { saveInteraction } from "./event-store";
import { analyticsActor } from "@/lib/analytics/admin-activity";
import { analyticsPlatform } from "./platform";
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { COOKIE_ADMIN_EXCLUDED, COOKIE_SIN_ANALITICA, esPeticionAutomatizada } from "@/lib/analytics/trafico-automatizado";
import { createAdminClient } from "@/lib/supabase/admin";
import type { InteractionEventType } from "@/lib/analytics/interaction-events";

// Best-effort first-party analytics written from server code (pages and
// route handlers). Never throws, never awaits the database on the request
// path longer than the insert itself, and never records anything that could
// identify a person beyond what the event needs: free text is capped, the
// visitor is a hash of the analytics session cookie, and the platform comes
// from the cookie the native shell sets.

const ANALYTICS_SESSION_COOKIE = "cc_analytics_sid";

export type ServerInteraction = {
  type: InteractionEventType;
  source: "search" | "jobs" | "offers" | "project" | "assistant" | "api";
  locale?: string | null;
  professionalId?: string | null;
  categoryId?: string | null;
  viewerUserId?: string | null;
  metadata?: Record<string, string | number | boolean | null | undefined>;
};

function clean(value: unknown, max = 100): string | number | boolean | null {
  if (typeof value === "string") return value.trim().slice(0, max);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean" || value === null) return value;
  return null;
}

export async function recordServerInteraction(event: ServerInteraction): Promise<void> {
  try {
    const jar = await cookies();
    if (jar.get("ccr_statistics_consent_v1")?.value !== "accepted") return;
    if (jar.get(COOKIE_ADMIN_EXCLUDED)?.value === "1" || esPeticionAutomatizada(jar.get(COOKIE_SIN_ANALITICA)?.value, (await headers()).get("user-agent"))) return;
    const actor = await analyticsActor(event.viewerUserId);
    if (actor.excluded) return;
    const sessionId = jar.get(ANALYTICS_SESSION_COOKIE)?.value || randomUUID();
    const metadata: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(event.metadata ?? {}).slice(0, 10)) {
      const safeKey = key.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
      const safeValue = clean(value);
      if (safeKey && safeValue !== null && safeValue !== undefined) metadata[safeKey] = safeValue;
    }
    Object.assign(metadata, analyticsPlatform(name => jar.get(name)?.value));
    const db = createAdminClient();
    if (await isSelfInteraction(db, event.professionalId, actor.id, event.type)) return;
    const { error } = await saveInteraction(db, {
      event_type: event.type,
      professional_id: event.professionalId ?? null,
      viewer_user_id: actor.id,
      visitor_hash: createHash("sha256").update(sessionId).digest("hex"),
      source: event.source,
      locale: event.locale === "en" ? "en" : "es",
      category_id: event.categoryId ? String(event.categoryId).slice(0, 100) : null,
      metadata,
    });
    if (error) console.warn("[analytics] server event not recorded", event.type, error.message);
  } catch (error) {
    console.warn("[analytics] server event failed", event.type, error instanceof Error ? error.message : error);
  }
}
