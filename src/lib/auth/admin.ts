import { hasAdminSessionMfa } from "./admin-mfa-policy";
import { cache } from "react";
import { getLocale } from "next-intl/server";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { isAuthCookie } from "@/lib/session/cookie";

/** The database did not answer who this account is. Access stays denied. */
export class AdminCheckUnavailable extends Error { constructor() { super("Admin check unavailable"); } }

export type AdminUser = {
  id: string;
  email: string;
  fullName: string;
};

/**
 * Separates anonymous sessions from authenticated accounts without admin access.
 * Reads the session from cookies, then confirms the role from the profiles
 * table using the service-role client (so an RLS gap can never grant access).
 */
export const getAdminAccess = cache(async (): Promise<{ authenticated: boolean; admin: AdminUser | null; mfaRequired: boolean; enrolled: boolean }> => {
  const supabase = await createClient();
  // Never throw on a stale/invalid session — treat it as logged-out.
  let user = await safeGetUser(supabase);
  // A slow answer looks the same as a closed session and sent a signed-in administrator to the sign-in screen (2026-12-22).
  // With a session cookie present, ask once more, with more time, before saying there is no session. It grants nothing: the
  // account, its role and its second step are verified below as always.
  if (!user && (await cookies()).getAll().some((c) => isAuthCookie(c.name) && c.value)) user = await safeGetUser(supabase, 12_000);
  if (!user) return { authenticated: false, admin: null, mfaRequired: false, enrolled: false };

  const admin = createAdminClient();
  const readProfile = () => admin
    .from("profiles")
    .select("role, full_name, email, is_disabled")
    .eq("id", user.id)
    .maybeSingle();
  let { data: profile, error: profileError } = await readProfile();
  // A read that failed says nothing about the role: it told a signed-in administrator «Acceso restringido» (2026-12-22). Ask
  // once more; if it fails again nobody gets in, and the caller says «could not check» instead of «not an administrator».
  if (profileError) {
    await new Promise((done) => setTimeout(done, 400));
    ({ data: profile, error: profileError } = await readProfile());
  }
  if (profileError) throw new AdminCheckUnavailable();

  if (!profile || profile.role !== "admin" || profile.is_disabled) return { authenticated: true, admin: null, mfaRequired: false, enrolled: false };

  const enrolled = Boolean(user.factors?.some(factor => factor.factor_type === "totp" && factor.status === "verified"));
  // getAuthenticatorAssuranceLevel alone decodes local session storage. Verify
  // the JWT signature/expiry as well as the live user before granting access.
  const { data, error } = await supabase.auth.getClaims();
  if (error || data?.claims.sub !== user.id || !enrolled || !hasAdminSessionMfa(data.claims)) {
    return { authenticated: true, admin: null, mfaRequired: true, enrolled };
  }

  return {
    authenticated: true,
    mfaRequired: false,
    enrolled: true,
    admin: {
      id: user.id,
      email: profile.email ?? user.email ?? "",
      fullName: profile.full_name ?? "Administrador",
    },
  };
});

export async function getAdminUser(): Promise<AdminUser | null> {
  return (await getAdminAccess()).admin;
}

/**
 * Server-component guard. Redirects to the entry page, which distinguishes
 * anonymous visitors from authenticated accounts without administrator access.
 * Use at the top of every /admin server component / layout.
 */
export async function requireAdmin(): Promise<AdminUser> {
  const adminUser = await getAdminUser();
  if (!adminUser) redirect(`${prefijoDeIdioma(await getLocale())}/admin`);
  return adminUser;
}

/**
 * API-route guard. Returns the admin user, or null when the caller is not an
 * admin (the route should then respond 403). Authorization is enforced on the
 * server for EVERY admin endpoint — never trust the client.
 */
export async function getApiAdmin(): Promise<AdminUser | null> {
  try { return await getAdminUser(); } catch (error) {
    if (error instanceof AdminCheckUnavailable) return null;
    throw error;
  }
}
