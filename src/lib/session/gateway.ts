import { cache } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { createAdminClient } from "@/lib/supabase/admin";
import { localPerson } from "./local-person";

// The one door for "who is this person" on the server (docs/infra/salida-de-supabase.md). Accounts still live in Supabase;
// when they move, the callers stay as they are and this file changes.
//
//  livePerson     asks the accounts server. Sees a blocked account or a closed session at once. The default: payments,
//                 account and security, the panel, deletion, documents, private messages, contact details, every write.
//  readingPerson  only to paint non-sensitive things. With SESSION_LOCAL_VERIFY=1 the token is checked here, without a
//                 call; any doubt goes to livePerson. Returns the id alone, on purpose: e-mail, metadata and factors of
//                 a token can be up to one hour old.
//  liveSession    person, role and second-factor level together, all of them live.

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

/** Who is reading, for non-sensitive GETs and pages only. Never use it before a write or to show private contact details. */
export async function readingPerson(supabase: SupabaseClient): Promise<{ id: string } | null> {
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
