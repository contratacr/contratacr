import { createClient } from "@supabase/supabase-js";
import { assertSafeSupabaseRuntime } from "@/lib/security/supabase-target";
import { boundedSupabaseFetch } from "@/lib/supabase/bounded-fetch";
import { reportSupabaseFetch } from "@/lib/supabase/report-fetch";

/** `timeoutMs` only for the slow public directory readers (see DIRECTORY_READER_TIMEOUT_MS); everything else keeps the 5 s bound.
 * `reports`: the admin panel's statistics, which read whole tables: few requests at a time and a breaker of their own, so a
 * slow report never closes sessions and public pages (report-fetch.ts). Create ONE per page load and share it. */
export function createAdminClient(opts?: { timeoutMs?: number; reports?: boolean }) {
  assertSafeSupabaseRuntime("Supabase admin");

  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: opts?.reports ? reportSupabaseFetch() : boundedSupabaseFetch(opts?.timeoutMs) }, db: { retry: false } }
  );
}
