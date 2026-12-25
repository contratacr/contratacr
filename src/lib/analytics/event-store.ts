import type { createAdminClient } from "@/lib/supabase/admin";
import type { EventKind } from "@/lib/data-d1/event-queue";

// Where a usage event is saved (docs/infra/eventos-en-grupo.md). Off (the default), in Supabase, as always. With
// USAGE_EVENTS_D1_WRITE=1, in the queue of D1, which the cron sends to Supabase in groups; if D1 does not take it, in Supabase.
// The caller has already checked consent, administrators and own activity. Server only.

type Row = Record<string, unknown> & { viewer_user_id: string | null };
type Saved = { error: { code?: string; message: string } | null };
type Client = ReturnType<typeof createAdminClient>;
const WAIT_MS = 1_500;

const on = () => process.env.USAGE_EVENTS_D1_WRITE === "1";

async function database() {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { DATOS_D1?: import("@/lib/directory/d1/read").D1Database }).DATOS_D1 ?? null;
  } catch { return null; /* next dev, next start: no Worker */ }
}

/** False also when D1 did not answer in time. It may have it: the same event then reaches Supabase twice, with one identifier. */
async function inQueue(kind: EventKind, rows: Row[]): Promise<boolean> {
  try {
    const db = await database();
    if (!db) return false;
    const [{ enqueueEvents }, { withPromiseTimeout }, { sourceHost }] = await Promise.all([import("@/lib/data-d1/event-queue"), import("@/lib/promise-timeout"), import("@/lib/directory/d1/sync")]);
    return await withPromiseTimeout(enqueueEvents(db, sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL), kind, rows[0]!.viewer_user_id, rows), WAIT_MS, "usage events: write timeout");
  } catch (error) {
    console.warn("[usage-events] saved in the database", error instanceof Error ? error.message.slice(0, 120) : "failed");
    return false;
  }
}

/** `id`: of something that is counted once; otherwise it is made here. */
export async function saveInteraction(db: Client, row: Row & { id?: string }): Promise<Saved> {
  if (!on()) return db.from("interaction_events").insert(row);
  const event = { ...row, id: row.id ?? crypto.randomUUID(), created_at: new Date().toISOString() };
  if (await inQueue("interaction", [event])) return { error: null };
  return db.from("interaction_events").upsert(event, { onConflict: "id", ignoreDuplicates: true });
}

/** What one request brought, all of the same person; `event_id` comes from the browser, which repeats it if it tries again. */
export async function saveJourney(db: Client, rows: (Row & { event_id: string })[]): Promise<Saved> {
  const at = new Date().toISOString(), events = on() ? rows.map((row) => ({ ...row, created_at: at })) : rows;
  if (on() && await inQueue("journey", events)) return { error: null };
  return db.from("app_journey_events").upsert(events, { onConflict: "event_id", ignoreDuplicates: true });
}

/** An account that is deleted: its events that were still waiting. One that slips through is refused by Supabase, where the account no longer exists. */
export async function forgetWaitingEvents(userId: string): Promise<void> {
  // Never set: the queue was never used. `0` (going back): it may still have something.
  if (!process.env.USAGE_EVENTS_D1_WRITE) return;
  const db = await database();
  if (!db) return;
  await import("@/lib/data-d1/event-queue").then((m) => m.forgetEvents(db, userId)).catch((error) => console.warn("[account-deletion] waiting events", error instanceof Error ? error.message.slice(0, 120) : "failed"));
}
