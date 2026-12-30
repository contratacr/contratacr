import { createClient } from "@supabase/supabase-js";
import { assertSafeSupabaseRuntime } from "@/lib/security/supabase-target";
import { boundedSupabaseFetch, directorySupabaseFetch, listingsSupabaseFetch, placeExtrasSupabaseFetch } from "@/lib/supabase/bounded-fetch";
import { reportSupabaseFetch } from "@/lib/supabase/report-fetch";
import { accountsFetch } from "@/lib/cuentas/puerta";
import { conAvisos } from "@/lib/realtime/observar";

/** `directory`: the section readers (dir_search, dir_facets, dir_section_filter_stats): their long limit and their own breaker.
 * `placeExtras`: the optional blocks of a place page, which never block the place's own read.
 * `listings`: the public list of professionals, with its own limit and breaker.
 * `timeoutMs` only for the slow public directory readers (see DIRECTORY_READER_TIMEOUT_MS); everything else keeps the 5 s bound.
 * `reports`: the admin panel's statistics, which read whole tables: few requests at a time and a breaker of their own, so a
 * slow report never closes sessions and public pages (report-fetch.ts). Create ONE per page load and share it. */
export function createAdminClient(opts?: { directory?: boolean; placeExtras?: boolean; listings?: boolean; timeoutMs?: number; reports?: boolean }) {
  assertSafeSupabaseRuntime("Supabase admin");

  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: accountsFetch(opts?.reports ? reportSupabaseFetch() : opts?.directory ? directorySupabaseFetch() : opts?.placeExtras ? placeExtrasSupabaseFetch() : opts?.listings ? listingsSupabaseFetch() : conAvisos(boundedSupabaseFetch(opts?.timeoutMs))) }, db: { retry: false } }
  );
}
