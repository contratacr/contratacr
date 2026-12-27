import { cache } from "react";
import type { AuthError, SupabaseClient, User } from "@supabase/supabase-js";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { createAdminClient } from "@/lib/supabase/admin";
import { sessionCookieName, userFromCookies } from "./cookie";
import { localPerson, sessionInCopy, type KnownSession } from "./local-person";
import { sessionCopyOn } from "./session-copy";

// The one door for "who is this person" on the server (docs/infra/salida-de-supabase.md). Accounts still live in Supabase;
// when they move, the callers stay as they are and this file changes.
//
//  livePerson     asks the accounts server. Sees a blocked account or a closed session at once. The default: payments,
//                 account and security, the panel, deletion, documents, private messages, contact details, every write.
//  readingPerson  only to paint non-sensitive things. With SESSION_LOCAL_VERIFY=1 the token is checked here, without a
//                 call; any doubt goes to livePerson. Returns the id alone, on purpose: e-mail, metadata and factors of
//                 a token can be up to one hour old.
//  liveSession    person, role and second-factor level together, all of them live.
//  knownPerson    the ordinary pages and routes. With the sessions in D1 on (docs/infra/sesion-en-d1.md): the token is checked here and D1
//                 says that the session is still open and the account active, without a call. Off, or with any doubt, it is livePerson.
//                 Never for the team, the account and its keys, identity, claims, payments or Pro (isAlwaysLivePath; a test looks).
//  personAtDoor   knownPerson for the routes that came last, with a switch of their own and the error of the accounts server.
//  knownSession   the same with role and second factor; pageUser, the same with what the page paints of that person.

type LiveChecks = Map<string, { expiresAt: number; check: Promise<User | null> }>;
// One map per page render (React's cache; in route handlers and the middleware each call gets a new one, so nothing is
// kept). Layout, second factor and page asked the same question three times for the same token.
const renderChecks = cache((): LiveChecks => new Map());

async function askAccounts(supabase: SupabaseClient): Promise<User | null> {
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user ?? null;
}

/**
 * The person behind the session, confirmed by the accounts server. NEVER throws on a stale, expired or invalid session:
 * a returning visitor with an old refresh token would otherwise see the error screen; they are treated as signed out.
 */
export async function livePerson(supabase: SupabaseClient, timeoutMs = 6_000, checks: LiveChecks = renderChecks()): Promise<User | null> {
  const ask = async () => {
    // The key is the whole token this same client would send, so an answer can never serve another person or session.
    const session = await supabase.auth.getSession().then(({ data }) => data.session, () => null);
    const token = session?.access_token, expiresAt = (session?.expires_at ?? 0) * 1000;
    if (!token || expiresAt <= Date.now()) return askAccounts(supabase);
    const known = checks.get(token);
    if (known && known.expiresAt > Date.now()) {
      // Only a confirmed person is reused. "Nobody" may be a slow network: ask again, as before.
      const user = await known.check.catch(() => null);
      if (user) return user;
    }
    const check = askAccounts(supabase);
    checks.set(token, { expiresAt, check });
    const forget = () => { if (checks.get(token)?.check === check) checks.delete(token); };
    check.then((user) => { if (!user) forget(); }, forget);
    return check;
  };
  try {
    return await withPromiseTimeout(ask(), timeoutMs, "server-auth-timeout");
  } catch {
    return null;
  }
}

const renderKnown = cache((): Map<string, Promise<KnownSession | null>> => new Map());
/** The session of this client by the copy in D1; one question per page render. Null: ask the accounts server. */
async function inCopy(supabase: SupabaseClient): Promise<KnownSession | null> {
  if (!sessionCopyOn()) return null;
  // Renewing it may need the network: no longer than the accounts server itself would be waited for.
  const token = await withPromiseTimeout(supabase.auth.getSession(), 3_000, "session-copy-token-timeout").then(({ data }) => data.session?.access_token, () => null);
  if (!token) return null;
  const known = renderKnown(), asked = known.get(token) ?? sessionInCopy(async () => token);
  known.set(token, asked);
  const answer = await asked;
  // Its life is checked again: the answer may be reused later in a long render.
  return answer && answer.claims.exp * 1000 > Date.now() ? answer : null;
}

export type Person = {
  id: string;
  /** D1 said, in this same request, that the account is open, not of the team, and lacks no second factor: it is not asked again. */
  open?: true;
  /** What the accounts server answered, when it was asked: for whoever checks the second factor. The e-mail and the rest: livePerson. */
  live?: User;
};
/** Who this is, for the ordinary pages and routes, writes included. Whoever needs the e-mail or the name asks livePerson. */
export async function knownPerson(supabase: SupabaseClient, timeoutMs?: number): Promise<Person | null> {
  const known = await inCopy(supabase);
  if (known) return { id: known.id, open: true };
  const live = await livePerson(supabase, timeoutMs);
  return live && { id: live.id, live };
}

