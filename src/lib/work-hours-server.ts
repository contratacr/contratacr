import { cleanCache } from "@/lib/edge-cache/clean-cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { professionalRevision } from "@/lib/cache/professional-revision";
import { parseWorkHours, type WorkHours } from "@/lib/work-hours";

// Disk IO budget (docs/infra/supabase-io-budget.md): the search, the profile and the assistant never ask the database
// for hours per request. They read ONE small list — the professionals that published hours (migration 630,
// professionals.work_hours, partial index) — cached five minutes per professional revision, exactly like the public
// search. «Hoy» and «ahora» are then computed in memory against the Costa Rica clock, so the cached list never goes
// stale with the time of day. Saving hours bumps the revision (invalidateProfessionalCache).
//
// Before migration 630 is applied (or where Pro's schedule table does not exist), the read fails and the index is
// empty: chips, card lines and the profile status stay hidden; nothing else changes.

export type WorkHoursIndex = Record<string, WorkHours>;

const MAX_ROWS = 5000;

async function readIndex(): Promise<WorkHoursIndex> {
  const { data, error } = await createAdminClient()
    .from("professionals")
    .select("id, work_hours")
    .not("work_hours", "is", null)
    .limit(MAX_ROWS);
  if (error) throw error;
  const index: WorkHoursIndex = {};
  for (const row of (data ?? []) as { id: string; work_hours: unknown }[]) {
    const hours = parseWorkHours(row.work_hours);
    if (hours) index[row.id] = hours;
  }
  return index;
}

const cachedIndex = cleanCache(
  async (revision: string) => { void revision; return readIndex(); },
  ["public-professional-work-hours-v1"],
  { revalidate: 300, tags: ["public-professionals"] },
);

/** Hours of every professional that published them, by professional id. Never throws: {} when unavailable. */
export async function workHoursIndex(options: { fresh?: boolean } = {}): Promise<WorkHoursIndex> {
  try {
    const revision = options.fresh ? null : await professionalRevision();
    return revision === null ? await readIndex() : await cachedIndex(revision);
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    // 42703 = column missing (630 not applied yet): expected, quiet.
    if (code !== "42703") console.error("[work-hours] index unavailable", error);
    return {};
  }
}

/** Public profile: that professional's hours plus the render time (the client recomputes «ahora» from it). */
export async function profileWorkHours(professionalId: string): Promise<{ hours: WorkHours; renderedAt: number } | null> {
  const hours = (await workHoursIndex())[professionalId];
  return hours ? { hours, renderedAt: Date.now() } : null;
}
