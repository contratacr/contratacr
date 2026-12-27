import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withPromiseTimeout } from "@/lib/promise-timeout";

/**
 * Closes the account's sessions on every device, this one included: a person who closes or deletes the account does not leave it open on a lost
 * phone or a shared computer. Call it AFTER the account is closed; a failure is logged and never undoes the closing (the account is already hidden).
 * `propia`: the client of the request, whose token says whose sessions they are. Nobody can name another account here.
 */
export async function cerrarEnTodos(propia: SupabaseClient, admin: SupabaseClient): Promise<boolean> {
  try {
    const { data } = await propia.auth.getSession();
    if (!data.session) return false;
    const { error } = await withPromiseTimeout(admin.auth.admin.signOut(data.session.access_token, "global"), 4_000, "sign out everywhere timeout");
    if (error) throw error;
    return true;
  } catch (error) {
    console.error("[account] sessions not closed", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return false;
  }
}