/**
 * Who this is, for the routes that asked the accounts server on their own (docs/infra/sesion-en-d1.md, section 8): the search, the activity of the account, a
 * message to support, a suggested service and what the assistant saves. As knownPerson, with a switch of their own: SESSION_DOORS_D1 and, in D1, `doors`
 * (`off`, `compare` or `on`). The error is kept: "could not ask" is not "nobody", and each route answers it as before.
 */
export async function personAtDoor(supabase: SupabaseClient): Promise<{ person: Person | null; error: AuthError | null }> {
  const known = process.env.SESSION_DOORS_D1 === "1" ? await inCopy(supabase) : null;
  if (known?.state.doors === "on") return { person: { id: known.id, open: true }, error: null };
  const { data: { user }, error } = await supabase.auth.getUser();
  if (known?.state.doors === "compare") await import("./door-check").then(({ compareDoor }) => compareDoor(known, user, error)).catch(() => {});
  return { person: error || !user ? null : { id: user.id, live: user }, error };
}

/** Person, role and level: from D1, or live. A "yes" of D1 is never an administrator, a closed account or a missing second factor. */
export async function knownSession(supabase: SupabaseClient): Promise<(Omit<LiveSession, "user"> & { user: { id: string }; /** As in Person. */ open?: true }) | null> {
  const known = await inCopy(supabase);
  if (!known) return liveSession(supabase);
  return { user: { id: known.id }, open: true, role: known.state.role, disabled: false, missing: false, enrolled: known.state.enrolled, level: known.state.enrolled ? known.claims.aal : "aal1" };
}

/**
 * The signed-in person as the page paints them (name, e-mail, photo): only to show it to that same person, never to decide. With D1 on, the
 * identity is confirmed as in knownPerson and the rest is what their own browser keeps beside the token, as the browser itself paints it.
 */
export async function pageUser(supabase: SupabaseClient, cookies: readonly { name: string; value: string }[], timeoutMs?: number): Promise<User | null> {
  const known = await inCopy(supabase);
  const user = known && userFromCookies(cookies, sessionCookieName(process.env.NEXT_PUBLIC_SUPABASE_URL!));
  return user && user.id === known.id ? user : livePerson(supabase, timeoutMs);
}

/** Who is reading, for non-sensitive GETs and pages only. Never use it before a write or to show private contact details. */
export async function readingPerson(supabase: SupabaseClient): Promise<{ id: string } | null> {
  // With the sessions in D1 a reading is as strict as the rest: one hour of delay becomes minutes.
  if (sessionCopyOn()) return knownPerson(supabase);
  // The token comes from the client and not from the cookies: the same session its queries will use.
  const local = await localPerson(() => supabase.auth.getSession().then(({ data }) => data.session?.access_token));
  if (local) return local;
  const user = await livePerson(supabase);
  return user ? { id: user.id } : null;
}

export type LiveSession = {
  user: User;
  role: string | null;
  disabled: boolean;
  /** The account has no profile: it was just deleted. */
  missing: boolean;
  /** Has a verified authenticator. */
  enrolled: boolean;
  /** "aal2" only when this very session passed the second factor and the account still has one. */
  level: "aal1" | "aal2";
};

/** Person, role and level, live. Throws if the role cannot be read: "could not check" is not "has no role". */
export async function liveSession(supabase: SupabaseClient): Promise<LiveSession | null> {
  const user = await livePerson(supabase);
  return user ? liveSessionOf(supabase, user) : null;
}

/** The same, for a person that livePerson has just confirmed with this client. `role` null: also an account without a profile. */
export async function liveSessionOf(supabase: SupabaseClient, user: User): Promise<LiveSession> {
  const { data: profile, error } = await createAdminClient().from("profiles").select("role,is_disabled").eq("id", user.id).maybeSingle();
  if (error) throw error;
  const enrolled = Boolean(user.factors?.some((factor) => factor.factor_type === "totp" && factor.status === "verified"));
  let level: LiveSession["level"] = "aal1";
  if (enrolled) {
    const { data, error: claimsError } = await supabase.auth.getClaims();
    if (!claimsError && data?.claims.sub === user.id && data.claims.aal === "aal2") level = "aal2";
  }
  return { user, role: profile?.role ?? null, disabled: Boolean(profile?.is_disabled), missing: !profile, enrolled, level };
}
