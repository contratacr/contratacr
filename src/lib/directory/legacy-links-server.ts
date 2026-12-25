// Server code (service role). No "server-only" marker: query-core.ts imports this and the Playwright specs import
// query-core in plain Node.
import { createAdminClient } from "@/lib/supabase/admin";
import { copiedMoved, copiedMovedTo } from "@/lib/professionals/enlaces-copia";
import { DIR_ENABLED } from "./feature-flags";

// Old-model providers that migration 670 turned into a place (dir_place_legacy_links, status 'confirmed'). Every read
// fails soft: on a database without migration 670 (or on any error) nothing is linked and nothing redirects, so the
// search keeps showing the provider as before. With the copy on (docs/infra/enlaces-d1.md) it answers first.

/** Ids of the providers (of `ids`) that already are a place: the search shows the place, never both. */
export async function confirmedLegacyLinks(ids: readonly string[]): Promise<Set<string>> {
  if (!DIR_ENABLED || !ids.length) return new Set();
  const copied = await copiedMoved(ids);
  if (copied) return copied;
  try {
    const { data, error } = await createAdminClient()
      .from("dir_place_legacy_links").select("professional_id").eq("status", "confirmed").in("professional_id", [...ids]);
    if (error) return new Set();
    return new Set((data ?? []).map((r) => String(r.professional_id)));
  } catch {
    return new Set();
  }
}

/** Public slug of the place an old profile URL (/profesionales/<slug>) moved to; null when it did not move. */
export async function movedLegacyProfile(legacySlug: string): Promise<string | null> {
  if (!DIR_ENABLED || !legacySlug) return null;
  const copied = await copiedMovedTo(legacySlug);
  if (copied) return copied.slug;
  try {
    const db = createAdminClient();
    const link = await db.from("dir_place_legacy_links").select("place_id").eq("legacy_slug", legacySlug).eq("status", "confirmed").maybeSingle();
    if (link.error || !link.data) return null;
    const place = await db.from("dir_places").select("slug,status").eq("id", link.data.place_id).maybeSingle();
    return !place.error && place.data?.status === "published" ? String(place.data.slug) : null;
  } catch {
    return null;
  }
}
