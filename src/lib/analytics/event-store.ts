import type { createAdminClient } from "@/lib/supabase/admin";
import { despuesDeResponder } from "@/lib/after-response";
import type { EventKind } from "@/lib/data-d1/event-queue";
import { SELF_PROFILE_EVENT_TYPES } from "./self-interaction";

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
async function leave(put: (queue: typeof import("@/lib/data-d1/event-queue"), db: import("@/lib/directory/d1/read").D1Database, source: string) => Promise<boolean>): Promise<boolean> {
  try {
    const db = await database();
    if (!db) return false;
    const [queue, { withPromiseTimeout }, { sourceHost }] = await Promise.all([import("@/lib/data-d1/event-queue"), import("@/lib/promise-timeout"), import("@/lib/directory/d1/sync")]);
    return await withPromiseTimeout(put(queue, db, sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL)), WAIT_MS, "usage events: write timeout");
  } catch (error) {
    console.warn("[usage-events] saved in the database", error instanceof Error ? error.message.slice(0, 120) : "failed");
    return false;
  }
}

const inQueue = (kind: EventKind, rows: Row[]) => leave((queue, db, source) => queue.enqueueEvents(db, source, kind, rows[0]!.viewer_user_id, rows));

/** `id`: of something that is counted once; otherwise it is made here. */
export async function saveInteraction(db: Client, row: Row & { id?: string }): Promise<Saved> {
  if (!on()) return db.from("interaction_events").insert(row);
  const event = { ...row, id: row.id ?? crypto.randomUUID(), created_at: new Date().toISOString() };
  if (await inQueue("interaction", [event])) return { error: null };
  return db.from("interaction_events").upsert(event, { onConflict: "id", ignoreDuplicates: true });
}

const OF_A_POST = ["projectId", "project_id", "jobId", "job_id", "offerId", "offer_id"];
/** A visit to a professional, or a contact with one, without asking first whose the profile is: the tables of Supabase decide the same when it arrives (241, 246). False: D1 did not take it, or
 * this is one that they do not look at, and the caller asks as always, with the same `id`. Off by default (docs/infra/visitas-en-grupo.md). */
export async function saveProfileVisit(row: Row & { id: string; event_type: string; metadata: Record<string, unknown> }): Promise<boolean> {
  if (!on() || process.env.VISITS_D1_WRITE !== "1") return false;
  if (row.viewer_user_id && (!SELF_PROFILE_EVENT_TYPES.has(row.event_type) || OF_A_POST.some((key) => key in row.metadata))) return false;
  const event = { ...row, created_at: new Date().toISOString() };
  return leave((queue, db, source) => queue.enqueueEvents(db, source, "interaction", row.viewer_user_id, [event], undefined, true));
}

/** What one request brought, all of the same person; `event_id` comes from the browser, which repeats it if it tries again. */
export async function saveJourney(db: Client, rows: (Row & { event_id: string })[]): Promise<Saved> {
  const at = new Date().toISOString(), events = on() ? rows.map((row) => ({ ...row, created_at: at })) : rows;
  if (on() && await inQueue("journey", events)) return { error: null };
  return db.from("app_journey_events").upsert(events, { onConflict: "event_id", ignoreDuplicates: true });
}

/** The screens wait in D1 too (USAGE_SCREENS_D1_WRITE, only together with the events). */
export const screensInQueue = () => on() && process.env.USAGE_SCREENS_D1_WRITE === "1";
export type Screen = { visitor: string; user: string | null; session: string; screen: string; runtime: string; path: string; tab: string | null; first: boolean };

/** One screen seen. Its own identifiers (session, screen, account) are what Supabase counts once, by whichever way it arrives. */
export async function saveScreen(db: Client, s: Screen): Promise<Saved> {
  if (screensInQueue() && await leave((queue, d1, source) => queue.enqueueScreen(d1, source, { ...s, at: new Date().toISOString() }))) return { error: null };
  return db.rpc("record_app_usage", { p_visitor: s.visitor, p_user_id: s.user, p_session: s.session, p_screen: s.screen, p_runtime: s.runtime, p_path: s.path, p_tab: s.tab, p_first_use: s.first });
}

/** Someone of the team: what Supabase has of them moves to the private file, as always, and what waits in D1 never gets there. */
export async function excludeTeam(db: Client, user: string, session: string, visitor: string): Promise<void> {
  const move = () => db.rpc("exclude_admin_analytics", { p_user: user, p_session: session, p_visitor: visitor });
  let sent: Promise<boolean> | null = null;
  // Never set: nothing ever waited. `0` (going back): it may still have something.
  if (process.env.USAGE_SCREENS_D1_WRITE) try {
    const d1 = await database();
    if (d1) ({ sent } = await (await import("@/lib/data-d1/event-queue")).forgetScreens(d1, user, session, visitor));
  } catch (error) { console.warn("[usage-events] waiting screens", error instanceof Error ? error.message.slice(0, 120) : "failed"); }
  await move();
  // What was on its way at that moment arrives after the move: once more, without anyone waiting for it.
  if (sent) despuesDeResponder(sent.then(async (someone) => { if (someone) await move(); }), "usage-events:team");
}

/** An account that is deleted: its events that were still waiting. One that slips through is refused by Supabase, where the account no longer exists. */
export async function forgetWaitingEvents(userId: string): Promise<void> {
  // Never set: the queue was never used. `0` (going back): it may still have something.
  if (!process.env.USAGE_EVENTS_D1_WRITE) return;
  const db = await database();
  if (!db) return;
  await import("@/lib/data-d1/event-queue").then((m) => m.forgetEvents(db, userId)).catch((error) => console.warn("[account-deletion] waiting events", error instanceof Error ? error.message.slice(0, 120) : "failed"));
}
