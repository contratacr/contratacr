import type { ProGrant } from "../access";

// Who asks, in one replaceable piece. The object does not know how the site signs people in: it receives this, read for this request, and decides everything else.
// To change the accounts (another database, another sign-in) only a SessionSource is written; session-today.ts is the one of today.

/** What the accounts say of one person now. A deleted account is `null` where this goes. */
export type Account = { id: string; role: string; disabled: boolean; provider: boolean; banned: boolean; grant: ProGrant; name: string; businessName: string };
export type CoreSession = {
  /** Whoever signed in, after every step that the account asks for. `email` only when it is confirmed. */
  person: Account & { email: string | null };
  /** The account of the business where the person is working: the same one, or that of somebody else. */
  owner: Account | null;
  /** When the two were read. An old answer is not believed. */
  readAt: number;
  /** The paid plans of the site, one switch for everybody. */
  paywall: boolean;
};
/**
 * Who is signed in, for the business that was asked (`null`: their own). `null` back: nobody, or a step is missing. It throws when it is not known.
 * It only reads: whether that person may enter that business is decided by the object.
 */
export type SessionSource = (owner: string | null) => Promise<CoreSession | null>;

export const SESSION_MAX_AGE_MS = 60_000;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function account(value: unknown): value is Account {
  const a = value as Account;
  return !!a && typeof a === "object" && UUID.test(a.id) && [a.role, a.name, a.businessName].every((v) => typeof v === "string") && [a.disabled, a.provider, a.banned].every((v) => typeof v === "boolean")
    && (a.grant === null || (typeof a.grant === "object" && typeof a.grant.status === "string" && (a.grant.expires_at === null || typeof a.grant.expires_at === "string")));
}
/** The object checks what arrives, even from the site itself: with one thing missing nobody enters. */
export function validSession(value: unknown, owner: string, now: number): value is CoreSession {
  const s = value as CoreSession;
  return !!s && typeof s === "object" && account(s.person) && (s.person.email === null || typeof s.person.email === "string") && (s.owner === null || (account(s.owner) && s.owner.id === owner))
    && typeof s.paywall === "boolean" && Number.isSafeInteger(s.readAt) && Math.abs(now - s.readAt) <= SESSION_MAX_AGE_MS;
}
