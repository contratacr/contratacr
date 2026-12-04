import { createClient } from "@supabase/supabase-js";
import { assertSafeSupabaseRuntime } from "@/lib/security/supabase-target";
import { boundedSupabaseFetch } from "@/lib/supabase/bounded-fetch";

/** `timeoutMs` only for the slow public directory readers (see DIRECTORY_READER_TIMEOUT_MS); everything else keeps the 5 s bound. */
export function createAdminClient(opts?: { timeoutMs?: number }) {
  assertSafeSupabaseRuntime("Supabase admin");

  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: boundedSupabaseFetch(opts?.timeoutMs) }, db: { retry: false } }
  );
}
