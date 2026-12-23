import { cleanCache } from "@/lib/edge-cache/clean-cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { professionalRevision } from "@/lib/cache/professional-revision";
import { parseWorkHours, type WorkHours } from "@/lib/work-hours";
import { hoursCopy } from "@/lib/professionals/d1";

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

/** The profiles that the search lists, from the copy in Cloudflare (off by default, docs/infra/profesionales-d1.md); null = ask the database. */
async function copiedIndex(): Promise<WorkHoursIndex | null> {
  const rows = await hoursCopy();
  return rows && toIndex(rows);
}

async function readIndex(): Promise<WorkHoursIndex> {
  const { data, error } = await createAdminClient()
    .from("professionals")
    .select("id, work_hours")
    .not("work_hours", "is", null)
    .limit(MAX_ROWS);
  if (error) throw error;
  return toIndex((data ?? []) as { id: string; work_hours: unknown }[]);
}

function toIndex(rows: { id: string; work_hours: unknown }[]): WorkHoursIndex {
  const index: WorkHoursIndex = {};
  for (const row of rows) {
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
  return (options.fresh ? null : await copiedIndex()) ?? databaseIndex(options);
}

async function databaseIndex(options: { fresh?: boolean } = {}): Promise<WorkHoursIndex> {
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

/** Public profile that is not in the copy: that professional's hours plus the render time (the client recomputes «ahora» from it). */
export async function profileWorkHours(professionalId: string): Promise<{ hours: WorkHours; renderedAt: number } | null> {
  const hours = (await databaseIndex())[professionalId];
  return hours ? { hours, renderedAt: Date.now() } : null;
}
