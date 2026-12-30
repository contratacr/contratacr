import type { CoreResult } from "./client";
import type { Home } from "./place-today";

// Which of the two answers a link of /seguimiento: the object, if the job lives there, or the database of before, if it does not. Never both, and never the database
// for something that the object already has. It touches nothing: tracking-today.ts brings the accounts, the database and the object.

export type Face = { business: string; logo: string | null; whatsapp: string | null };
export type TrackingView = Face & { clientFirstName: string; service: string; status: string; description: string; receivedAt: string; promisedOn: string | null; balanceCents: number | null; events: { status: string; note: string; at: string }[] };
type InObject = { here: boolean; tracking: Omit<TrackingView, keyof Face> | null };
/** Each one throws when it does not know. */
export type TrackingSources = {
  on: boolean;
  /** Where that business is; `null`, it is not known. */
  home(owner: string): Promise<Home | null>;
  /** Some businesses are in the database: what it shows is asked at the same time as whose it is, so that nobody waits twice. */
  mixed: boolean;
  /** What the page shows today, from the database (pro_work_tracking_public). */
  before(token: string): Promise<TrackingView | null>;
  /** Whose link it was in the database, also one that was taken back. */
  origin(token: string): Promise<{ owner: string; workId: string } | null>;
  ask(owner: string, args: { token: string; workId: string | null }): Promise<CoreResult>;
  /** The name, picture and WhatsApp of the business now, from its accounts. */
  face(owner: string): Promise<Face | null>;
};

/** The business that a link made in the object says it is of (newToken in tracking.ts). Whether it is, that business says. */
export function ownerIn(token: string): string | null {
  const all = [...atob(token.replaceAll("-", "+").replaceAll("_", "/"))].slice(0, 16).map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  const id = `${all.slice(0, 8)}-${all.slice(8, 12)}-${all.slice(12, 16)}-${all.slice(16, 20)}-${all.slice(20)}`;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ? id : null;
}

/** What to show; `null`, the link opens nothing; `busy`, it is not known now, which is not the same. */
export async function trackingPage(token: string, from: TrackingSources): Promise<TrackingView | null | "busy"> {
  if (!from.on) return from.before(token).catch(() => null);
  try {
    const early = from.mixed ? from.before(token).then((shown) => ({ shown }), () => null) : null;
    const origin = await from.origin(token), owner = origin?.owner ?? ownerIn(token);
    if (!owner) return null;
    const home = await from.home(owner); if (!home) return "busy";
    if (home === "base" || home === "to_object") { const b = await early; return b ? b.shown : "busy"; }
    const answer = await from.ask(owner, { token, workId: origin?.workId ?? null });
    // A business that was erased refuses, and there is nothing to show; one that did not answer may have something newer than the database.
    if (!answer.ok) return answer.code === "42501" || answer.code === "22023" ? null : "busy";
    const { here, tracking } = answer.value as InObject;
    if (!here) return origin ? await from.before(token) : null;
    const face = tracking && (await from.face(owner));
    return tracking && face ? { ...face, ...tracking } : null;
  } catch {
    return "busy";
  }
}
