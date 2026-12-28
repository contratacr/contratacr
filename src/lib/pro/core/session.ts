import type { ProGrant } from "../access";

// Who asks, in one replaceable piece. The object does not know how the site signs people in: it receives this, read for this request, and decides everything else.
// To change the accounts (another database, another sign-in) only a SessionSource is written; session-today.ts is the one of today.

/** What the accounts say of one person now. A deleted account is `null` where this goes. */
export type Account = { id: string; role: string; disabled: boolean; provider: boolean; banned: boolean; grant: ProGrant; name: string; businessName: string; /** Its public profile, if it has one: without it nobody asks it for anything. */ professional: { id: string; slug: string } | null };
/** When the business attends, as its public profile says (src/lib/work-hours.ts): a week, days that are closed and days with other hours. `end` and `start` are "HH:MM" of Costa Rica. */
export type Hours = { durationMinutes: number; weekly: { weekday: number; start: string; end: string }[]; closedDates: string[]; specialHours: { date: string; start: string; end: string }[] };
export type CoreSession = {
  /** Whoever signed in, after every step that the account asks for. `email` only when it is confirmed. `null`: nobody signed in, and only what a public profile shows can be asked. */
  person: (Account & { email: string | null }) | null;
  /** The account of the business where the person is working: the same one, or that of somebody else. */
  owner: Account | null;
  /** When the two were read. An old answer is not believed. */
  readAt: number;
  /** The hours of the business, only for what needs them: `null`, it has none; without this piece, what depends on the hours is refused. */
  hours?: Hours | null;
  /** The paid plans of the site, one switch for everybody. */
  paywall: boolean;
};
/** `hours`: with the hours of the business. `anybody`: also when nobody signed in. `unsigned`: whoever it is, it is not looked at (a page that is the same for everybody). */
export type Needs = { hours?: boolean; anybody?: boolean; unsigned?: boolean };
/**
 * Who is signed in, for the business that was asked (`null`: their own). `null` back: nobody, or a step is missing. It throws when it is not known.
 * It only reads: whether that person may enter that business is decided by the object.
 */
export type SessionSource = (owner: string | null, needs?: Needs) => Promise<CoreSession | null>;

/** With somebody signed in: what every command has, but the ones of a public profile. */
export type Signed = CoreSession & { person: NonNullable<CoreSession["person"]> };

export const SESSION_MAX_AGE_MS = 60_000;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function account(value: unknown): value is Account {
  const a = value as Account;
  return !!a && typeof a === "object" && UUID.test(a.id) && [a.role, a.name, a.businessName].every((v) => typeof v === "string") && [a.disabled, a.provider, a.banned].every((v) => typeof v === "boolean")
    && (a.professional === null || (!!a.professional && UUID.test(a.professional.id) && typeof a.professional.slug === "string"))
    && (a.grant === null || (typeof a.grant === "object" && typeof a.grant.status === "string" && (a.grant.expires_at === null || typeof a.grant.expires_at === "string")));
}
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/, block = (b: { start: string; end: string }) => !!b && CLOCK.test(b.start) && CLOCK.test(b.end) && b.end > b.start;
function hours(v: unknown): v is Hours {
  const h = v as Hours;
  return !!h && typeof h === "object" && Number.isInteger(h.durationMinutes) && h.durationMinutes >= 15 && h.durationMinutes <= 480 && [h.weekly, h.closedDates, h.specialHours].every(Array.isArray)
    && h.weekly.every((b) => block(b) && Number.isInteger(b.weekday) && b.weekday >= 1 && b.weekday <= 7) && h.closedDates.every((d) => typeof d === "string") && h.specialHours.every((b) => block(b) && typeof b.date === "string");
}
/** The object checks what arrives, even from the site itself: with one thing missing nobody enters. */
export function validSession(value: unknown, owner: string, now: number): value is CoreSession {
  const s = value as CoreSession;
  return !!s && typeof s === "object" && (s.person === null || (account(s.person) && (s.person.email === null || typeof s.person.email === "string"))) && (s.hours === undefined || s.hours === null || hours(s.hours)) && (s.owner === null || (account(s.owner) && s.owner.id === owner))
    && typeof s.paywall === "boolean" && Number.isSafeInteger(s.readAt) && Math.abs(now - s.readAt) <= SESSION_MAX_AGE_MS;
}
