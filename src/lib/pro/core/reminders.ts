import { clientIdOf, type Request } from "./requests";
import type { Job } from "./jobs";
import type { Store } from "./store";
import { MINUTE } from "./hours";

// The reminder of an appointment, a day before (pro_appointment_reminder_due and _invalidate, migration 772): which are due now in this business, which were already given and
// which of those no longer say the truth. Who of the two wants them, and whether their accounts are open, is of the database: the site looks at it (reminders-today.ts).

export type Due = { request: string; client: string; professional: string; starts: number; ends: number; sendAt: number; to: string[] };
export type Given = { request: string; starts: number; ends: number; recipient: string; at: number; notice: string };
export type Stale = { request: string; starts: number; recipient: string; notice: string; reason: string };

const CR = -6 * 3_600_000, DAY = 86_400_000, SLOT = 15 * MINUTE;
/** A day before, inside 08:00-17:00 of Costa Rica of that same day (pro_appointment_reminder_send_at). */
export function sendAt(starts: number): number {
  const d = starts - DAY, of = (d + CR) % DAY, midnight = d - of;
  return of < 8 * 3_600_000 ? midnight + 8 * 3_600_000 : of > 16 * 3_600_000 + 45 * MINUTE ? midnight + 16 * 3_600_000 + 45 * MINUTE : d;
}
/** Only what was asked from the site: an account that was invited to a job is "confirmed" too, and is no appointment. */
const STANDING = "select r.id, r.client, r.professional_id, j.starts_at, j.ends_at from requests r join jobs j on j.id = r.job_id where r.origin = 'booking' and r.status = 'confirmed' and j.stage = 'scheduled' and j.cancelled = 0 and j.booking_person = r.client and j.client_id = 'reservation-' || r.client";
/** When that hour was agreed, the last time. */
const agreed = (store: Store, request: string, starts: number, ends: number) =>
  store.one<{ at: number }>("select at from request_events where request_id = ? and status = 'confirmed' and action in ('create', 'confirm', 'accept', 'reschedule') and starts_at = ? and ends_at = ? order by position desc limit 1", request, starts, ends)?.at;

export function due(store: Store, owner: string, now: number): Due[] {
  return store.all<{ id: string; client: string; professional_id: string; starts_at: number; ends_at: number }>(`${STANDING} and j.starts_at > ?1 and j.starts_at <= ?1 + ?2 order by j.starts_at, r.id`, now, 2 * DAY).flatMap((r) => {
    const when = sendAt(r.starts_at), at = agreed(store, r.id, r.starts_at, r.ends_at);
    if (now < when || now >= when + SLOT || at === undefined || at > when) return [];
    const to = [...new Set([owner, r.client])].filter((who) => !store.one("select 1 x from reminders where request_id = ? and starts_at = ? and recipient = ?", r.id, r.starts_at, who));
    return to.length ? [{ request: r.id, client: r.client, professional: r.professional_id, starts: r.starts_at, ends: r.ends_at, sendAt: when, to }] : [];
  });
}
export function given(store: Store, g: Given): void {
  store.run("insert into reminders(request_id, starts_at, ends_at, recipient, at, notice_id) select ?, ?, ?, ?, ?, ? where exists(select 1 from requests where id = ?) on conflict do nothing", g.request, g.starts, g.ends, g.recipient, g.at, g.notice, g.request);
}
/** Those that were given and no longer are right: cancelled, finished, moved or agreed again. */
export function stale(store: Store): Stale[] {
  return store.all<{ request_id: string; starts_at: number; ends_at: number; recipient: string; at: number; notice_id: string | null }>("select request_id, starts_at, ends_at, recipient, at, notice_id from reminders where invalidated_at = 0 order by request_id, starts_at, recipient").flatMap((g) => {
    const r = store.one<Request>("select * from requests where id = ?", g.request_id)!, j = r.job_id === null ? undefined : store.one<Job>("select * from jobs where id = ?", r.job_id), at = agreed(store, g.request_id, g.starts_at, g.ends_at);
    const reason = r.status === "cancelled" || j?.cancelled === 1 ? "cancelled" : r.status === "completed" || j?.stage === "completed" ? "completed"
      : !j || r.status !== "confirmed" || j.stage !== "scheduled" || j.booking_person !== r.client || j.client_id !== clientIdOf(r) ? "source_changed"
      : j.starts_at !== g.starts_at || j.ends_at !== g.ends_at ? "rescheduled" : at !== undefined && at > g.at ? "source_changed" : null;
    return reason ? [{ request: g.request_id, starts: g.starts_at, recipient: g.recipient, notice: g.notice_id ?? "", reason }] : [];
  });
}
export function invalidated(store: Store, s: Stale, now: number): void {
  store.run("update reminders set invalidated_at = ?, reason = ? where request_id = ? and starts_at = ? and recipient = ? and invalidated_at = 0", now, s.reason, s.request, s.starts, s.recipient);
}
