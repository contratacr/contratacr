import type { SupabaseClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import { withPromiseTimeout } from "@/lib/promise-timeout";

/**
 * getUser() that NEVER throws on a stale/expired/invalid session.
 *
 * A returning user with an old refresh token would otherwise make
 * `supabase.auth.getUser()` throw an AuthApiError during the silent refresh,
 * which (in a Server Component) bubbles up to the error boundary and shows the
 * generic "Algo salió mal" screen. Here we treat any auth failure as
 * "logged out" (return null) so the page renders normally for that user.
 */
export async function safeGetUser(supabase: SupabaseClient, timeoutMs = 6_000): Promise<User | null> {
  try {
    const { data, error } = await withPromiseTimeout(supabase.auth.getUser(), timeoutMs, "server-auth-timeout");
    if (error) return null;
    return data.user ?? null;
  } catch {
    return null;
  }
}
