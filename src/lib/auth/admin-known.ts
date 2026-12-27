import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { isAuthCookie } from "@/lib/session/cookie";
import { hasAdminSessionMfa } from "./admin-mfa-policy";
import { getApiAdmin } from "@/lib/auth/admin";
import { personOfThisRequest } from "@/lib/pro/request-known";

// The administration check of admin.ts for a Pro route that read the role and the state of an account from the database a moment ago, in this
// same request (src/lib/pro/permission.ts): that row is not read a second time. Everything about the SESSION is asked here exactly as
// getAdminAccess asks it: the two functions below are its lines, kept word for word (tests/direct-chat/pro-permiso-una-pregunta.test.mjs
// compares them). admin.ts itself is not touched: tests/e2e/admin-mfa-guard.spec.ts loads it alone.

/** The person of this session, confirmed by the accounts server. */
async function sessionPerson(supabase: SupabaseClient): Promise<User | null> {
  // Never throw on a stale/invalid session — treat it as logged-out.
  let user = await safeGetUser(supabase);
  // A slow answer looks the same as a closed session: with a session cookie present, ask once more, with more time. It grants nothing.
  if (!user && (await cookies()).getAll().some((c) => isAuthCookie(c.name) && c.value)) user = await safeGetUser(supabase, 12_000);
  return user;
}

/** The second step of an administrator: a verified TOTP factor on the account, and passed in this session. */
async function secondStepPassed(supabase: SupabaseClient, user: User): Promise<boolean> {
  const enrolled = Boolean(user.factors?.some(factor => factor.factor_type === "totp" && factor.status === "verified"));
  // Verify the JWT signature/expiry as well as the live user before granting access.
  const { data, error } = await supabase.auth.getClaims();
  if (error || data?.claims.sub !== user.id || !enrolled || !hasAdminSessionMfa(data.claims)) return false;
  return true;
}

/**
 * getApiAdmin, as yes or no. `known` is believed only when it is about the person of this session; without it, or for anybody else (somebody
 * working in the business of another person), it is getApiAdmin.
 */
export async function getApiAdminKnown(known: { account: string; profile: { role: string; is_disabled: boolean | null } | null } | null): Promise<boolean> {
  if (!known) return Boolean(await getApiAdmin());
  const supabase = await createClient();
  // The accounts server answered who this is a moment ago, in this same request (docs/infra/pro-permiso-una-pregunta.md, section 9); otherwise it is asked, as always.
  const user = await personOfThisRequest() ?? await sessionPerson(supabase);
  if (!user) return false;
  if (user.id !== known.account) return Boolean(await getApiAdmin());
  if (!known.profile || known.profile.role !== "admin" || known.profile.is_disabled) return false;
  return secondStepPassed(supabase, user);
}
