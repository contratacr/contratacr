import { askCore } from "./client";
import { sessionToday } from "./session-today";

/** The free hours of a business for its public profile (/api/pro/appointment-requests), from the object. They are asked also by whoever did not sign in. */
export async function freeHours(owner: string, view: "slots" | "calendar", day: string, durationMinutes: number): Promise<{ data: unknown; error: { code: string; message: string } | null }> {
  const r = await askCore(sessionToday, { owner, command: view === "calendar" ? "booking.calendar" : "booking.slots", args: { [view === "calendar" ? "month" : "day"]: day, durationMinutes } }, { hours: true, anybody: true });
  return r.ok ? { data: r.value, error: null } : { data: null, error: { code: r.code, message: r.message } };
}
